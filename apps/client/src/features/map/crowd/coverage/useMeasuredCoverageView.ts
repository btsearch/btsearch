import type { Band } from "@openbts/shared/contract";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";

import { type ObservedCellsScope, observedCellsQueryOptions } from "../api/observedQueries";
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

const NO_BANDS: MeasuredCoverageBand[] = [];

function toCellsScope(target: MeasuredCoverageTarget): ObservedCellsScope {
  return target.kind === "station" ? { kind: "station", stationId: target.stationId } : { kind: "sites", observedSiteIds: target.placeSiteIds };
}

export function useMeasuredCoverageView(coverage: MeasuredCoverage | null, bandsById: ReadonlyMap<number, Band> | undefined) {
  const target = coverage?.target ?? null;
  const query = useQuery(observedCellsQueryOptions(target === null ? null : toCellsScope(target)));
  const records = query.data;
  const queryClient = useQueryClient();
  const choices = coverage?.choices;

  useEffect(() => {
    for (const choice of choices ?? []) void queryClient.prefetchQuery(observedCellsQueryOptions(toCellsScope(choice)));
  }, [queryClient, choices]);

  const bands = useMemo(() => {
    if (target === null || records === undefined || bandsById === undefined) return NO_BANDS;
    const targetRecords = listTargetRecords(records, target);
    const labels = target.kind === "estimatedSite" ? indexDirectionLabels(clusterObservedDirections(targetRecords)) : NO_DIRECTION_LABELS;
    return listCoverageBands(targetRecords, target, bandsById, labels);
  }, [target, records, bandsById]);

  const view = useMemo(
    (): MeasuredCoverageView | null =>
      coverage === null || records === undefined || bandsById === undefined ? null : readCoverageView(bands, coverage),
    [coverage, records, bandsById, bands],
  );

  return {
    view,
    isLoading: coverage !== null && (query.isPending || bandsById === undefined),
    isError: query.isError,
    isRetrying: query.isError && query.isFetching,
    retry: () => void query.refetch(),
  };
}
