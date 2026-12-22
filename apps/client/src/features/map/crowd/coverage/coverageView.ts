import type { Band, ObservedCellRecord } from "@openbts/shared/contract";
import { SECTOR_DIRECTION_MAX_SPREAD_DEGREES, clusterMeasuredBearings } from "@openbts/shared/geo";

import { directionColorIndex } from "../style/palette";
import type { MeasuredCoverage, MeasuredCoverageBandId, MeasuredCoverageSector, MeasuredCoverageTarget } from "./coverageStore";
import { describeObservedCellNumber, readObservedCellPci } from "./observedCells";

export type MeasuredCoverageCell = {
  record: ObservedCellRecord;
  label: string;
  sectorLabel: string | null;
  sector: MeasuredCoverageSector | null;
  colorIndex: number | null;
  bearingDegrees: number | null;
  isOutsideDatabase: boolean;
};

export type MeasuredCoverageBand = {
  bandId: MeasuredCoverageBandId;
  band: Band | undefined;
  cells: MeasuredCoverageCell[];
};

export type ObservedDirection = {
  label: string;
  bearing: number;
  cells: ObservedCellRecord[];
};

export type MeasuredCoverageView = {
  bands: MeasuredCoverageBand[];
  band: MeasuredCoverageBand | null;
  chosenCell: MeasuredCoverageCell | null;
};

const DIRECTION_LABEL_PREFIX = "A";
const UNLABELLED_BAND_MHZ = Number.POSITIVE_INFINITY;
export const NO_DIRECTION_LABELS: ReadonlyMap<number, string> = new Map();

function compareByBearing(left: ObservedCellRecord, right: ObservedCellRecord): number {
  const leftBearing = left.geometry?.bearingDegrees ?? Number.POSITIVE_INFINITY;
  const rightBearing = right.geometry?.bearingDegrees ?? Number.POSITIVE_INFINITY;
  return leftBearing - rightBearing || left.id - right.id;
}

export function clusterObservedDirections(records: readonly ObservedCellRecord[]): ObservedDirection[] {
  return clusterMeasuredBearings(records, (record) => record.geometry?.bearingDegrees).map((direction, index) => ({
    label: `${DIRECTION_LABEL_PREFIX}${index + 1}`,
    bearing: direction.bearing,
    cells: direction.members,
  }));
}

export function indexDirectionLabels(directions: readonly ObservedDirection[]): ReadonlyMap<number, string> {
  return new Map(directions.flatMap((direction) => direction.cells.map((cell) => [cell.id, direction.label] as const)));
}

function labelCell(record: ObservedCellRecord, sectorLabel: string | null): string {
  const pci = readObservedCellPci(record);
  const parts = [sectorLabel, pci === null ? null : `PCI ${pci}`].filter((part) => part !== null);
  return parts.length > 0 ? parts.join(", ") : describeObservedCellNumber(record);
}

type CellColor = (record: ObservedCellRecord, sector: MeasuredCoverageSector | null) => number | null;

function colorDirections<T>(directions: readonly { members: T[] }[]): ReadonlyMap<T, number> {
  return new Map(
    directions.flatMap((direction, index) => direction.members.map((member) => [member, directionColorIndex(index, directions.length)] as const)),
  );
}

function readCellColor(records: readonly ObservedCellRecord[], target: MeasuredCoverageTarget): CellColor {
  const azimuths = target.kind === "station" ? target.azimuths : [];
  if (azimuths.length > 0) {
    const colors = colorDirections(clusterMeasuredBearings([...new Set(azimuths)], (azimuth) => azimuth, SECTOR_DIRECTION_MAX_SPREAD_DEGREES));
    return (_record, sector) => (sector === null || sector.azimuth === null ? null : (colors.get(sector.azimuth) ?? null));
  }

  const colors = colorDirections(clusterMeasuredBearings(records, (record) => record.geometry?.bearingDegrees));
  return (record) => colors.get(record) ?? null;
}

function toCoverageCell(
  record: ObservedCellRecord,
  target: MeasuredCoverageTarget,
  directionLabels: ReadonlyMap<number, string>,
  colorOf: CellColor,
): MeasuredCoverageCell {
  const sector = target.kind === "station" && record.matchedCellId !== null ? (target.sectorsByCellId.get(record.matchedCellId) ?? null) : null;
  const sectorLabel = target.kind === "estimatedSite" ? (directionLabels.get(record.id) ?? null) : (sector?.label ?? null);

  return {
    record,
    label: labelCell(record, sectorLabel),
    sectorLabel,
    sector,
    colorIndex: colorOf(record, sector),
    bearingDegrees: record.geometry?.bearingDegrees ?? null,
    isOutsideDatabase: target.kind === "station" && record.matchedCellId === null,
  };
}

function getBandMhz(band: Band | undefined): number {
  return band?.labelMhz ?? UNLABELLED_BAND_MHZ;
}

export function getNoCellsKey(kind: MeasuredCoverageTarget["kind"], isCountryPrivate: boolean): string {
  if (isCountryPrivate) return "crowd.coverage.notPublic";
  return kind === "estimatedSite" ? "crowd.coverage.noEstimatedCells" : "crowd.coverage.noCells";
}

export function listTargetRecords(records: readonly ObservedCellRecord[], target: MeasuredCoverageTarget): readonly ObservedCellRecord[] {
  if (target.kind === "station") return records;
  return records.filter((record) => record.observedSiteId !== null && target.observedSiteIds.includes(record.observedSiteId));
}

export function listCoverageBands(
  records: readonly ObservedCellRecord[],
  target: MeasuredCoverageTarget,
  bandsById: ReadonlyMap<number, Band>,
  directionLabels: ReadonlyMap<number, string>,
): MeasuredCoverageBand[] {
  const colorOf = readCellColor(records, target);
  const recordsByBand = new Map<MeasuredCoverageBandId, ObservedCellRecord[]>();
  for (const record of records) {
    const bandRecords = recordsByBand.get(record.bandId) ?? [];
    bandRecords.push(record);
    recordsByBand.set(record.bandId, bandRecords);
  }

  return [...recordsByBand]
    .map(([bandId, bandRecords]) => ({
      bandId,
      band: bandId === null ? undefined : bandsById.get(bandId),
      cells: bandRecords.sort(compareByBearing).map((record) => toCoverageCell(record, target, directionLabels, colorOf)),
    }))
    .sort((left, right) => getBandMhz(left.band) - getBandMhz(right.band) || (left.bandId ?? 0) - (right.bandId ?? 0));
}

function countBandSamples(band: MeasuredCoverageBand): number {
  return band.cells.reduce((sum, cell) => sum + cell.record.sampleCount, 0);
}

export function findBusiestBand(bands: readonly MeasuredCoverageBand[]): MeasuredCoverageBand | undefined {
  let busiest: MeasuredCoverageBand | undefined;
  for (const band of bands) if (busiest === undefined || countBandSamples(band) > countBandSamples(busiest)) busiest = band;
  return busiest;
}

export function readCoverageView(bands: MeasuredCoverageBand[], coverage: MeasuredCoverage): MeasuredCoverageView {
  const bandOfCell = bands.find((entry) => entry.cells.some((cell) => cell.record.id === coverage.observedCellId));
  const band = bandOfCell ?? bands.find((entry) => entry.bandId === coverage.bandId) ?? findBusiestBand(bands) ?? null;
  const chosenCell = band?.cells.find((cell) => cell.record.id === coverage.observedCellId) ?? null;
  return { bands, band, chosenCell };
}
