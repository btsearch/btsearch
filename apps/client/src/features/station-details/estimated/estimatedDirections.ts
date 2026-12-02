import type { Band, ObservedCellRecord } from "@openbts/shared/contract";

import { type SectorBand, listSectorBands } from "../station/components/sectors/sectorBands";
import { findObservedCellBand } from "./estimatedCells";
import { clusterObservedDirections } from "@/features/map/crowd/coverage/coverageView";

export type EstimatedDirection = {
  id: number;
  label: string;
  bearing: number;
  spread: number;
  people: number;
  cells: ObservedCellRecord[];
};

const FULL_TURN_DEGREES = 360;

function averageSpread(cells: readonly ObservedCellRecord[]): number {
  const spreads = cells.map((cell) => cell.geometry?.spreadDegrees ?? 0);
  return Math.round(spreads.reduce((sum, spread) => sum + spread, 0) / spreads.length);
}

export function listEstimatedDirections(cells: readonly ObservedCellRecord[]): EstimatedDirection[] {
  return clusterObservedDirections(cells).map((direction, index) => ({
    id: index,
    label: direction.label,
    bearing: Math.round(direction.bearing) % FULL_TURN_DEGREES,
    spread: averageSpread(direction.cells),
    people: Math.max(...direction.cells.map((cell) => cell.personCount)),
    cells: direction.cells,
  }));
}

export function listDirectionBands(cells: readonly ObservedCellRecord[], bandsById: ReadonlyMap<number, Band>, language: string): SectorBand[] {
  return listSectorBands(
    cells.map((cell) => ({ rat: cell.rat, band: findObservedCellBand(cell, bandsById) })),
    language,
  );
}
