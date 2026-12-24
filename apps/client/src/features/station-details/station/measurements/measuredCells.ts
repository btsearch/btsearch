import { MEASURED_NEAR_STATION_M, NARROW_SPREAD_DEGREES, type ObservedCellRecord, SECTOR_HALF_WIDTH_DEGREES } from "@openbts/shared/contract";
import { calculateDistance } from "@openbts/shared/geo";

import type { LocationRecord, Sector, StationCell, StationRecord } from "../types";
import { type SectorIndex, findCellSector, indexSectorInfo } from "../utils/sectors";
import { getStationCountryCode, getStationNumber, sortLocationStations } from "../utils/stations";
import type { MeasuredCompassDirection } from "@/components/cellular/azimuthCompass";
import type { MeasuredCoverageSector, StationCoverageTarget } from "@/features/map/crowd/coverage/coverageStore";
import type { ObservedCoverageBand, ObservedCoverageCell } from "@/features/map/crowd/coverage/coverageView";

export type MeasuredBearing = {
  bearingDegrees: number;
  spreadDegrees: number;
  people: number;
  differs: boolean;
};

export type StationPoint = {
  latitude: number;
  longitude: number;
};

type BearingShape = Pick<NonNullable<ObservedCellRecord["geometry"]>, "bearingDegrees" | "spreadDegrees" | "origin">;

const FULL_TURN_DEGREES = 360;

export function toStationCoverageTarget(station: StationRecord, sectorsById: SectorIndex): StationCoverageTarget | null {
  if (station.location === null) return null;

  const sectorsByCellId = new Map<number, MeasuredCoverageSector>();
  for (const cell of station.cells) {
    const sector = findCellSector(cell, sectorsById);
    if (sector !== null) sectorsByCellId.set(cell.id, { label: sector.label, azimuth: sector.azimuth });
  }

  return {
    kind: "station",
    stationId: station.id,
    countryCode: getStationCountryCode(station),
    operatorId: station.operatorId,
    title: getStationNumber(station),
    latitude: station.location.latitude,
    longitude: station.location.longitude,
    azimuths: station.sectors.flatMap((sector) => (sector.azimuth === null ? [] : [sector.azimuth])),
    sectorsByCellId,
    cells: station.cells,
  };
}

export function listStationChoices(location: LocationRecord | undefined, target: StationCoverageTarget): StationCoverageTarget[] {
  if (location === undefined || !location.stations.some((listed) => listed.id === target.stationId)) return [target];
  const { stations, ...place } = location;
  return sortLocationStations(stations).flatMap((listed) => {
    if (listed.id === target.stationId) return [target];
    if (listed.sightings === null || listed.sightings === undefined) return [];
    const choice = toStationCoverageTarget({ ...listed, location: place }, indexSectorInfo(listed.sectors));
    return choice === null ? [] : [choice];
  });
}

export function indexMeasuredCells(bands: readonly ObservedCoverageBand[]): Map<number, ObservedCoverageCell> {
  const cellsById = new Map<number, ObservedCoverageCell>();
  for (const cell of bands.flatMap((band) => band.cells)) {
    const cellId = cell.record.matchedCellId;
    if (cellId === null) continue;
    const known = cellsById.get(cellId);
    if (known === undefined || cell.record.sampleCount > known.record.sampleCount) cellsById.set(cellId, cell);
  }
  return cellsById;
}

function listConfirmedValues(record: ObservedCellRecord): (number | null)[] {
  if (record.rat === "gsm") return [record.bsic, record.arfcn];
  if (record.rat === "umts") return [record.lac, record.psc, record.uarfcn];
  if (record.rat === "lte") return [record.tac, record.pci, record.earfcn, record.bandwidthKhz];
  return [record.tac, record.pci, record.arfcn, record.bandwidthKhz];
}

export function waitsForSecondPerson(record: ObservedCellRecord): boolean {
  return !record.hasUnconfirmedValues && record.personCount < 2 && listConfirmedValues(record).every((value) => value === null);
}

function isMeasuredOffStation(origin: BearingShape["origin"], station: StationPoint | null): boolean {
  if (origin === null || station === null) return false;
  return calculateDistance(origin.latitude, origin.longitude, station.latitude, station.longitude) > MEASURED_NEAR_STATION_M;
}

export function doesBearingDiffer(shape: BearingShape, azimuth: number | null, station: StationPoint | null): boolean {
  if (azimuth === null || shape.spreadDegrees >= NARROW_SPREAD_DEGREES || isMeasuredOffStation(shape.origin, station)) return false;
  const difference = Math.abs(shape.bearingDegrees - azimuth) % FULL_TURN_DEGREES;
  return Math.min(difference, FULL_TURN_DEGREES - difference) - shape.spreadDegrees / 2 > SECTOR_HALF_WIDTH_DEGREES;
}

export function listSectorBearings(
  sectors: readonly Sector[],
  cells: readonly StationCell[],
  measuredCells: ReadonlyMap<number, ObservedCoverageCell>,
  station: StationPoint | null,
): Map<number, MeasuredBearing> {
  const azimuths = new Map(sectors.map((sector) => [sector.id, sector.azimuth]));
  const busiest = new Map<number, ObservedCoverageCell>();
  for (const cell of cells) {
    const measured = measuredCells.get(cell.id);
    if (cell.sectorId === null || measured === undefined || measured.record.geometry === null) continue;
    const known = busiest.get(cell.sectorId);
    if (known === undefined || measured.record.sampleCount > known.record.sampleCount) busiest.set(cell.sectorId, measured);
  }

  const bearings = new Map<number, MeasuredBearing>();
  for (const [sectorId, measured] of busiest) {
    const geometry = measured.record.geometry;
    if (geometry === null) continue;
    bearings.set(sectorId, {
      bearingDegrees: Math.round(geometry.bearingDegrees),
      spreadDegrees: Math.round(geometry.spreadDegrees),
      people: measured.record.personCount,
      differs: doesBearingDiffer(geometry, azimuths.get(sectorId) ?? null, station),
    });
  }
  return bearings;
}

export function listMeasuredDirections(bearings: ReadonlyMap<number, MeasuredBearing>): MeasuredCompassDirection[] {
  return [...bearings].map(([sectorId, bearing]) => ({ id: sectorId, bearing: bearing.bearingDegrees, spread: bearing.spreadDegrees }));
}
