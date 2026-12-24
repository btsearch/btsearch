import type { Band } from "@openbts/shared/contract";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";

import { type ObservedCellsScope, carrierSetsQueryOptions, observedCellsQueryOptions, observedNsaCellsQueryOptions } from "../api/observedQueries";
import type { MeasuredCoverage, MeasuredCoverageTarget } from "./coverageStore";
import {
  type MeasuredCoverageBand,
  type MeasuredCoverageView,
  NO_DIRECTION_LABELS,
  clusterObservedDirections,
  indexDirectionLabels,
  listCoverageBands,
  listTargetRecords,
  readCoverageView,
} from "./coverageView";
import { hasMeasurableNsaCells, listNsaCoverageBands } from "./nsaCoverage";
import { NO_AGGREGATIONS, indexStationAggregations } from "@/features/station-details/station/measurements/carrierAggregation";
import { hasFailedLoad } from "@/lib/queryLoadState";

const NO_BANDS: MeasuredCoverageBand[] = [];

function toCellsScope(target: MeasuredCoverageTarget): ObservedCellsScope {
  return target.kind === "station" ? { kind: "station", stationId: target.stationId } : { kind: "sites", observedSiteIds: target.placeSiteIds };
}

export function useMeasuredCoverageView(coverage: MeasuredCoverage | null, bandsById: ReadonlyMap<number, Band> | undefined) {
  const target = coverage?.target ?? null;
  const stationTarget = target?.kind === "station" ? target : null;
  const query = useQuery(observedCellsQueryOptions(target === null ? null : toCellsScope(target)));
  const nsaQuery = useQuery(
    observedNsaCellsQueryOptions(stationTarget !== null && hasMeasurableNsaCells(stationTarget.cells) ? stationTarget.stationId : null),
  );
  const { data: carrierSets } = useQuery(carrierSetsQueryOptions(stationTarget === null ? null : toCellsScope(stationTarget)));
  const records = query.data;
  const nsaCells = nsaQuery.data;
  const needsNsaCells = coverage?.kind === "nsa" || records?.length === 0;
  const hasFailedNsaCells = needsNsaCells && hasFailedLoad(nsaQuery);
  const isWaitingForNsaCells = needsNsaCells && nsaQuery.isLoading && !hasFailedNsaCells;
  const queryClient = useQueryClient();
  const choices = coverage?.choices;

  useEffect(() => {
    for (const choice of choices ?? []) {
      void queryClient.prefetchQuery(observedCellsQueryOptions(toCellsScope(choice)));
      if (choice.kind === "station" && hasMeasurableNsaCells(choice.cells)) {
        void queryClient.prefetchQuery(observedNsaCellsQueryOptions(choice.stationId));
      }
    }
  }, [queryClient, choices]);

  const bands = useMemo(() => {
    if (target === null || records === undefined || bandsById === undefined) return NO_BANDS;
    const targetRecords = listTargetRecords(records, target);
    const labels = target.kind === "estimatedSite" ? indexDirectionLabels(clusterObservedDirections(targetRecords)) : NO_DIRECTION_LABELS;
    const observedBands = listCoverageBands(targetRecords, target, bandsById, labels);
    if (target.kind !== "station" || nsaCells === undefined) return observedBands;
    return [...observedBands, ...listNsaCoverageBands(nsaCells, target, bandsById)];
  }, [target, records, nsaCells, bandsById]);

  const aggregations = useMemo(() => {
    if (stationTarget === null || records === undefined || carrierSets === undefined || bandsById === undefined) return NO_AGGREGATIONS;
    return indexStationAggregations({ carrierSets, records, bandsById, databaseCells: stationTarget.cells });
  }, [stationTarget, records, carrierSets, bandsById]);

  const view = useMemo(
    (): MeasuredCoverageView | null =>
      coverage === null || records === undefined || bandsById === undefined || isWaitingForNsaCells || hasFailedNsaCells
        ? null
        : readCoverageView(bands, coverage),
    [coverage, records, bandsById, isWaitingForNsaCells, hasFailedNsaCells, bands],
  );

  return {
    view,
    aggregations,
    isLoading: coverage !== null && (query.isPending || bandsById === undefined || isWaitingForNsaCells),
    isError: query.isError || hasFailedNsaCells,
    isRetrying: (query.isError && query.isFetching) || (hasFailedNsaCells && nsaQuery.isFetching),
    retry: () => {
      if (query.isError) void query.refetch();
      if (hasFailedNsaCells) void nsaQuery.refetch();
    },
  };
}
