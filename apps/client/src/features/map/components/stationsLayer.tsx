import type { OfficialSite } from "@openbts/shared/contract";
import { OFFICIAL_SITE_INCLUDES, type OfficialSiteInclude } from "@openbts/shared/contract/constants";
import { useQueryClient } from "@tanstack/react-query";
import type { Map as MapLibreMap, MapMouseEvent } from "maplibre-gl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { PLANNED_PEM_LAYER_ID, POINT_LAYER_ID, POINT_SYMBOL_LAYER_ID } from "../constants";
import { requestMeasuredCoverage } from "../crowd/coverage/coverageStore";
import type { MapFilters } from "../data/mapFilters";
import { useMapLookups } from "../data/mapLookups";
import { type MapPlace, type MapPoint, listOfficialSites, toMapPlace } from "../data/mapPoints";
import { mapPointsToGeoJSON } from "../geojson";
import { useAzimuthLayer } from "../hooks/useAzimuthLayer";
import { useHeatmapLayer } from "../hooks/useHeatmapLayer";
import { useMapKeybinds } from "../hooks/useMapKeybinds";
import { type FeatureClickData, useMapLayer } from "../hooks/useMapLayer";
import type { FollowMapPoints, MapPopupLocation, ShowMapPopup } from "../hooks/useMapPopup";
import { type UrlInitialization, useUrlSync } from "../hooks/useURLSync";
import { MapContextMenu, type MapContextMenuTarget } from "./mapContextMenu";
import { StationHoverTooltipContent } from "./stationHoverTooltipContent";
import { useMap } from "@/components/ui/map";
import { fetchOfficialSite, fetchOfficialSites } from "@/features/official/api";
import { officialSiteQueryOptions } from "@/features/official/queries";
import { locationRecordQueryOptions, stationRecordQueryOptions } from "@/features/station-details/station/api";
import type { TerrainProfileStationTarget } from "@/features/terrain-profile/types";
import { usePreferences } from "@/hooks/usePreferences";
import { showApiError } from "@/lib/api";
import type { StationSource } from "@/types/station";

const EMPTY_GEOJSON = { type: "FeatureCollection" as const, features: [] };
const EMPTY_BLOCKED_LAYERS: string[] = [];
const PLANNED_PEM_BLOCKED_LAYERS = [PLANNED_PEM_LAYER_ID];
const SHARED_STATION_COORDINATE_TOLERANCE = 0.00001;
const SHARED_TARGET_ZOOM = 16;
const LEGACY_SITE_INCLUDE: OfficialSiteInclude[] = ["location"];

class LegacyOfficialSiteLinkError extends Error {
  constructor(readonly reason: "ambiguous" | "notFound") {
    super(reason);
  }
}

async function resolveLegacyOfficialSite(siteId: string, center?: [number, number]): Promise<OfficialSite> {
  const numericId = Number(siteId);
  const hasNumericId = /^\d+$/.test(siteId) && Number.isSafeInteger(numericId) && numericId > 0;
  const [sitesResult, siteResult] = await Promise.allSettled([
    fetchOfficialSites({ siteIds: [siteId], include: LEGACY_SITE_INCLUDE }),
    hasNumericId ? fetchOfficialSite(numericId, LEGACY_SITE_INCLUDE) : Promise.resolve(null),
  ]);
  const candidates = new Map<number, OfficialSite>();
  if (sitesResult.status === "fulfilled") for (const site of sitesResult.value.data) candidates.set(site.id, site);
  if (siteResult.status === "fulfilled" && siteResult.value) candidates.set(siteResult.value.id, siteResult.value);

  const coordinateMatches = center
    ? [...candidates.values()].filter(
        (site) =>
          site.location &&
          Math.abs(site.location.latitude - center[1]) < SHARED_STATION_COORDINATE_TOLERANCE &&
          Math.abs(site.location.longitude - center[0]) < SHARED_STATION_COORDINATE_TOLERANCE,
      )
    : [];
  if (coordinateMatches.length === 1) return coordinateMatches[0];
  if (coordinateMatches.length > 1) throw new LegacyOfficialSiteLinkError("ambiguous");

  const [onlySite] = candidates.values();
  if (candidates.size === 1 && onlySite) return onlySite;
  if (candidates.size > 1) throw new LegacyOfficialSiteLinkError("ambiguous");
  if (sitesResult.status === "rejected") throw sitesResult.reason;
  if (siteResult.status === "rejected") throw siteResult.reason;
  throw new LegacyOfficialSiteLinkError("notFound");
}

