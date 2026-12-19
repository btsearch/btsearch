import { calculateDistance } from "@openbts/shared/geo";

import { type MapLookups, getOperatorLook } from "./mapLookups";
import type { MapPoint, MapPointStation } from "./mapPoints";
import type { MapPlannedMeasurement } from "@/features/si2pem/api";
import { compareStationOperators } from "@/features/station-details/station/utils/stations";

export type PlannedMeasurementEntry = MapPlannedMeasurement & Pick<MapPointStation, "operator" | "brand" | "color">;

export type PlannedMeasurementFrame = {
  key: string;
  latitude: number;
  longitude: number;
  point: MapPoint | null;
  entries: PlannedMeasurementEntry[];
  colors: string[];
};

type Place = Pick<MapPoint, "latitude" | "longitude">;
type FramePlace = Pick<PlannedMeasurementFrame, "latitude" | "longitude" | "point"> & { measurements: MapPlannedMeasurement[] };

const UNKNOWN_OPERATOR_COLOR = "#8E8E93";
const MAX_SNAP_DISTANCE_METERS = 10;

function compareStartDays(left: PlannedMeasurementEntry, right: PlannedMeasurementEntry): number {
  if (left.startsOn === right.startsOn) return 0;
  if (left.startsOn === null) return 1;
  if (right.startsOn === null) return -1;
  return left.startsOn < right.startsOn ? -1 : 1;
}

function toEntry(measurement: MapPlannedMeasurement, lookups: MapLookups): PlannedMeasurementEntry {
  const { operator, brand, color } = getOperatorLook(lookups, measurement.operatorId);
  return { ...measurement, operator, brand, color: operator === null ? UNKNOWN_OPERATOR_COLOR : color };
}

function toSortedEntries(measurements: readonly MapPlannedMeasurement[], lookups: MapLookups): PlannedMeasurementEntry[] {
  return measurements
    .map((measurement) => toEntry(measurement, lookups))
    .sort((left, right) => compareStartDays(left, right) || compareStationOperators(left, right));
}

function listFrameColors(entries: readonly PlannedMeasurementEntry[]): string[] {
  const inOperatorOrder = [...entries].sort(compareStationOperators);
  return [...new Map(inOperatorOrder.map((entry) => [entry.operator?.id, entry.color])).values()];
}

function indexDatabasePointsByStation(points: readonly MapPoint[]): Map<number, MapPoint> {
  const pointsByStationId = new Map<number, MapPoint>();
  for (const point of points) {
    if (point.source !== "internal") continue;
    for (const station of point.stations) pointsByStationId.set(station.id, point);
  }
  return pointsByStationId;
}

function getPlaceKey({ latitude, longitude }: Place): string {
  return `${latitude},${longitude}`;
}

function isWithinSnapDistance(from: Place, to: Place): boolean {
  return calculateDistance(from.latitude, from.longitude, to.latitude, to.longitude) <= MAX_SNAP_DISTANCE_METERS;
}

function groupByPlace(measurements: readonly MapPlannedMeasurement[]): MapPlannedMeasurement[][] {
  const groups = new Map<string, MapPlannedMeasurement[]>();
  for (const measurement of measurements) {
    const key = getPlaceKey(measurement.location);
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [measurement]);
    else group.push(measurement);
  }
  return [...groups.values()];
}

function findSnapPoint(group: readonly MapPlannedMeasurement[], pointsByStationId: ReadonlyMap<number, MapPoint>): MapPoint | null {
  for (const { stationId, location } of group) {
    const point = stationId === null ? undefined : pointsByStationId.get(stationId);
    if (point !== undefined && isWithinSnapDistance(location, point)) return point;
  }
  return null;
}

export function listPlannedMeasurementFrames(
  measurements: readonly MapPlannedMeasurement[],
  stationPoints: readonly MapPoint[],
  lookups: MapLookups,
): PlannedMeasurementFrame[] {
  const pointsByStationId = indexDatabasePointsByStation(stationPoints);
  const places = new Map<string, FramePlace>();

  for (const group of groupByPlace(measurements)) {
    const point = findSnapPoint(group, pointsByStationId);
    const { latitude, longitude } = point ?? group[0].location;
    const key = getPlaceKey({ latitude, longitude });
    const place = places.get(key) ?? { latitude, longitude, point, measurements: [] };
    place.point ??= point;
    place.measurements.push(...group);
    places.set(key, place);
  }

  return [...places].map(([key, { latitude, longitude, point, measurements: placeMeasurements }]) => {
    const entries = toSortedEntries(placeMeasurements, lookups);
    return { key, latitude, longitude, point, entries, colors: listFrameColors(entries) };
  });
}

export function listLocationMeasurements(
  measurements: readonly MapPlannedMeasurement[],
  location: Place,
  stations: readonly Pick<MapPointStation, "id">[],
  lookups: MapLookups,
): PlannedMeasurementEntry[] {
  const stationIds = new Set(stations.map((station) => station.id));
  const isLinked = ({ stationId }: MapPlannedMeasurement) => stationId !== null && stationIds.has(stationId);

  const placesOnLocation = new Set([getPlaceKey(location)]);
  for (const measurement of measurements)
    if (isLinked(measurement) && isWithinSnapDistance(measurement.location, location)) placesOnLocation.add(getPlaceKey(measurement.location));

  return toSortedEntries(
    measurements.filter((measurement) => isLinked(measurement) || placesOnLocation.has(getPlaceKey(measurement.location))),
    lookups,
  );
}
