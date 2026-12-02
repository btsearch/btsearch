import type { Band, ObservedCellRecord } from "@openbts/shared/contract";

import { type MeasuredCellsStatus, useMeasuredCells } from "../station/measurements/useMeasuredCells";
import { type EstimatedDirection, listEstimatedDirections } from "./estimatedDirections";
import type { EstimatedSiteCoverageTarget } from "@/features/map/crowd/coverage/coverageStore";
import {
  type MeasuredCoverageBand,
  type MeasuredCoverageCell,
  indexDirectionLabels,
  listCoverageBands,
  listTargetRecords,
} from "@/features/map/crowd/coverage/coverageView";

export type EstimatedSiteMeasurements = MeasuredCellsStatus & {
  records: readonly ObservedCellRecord[] | undefined;
  bandsById: ReadonlyMap<number, Band> | undefined;
  cellsById: ReadonlyMap<number, MeasuredCoverageCell>;
  directions: EstimatedDirection[];
};

const NO_BANDS: MeasuredCoverageBand[] = [];
const NO_DIRECTIONS: EstimatedDirection[] = [];

export function useEstimatedSiteMeasurements(target: EstimatedSiteCoverageTarget, countryCode: string | null): EstimatedSiteMeasurements {
  const cells = useMeasuredCells({ kind: "sites", observedSiteIds: target.placeSiteIds }, countryCode);

  const records = cells.records === undefined ? undefined : listTargetRecords(cells.records, target);
  const directions = records === undefined ? NO_DIRECTIONS : listEstimatedDirections(records);
  const bands =
    records === undefined || cells.bandsById === undefined
      ? NO_BANDS
      : listCoverageBands(records, target, cells.bandsById, indexDirectionLabels(directions));

  return {
    ...cells,
    records,
    bands,
    cellsById: new Map(bands.flatMap((band) => band.cells).map((cell) => [cell.record.id, cell])),
    directions,
  };
}
