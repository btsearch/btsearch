import type { StationRecord } from "../types";
import { indexSectorInfo } from "../utils/sectors";
import { getStationCountryCode } from "../utils/stations";
import { indexMeasuredCells, toStationCoverageTarget } from "./measuredCells";
import { type MeasuredCellsStatus, useMeasuredCells } from "./useMeasuredCells";
import type { StationCoverageTarget } from "@/features/map/crowd/coverage/coverageStore";
import {
  type MeasuredCoverageBand,
  type MeasuredCoverageCell,
  NO_DIRECTION_LABELS,
  listCoverageBands,
} from "@/features/map/crowd/coverage/coverageView";

export type StationMeasurements = MeasuredCellsStatus & {
  target: StationCoverageTarget | null;
  cellsById: ReadonlyMap<number, MeasuredCoverageCell>;
};

const NO_BANDS: MeasuredCoverageBand[] = [];

export function useStationMeasurements(station: StationRecord): StationMeasurements {
  const isMeasured = station.sightings !== null && station.sightings !== undefined;
  const { records, bandsById, ...status } = useMeasuredCells(
    isMeasured ? { kind: "station", stationId: station.id } : null,
    getStationCountryCode(station),
  );

  const target = toStationCoverageTarget(station, indexSectorInfo(station.sectors));
  const bands =
    target === null || records === undefined || bandsById === undefined
      ? NO_BANDS
      : listCoverageBands(records, target, bandsById, NO_DIRECTION_LABELS);

  return { ...status, target, bands, cellsById: indexMeasuredCells(bands) };
}
