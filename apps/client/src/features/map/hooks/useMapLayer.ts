import type { FeatureCollection } from "geojson";
import {
  type GeoJSONFeature,
  type GeoJSONSource,
  type LayerSpecification,
  type MapLayerMouseEvent,
  type Map as MapLibreMap,
  Popup,
} from "maplibre-gl";
import { type ReactNode, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";

import { POINT_LAYER_ID, POINT_SYMBOL_LAYER_ID, SOURCE_ID } from "../constants";
import { MAP_POINT_STATUS_STROKE_COLORS, MAP_POINT_STROKE_COLOR } from "../geojson";
import { syncMarkerImages, syncPieImages } from "../pieChart";
import { onBeforeStyleChange } from "@/components/ui/map";
import type { MapPointStyle } from "@/hooks/usePreferences";
import { hasReliableHoverPointer } from "@/lib/dom/pointer";
import type { StationSource } from "@/types/station";

export type FeatureClickData = {
  coordinates: [number, number];
  locationId: number;
  city?: string;
  address?: string;
  source: StationSource;
};

type FeatureClickHandler = (data: FeatureClickData) => void;

type MapFeatureCollection = FeatureCollection;

type GeoJsonSourceData = Parameters<GeoJSONSource["setData"]>[0];

type UseMapLayerArgs = {
  map: MapLibreMap | null;
  isLoaded: boolean;
  geoJSON: MapFeatureCollection;
  onFeatureClick: FeatureClickHandler;
  onFeatureContextMenu?: FeatureClickHandler;
  onFeatureMouseDown?: (locationId: number) => void;
  renderHoverTooltip?: (data: FeatureClickData) => ReactNode | null;
  pointStyle?: MapPointStyle;
  blockedByLayers?: string[];
};

type ActiveTooltip = {
  popup: Popup;
  root: ReturnType<typeof createRoot>;
  activeLocationId: number;
};

function destroyTooltip(state: ActiveTooltip | null): null {
  if (state === null) return null;
  state.popup.remove();
  queueMicrotask(() => state.root.unmount());
  return null;
}

function buildTooltip(state: ActiveTooltip | null, locationId: number): ActiveTooltip {
  if (state?.activeLocationId === locationId) return state;

  destroyTooltip(state);

  const container = document.createElement("div");
  const root = createRoot(container);
  const popup = new Popup({
    closeButton: false,
    closeOnClick: false,
    className: "station-hover-tooltip",
    maxWidth: "none",
    offset: 12,
  }).setDOMContent(container);

  return { popup, root, activeLocationId: locationId };
}

const LAYER_IDS = [POINT_LAYER_ID, POINT_SYMBOL_LAYER_ID];
const CLICK_AFTER_LONG_PRESS_MS = 500;

const CIRCLE_LAYER_CONFIG: LayerSpecification = {
  id: POINT_LAYER_ID,
  type: "circle",
  source: SOURCE_ID,
  filter: ["!", ["get", "isMultiOperator"]],
  paint: {
    "circle-color": ["get", "color"],
    "circle-radius": 7,
    "circle-stroke-width": 2,
    "circle-stroke-color": [
      "match",
      ["get", "status"],
      "awaitingCells",
      MAP_POINT_STATUS_STROKE_COLORS.awaitingCells,
      "inactive",
      MAP_POINT_STATUS_STROKE_COLORS.inactive,
      MAP_POINT_STROKE_COLOR,
    ],
  },
};

const SYMBOL_LAYER_CONFIG: LayerSpecification = {
  id: POINT_SYMBOL_LAYER_ID,
  type: "symbol",
  source: SOURCE_ID,
  filter: ["get", "isMultiOperator"],
  layout: {
    "icon-image": ["get", "pieImageId"],
    "icon-size": 0.5,
    "icon-allow-overlap": true,
  },
};

const MARKER_SINGLE_LAYER_CONFIG: LayerSpecification = {
  id: POINT_LAYER_ID,
  type: "symbol",
  source: SOURCE_ID,
  filter: ["!", ["get", "isMultiOperator"]],
  layout: {
    "icon-image": ["concat", "mpin-", ["get", "color"]],
    "icon-size": 0.85,
    "icon-allow-overlap": true,
    "icon-anchor": "bottom",
  },
};

const MARKER_MULTI_LAYER_CONFIG: LayerSpecification = {
  id: POINT_SYMBOL_LAYER_ID,
  type: "symbol",
  source: SOURCE_ID,
  filter: ["get", "isMultiOperator"],
  layout: {
    "icon-image": ["concat", "m", ["get", "pieImageId"]],
    "icon-size": 0.85,
    "icon-allow-overlap": true,
    "icon-anchor": "bottom",
  },
};

function getFeatureClickData({ features }: MapLayerMouseEvent): FeatureClickData | null {
  const feature = features?.[0];
  return feature === undefined ? null : extractFeatureClickData(feature);
}

function extractFeatureClickData(feature: GeoJSONFeature): FeatureClickData | null {
  if (feature.geometry.type !== "Point") return null;

  const { locationId, city, address, source } = feature.properties ?? {};
  if (!locationId) return null;

  return {
    coordinates: feature.geometry.coordinates as [number, number],
    locationId,
    city,
    address,
    source: source === "official" ? "official" : "internal",
  };
}

export function useMapLayer({
  map,
  isLoaded,
  geoJSON,
  onFeatureClick,
  onFeatureContextMenu,
  onFeatureMouseDown,
  renderHoverTooltip,
  pointStyle = "dots",
  blockedByLayers = [],
}: UseMapLayerArgs) {
  const callbackRefs = useRef({ onFeatureClick, onFeatureContextMenu, onFeatureMouseDown, renderHoverTooltip });
  const tooltipRef = useRef<ActiveTooltip | null>(null);
  const blockedByLayersRef = useRef(blockedByLayers);
  const geoJSONRef = useRef(geoJSON);
  const lastAppliedDataRef = useRef<{ source: GeoJSONSource; data: MapFeatureCollection } | null>(null);

  const addedImagesRef = useRef(new Set<string>());

  useEffect(() => {
    callbackRefs.current = { onFeatureClick, onFeatureContextMenu, onFeatureMouseDown, renderHoverTooltip };
    blockedByLayersRef.current = blockedByLayers;
    geoJSONRef.current = geoJSON;
  }, [blockedByLayers, geoJSON, onFeatureClick, onFeatureContextMenu, onFeatureMouseDown, renderHoverTooltip]);

  useEffect(() => {
    if (!map || !isLoaded) return;

    const useHoverListeners = hasReliableHoverPointer();
    let isTouching = false;
    let suppressNextClick = false;
    let suppressClickTimer: number | null = null;

    const clearSuppressClickTimer = () => {
      if (suppressClickTimer === null) return;
      window.clearTimeout(suppressClickTimer);
      suppressClickTimer = null;
    };

    const stopSuppressingClickSoon = () => {
      clearSuppressClickTimer();
      suppressClickTimer = window.setTimeout(() => {
        suppressNextClick = false;
        suppressClickTimer = null;
      }, CLICK_AFTER_LONG_PRESS_MS);
    };

    const ensureLayersExist = () => {
      try {
        if (!map.getSource(SOURCE_ID)) {
          const initialData = geoJSONRef.current;
          map.addSource(SOURCE_ID, { type: "geojson", data: initialData as unknown as GeoJsonSourceData });
          const source = map.getSource(SOURCE_ID) as GeoJSONSource | undefined;
          if (source) lastAppliedDataRef.current = { source, data: initialData };
          addedImagesRef.current.clear();
        }

        if (pointStyle === "markers") {
          if (!map.getLayer(POINT_LAYER_ID)) map.addLayer(MARKER_SINGLE_LAYER_CONFIG);
          if (!map.getLayer(POINT_SYMBOL_LAYER_ID)) map.addLayer(MARKER_MULTI_LAYER_CONFIG);
          syncMarkerImages(map, geoJSONRef.current.features, addedImagesRef.current);
        } else {
          if (!map.getLayer(POINT_LAYER_ID)) map.addLayer(CIRCLE_LAYER_CONFIG);
          if (!map.getLayer(POINT_SYMBOL_LAYER_ID)) map.addLayer(SYMBOL_LAYER_CONFIG);
          syncPieImages(map, geoJSONRef.current.features, addedImagesRef.current);
        }
      } catch {}
    };

    const handleMouseDown = (e: MapLayerMouseEvent) => {
      const { onFeatureMouseDown } = callbackRefs.current;
      if (!onFeatureMouseDown) return;

      const locationId = e.features?.[0]?.properties?.locationId;
      if (locationId) onFeatureMouseDown(locationId);
    };

    const handleClick = (e: MapLayerMouseEvent) => {
      if (suppressNextClick) {
        suppressNextClick = false;
        clearSuppressClickTimer();
        e.preventDefault();
        return;
      }
      const blockedLayers = blockedByLayersRef.current;
      if (blockedLayers.length > 0 && map.queryRenderedFeatures(e.point, { layers: blockedLayers }).length > 0) return;
      const data = getFeatureClickData(e);
      if (!data) return;
      callbackRefs.current.onFeatureClick(data);
      tooltipRef.current = destroyTooltip(tooltipRef.current);
    };

    const handleContextMenu = (e: MapLayerMouseEvent) => {
      const { onFeatureContextMenu } = callbackRefs.current;
      if (!onFeatureContextMenu) return;

      const data = getFeatureClickData(e);
      if (data) {
        e.preventDefault();
        if (isTouching) suppressNextClick = true;
        onFeatureContextMenu(data);
      }
    };

    const handleTouchStart = () => {
      isTouching = true;
    };

    const handleTouchEnd = () => {
      isTouching = false;
      if (suppressNextClick) stopSuppressingClickSoon();
    };

    const handleMouseEnter = (e: MapLayerMouseEvent) => {
      map.getCanvas().style.cursor = "pointer";

      const { renderHoverTooltip } = callbackRefs.current;
      if (!renderHoverTooltip) return;

      const data = getFeatureClickData(e);
      if (!data) return;

      const content = renderHoverTooltip(data);
      if (!content) {
        tooltipRef.current = destroyTooltip(tooltipRef.current);
        return;
      }

      const tooltip = buildTooltip(tooltipRef.current, data.locationId);
      tooltipRef.current = tooltip;
      tooltip.root.render(content);
      tooltip.popup.setLngLat(data.coordinates).addTo(map);
    };

    const handleMouseMove = (e: MapLayerMouseEvent) => {
      const { renderHoverTooltip } = callbackRefs.current;
      if (!renderHoverTooltip) return;

      const data = getFeatureClickData(e);

      if (!data) {
        tooltipRef.current = destroyTooltip(tooltipRef.current);
        return;
      }

      const activeTooltip = tooltipRef.current;
      if (activeTooltip !== null && activeTooltip.activeLocationId === data.locationId) {
        activeTooltip.popup.setLngLat(data.coordinates);
        return;
      }

      const content = renderHoverTooltip(data);
      if (!content) {
        tooltipRef.current = destroyTooltip(tooltipRef.current);
        return;
      }

      const tooltip = buildTooltip(tooltipRef.current, data.locationId);
      tooltipRef.current = tooltip;
      tooltip.root.render(content);
      tooltip.popup.setLngLat(data.coordinates).addTo(map);
    };

    const handleMouseLeave = () => {
      map.getCanvas().style.cursor = "";
      tooltipRef.current = destroyTooltip(tooltipRef.current);
    };

    const attachLayerListeners = () => {
      map.on("mousedown", LAYER_IDS, handleMouseDown);
      map.on("click", LAYER_IDS, handleClick);
      map.on("contextmenu", LAYER_IDS, handleContextMenu);
      if (useHoverListeners) {
        map.on("mouseenter", LAYER_IDS, handleMouseEnter);
        map.on("mousemove", LAYER_IDS, handleMouseMove);
        map.on("mouseleave", LAYER_IDS, handleMouseLeave);
      }
      map.on("touchstart", handleTouchStart);
      map.on("touchend", handleTouchEnd);
      map.on("touchcancel", handleTouchEnd);
    };

    const detachLayerListeners = () => {
      map.off("mousedown", LAYER_IDS, handleMouseDown);
      map.off("click", LAYER_IDS, handleClick);
      map.off("contextmenu", LAYER_IDS, handleContextMenu);
      if (useHoverListeners) {
        map.off("mouseenter", LAYER_IDS, handleMouseEnter);
        map.off("mousemove", LAYER_IDS, handleMouseMove);
        map.off("mouseleave", LAYER_IDS, handleMouseLeave);
      }
      map.off("touchstart", handleTouchStart);
      map.off("touchend", handleTouchEnd);
      map.off("touchcancel", handleTouchEnd);
      clearSuppressClickTimer();
      if (useHoverListeners) map.getCanvas().style.cursor = "";
      tooltipRef.current = destroyTooltip(tooltipRef.current);
    };

    ensureLayersExist();
    map.on("styledata", ensureLayersExist);
    attachLayerListeners();
    const unsubscribe = onBeforeStyleChange(map, detachLayerListeners);

    const addedImages = addedImagesRef.current;

    return () => {
      map.off("styledata", ensureLayersExist);
      unsubscribe();
      detachLayerListeners();

      try {
        if (map.getStyle() !== undefined) {
          for (const layerId of LAYER_IDS) {
            if (map.getLayer(layerId)) map.removeLayer(layerId);
          }
          if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID);
        }
      } catch {}

      addedImages.clear();
      tooltipRef.current = destroyTooltip(tooltipRef.current);
    };
  }, [map, isLoaded, pointStyle]);

  useEffect(() => {
    if (!map || !isLoaded) return;

    const source = map.getSource(SOURCE_ID) as GeoJSONSource | undefined;
    if (!source) return;

    if (lastAppliedDataRef.current?.source === source && lastAppliedDataRef.current.data === geoJSON) return;
    lastAppliedDataRef.current = { source, data: geoJSON };

    if (pointStyle === "markers") syncMarkerImages(map, geoJSON.features, addedImagesRef.current);
    else syncPieImages(map, geoJSON.features, addedImagesRef.current);

    void source.setData(geoJSON);
  }, [map, isLoaded, geoJSON, pointStyle]);
}
