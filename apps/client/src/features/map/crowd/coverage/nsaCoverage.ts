import type { Band, ObservedNsaCell } from "@openbts/shared/contract";

import type { StationCoverageTarget } from "./coverageStore";
import { type NsaCoverageBand, type NsaCoverageCell, groupByBand, readSectorColor } from "./coverageView";

export function hasMeasurableNsaCells(cells: StationCoverageTarget["cells"]): boolean {
  return cells.some((cell) => cell.rat === "nr" && cell.mode === "nsa" && cell.arfcn !== null && cell.pci !== null);
}

function compareByAzimuth(left: NsaCoverageCell, right: NsaCoverageCell): number {
  const leftAzimuth = left.bearingDegrees ?? Number.POSITIVE_INFINITY;
  const rightAzimuth = right.bearingDegrees ?? Number.POSITIVE_INFINITY;
  return leftAzimuth - rightAzimuth || left.id - right.id;
}

export function listNsaCoverageBands(
  nsaCells: readonly ObservedNsaCell[],
  target: StationCoverageTarget,
  bandsById: ReadonlyMap<number, Band>,
): NsaCoverageBand[] {
  const colorOfSector = readSectorColor(target.azimuths);
  const toCoverageCell = (record: ObservedNsaCell): NsaCoverageCell => {
    const sector = target.sectorsByCellId.get(record.cellId) ?? null;
    const pciLabel = `PCI ${record.pci}`;
    return {
      kind: "nsa",
      id: record.cellId,
      record,
      label: sector === null ? pciLabel : `${sector.label}, ${pciLabel}`,
      sectorLabel: sector?.label ?? null,
      sector,
      colorIndex: colorOfSector(sector),
      bearingDegrees: sector?.azimuth ?? null,
    };
  };

  return groupByBand(nsaCells, bandsById).map(({ bandId, band, records }) => ({
    kind: "nsa",
    bandId,
    band,
    cells: records.map(toCoverageCell).sort(compareByAzimuth),
  }));
}
