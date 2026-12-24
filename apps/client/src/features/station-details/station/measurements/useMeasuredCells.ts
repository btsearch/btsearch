import type { Band, ObservedCarrierSet, ObservedCellRecord } from "@openbts/shared/contract";
import { useQuery } from "@tanstack/react-query";

import type { CarrierAggregation } from "./carrierAggregation";
import { isObservationCountryPrivate } from "@/features/map/crowd/access/countryPrivacy";
import { useCrowdAccess } from "@/features/map/crowd/access/useCrowdAccess";
import { type ObservedCellsScope, carrierSetsQueryOptions, observedCellsQueryOptions } from "@/features/map/crowd/api/observedQueries";
import type { MeasuredCoverageBand } from "@/features/map/crowd/coverage/coverageView";
import { bandsQueryOptions, countriesQueryOptions } from "@/features/shared/lookups";
import { hasFailedLoad } from "@/lib/queryLoadState";

type MeasurementsState = "unavailable" | "loading" | "failed" | "ready";

export type MeasuredCellsStatus = {
  state: MeasurementsState;
  bands: MeasuredCoverageBand[];
  aggregations: ReadonlyMap<number, CarrierAggregation>;
  isSwitchedOff: boolean;
  isCountryPrivate: boolean;
  isRetrying: boolean;
  retry: () => void;
};

type MeasuredCells = Omit<MeasuredCellsStatus, "bands" | "aggregations"> & {
  records: readonly ObservedCellRecord[] | undefined;
  carrierSets: readonly ObservedCarrierSet[] | undefined;
  bandsById: ReadonlyMap<number, Band> | undefined;
};

function readMeasurementsState(isAvailable: boolean, isFailed: boolean, isReady: boolean): MeasurementsState {
  if (!isAvailable) return "unavailable";
  if (isFailed) return "failed";
  return isReady ? "ready" : "loading";
}

export function useMeasuredCells(scope: ObservedCellsScope | null, countryCode: string | null): MeasuredCells {
  const access = useCrowdAccess();
  const isAvailable = scope !== null && access.isAvailable;
  const cellsQuery = useQuery(observedCellsQueryOptions(isAvailable ? scope : null));
  const { data: carrierSets } = useQuery(carrierSetsQueryOptions(isAvailable ? scope : null));
  const { data: bandList } = useQuery({ ...bandsQueryOptions(), enabled: isAvailable });
  const { data: countries } = useQuery({ ...countriesQueryOptions(), enabled: isAvailable && !access.isAdmin });

  const records = cellsQuery.data;
  const bandsById = bandList === undefined ? undefined : new Map(bandList.map((band) => [band.id, band]));

  return {
    state: readMeasurementsState(isAvailable, hasFailedLoad(cellsQuery), records !== undefined && bandsById !== undefined),
    records,
    carrierSets,
    bandsById,
    isSwitchedOff: access.isSwitchedOff,
    isCountryPrivate: !access.isAdmin && isObservationCountryPrivate(countries, countryCode),
    isRetrying: cellsQuery.isError && cellsQuery.isFetching,
    retry: () => void cellsQuery.refetch(),
  };
}
