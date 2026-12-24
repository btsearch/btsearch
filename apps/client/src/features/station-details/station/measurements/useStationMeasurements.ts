import { useQuery } from "@tanstack/react-query";

import type { StationRecord } from "../types";
import { indexSectorInfo } from "../utils/sectors";
import { getStationCountryCode } from "../utils/stations";
import { NO_AGGREGATIONS, indexStationAggregations } from "./carrierAggregation";
import { indexMeasuredCells, toStationCoverageTarget } from "./measuredCells";
import { type MeasuredCellsStatus, useMeasuredCells } from "./useMeasuredCells";
import { observedNsaCellsQueryOptions } from "@/features/map/crowd/api/observedQueries";
import type { StationCoverageTarget } from "@/features/map/crowd/coverage/coverageStore";
import {
  NO_DIRECTION_LABELS,
  type NsaCoverageBand,
  type ObservedCoverageBand,
  type ObservedCoverageCell,
  listCoverageBands,
} from "@/features/map/crowd/coverage/coverageView";
import { hasMeasurableNsaCells, listNsaCoverageBands } from "@/features/map/crowd/coverage/nsaCoverage";
import { hasFailedLoad } from "@/lib/queryLoadState";

export type StationMeasurements = MeasuredCellsStatus & {
  target: StationCoverageTarget | null;
  cellsById: ReadonlyMap<number, ObservedCoverageCell>;
};

const NO_BANDS: ObservedCoverageBand[] = [];
const NO_NSA_BANDS: NsaCoverageBand[] = [];

export function useStationMeasurements(station: StationRecord): StationMeasurements {
  const isMeasured = station.sightings !== null && station.sightings !== undefined;
  const { records, carrierSets, bandsById, ...status } = useMeasuredCells(
    isMeasured ? { kind: "station", stationId: station.id } : null,
    getStationCountryCode(station),
  );
  const nsaQuery = useQuery(observedNsaCellsQueryOptions(status.state !== "unavailable" && hasMeasurableNsaCells(station.cells) ? station.id : null));
  const nsaCells = nsaQuery.data;

  const target = toStationCoverageTarget(station, indexSectorInfo(station.sectors));
  const observedBands =
    target === null || records === undefined || bandsById === undefined
      ? NO_BANDS
      : listCoverageBands(records, target, bandsById, NO_DIRECTION_LABELS);
  const needsNsaCells = status.state === "ready" && observedBands.length === 0;
  const hasFailedNsaCells = needsNsaCells && hasFailedLoad(nsaQuery);
  const nsaBands =
    target === null || nsaCells === undefined || bandsById === undefined ? NO_NSA_BANDS : listNsaCoverageBands(nsaCells, target, bandsById);
  const aggregations =
    records === undefined || carrierSets === undefined || bandsById === undefined
      ? NO_AGGREGATIONS
      : indexStationAggregations({ carrierSets, records, bandsById, databaseCells: station.cells });

  return {
    ...status,
    ...(needsNsaCells && nsaQuery.isLoading ? { state: "loading" as const } : null),
    ...(hasFailedNsaCells ? { state: "failed" as const, isRetrying: nsaQuery.isFetching, retry: () => void nsaQuery.refetch() } : null),
    target,
    bands: [...observedBands, ...nsaBands],
    aggregations,
    cellsById: indexMeasuredCells(observedBands),
  };
}
