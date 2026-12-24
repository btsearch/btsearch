import {
  cellConfirmations,
  cellCopies,
  cellMatches,
  cells,
  lteCells,
  nrCells,
  observationFlags,
  observedCellSummaries,
  observedCells,
  siteLinks,
} from "@openbts/drizzle";
import { DEFAULT_GNBID_LENGTH } from "@openbts/shared/contract";
import type { CellApplyNewCell, CellNetworkMatch } from "@openbts/shared/contract";
import { and, eq, inArray } from "drizzle-orm";

import { unique } from "../../../../lib/collections.js";
import type { DbTx } from "../../../../types/global.js";
import { findGnbidLengths } from "../../../analyzer/match.js";
import { loadOwnerCodes } from "../../../cells/networks.js";
import { loadKnownPlmns } from "../../../cells/networkWrites.js";
import { stationCountries } from "../../../stations/country.js";
import { loadBandPlans } from "../../bandPlans.js";
import { withCodeVariants } from "../../networks.js";
import type { RaisedFlag } from "../kinds.js";
import { observedCellSubject } from "../subjects.js";
import { type FlagSyncCounts, NOTHING_SYNCED, flagsIn, syncFlags } from "../sync.js";
import { knownCode } from "./networks.js";
import {
  type NewCellContext,
  type NewCellSource,
  type NewCellStation,
  buildNewCell,
  loadListedNetworksByObservedCellId,
  loadObservedCellValues,
  loadStationCellTypes,
} from "./newCell.js";

export type SiteCell = {
  id: number;
  plmn: string;
  rat: NewCellSource["rat"];
  cellKey: number;
  observedSiteId: number | null;
  stationId: number | null;
  countryCode: string | null;
  isConfirmed: boolean;
  isCopy: boolean;
  isHandLinked: boolean;
  matchedCellId: number | null;
  networkMatch: CellNetworkMatch | null;
  samples: number | null;
  people: number | null;
  lastSeenOn: string | null;
};
export type MissingCell = SiteCell & { stationId: number; samples: number; people: number; lastSeenOn: string; isConfirmed: true };
export type StoredCell = { id: number; isMeasured: boolean } & (
  | { rat: "lte"; enbid: number; clid: number; pci: number | null; earfcn: number | null }
  | { rat: "nr"; gnbid: number | null; gnbidLength: number; clid: number | null; pci: number | null; arfcn: number | null }
);
type MissingCellStation = NewCellStation & { storedCells: readonly StoredCell[] };
export type MissingCellInput = {
  cells: readonly MissingCell[];
  values: NewCellSource["values"];
  listedNetworks: NewCellSource["listedNetworks"];
  stations: ReadonlyMap<number, MissingCellStation>;
  context: NewCellContext;
};
type ClidFix = { action: "update"; id: number; clid: number };

export function siteStationKey(observedSiteId: number | null, stationId: number): string {
  return `${observedSiteId}:${stationId}`;
}

export function findMissingCells(siteCells: readonly SiteCell[], ownMatchedSites: ReadonlySet<string>, seenSince: string): MissingCell[] {
  return siteCells.flatMap((cell) => {
    const { stationId, samples, people, lastSeenOn } = cell;
    if (stationId === null || samples === null || people === null || lastSeenOn === null || lastSeenOn < seenSince) return [];

    const isLteOrNr = cell.rat === "LTE" || cell.rat === "NR";
    const isUnmatchedPrimary = cell.isConfirmed && !cell.isCopy && cell.matchedCellId === null && cell.networkMatch !== "partner";
    const isOnOwnSite = cell.isHandLinked || ownMatchedSites.has(siteStationKey(cell.observedSiteId, stationId));
    return isLteOrNr && isUnmatchedPrimary && isOnOwnSite ? [{ ...cell, stationId, samples, people, lastSeenOn, isConfirmed: true as const }] : [];
  });
}

function isSameApartFromClid(stored: StoredCell, measured: CellApplyNewCell): boolean {
  if (stored.rat === "lte" && measured.rat === "lte") {
    return stored.enbid === measured.enbid && stored.earfcn === measured.earfcn && stored.pci === measured.pci;
  }
  if (stored.rat === "nr" && measured.rat === "nr") {
    const isSameGnb = stored.gnbid === measured.gnbid && stored.gnbidLength === measured.gnbidLength;
    return isSameGnb && stored.arfcn === measured.arfcn && stored.pci === measured.pci;
  }
  return false;
}

function findClidFixes(measured: CellApplyNewCell, storedCells: readonly StoredCell[]): ClidFix[] {
  if (measured.rat !== "lte" && measured.rat !== "nr") return [];
  const { clid, pci } = measured;
  if (typeof clid !== "number" || typeof pci !== "number") return [];

  return storedCells
    .filter((stored) => !stored.isMeasured && stored.clid !== null && stored.clid !== clid && isSameApartFromClid(stored, measured))
    .map(({ id }) => ({ action: "update", id, clid }));
}

