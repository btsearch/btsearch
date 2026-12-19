import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useMapLookups } from "../data/mapLookups";
import { listCapableOperators } from "../data/mapRequests";
import { useMapQueryHousekeeping } from "./useMapQueryHousekeeping";
import { MAP_PLANNED_MEASUREMENTS_FAMILY, type MapPlannedMeasurement, mapPlannedMeasurementsQueryOptions } from "@/features/si2pem/api";

const PLANNED_MEASUREMENT_QUERY_FAMILIES = new Set([MAP_PLANNED_MEASUREMENTS_FAMILY]);
const NO_OPERATOR_IDS: readonly number[] = [];
const NO_MEASUREMENTS: readonly MapPlannedMeasurement[] = [];

type UsePlannedMeasurementsArgs = {
  enabled: boolean;
  bbox: string;
  isMoving: boolean;
  operatorIds: readonly number[];
};

export function usePlannedMeasurements({ enabled, bbox, isMoving, operatorIds }: UsePlannedMeasurementsArgs): readonly MapPlannedMeasurement[] {
  const { lookups } = useMapLookups();
  const [lastLoaded, setLastLoaded] = useState(NO_MEASUREMENTS);

  useMapQueryHousekeeping({ bounds: bbox, isMoving, queryFamilies: PLANNED_MEASUREMENT_QUERY_FAMILIES });

  const emfOperators = listCapableOperators("emf", operatorIds, lookups);
  const emfOperatorIds = emfOperators?.map((operator) => operator.id) ?? NO_OPERATOR_IDS;
  const { data: measurements } = useQuery({
    ...mapPlannedMeasurementsQueryOptions(bbox, emfOperatorIds),
    enabled: enabled && emfOperators !== null && !isMoving,
  });

  if (measurements !== undefined && measurements !== lastLoaded) setLastLoaded(measurements);
  return enabled ? lastLoaded : NO_MEASUREMENTS;
}
