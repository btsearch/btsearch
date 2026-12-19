import type { GeoJSONSource, MapLayerMouseEvent, Map as MapLibreMap, Popup } from "maplibre-gl";
import { useEffect, useEffectEvent, useMemo, useRef } from "react";

import { openPlannedMeasurementPopup } from "../components/plannedMeasurementPopup";
import {
  ESTIMATED_SITES_LAYER_ID,
  MICROWAVE_LINKS_ENDPOINT_LAYER_ID,
  MICROWAVE_LINKS_HITBOX_LAYER_ID,
  PLANNED_PEM_LAYER_ID,
  PLANNED_PEM_SOURCE_ID,
  STATION_LAYER_IDS,
} from "../constants";
import { useMapLookups } from "../data/mapLookups";
import type { MapPoint } from "../data/mapPoints";
import { type PlannedMeasurementFrame, listPlannedMeasurementFrames } from "../data/plannedMeasurements";
import { hasFeatureUnder } from "../layerHits";
import { addFrameImages } from "../plannedFrameImages";
import { FRAME_LAYER_CONFIG, keepFramesAboveStations, toFrameFeatures } from "../plannedFrameLayer";
import type { ShowMapPopup } from "./useMapPopup";
import { onBeforeStyleChange } from "@/components/ui/map";
import type { MapPlannedMeasurement } from "@/features/si2pem/api";
import { usePreferences } from "@/hooks/usePreferences";
import { hasReliableHoverPointer } from "@/lib/dom/pointer";

const NO_FRAMES: PlannedMeasurementFrame[] = [];
const LAYERS_OPENED_BEFORE_FRAMES = [...STATION_LAYER_IDS, ESTIMATED_SITES_LAYER_ID];
const CLICKABLE_LAYERS_UNDER_FRAMES = [...LAYERS_OPENED_BEFORE_FRAMES, MICROWAVE_LINKS_HITBOX_LAYER_ID, MICROWAVE_LINKS_ENDPOINT_LAYER_ID];

type UsePlannedMeasurementsLayerArgs = {
  map: MapLibreMap | null;
  isLoaded: boolean;
  enabled: boolean;
  measurements: readonly MapPlannedMeasurement[];
  stationPoints: readonly MapPoint[];
  isPickingReceiver?: boolean;
  onOpenLocation: ShowMapPopup;
  onOpenStation: (stationId: number) => boolean | void;
};

export function usePlannedMeasurementsLayer({
  map,
  isLoaded,
  enabled,
  measurements,
  stationPoints,
  isPickingReceiver = false,
  onOpenLocation,
  onOpenStation,
}: UsePlannedMeasurementsLayerArgs) {
  const popupRef = useRef<Popup | null>(null);
  const { lookups } = useMapLookups();
  const { preferences } = usePreferences();
  const areStationsPins = preferences.mapPointStyle === "markers";

  const frames = useMemo(
    () => (lookups === undefined ? NO_FRAMES : listPlannedMeasurementFrames(measurements, stationPoints, lookups)),
    [measurements, stationPoints, lookups],
  );
  const features = useMemo(() => toFrameFeatures(frames, areStationsPins), [frames, areStationsPins]);

  const openLocation = useEffectEvent(onOpenLocation);
  const openStation = useEffectEvent(onOpenStation);
  const readIsPickingReceiver = useEffectEvent(() => isPickingReceiver);
  const readFeatures = useEffectEvent(() => features);
  const findFrame = useEffectEvent((key: unknown) => frames.find((frame) => frame.key === key));
  const addShownFrameImages = useEffectEvent((target: MapLibreMap) => addFrameImages(target, frames));

  useEffect(() => {
    if (!map || !isLoaded || !enabled) return;
    const useHoverListeners = hasReliableHoverPointer();

    const initLayer = () => {
      try {
        addShownFrameImages(map);
        if (!map.getSource(PLANNED_PEM_SOURCE_ID)) map.addSource(PLANNED_PEM_SOURCE_ID, { type: "geojson", data: readFeatures() });
        if (!map.getLayer(PLANNED_PEM_LAYER_ID)) map.addLayer(FRAME_LAYER_CONFIG);
        keepFramesAboveStations(map);
      } catch {}
    };

    const handleClick = (e: MapLayerMouseEvent) => {
      if (readIsPickingReceiver() || hasFeatureUnder(map, e, LAYERS_OPENED_BEFORE_FRAMES)) return;

      const frame = findFrame(e.features?.[0]?.properties.key);
      if (frame === undefined) return;

      popupRef.current?.remove();

      const { latitude, longitude, point } = frame;
      if (point !== null) {
        openLocation([longitude, latitude], point, point.isUnlisted ? null : point.stations, null, "internal");
        return;
      }

      popupRef.current = openPlannedMeasurementPopup(map, frame, (stationId) => openStation(stationId));
    };

    const handleMouseMove = () => {
      map.getCanvas().style.cursor = "pointer";
    };

    const handleMouseLeave = (e: MapLayerMouseEvent) => {
      if (!hasFeatureUnder(map, e, CLICKABLE_LAYERS_UNDER_FRAMES)) map.getCanvas().style.cursor = "";
    };

    const attachLayerListeners = () => {
      map.on("click", PLANNED_PEM_LAYER_ID, handleClick);
      if (!useHoverListeners) return;
      map.on("mousemove", PLANNED_PEM_LAYER_ID, handleMouseMove);
      map.on("mouseleave", PLANNED_PEM_LAYER_ID, handleMouseLeave);
    };

    const detachLayerListeners = () => {
      map.off("click", PLANNED_PEM_LAYER_ID, handleClick);
      if (!useHoverListeners) return;
      map.off("mousemove", PLANNED_PEM_LAYER_ID, handleMouseMove);
      map.off("mouseleave", PLANNED_PEM_LAYER_ID, handleMouseLeave);
      map.getCanvas().style.cursor = "";
    };

    initLayer();
    map.on("styledata", initLayer);
    attachLayerListeners();
    const unsubscribe = onBeforeStyleChange(map, detachLayerListeners);

    return () => {
      popupRef.current?.remove();
      map.off("styledata", initLayer);
      unsubscribe();
      detachLayerListeners();
      try {
        if (map.getStyle() !== undefined) {
          if (map.getLayer(PLANNED_PEM_LAYER_ID)) map.removeLayer(PLANNED_PEM_LAYER_ID);
          if (map.getSource(PLANNED_PEM_SOURCE_ID)) map.removeSource(PLANNED_PEM_SOURCE_ID);
        }
      } catch {}
    };
  }, [map, isLoaded, enabled]);

  useEffect(() => {
    if (!map || !isLoaded || !enabled) return;
    try {
      addShownFrameImages(map);
      void (map.getSource(PLANNED_PEM_SOURCE_ID) as GeoJSONSource | undefined)?.setData(features);
    } catch {}
  }, [map, isLoaded, enabled, features]);
}