function flyToSharedTarget(map: MapLibreMap, longitude: number, latitude: number): void {
  map.flyTo({ center: [longitude, latitude], zoom: SHARED_TARGET_ZOOM, essential: true, speed: 1.5 });
}

function waitForMoveEnd(map: MapLibreMap): Promise<void> {
  return new Promise((resolve) => map.once("moveend", () => resolve()));
}

function findPoint(pointsById: ReadonlyMap<number, MapPoint>, locationId: number, source: StationSource): MapPoint | undefined {
  const point = pointsById.get(locationId);
  return point?.source === source ? point : undefined;
}

type PopupActions = {
  show: ShowMapPopup;
  followPoints: FollowMapPoints;
  cleanup: () => void;
};

type StationActions = {
  openDetails: (id: number, source: StationSource) => boolean | void;
  openOfficialSiteDetails: (site: OfficialSite) => boolean | void;
};

type CommonStationsLayerProps = {
  filters: MapFilters;
  points: MapPoint[];
  wantAzimuths: boolean;
  isPickingReceiver?: boolean;
  onActiveMarkerChange?: (marker: { latitude: number; longitude: number } | null) => void;
  onStartTerrainProfile?: (station: TerrainProfileStationTarget) => void;
  stationActions: StationActions;
  popupActions: PopupActions;
  onMicrowaveLinkIdFromUrl?: (id: number) => void;
  onObservedSiteIdFromUrl?: (id: number) => void;
  activePopupLocations?: MapPopupLocation[];
};

type StationsLayerProps = CommonStationsLayerProps &
  (
    | { urlSyncEnabled?: true; savedFilters: MapFilters; onFiltersFromUrl: (filters: MapFilters) => void }
    | { urlSyncEnabled: false; savedFilters?: never; onFiltersFromUrl?: never }
  );

