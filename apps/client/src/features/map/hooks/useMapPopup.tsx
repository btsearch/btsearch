import type { OfficialSite } from "@openbts/shared/contract";
import { useQuery } from "@tanstack/react-query";
import { type MapMouseEvent, type Map as MaplibreMap, Popup } from "maplibre-gl";
import { type ReactPortal, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { PopupContent, type PopupStationEntry } from "../components/popupContent";
import { ESTIMATED_SITES_LAYER_ID, PLANNED_PEM_LAYER_ID, STATION_LAYER_IDS } from "../constants";
import type { MapFilters } from "../data/mapFilters";
import { type MapLookups, useMapLookups } from "../data/mapLookups";
import { type MapPlace, type MapPoint, type MapPointStation, type MapPopupStation, toMapPlace, toMapPopupStations } from "../data/mapPoints";
import { listLocationMeasurements } from "../data/plannedMeasurements";
import { hasFeatureUnder } from "../layerHits";
import type { MapPlannedMeasurement } from "@/features/si2pem/api";
import { locationRecordQueryOptions, seedStationRecord } from "@/features/station-details/station/api";
import { toV1StationStatus } from "@/features/station-details/station/utils/stations";
import { queryClient } from "@/lib/queryClient";
import type { StationSource } from "@/types/station";

const NO_PLANNED_MEASUREMENTS: readonly MapPlannedMeasurement[] = [];

function isOnSnappedFrame(map: MaplibreMap, event: MapMouseEvent): boolean {
  if (map.getLayer(PLANNED_PEM_LAYER_ID) === undefined || hasFeatureUnder(map, event, [ESTIMATED_SITES_LAYER_ID])) return false;
  const topFrame = map.queryRenderedFeatures(event.point, { layers: [PLANNED_PEM_LAYER_ID] }).at(0);
  return typeof topFrame?.properties.locationId === "number";
}

type UseMapPopupArgs = {
  map: MaplibreMap | null;
  showAddToList?: boolean;
  allowMultipleMapPopups: boolean;
  closeMapPopupsOnMapClick: boolean;
  statusFilter: MapFilters["status"];
  plannedMeasurements?: readonly MapPlannedMeasurement[];
  filterStations?: (stations: MapPopupStation[]) => MapPopupStation[];
  onOpenStationDetails: (id: number, source: StationSource, locationId?: number) => boolean | void;
  onOpenOfficialSiteDetails: (site: OfficialSite) => boolean | void;
  onClose?: (location: MapPopupLocation) => void;
};

export type MapPopupLocation = { locationId: number; source: StationSource };

export type ShowMapPopup = (
  coordinates: [number, number],
  location: MapPlace,
  stations: readonly MapPointStation[] | null,
  officialSites: readonly OfficialSite[] | null,
  source: StationSource,
) => void;

export type FollowMapPoints = (pointsById: ReadonlyMap<number, MapPoint>) => void;

type PopupEntry = {
  popup: Popup;
  container: HTMLElement;
  focusOrigin: HTMLElement | null;
  location: MapPlace;
  stations: readonly MapPointStation[] | null;
  officialSites: readonly OfficialSite[] | null;
  source: StationSource;
};

type PopupView = Pick<PopupEntry, "location" | "stations" | "officialSites" | "source"> & {
  entry: PopupEntry;
};

function toPopupView(entry: PopupEntry): PopupView {
  return { entry, location: entry.location, stations: entry.stations, officialSites: entry.officialSites, source: entry.source };
}

function getMapPopupKey({ locationId, source }: MapPopupLocation): string {
  return `${source}:${locationId}`;
}

function rememberFocusOrigin(entry: PopupEntry, event: FocusEvent): void {
  const previous = event.relatedTarget;
  if (entry.focusOrigin?.isConnected || !(previous instanceof HTMLElement) || entry.container.contains(previous)) return;
  if (event.target instanceof Element && event.target.matches(":focus-visible")) entry.focusOrigin = previous;
}

function hasKeyboardFocusInside(container: HTMLElement): boolean {
  const focused = document.activeElement;
  return focused !== null && container.contains(focused) && focused.matches(":focus-visible");
}

function closePopupFromInside(entry: PopupEntry, isKeyboardClose: boolean): void {
  entry.popup.remove();
  if (isKeyboardClose && entry.focusOrigin?.isConnected) entry.focusOrigin.focus();
}

function hasSameStationIds(left: readonly MapPointStation[], right: readonly MapPointStation[]): boolean {
  if (left.length !== right.length) return false;

  const leftIds = new Set(left.map((station) => station.id));
  return right.every((station) => leftIds.has(station.id));
}

function listEntriesAwaitingCells(stations: readonly MapPointStation[] | null): PopupStationEntry[] | null {
  if (stations === null) return null;
  return stations.map((station) => ({ ...station, cells: null }));
}

function listShownStations(
  locationStations: MapPopupStation[],
  markerStations: readonly MapPointStation[] | null,
  statusFilter: MapFilters["status"],
): MapPopupStation[] {
  if (markerStations !== null) {
    const markerStationIds = new Set(markerStations.map((station) => station.id));
    return locationStations.filter((station) => markerStationIds.has(station.id));
  }

  return locationStations.filter((station) => station.status !== null && statusFilter.includes(toV1StationStatus(station.status)));
}

type PopupLocationContentProps = {
  location: MapPlace;
  markerStations: readonly MapPointStation[] | null;
  officialSites: readonly OfficialSite[] | null;
  source: StationSource;
  statusFilter: MapFilters["status"];
  plannedMeasurements: readonly MapPlannedMeasurement[];
  lookups: MapLookups | undefined;
  hasLookupFailed: boolean;
  isRetryingLookups: boolean;
  filterStations?: (stations: MapPopupStation[]) => MapPopupStation[];
  showAddToList?: boolean;
  onRetryLookups: () => void;
  onClose: () => void;
  onOpenStationDetails: (id: number) => boolean | void;
  onOpenOfficialSiteDetails: (site: OfficialSite) => boolean | void;
};

function PopupLocationContent({
  location,
  markerStations,
  officialSites,
  source,
  statusFilter,
  plannedMeasurements,
  lookups,
  hasLookupFailed,
  isRetryingLookups,
  filterStations,
  showAddToList,
  onRetryLookups,
  onClose,
  onOpenStationDetails,
  onOpenOfficialSiteDetails,
}: PopupLocationContentProps) {
  const { data, isError, isFetching, refetch } = useQuery({
    ...locationRecordQueryOptions(location.id),
    enabled: source !== "official",
  });

  const record = source === "official" ? undefined : data;
  const hasRecordFailed = source !== "official" && isError && record === undefined;
  const areLookupsUnavailable = source !== "official" && lookups === undefined && hasLookupFailed;
  const locationStations = record === undefined || lookups === undefined ? null : toMapPopupStations(record, lookups);
  const shownStations = locationStations === null ? null : listShownStations(locationStations, markerStations, statusFilter);
  const measuredStations = source === "official" ? null : (locationStations ?? markerStations);
  const loadedStations = shownStations === null ? null : (filterStations?.(shownStations) ?? shownStations);

  function retryFailedRequests() {
    if (hasRecordFailed) void refetch();
    if (areLookupsUnavailable) onRetryLookups();
  }

  return (
    <PopupContent
      location={record === undefined || lookups === undefined ? location : toMapPlace(record, lookups)}
      stations={loadedStations ?? listEntriesAwaitingCells(markerStations)}
      locationStations={locationStations}
      officialSites={officialSites}
      plannedMeasurements={
        measuredStations === null || lookups === undefined ? [] : listLocationMeasurements(plannedMeasurements, location, measuredStations, lookups)
      }
      lookups={lookups}
      source={source}
      showAddToList={showAddToList}
      loadFailed={hasRecordFailed || areLookupsUnavailable}
      isRetrying={(hasRecordFailed && isFetching) || (areLookupsUnavailable && isRetryingLookups)}
      onRetry={retryFailedRequests}
      onClose={onClose}
      onOpenStationDetails={onOpenStationDetails}
      onOpenOfficialSiteDetails={onOpenOfficialSiteDetails}
    />
  );
}

type UseMapPopupReturn = {
  showPopup: ShowMapPopup;
  followPoints: FollowMapPoints;
  openLocations: MapPopupLocation[];
  popupContents: ReactPortal[];
  closePopups: (shouldClose: (location: MapPopupLocation) => boolean) => void;
  cleanup: () => void;
};

export function useMapPopup({
  map,
  showAddToList,
  allowMultipleMapPopups,
  closeMapPopupsOnMapClick,
  statusFilter,
  plannedMeasurements = NO_PLANNED_MEASUREMENTS,
  filterStations,
  onOpenStationDetails,
  onOpenOfficialSiteDetails,
  onClose,
}: UseMapPopupArgs): UseMapPopupReturn {
  const popupEntriesRef = useRef(new Map<string, PopupEntry>());
  const [popupViews, setPopupViews] = useState<PopupView[]>([]);
  const { lookups, isError: hasLookupFailed, isRetrying: isRetryingLookups, retry: retryLookups } = useMapLookups();
  const publishPopupViews = useCallback(() => {
    setPopupViews([...popupEntriesRef.current.values()].map(toPopupView));
  }, []);

  const showPopup: ShowMapPopup = useCallback(
    (coordinates, location, stations, officialSites, source) => {
      if (!map) return;

      const popupLocation = { locationId: location.id, source };
      const popupKey = getMapPopupKey(popupLocation);
      if (!allowMultipleMapPopups) {
        for (const [key, entry] of popupEntriesRef.current) {
          if (key === popupKey) continue;
          entry.popup.remove();
        }
      }

      const existingEntry = popupEntriesRef.current.get(popupKey);
      if (existingEntry) {
        Object.assign(existingEntry, { location, stations, officialSites, source });
        existingEntry.popup.setLngLat(coordinates);
        publishPopupViews();
        return;
      }

      const container = document.createElement("div");
      container.className = "station-popup-container outline-none";
      container.tabIndex = -1;

      const popup = new Popup({
        className: "station-map-popup",
        closeButton: false,
        closeOnClick: false,
        maxWidth: "none",
        offset: 12,
      })
        .setLngLat(coordinates)
        .setDOMContent(container);
      const entry: PopupEntry = { popup, container, focusOrigin: null, location, stations, officialSites, source };
      container.addEventListener("focusin", (event) => rememberFocusOrigin(entry, event));
      container.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        closePopupFromInside(entry, true);
      });

      popupEntriesRef.current.set(popupKey, entry);
      publishPopupViews();

      void popup.once("close", () => {
        if (popupEntriesRef.current.get(popupKey) !== entry) return;
        popupEntriesRef.current.delete(popupKey);
        publishPopupViews();
        onClose?.(popupLocation);
      });

      popup.addTo(map);
    },
    [map, allowMultipleMapPopups, publishPopupViews, onClose],
  );

  const followPoints: FollowMapPoints = useCallback(
    (pointsById) => {
      let hasChanged = false;
      for (const entry of popupEntriesRef.current.values()) {
        if (entry.source !== "internal" || entry.stations === null) continue;

        const point = pointsById.get(entry.location.id);
        if (point === undefined || point.source !== "internal" || point.isUnlisted || point.stations.length === 0) continue;
        if (hasSameStationIds(entry.stations, point.stations)) continue;

        entry.stations = point.stations;
        hasChanged = true;
      }
      if (hasChanged) publishPopupViews();
    },
    [publishPopupViews],
  );

  const closePopups = useCallback((shouldClose: (location: MapPopupLocation) => boolean) => {
    for (const entry of popupEntriesRef.current.values()) {
      if (shouldClose({ locationId: entry.location.id, source: entry.source })) entry.popup.remove();
    }
  }, []);

  useEffect(() => {
    if (!map || !closeMapPopupsOnMapClick) return;

    const handleMapClick = (event: MapMouseEvent) => {
      if (popupEntriesRef.current.size === 0) return;
      const target = event.originalEvent.target;
      if (target instanceof Node) {
        for (const entry of popupEntriesRef.current.values()) {
          if (entry.container.contains(target)) return;
        }
      }

      if (hasFeatureUnder(map, event, STATION_LAYER_IDS) || isOnSnappedFrame(map, event)) return;
      closePopups(() => true);
    };

    map.on("click", handleMapClick);
    return () => {
      map.off("click", handleMapClick);
    };
  }, [map, closeMapPopupsOnMapClick, closePopups]);

  const cleanup = useCallback(() => {
    const entries = [...popupEntriesRef.current.values()];
    popupEntriesRef.current.clear();
    setPopupViews([]);
    for (const entry of entries) entry.popup.remove();
  }, []);

  const openLocations = popupViews.map(({ location, source }) => ({ locationId: location.id, source }));
  const popupContents = popupViews.map(({ entry, location, stations, officialSites, source }) =>
    createPortal(
      <PopupLocationContent
        location={location}
        markerStations={stations}
        officialSites={officialSites}
        source={source}
        statusFilter={statusFilter}
        plannedMeasurements={plannedMeasurements}
        lookups={lookups}
        hasLookupFailed={hasLookupFailed}
        isRetryingLookups={isRetryingLookups}
        filterStations={filterStations}
        showAddToList={showAddToList}
        onRetryLookups={retryLookups}
        onClose={() => closePopupFromInside(entry, hasKeyboardFocusInside(entry.container))}
        onOpenStationDetails={(id) => {
          const locationId = source === "internal" ? location.id : undefined;
          if (locationId !== undefined) seedStationRecord(queryClient, locationId, id);
          const didOpen = onOpenStationDetails(id, source, locationId);
          if (didOpen !== false) closePopupFromInside(entry, hasKeyboardFocusInside(entry.container));
        }}
        onOpenOfficialSiteDetails={(site) => {
          const didOpen = onOpenOfficialSiteDetails(site);
          if (didOpen !== false) closePopupFromInside(entry, hasKeyboardFocusInside(entry.container));
        }}
      />,
      entry.container,
      getMapPopupKey({ locationId: location.id, source }),
    ),
  );

  return { showPopup, followPoints, openLocations, popupContents, closePopups, cleanup };
}