export function raiseMissingCellFlags({ cells: missing, values, listedNetworks, stations, context }: MissingCellInput): RaisedFlag<"cellMissing">[] {
  const valuesByCell = Map.groupBy(values, (value) => value.observedCellId);
  const listedByCell = Map.groupBy(listedNetworks, (row) => row.observedCellId);
  const candidates = missing.flatMap((cell) => {
    const station = stations.get(cell.stationId);
    if (station === undefined || (cell.isHandLinked && knownCode(cell.plmn, context.known) !== station.ownerCode)) return [];
    const source = { ...cell, values: valuesByCell.get(cell.id) ?? [], listedNetworks: listedByCell.get(cell.id) ?? [] };
    const newCell = buildNewCell(source, station, context);
    return newCell === null ? [] : [{ cell, newCell, clidFixes: findClidFixes(newCell, station.storedCells) }];
  });
  const fixesByStoredCell = Map.groupBy(
    candidates.flatMap(({ clidFixes }) => clidFixes),
    (fix) => fix.id,
  );

  return candidates.map(({ cell, newCell, clidFixes }): RaisedFlag<"cellMissing"> => {
    const [fix, ...otherFixes] = clidFixes;
    const clidFix = fix !== undefined && otherFixes.length === 0 && fixesByStoredCell.get(fix.id)?.length === 1 ? fix : null;
    return {
      kind: "cellMissing",
      subjectKey: observedCellSubject(cell),
      refs: { observedCellId: cell.id, observedSiteId: cell.observedSiteId, stationId: cell.stationId, cellId: clidFix?.id },
      evidence: { samples: cell.samples, people: cell.people, lastSeenOn: cell.lastSeenOn },
      suggestion: { cells: [clidFix ?? { action: "create", ...newCell }] },
      measure: { people: cell.people },
    };
  });
}

async function withSitesOfSameStations(tx: DbTx, observedSiteIds: readonly number[]): Promise<number[]> {
  const stationsOfSites = tx
    .select({ id: siteLinks.stationId })
    .from(siteLinks)
    .where(and(inArray(siteLinks.observedSiteId, [...observedSiteIds]), eq(siteLinks.kind, "matched")));
  const linked = await tx
    .select({ observedSiteId: siteLinks.observedSiteId })
    .from(siteLinks)
    .where(and(inArray(siteLinks.stationId, stationsOfSites), eq(siteLinks.kind, "matched")));
  return unique([...observedSiteIds, ...linked.map((link) => link.observedSiteId)]);
}

async function loadSiteCells(tx: DbTx, observedSiteIds: readonly number[]): Promise<SiteCell[]> {
  const rows = await tx
    .select({
      id: observedCells.id,
      plmn: observedCells.plmn,
      rat: observedCells.rat,
      cellKey: observedCells.cellKey,
      observedSiteId: observedCells.observedSiteId,
      stationId: siteLinks.stationId,
      linkedById: siteLinks.linkedById,
      countryCode: stationCountries.countryCode,
      confirmedAt: cellConfirmations.confirmedAt,
      primaryCellId: cellCopies.primaryCellId,
      matchedCellId: cellMatches.cellId,
      networkMatch: cellMatches.networkMatch,
      samples: observedCellSummaries.sampleCount,
      people: observedCellSummaries.personCount,
      lastSeenOn: observedCellSummaries.lastSeenOn,
    })
    .from(observedCells)
    .leftJoin(siteLinks, and(eq(siteLinks.observedSiteId, observedCells.observedSiteId), eq(siteLinks.kind, "matched")))
    .leftJoin(stationCountries.table, eq(stationCountries.stationId, siteLinks.stationId))
    .leftJoin(cellConfirmations, eq(cellConfirmations.observedCellId, observedCells.id))
    .leftJoin(cellCopies, eq(cellCopies.observedCellId, observedCells.id))
    .leftJoin(cellMatches, eq(cellMatches.observedCellId, observedCells.id))
    .leftJoin(observedCellSummaries, eq(observedCellSummaries.observedCellId, observedCells.id))
    .where(and(inArray(observedCells.observedSiteId, [...observedSiteIds]), inArray(observedCells.rat, ["LTE", "NR"])));
  return rows.map(({ confirmedAt, primaryCellId, linkedById, ...row }) => ({
    ...row,
    isConfirmed: confirmedAt !== null,
    isCopy: primaryCellId !== null,
    isHandLinked: linkedById !== null,
  }));
}

