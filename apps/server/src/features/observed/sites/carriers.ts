import { cells, lteCells, observedCellValues, observedCells } from "@openbts/drizzle";
import { and, eq, inArray } from "drizzle-orm";

import { chunks } from "../../../lib/collections.js";
import type { DbTx } from "../../../types/global.js";
import { ROWS_PER_QUERY } from "./moves.js";

type Carriers = { pcis: Set<number>; channels: Set<string> };

function ensureCarriers(owners: Map<number, Carriers>, ownerId: number): Carriers {
  const carriers = owners.get(ownerId) ?? { pcis: new Set(), channels: new Set() };
  owners.set(ownerId, carriers);
  return carriers;
}

export async function loadSiteCarriers(tx: DbTx, siteIds: readonly number[]): Promise<Map<number, Carriers>> {
  const carriersBySite = new Map<number, Carriers>();
  if (siteIds.length === 0) return carriersBySite;

  const observed = await tx
    .select({ id: observedCells.id, siteId: observedCells.observedSiteId, rat: observedCells.rat })
    .from(observedCells)
    .where(and(inArray(observedCells.observedSiteId, [...siteIds]), inArray(observedCells.rat, ["LTE", "NR"])));
  const cellById = new Map(observed.map((cell) => [cell.id, cell]));

  const selectValues = (cellIds: number[]) =>
    tx
      .select({ observedCellId: observedCellValues.observedCellId, field: observedCellValues.field, value: observedCellValues.value })
      .from(observedCellValues)
      .where(
        and(
          inArray(observedCellValues.observedCellId, cellIds),
          inArray(observedCellValues.field, ["pci", "channel"]),
          eq(observedCellValues.isCurrent, true),
        ),
      );
  const values = await Promise.all(chunks([...cellById.keys()], ROWS_PER_QUERY).map(selectValues));
  for (const { observedCellId, field, value } of values.flat()) {
    const cell = cellById.get(observedCellId);
    if (cell === undefined || cell.siteId === null) continue;
    const carriers = ensureCarriers(carriersBySite, cell.siteId);
    if (field === "pci") carriers.pcis.add(value);
    else carriers.channels.add(`${cell.rat}:${value}`);
  }
  return carriersBySite;
}

export async function loadStationCarriers(tx: DbTx, stationIds: readonly number[]): Promise<Map<number, Carriers>> {
  const carriersByStation = new Map<number, Carriers>();
  if (stationIds.length === 0) return carriersByStation;

  const rows = await tx
    .select({ stationId: cells.station_id, pci: lteCells.pci, earfcn: lteCells.earfcn })
    .from(lteCells)
    .innerJoin(cells, eq(cells.id, lteCells.cell_id))
    .where(inArray(cells.station_id, [...stationIds]));
  for (const { stationId, pci, earfcn } of rows) {
    const carriers = ensureCarriers(carriersByStation, stationId);
    if (pci !== null) carriers.pcis.add(pci);
    if (earfcn !== null) carriers.channels.add(`LTE:${earfcn}`);
  }
  return carriersByStation;
}

export function addsChannelsUnderSamePcis(site: Carriers | undefined, station: Carriers | undefined): boolean {
  if (site === undefined || station === undefined || site.pcis.size === 0) return false;
  const areChannelsKnown = site.channels.size > 0 && station.channels.size > 0;
  return areChannelsKnown && site.channels.isDisjointFrom(station.channels) && site.pcis.isSubsetOf(station.pcis);
}
