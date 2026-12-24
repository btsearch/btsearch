import { cells } from "@openbts/drizzle";
import type { ObservedNsaCell } from "@openbts/shared/contract";
import { type SQL, inArray } from "drizzle-orm";

import { isUnknownBand } from "../../bands/unknown.js";
import { countPeople } from "../cells/confirmation.js";
import { addSums, loadNsaSquares } from "./squares.js";

export async function findObservedNsaCells(stationIds: readonly number[], shownCells: SQL | undefined): Promise<ObservedNsaCell[]> {
  const { nsaCells, squares } = await loadNsaSquares(inArray(cells.station_id, [...stationIds]), shownCells);
  const squaresByCell = Map.groupBy(squares, (square) => square.cellId);
  return nsaCells.flatMap(({ id, stationId, bandId, bandValue, arfcn, pci }) => {
    const counted = squaresByCell.get(id);
    if (counted === undefined) return [];

    const { sampleCount, contributorBits, firstSeenOn, lastSeenOn } = counted.reduce((total, square) => addSums(total, square));
    return [
      {
        cellId: id,
        stationId,
        bandId: isUnknownBand({ value: bandValue }) ? null : bandId,
        arfcn,
        pci,
        sampleCount,
        personCount: countPeople(contributorBits),
        squareCount: counted.length,
        firstSeenOn,
        lastSeenOn,
      },
    ];
  });
}