async function loadOwnMatchedSites(tx: DbTx, observedSiteIds: readonly number[]): Promise<Set<string>> {
  const rows = await tx
    .selectDistinct({ observedSiteId: observedCells.observedSiteId, matchedStationId: cellMatches.stationId, cellStationId: cells.station_id })
    .from(cellMatches)
    .innerJoin(observedCells, eq(observedCells.id, cellMatches.observedCellId))
    .leftJoin(cells, eq(cells.id, cellMatches.cellId))
    .where(and(inArray(observedCells.observedSiteId, [...observedSiteIds]), inArray(cellMatches.networkMatch, ["own", "extraCode"])));
  return new Set(
    rows.flatMap(({ observedSiteId, matchedStationId, cellStationId }) => {
      const stationId = matchedStationId ?? cellStationId;
      return stationId === null ? [] : [siteStationKey(observedSiteId, stationId)];
    }),
  );
}

async function loadStoredCells(tx: DbTx, stationIds: readonly number[]): Promise<Map<number, StoredCell[]>> {
  const rows = await tx
    .select({
      stationId: cells.station_id,
      id: cells.id,
      matchedCellId: cellMatches.cellId,
      lte: { enbid: lteCells.enbid, clid: lteCells.clid, pci: lteCells.pci, earfcn: lteCells.earfcn },
      nr: { gnbid: nrCells.gnbid, gnbidLength: nrCells.gnbid_length, clid: nrCells.clid, pci: nrCells.pci, arfcn: nrCells.arfcn },
    })
    .from(cells)
    .leftJoin(cellMatches, eq(cellMatches.cellId, cells.id))
    .leftJoin(lteCells, eq(lteCells.cell_id, cells.id))
    .leftJoin(nrCells, and(eq(nrCells.cell_id, cells.id), eq(nrCells.type, "sa")))
    .where(and(inArray(cells.station_id, [...stationIds]), inArray(cells.rat, ["LTE", "NR"])));

  const stored = rows.flatMap(({ stationId, id, matchedCellId, lte, nr }): (StoredCell & { stationId: number })[] => {
    const isMeasured = matchedCellId !== null;
    if (lte !== null) return [{ stationId, id, isMeasured, rat: "lte", ...lte }];
    if (nr !== null) return [{ stationId, id, isMeasured, rat: "nr", ...nr, gnbidLength: nr.gnbidLength ?? DEFAULT_GNBID_LENGTH }];
    return [];
  });
  return Map.groupBy(stored, (cell) => cell.stationId);
}

async function loadMissingCellInput(tx: DbTx, missing: readonly MissingCell[]): Promise<MissingCellInput> {
  const observedCellIds = missing.map((cell) => cell.id);
  const stationIds = unique(missing.map((cell) => cell.stationId));
  const nrCodes = unique(missing.filter((cell) => cell.rat === "NR").map((cell) => cell.plmn));
  const [values, listedNetworks, ownerCodes, cellTypes, storedCells, plans, gnbidLengths] = await Promise.all([
    loadObservedCellValues(tx, observedCellIds),
    loadListedNetworksByObservedCellId(tx, observedCellIds),
    loadOwnerCodes(stationIds),
    loadStationCellTypes(tx, stationIds),
    loadStoredCells(tx, stationIds),
    loadBandPlans(unique(missing.map((cell) => cell.countryCode))),
    nrCodes.length > 0 ? findGnbidLengths(nrCodes) : new Map<string, number>(),
  ]);
  const known = await loadKnownPlmns(tx, withCodeVariants([...missing.map((cell) => cell.plmn), ...listedNetworks.map((row) => row.plmn)]));

  const stations = new Map(
    missing.map(({ stationId, countryCode }): [number, MissingCellStation] => [
      stationId,
      {
        ownerCode: ownerCodes.get(stationId),
        countryCode,
        planBands: countryCode === null ? [] : (plans.get(countryCode) ?? []),
        cellTypes: cellTypes.get(stationId) ?? [],
        storedCells: storedCells.get(stationId) ?? [],
      },
    ]),
  );
  return { cells: missing, values, listedNetworks, stations, context: { known, gnbidLengths } };
}

export async function syncMissingCells(tx: DbTx, observedSiteIds: readonly number[], seenSince: string): Promise<FlagSyncCounts> {
  if (observedSiteIds.length === 0) return NOTHING_SYNCED;

  const siteIds = await withSitesOfSameStations(tx, observedSiteIds);
  const [siteCells, ownMatchedSites] = await Promise.all([loadSiteCells(tx, siteIds), loadOwnMatchedSites(tx, siteIds)]);
  if (siteCells.length === 0) return NOTHING_SYNCED;

  const missing = findMissingCells(siteCells, ownMatchedSites, seenSince);
  const raised = missing.length === 0 ? [] : raiseMissingCellFlags(await loadMissingCellInput(tx, missing));
  const matched = siteCells.filter((cell) => cell.matchedCellId !== null);
  return syncFlags(tx, {
    kinds: ["cellMissing"],
    lookedAt: inArray(observationFlags.subjectKey, siteCells.map(observedCellSubject)),
    raised,
    fixed: flagsIn(matched.map((cell) => ({ kind: "cellMissing", subjectKey: observedCellSubject(cell) }))),
  });
}