export function StationsLayer({
  filters,
  savedFilters = filters,
  onFiltersFromUrl,
  points,
  wantAzimuths,
  isPickingReceiver = false,
  onActiveMarkerChange,
  onStartTerrainProfile,
  stationActions,
  popupActions,
  onMicrowaveLinkIdFromUrl,
  onObservedSiteIdFromUrl,
  activePopupLocations,
  urlSyncEnabled = true,
}: StationsLayerProps) {
  const { t } = useTranslation("stationDetails");
  const { map, isLoaded } = useMap();
  const { preferences } = usePreferences();
  const { lookups } = useMapLookups();
  const queryClient = useQueryClient();
  const [linkedLocation, setLinkedLocation] = useState<MapPopupLocation | null>(null);
  const [contextMenuTarget, setContextMenuTarget] = useState<MapContextMenuTarget | null>(null);
  const closeContextMenu = useCallback(() => setContextMenuTarget(null), []);
  const hasOpenedLinkedLocation = useRef(false);

  const { show: showPopup, followPoints, cleanup: cleanupPopup } = popupActions;
  const { openDetails: onOpenStationDetails, openOfficialSiteDetails: onOpenOfficialSiteDetails } = stationActions;

  function handleUrlInitialize({
    filters: urlFilters,
    center,
    stationId,
    officialSiteId,
    locationId,
    microwaveLinkId,
    observedSiteId,
    coverage,
    siteCoverage,
  }: UrlInitialization) {
    if (urlFilters) onFiltersFromUrl?.(urlFilters);
    const activeFilters = urlFilters ?? savedFilters;

    if (officialSiteId && map) {
      queryClient
        .query(officialSiteQueryOptions(officialSiteId, OFFICIAL_SITE_INCLUDES))
        .then((site) => {
          if (site.location === undefined) return;
          flyToSharedTarget(map, site.location.longitude, site.location.latitude);
          onOpenOfficialSiteDetails(site);
        })
        .catch((error) => {
          console.error("Failed to fetch shared station:", error);
          showApiError(error);
        });
    } else if (stationId && map) {
      const stationPromise =
        activeFilters.source === "official"
          ? resolveLegacyOfficialSite(stationId, center).then((site) => {
              if (site.location === undefined) return;
              flyToSharedTarget(map, site.location.longitude, site.location.latitude);
              onOpenOfficialSiteDetails(site);
            })
          : queryClient.query(stationRecordQueryOptions(Number(stationId))).then((station) => {
              if (station.location === null) return;
              flyToSharedTarget(map, station.location.longitude, station.location.latitude);
              if (coverage?.stationId === station.id) requestMeasuredCoverage(coverage);
              onOpenStationDetails(station.id, "internal");
            });
      stationPromise.catch((error) => {
        if (error instanceof LegacyOfficialSiteLinkError) {
          toast.error(t(error.reason === "ambiguous" ? "page.ambiguousStationLink" : "page.stationNotFoundTitle"));
          return;
        }
        console.error("Failed to fetch shared station:", error);
        showApiError(error);
      });
    } else if (microwaveLinkId) onMicrowaveLinkIdFromUrl?.(microwaveLinkId);
    else if (observedSiteId) {
      if (siteCoverage?.observedSiteId === observedSiteId) requestMeasuredCoverage(siteCoverage);
      onObservedSiteIdFromUrl?.(observedSiteId);
    } else if (locationId) setLinkedLocation({ locationId, source: activeFilters.source });
  }

  useUrlSync({
    map,
    isLoaded,
    filters: savedFilters,
    enabled: urlSyncEnabled,
    onInitialize: handleUrlInitialize,
  });

  const pointsById = useMemo(() => new Map<number, MapPoint>(points.map((point) => [point.id, point])), [points]);

  useEffect(() => {
    followPoints(pointsById);
  }, [followPoints, pointsById]);

  const geoJSON = useMemo(() => {
    if (!filters.showStations && !filters.showHeatmap) return EMPTY_GEOJSON;
    return mapPointsToGeoJSON(points);
  }, [points, filters.showStations, filters.showHeatmap]);

  useEffect(() => {
    if (!map || !isLoaded) return;

    const apply = () => {
      const visibility = filters.showStations ? "visible" : "none";
      if (map.getLayer(POINT_LAYER_ID)) map.setLayoutProperty(POINT_LAYER_ID, "visibility", visibility);
      if (map.getLayer(POINT_SYMBOL_LAYER_ID)) map.setLayoutProperty(POINT_SYMBOL_LAYER_ID, "visibility", visibility);
    };

    apply();
    map.on("styledata", apply);
    return () => {
      map.off("styledata", apply);
    };
  }, [map, isLoaded, filters.showStations]);

  useEffect(() => {
    if (linkedLocation === null || hasOpenedLinkedLocation.current) return;

    if (linkedLocation.source === "official") {
      if (filters.source !== "official") return;

      const point = findPoint(pointsById, linkedLocation.locationId, "official");
      if (point === undefined) return;

      hasOpenedLinkedLocation.current = true;
      showPopup([point.longitude, point.latitude], point, null, listOfficialSites(point), "official");
      return;
    }

    if (!map || lookups === undefined) return;

    hasOpenedLinkedLocation.current = true;
    queryClient
      .query(locationRecordQueryOptions(linkedLocation.locationId))
      .then(async (record) => {
        const place = toMapPlace(record, lookups);
        flyToSharedTarget(map, place.longitude, place.latitude);
        await waitForMoveEnd(map);
        showPopup([place.longitude, place.latitude], place, null, null, "internal");
      })
      .catch((error) => {
        console.error("Failed to fetch shared location:", error);
        showApiError(error);
      });
  }, [linkedLocation, filters.source, pointsById, map, lookups, queryClient, showPopup]);

  function handleFeatureMouseDown(locationId: number) {
    if (isPickingReceiver || findPoint(pointsById, locationId, "internal") === undefined) return;
    void queryClient.query(locationRecordQueryOptions(locationId)).catch(() => undefined);
  }

  function handleFeatureClick({ coordinates, locationId, city, address, source }: FeatureClickData) {
    if (isPickingReceiver) return;

    const [longitude, latitude] = coordinates;
    const point = findPoint(pointsById, locationId, source);
    const place: MapPlace = point ?? { id: locationId, city: city ?? null, address: address ?? null, regionName: null, latitude, longitude };

    if (source === "official") {
      showPopup(coordinates, place, null, point === undefined ? [] : listOfficialSites(point), source);
      return;
    }

    showPopup(coordinates, place, point === undefined || point.isUnlisted ? null : point.stations, null, source);
  }

  function handleFeatureContextMenu({ coordinates, locationId, source }: FeatureClickData) {
    const [longitude, latitude] = coordinates;
    setContextMenuTarget({ latitude, longitude, location: findPoint(pointsById, locationId, source) });
  }

  function renderHoverTooltip({ locationId, source }: FeatureClickData) {
    if (isPickingReceiver) return null;
    if (activePopupLocations?.some((location) => location.locationId === locationId && location.source === source)) return null;

    const point = findPoint(pointsById, locationId, source);
    if (point === undefined || point.stations.length === 0) return null;

    return <StationHoverTooltipContent point={point} />;
  }

  useMapLayer({
    map,
    isLoaded,
    geoJSON,
    onFeatureClick: handleFeatureClick,
    onFeatureContextMenu: onActiveMarkerChange ? handleFeatureContextMenu : undefined,
    onFeatureMouseDown: handleFeatureMouseDown,
    renderHoverTooltip: preferences.showMapHoverTooltip ? renderHoverTooltip : undefined,
    pointStyle: preferences.mapPointStyle,
    blockedByLayers: filters.showPlannedMeasurements ? PLANNED_PEM_BLOCKED_LAYERS : EMPTY_BLOCKED_LAYERS,
  });

  useHeatmapLayer({ map, isLoaded, enabled: filters.showHeatmap, showStations: filters.showStations });

  useAzimuthLayer({
    map,
    isLoaded,
    points,
    enabled: wantAzimuths,
    minZoom: preferences.azimuthsMinZoom,
    lineLength: preferences.azimuthLineLength,
    spread: preferences.azimuthSpread,
  });

  useEffect(() => cleanupPopup, [cleanupPopup]);

  const onActiveMarkerChangeRef = useRef(onActiveMarkerChange);
  useEffect(() => {
    onActiveMarkerChangeRef.current = onActiveMarkerChange;
  }, [onActiveMarkerChange]);

  useMapKeybinds(({ key }) => {
    if (key === "escape") onActiveMarkerChangeRef.current?.(null);
    return false;
  });

  useEffect(() => {
    if (!map || onActiveMarkerChange === undefined) return;

    const handleContextMenu = (e: MapMouseEvent) => {
      const features = map.queryRenderedFeatures(e.point, { layers: [POINT_LAYER_ID, POINT_SYMBOL_LAYER_ID] });
      if (features.length === 0) setContextMenuTarget({ latitude: e.lngLat.lat, longitude: e.lngLat.lng });
    };

    map.on("contextmenu", handleContextMenu);
    return () => {
      map.off("contextmenu", handleContextMenu);
    };
  }, [map, onActiveMarkerChange]);

  if (onActiveMarkerChange === undefined) return null;

  return (
    <MapContextMenu
      target={contextMenuTarget}
      onClose={closeContextMenu}
      onMeasure={onActiveMarkerChange}
      onStartTerrainProfile={onStartTerrainProfile}
    />
  );
}
