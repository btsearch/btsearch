import { type OperatorRef, conventionsFor, knownGnbidLength, knownNodeSpansSites } from "@openbts/country-packs";
import {
  bands,
  cellPlmns,
  cells,
  countries,
  gsmCells,
  locations,
  lteCells,
  nrCells,
  operatorLinks,
  operators,
  plmns,
  stations,
  umtsCells,
} from "@openbts/drizzle";
import { CID_RANGE, DEFAULT_GNBID_LENGTH, splitNci } from "@openbts/shared/contract";
import type {
  Cell,
  CellDifference,
  CellDifferenceField,
  CellMatch,
  CellMatchAnswer,
  CellMatchInclude,
  CellMatchReason,
  CellMatchResult,
  CellNetworkMatch,
  CountryFeatures,
  NrIdentity,
  ObservedCell,
  Station,
} from "@openbts/shared/contract";
import { calculateDistance } from "@openbts/shared/geo";
import { plmnCandidates } from "@openbts/shared/operatorUtils";
import { type AnyColumn, type SQL, and, asc, eq, inArray, or } from "drizzle-orm";
import type { FastifyRequest } from "fastify";

import db from "../../database/psql.js";
import { type LimitedTask, runLimited } from "../../lib/async/runLimited.js";
import { chunks, unique } from "../../lib/collections.js";
import { logger } from "../../utils/logger.js";
import { cellNetworkCodes, extraCodesByCell, loadCellExtras, loadOwnerCodes } from "../cells/networks.js";
import { allowsCellNetworks } from "../cells/networkWrites.js";
import { loadHiddenCountryCodes } from "../countries/visibility.js";
import { CELLS_PER_ENB, NCI_BITS } from "../observed/cells/identity.js";
import { loadOperatorRefs } from "../operators/ref.js";
import { stationCountryCode, stationPlacementMatches } from "../stations/country.js";
import { disabledCountryFeatures, getStationCountryFeatures } from "../stations/countryFeatures.js";
import { findHostStationIds } from "../stations/physicalStations.js";
import { serializeStations, stationAreaConditions } from "../stations/read.js";
import { type CellRows, DATABASE_RATS, toCell } from "../stations/serialize.js";
import { DEFAULT_STATION_STATUSES, type StationStatus } from "../stations/status.js";
import { type ObservedIdentity, findObservedSites } from "./observedSites.js";
import { type OfficialSiteMatches, type UnmatchedCell, findCandidateSiteIds, findOfficialSites } from "./officialSites.js";

type Network = {
  operatorId: number;
  partnerIds: number[];
  operator: OperatorRef;
  countryCode: string;
  code: string;
  hasGuestCells: boolean;
  isMatchable: boolean;
  hasMeasurementsTool: boolean;
};
type MatchScope = { hiddenCountryCodes: readonly string[]; skipsInactive: boolean; followsAnalyzerSwitch: boolean };
export type SystemCellMatch = { result: CellMatchResult; officialSiteIds: number[] };
type Point = { latitude: number; longitude: number };
type StoredCell = CellRows & {
  operatorId: number | null;
  stationStatus: StationStatus;
  locationId: number | null;
  ranHostStationId: number | null;
  through?: "extraCode" | "missingCode";
};
type NodeStation = { storedCell: StoredCell; areaCodes: Set<number> };
type NodeStations = Map<number, NodeStation>;
type StationPositions = { point: Point | null; stationPoints: ReadonlyMap<number, Point> };
export type NrConventions = { gnbidLength: number; nodeSpansSites: boolean };
type IdentifierPair = [number, number];
type IdentifiersByOperator<T> = Map<number, Map<string, T>>;
type ObservedCellMatch = { result: CellMatchResult; storedCell: StoredCell | null };
type ComparedField = [field: CellDifferenceField, observed: number | null | undefined, stored: number | null];
type StoredCellIndex = {
  gsm: Map<string, StoredCell>;
  umtsByRnc: Map<string, StoredCell>;
  umtsByLac: Map<string, StoredCell>;
  lte: Map<string, StoredCell>;
  lteStations: Map<string, NodeStations>;
  nr: Map<string, StoredCell>;
  nrByNci: Map<string, StoredCell>;
  nrStations: Map<string, NodeStations>;
  nrNonStandalone: Map<string, StoredCell>;
  umtsMissing: Map<string, StoredCell>;
  lteMissing: Map<string, StoredCell>;
  nrMissing: Map<string, StoredCell>;
};
type NonStandaloneLeg = { anchor: Extract<ObservedCell, { rat: "lte" }>; pci: number; arfcn: number };
type AnchoredLeg = { leg: NonStandaloneLeg; anchorMatch: ObservedCellMatch };
type ChannelIdentifiers = [first: number, second: number, pci: number, channel: number];

const PAIRS_PER_QUERY = 200;
const VALUES_PER_QUERY = 1000;
const NETWORK_MATCH_RANKS: Record<CellNetworkMatch, number> = { own: 0, extraCode: 1, partner: 2, missingCode: 3 };
const STORED_CELL_COLUMNS = {
  cell: cells,
  gsm: gsmCells,
  umts: umtsCells,
  lte: lteCells,
  nr: nrCells,
  operatorId: stations.operator_id,
  stationStatus: stations.status,
  locationId: stations.location_id,
  ranHostStationId: stations.ran_host_station_id,
};
export const SHARED_AREA_FIELDS = new Set<string>(["tac", "lac"]);
const SYSTEM_SCOPE: MatchScope = { hiddenCountryCodes: [], skipsInactive: false, followsAnalyzerSwitch: false };
const NEAREST_STATION_MAX_M = 10_000;
const NO_POSITIONS: StationPositions = { point: null, stationPoints: new Map() };
const NO_FEATURES: ReadonlyMap<number, CountryFeatures> = new Map();

function identityKey(operatorId: number, ...values: (number | string)[]): string {
  return `${operatorId}:${values.join(":")}`;
}

function operatorIdOfKey(key: string): number {
  return Number(key.slice(0, key.indexOf(":")));
}

function equivalentEnbids({ operator, countryCode }: Network, enbid: number): number[] {
  return conventionsFor(countryCode).equivalentEnbids(operator, enbid);
}

function canonicalEnbid(network: Network, enbid: number): number {
  return Math.min(...equivalentEnbids(network, enbid));
}

function knownRnc(rnc: number | null | undefined): number | null {
  return rnc === undefined || rnc === null || rnc === 0 ? null : rnc;
}

function operatorGnbidLength({ operator, countryCode }: Network): number {
  return conventionsFor(countryCode).gnbidLength(operator);
}

function nrCellIdentity(network: Network, cell: Extract<ObservedCell, { rat: "nr" }>): NrIdentity | null {
  const gnbidLength = operatorGnbidLength(network);
  if (typeof cell.nci === "number") return splitNci(cell.nci, gnbidLength);
  if (typeof cell.gnbid !== "number" || typeof cell.clid !== "number" || cell.gnbid === 0) return null;
  return { gnbid: cell.gnbid, clid: cell.clid, gnbidLength };
}

function storedNrIdentity({ nr }: StoredCell): NrIdentity | null {
  if (!nr || nr.gnbid === null || nr.gnbid === 0 || nr.clid === null) return null;
  return { gnbid: nr.gnbid, clid: nr.clid, gnbidLength: nr.gnbid_length ?? DEFAULT_GNBID_LENGTH };
}

function addIdentifier<T extends number | readonly number[]>(identifiers: IdentifiersByOperator<T>, operatorId: number, identifier: T): void {
  const byKey = identifiers.get(operatorId) ?? new Map<string, T>();
  byKey.set(String(identifier), identifier);
  identifiers.set(operatorId, byKey);
}

function lookupTasks<T>(identifiers: IdentifiersByOperator<T>, size: number, run: (operatorId: number, chunk: T[]) => Promise<void>): LimitedTask[] {
  const tasks: LimitedTask[] = [];
  for (const [operatorId, byKey] of identifiers) {
    for (const chunk of chunks([...byKey.values()], size)) tasks.push(() => run(operatorId, chunk));
  }
  return tasks;
}

function networkMatchOf(row: StoredCell, operatorId: number): CellNetworkMatch {
  if (row.operatorId === operatorId) return "own";
  return row.through ?? "partner";
}

function isBetter(row: StoredCell, kept: StoredCell, operatorId: number): boolean {
  const rank = NETWORK_MATCH_RANKS[networkMatchOf(row, operatorId)] - NETWORK_MATCH_RANKS[networkMatchOf(kept, operatorId)];
  return rank === 0 ? row.cell.id < kept.cell.id : rank < 0;
}

function keep(found: Map<string, StoredCell>, key: string, row: StoredCell, operatorId: number): void {
  const kept = found.get(key);
  if (!kept || isBetter(row, kept, operatorId)) found.set(key, row);
}

function keepStation(found: Map<string, NodeStations>, key: string, row: StoredCell, operatorId: number, areaCode: number | null): void {
  const byStation = found.get(key) ?? new Map<number, NodeStation>();
  const kept = byStation.get(row.cell.station_id);
  const areaCodes = kept?.areaCodes ?? new Set<number>();
  if (areaCode !== null) areaCodes.add(areaCode);
  const storedCell = kept === undefined || isBetter(row, kept.storedCell, operatorId) ? row : kept.storedCell;
  byStation.set(row.cell.station_id, { storedCell, areaCodes });
  found.set(key, byStation);
}

function inPairs(first: AnyColumn, second: AnyColumn, pairs: readonly IdentifierPair[]): SQL | undefined {
  return or(...pairs.map(([a, b]) => and(eq(first, a), eq(second, b))));
}

function inChannelIdentifiers(
  columns: readonly [AnyColumn, AnyColumn, AnyColumn, AnyColumn],
  values: readonly ChannelIdentifiers[],
): SQL | undefined {
  return or(...values.map((value) => and(...columns.map((column, position) => eq(column, value[position])))));
}

function scopeConditions(scope: MatchScope): SQL[] {
  const statusConditions = scope.skipsInactive ? [inArray(stations.status, DEFAULT_STATION_STATUSES)] : [];
  return [...statusConditions, ...stationAreaConditions({}, scope.hiddenCountryCodes)];
}

function selectStoredCells() {
  return db
    .select(STORED_CELL_COLUMNS)
    .from(cells)
    .innerJoin(stations, eq(stations.id, cells.station_id))
    .leftJoin(gsmCells, eq(gsmCells.cell_id, cells.id))
    .leftJoin(umtsCells, eq(umtsCells.cell_id, cells.id))
    .leftJoin(lteCells, eq(lteCells.cell_id, cells.id))
    .leftJoin(nrCells, eq(nrCells.cell_id, cells.id));
}

async function loadOperatorCells(identifiers: SQL | undefined, operatorIds: readonly number[], scope: MatchScope): Promise<StoredCell[]> {
  return selectStoredCells().where(and(identifiers, inArray(stations.operator_id, [...operatorIds]), ...scopeConditions(scope)));
}

async function loadGuestCells(identifiers: SQL | undefined, codes: readonly string[], scope: MatchScope): Promise<StoredCell[]> {
  if (codes.length === 0) return [];

  const rows = await db
    .select(STORED_CELL_COLUMNS)
    .from(cellPlmns)
    .innerJoin(plmns, eq(plmns.id, cellPlmns.plmnId))
    .innerJoin(cells, eq(cells.id, cellPlmns.cellId))
    .innerJoin(stations, eq(stations.id, cells.station_id))
    .leftJoin(gsmCells, eq(gsmCells.cell_id, cells.id))
    .leftJoin(umtsCells, eq(umtsCells.cell_id, cells.id))
    .leftJoin(lteCells, eq(lteCells.cell_id, cells.id))
    .leftJoin(nrCells, eq(nrCells.cell_id, cells.id))
    .where(and(identifiers, inArray(plmns.code, [...codes]), ...scopeConditions(scope)));
  return rows.map((row): StoredCell => ({ ...row, through: "extraCode" }));
}

async function loadCountryCells(identifiers: SQL | undefined, countryCode: string, scope: MatchScope): Promise<StoredCell[]> {
  const rows = await selectStoredCells().where(
    and(identifiers, stationPlacementMatches(eq(stationCountryCode, countryCode)), ...scopeConditions(scope)),
  );
  return rows.map((row): StoredCell => ({ ...row, through: "missingCode" }));
}

async function loadPartners(operatorIds: readonly number[]): Promise<Map<number, number[]>> {
  if (operatorIds.length === 0) return new Map();

  const ventures = db
    .select({ id: operatorLinks.relatedOperatorId })
    .from(operatorLinks)
    .where(and(inArray(operatorLinks.operatorId, [...operatorIds]), eq(operatorLinks.kind, "jv_member")));
  const members = await db
    .select({ operatorId: operatorLinks.operatorId, ventureId: operatorLinks.relatedOperatorId })
    .from(operatorLinks)
    .where(and(inArray(operatorLinks.relatedOperatorId, ventures), eq(operatorLinks.kind, "jv_member")));

  const partners = new Map<number, number[]>();
  for (const operatorId of operatorIds) {
    const ventureIds = new Set(members.filter((member) => member.operatorId === operatorId).map((member) => member.ventureId));
    const others = members.filter((member) => member.operatorId !== operatorId && ventureIds.has(member.ventureId));
    partners.set(operatorId, unique(others.map((member) => member.operatorId)));
  }
  return partners;
}

async function loadBroadcastCodes(codes: readonly string[]): Promise<Set<string>> {
  if (codes.length === 0) return new Set();

  const rows = await db
    .selectDistinct({ code: plmns.code })
    .from(cellPlmns)
    .innerJoin(plmns, eq(plmns.id, cellPlmns.plmnId))
    .where(inArray(plmns.code, [...codes]));
  return new Set(rows.map((row) => row.code));
}

async function resolveNetworks(plmnCodes: readonly string[], scope: MatchScope): Promise<Map<string, Network>> {
  const rows = await db
    .select({ code: plmns.code, operatorId: plmns.operatorId, countryCode: operators.countryCode, countryTools: countries.tools })
    .from(plmns)
    .innerJoin(operators, eq(operators.id, plmns.operatorId))
    .innerJoin(countries, eq(countries.code, operators.countryCode))
    .where(inArray(plmns.code, unique(plmnCodes.flatMap(plmnCandidates))));
  const visible = new Map(rows.filter((row) => !scope.hiddenCountryCodes.includes(row.countryCode)).map((row) => [row.code, row]));
  const operatorIds = unique([...visible.values()].map((row) => row.operatorId));
  const [partners, operatorRefs, broadcastCodes] = await Promise.all([
    loadPartners(operatorIds),
    loadOperatorRefs(operatorIds),
    loadBroadcastCodes([...visible.keys()]),
  ]);

  const networks = new Map<string, Network>();
  for (const plmn of plmnCodes) {
    const row = plmnCandidates(plmn).flatMap((code) => visible.get(code) ?? [])[0];
    const operator = row ? operatorRefs.get(row.operatorId) : undefined;
    if (!row || !operator) continue;

    networks.set(plmn, {
      operatorId: row.operatorId,
      partnerIds: partners.get(row.operatorId) ?? [],
      operator,
      countryCode: row.countryCode,
      code: row.code,
      hasGuestCells: broadcastCodes.has(row.code),
      isMatchable: !scope.followsAnalyzerSwitch || row.countryTools.includes("analyzer"),
      hasMeasurementsTool: row.countryTools.includes("measurements"),
    });
  }
  return networks;
}

async function findStoredCells(
  observed: readonly ObservedCell[],
  networks: ReadonlyMap<string, Network>,
  scope: MatchScope,
): Promise<StoredCellIndex> {
  const found: StoredCellIndex = {
    gsm: new Map(),
    umtsByRnc: new Map(),
    umtsByLac: new Map(),
    lte: new Map(),
    lteStations: new Map(),
    nr: new Map(),
    nrByNci: new Map(),
    nrStations: new Map(),
    nrNonStandalone: new Map(),
    umtsMissing: new Map(),
    lteMissing: new Map(),
    nrMissing: new Map(),
  };
  const networksById = new Map([...networks.values()].map((network) => [network.operatorId, network]));
  const sharedBy = (operatorId: number) => [operatorId, ...(networksById.get(operatorId)?.partnerIds ?? [])];
  const codesOf = (operatorId: number) =>
    unique([...networks.values()].filter((network) => network.operatorId === operatorId && network.hasGuestCells).map((network) => network.code));
  const loadCandidates = async (identifiers: SQL | undefined, operatorId: number, operatorIds: readonly number[]) => {
    const [owned, guests] = await Promise.all([
      loadOperatorCells(identifiers, operatorIds, scope),
      loadGuestCells(identifiers, codesOf(operatorId), scope),
    ]);
    return [...owned, ...guests];
  };

  const gsmPairs: IdentifiersByOperator<IdentifierPair> = new Map();
  const umtsRncPairs: IdentifiersByOperator<IdentifierPair> = new Map();
  const ltePairs: IdentifiersByOperator<IdentifierPair> = new Map();
  const gnbids: IdentifiersByOperator<number> = new Map();
  const ncis: IdentifiersByOperator<number> = new Map();
  for (const cell of observed) {
    const network = networks.get(cell.plmn);
    if (network === undefined) continue;
    const own = network.operatorId;

    switch (cell.rat) {
      case "gsm":
        addIdentifier(gsmPairs, own, [cell.lac, cell.cid]);
        break;
      case "umts": {
        const rnc = knownRnc(cell.rnc);
        if (rnc !== null) addIdentifier(umtsRncPairs, own, [rnc, cell.cid]);
        break;
      }
      case "lte":
        if (cell.enbid > 0) addIdentifier(ltePairs, own, [cell.enbid, cell.clid]);
        break;
      case "nr": {
        const identity = nrCellIdentity(network, cell);
        if (identity) addIdentifier(gnbids, own, identity.gnbid);
        if (typeof cell.nci === "number") addIdentifier(ncis, own, cell.nci);
        break;
      }
    }
  }

  await runLimited([
    ...lookupTasks(gsmPairs, PAIRS_PER_QUERY, async (own, chunk) => {
      for (const row of await loadOperatorCells(inPairs(gsmCells.lac, gsmCells.cid, chunk), [own], scope)) {
        if (row.gsm) keep(found.gsm, identityKey(own, row.gsm.lac, row.gsm.cid), row, own);
      }
    }),
    ...lookupTasks(umtsRncPairs, PAIRS_PER_QUERY, async (own, chunk) => {
      for (const row of await loadCandidates(inPairs(umtsCells.rnc, umtsCells.cid, chunk), own, [own])) {
        if (row.umts) keep(found.umtsByRnc, identityKey(own, row.umts.rnc, row.umts.cid), row, own);
      }
    }),
    ...lookupTasks(ltePairs, PAIRS_PER_QUERY, async (own, chunk) => {
      for (const row of await loadCandidates(inPairs(lteCells.enbid, lteCells.clid, chunk), own, sharedBy(own))) {
        if (row.lte) keep(found.lte, identityKey(own, row.lte.enbid, row.lte.clid), row, own);
      }
    }),
    ...lookupTasks(gnbids, VALUES_PER_QUERY, async (own, chunk) => {
      for (const row of await loadCandidates(inArray(nrCells.gnbid, chunk), own, sharedBy(own))) {
        if (!row.nr || row.nr.gnbid === null) continue;
        keepStation(found.nrStations, identityKey(own, row.nr.gnbid), row, own, row.nr.nrtac);
        if (row.nr.clid !== null) keep(found.nr, identityKey(own, row.nr.gnbid, row.nr.clid), row, own);
      }
    }),
    ...lookupTasks(ncis, VALUES_PER_QUERY, async (own, chunk) => {
      for (const row of await loadCandidates(inArray(nrCells.nci, chunk.map(BigInt)), own, sharedBy(own))) {
        if (!row.nr || row.nr.nci === null || storedNrIdentity(row) === null) continue;
        keep(found.nrByNci, identityKey(own, Number(row.nr.nci)), row, own);
      }
    }),
  ]);

  const umtsLacPairs: IdentifiersByOperator<IdentifierPair> = new Map();
  const enbids: IdentifiersByOperator<number> = new Map();
  for (const cell of observed) {
    const network = networks.get(cell.plmn);
    if (!network) continue;
    const own = network.operatorId;

    if (cell.rat === "umts") {
      const rnc = knownRnc(cell.rnc);
      const isFound = rnc !== null && found.umtsByRnc.has(identityKey(own, rnc, cell.cid));
      if (!isFound && typeof cell.lac === "number") addIdentifier(umtsLacPairs, own, [cell.lac, cell.cid]);
    } else if (cell.rat === "lte" && cell.enbid > 0) {
      const exact = found.lte.get(identityKey(own, cell.enbid, cell.clid));
      if (exact === undefined || networkMatchOf(exact, own) === "partner") {
        for (const enbid of equivalentEnbids(network, cell.enbid)) addIdentifier(enbids, own, enbid);
      }
    }
  }

  await runLimited([
    ...lookupTasks(umtsLacPairs, PAIRS_PER_QUERY, async (own, chunk) => {
      for (const row of await loadCandidates(inPairs(umtsCells.lac, umtsCells.cid, chunk), own, [own])) {
        if (row.umts && row.umts.lac !== null) keep(found.umtsByLac, identityKey(own, row.umts.lac, row.umts.cid), row, own);
      }
    }),
    ...lookupTasks(enbids, VALUES_PER_QUERY, async (own, chunk) => {
      const network = networksById.get(own);
      if (!network) return;

      for (const row of await loadCandidates(inArray(lteCells.enbid, chunk), own, sharedBy(own))) {
        if (row.lte) keepStation(found.lteStations, identityKey(own, canonicalEnbid(network, row.lte.enbid)), row, own, row.lte.tac);
      }
    }),
  ]);

  await findMissingCodeCells(observed, networks, networksById, scope, found);
  return found;
}

async function findMissingCodeCells(
  observed: readonly ObservedCell[],
  networks: ReadonlyMap<string, Network>,
  networksById: ReadonlyMap<number, Network>,
  scope: MatchScope,
  found: StoredCellIndex,
): Promise<void> {
  const umtsValues: IdentifiersByOperator<ChannelIdentifiers> = new Map();
  const lteValues: IdentifiersByOperator<ChannelIdentifiers> = new Map();
  const nrValues: IdentifiersByOperator<ChannelIdentifiers> = new Map();
  for (const cell of observed) {
    const network = networks.get(cell.plmn);
    if (!network || !allowsCellNetworks(network.countryCode)) continue;
    const own = network.operatorId;

    if (cell.rat === "umts") {
      const rnc = knownRnc(cell.rnc);
      if (rnc === null || typeof cell.psc !== "number" || typeof cell.uarfcn !== "number") continue;
      const isFound =
        found.umtsByRnc.has(identityKey(own, rnc, cell.cid)) ||
        (typeof cell.lac === "number" && found.umtsByLac.has(identityKey(own, cell.lac, cell.cid)));
      if (!isFound) addIdentifier(umtsValues, own, [rnc, cell.cid, cell.psc, cell.uarfcn]);
    } else if (cell.rat === "lte" && cell.enbid > 0 && typeof cell.pci === "number" && typeof cell.earfcn === "number") {
      const isFound =
        found.lte.has(identityKey(own, cell.enbid, cell.clid)) || found.lteStations.has(identityKey(own, canonicalEnbid(network, cell.enbid)));
      if (!isFound) addIdentifier(lteValues, own, [cell.enbid, cell.clid, cell.pci, cell.earfcn]);
    } else if (cell.rat === "nr" && typeof cell.pci === "number" && typeof cell.arfcn === "number") {
      const identity = nrCellIdentity(network, cell);
      if (identity === null) continue;
      const nci = cell.nci ?? null;
      const isFound =
        (nci !== null && found.nrByNci.has(identityKey(own, nci))) ||
        found.nr.has(identityKey(own, identity.gnbid, identity.clid)) ||
        found.nrStations.has(identityKey(own, identity.gnbid));
      if (!isFound) addIdentifier(nrValues, own, [identity.gnbid, identity.clid, cell.pci, cell.arfcn]);
    }
  }

  const lookups = (
    values: IdentifiersByOperator<ChannelIdentifiers>,
    toCondition: (chunk: ChannelIdentifiers[]) => SQL | undefined,
    index: (own: number, row: StoredCell) => void,
  ) =>
    lookupTasks(values, PAIRS_PER_QUERY, async (own, chunk) => {
      const network = networksById.get(own);
      if (!network) return;
      for (const row of await loadCountryCells(toCondition(chunk), network.countryCode, scope)) index(own, row);
    });

  await runLimited([
    ...lookups(
      umtsValues,
      (chunk) => inChannelIdentifiers([umtsCells.rnc, umtsCells.cid, umtsCells.psc, umtsCells.arfcn], chunk),
      (own, row) => {
        if (row.umts) keep(found.umtsMissing, identityKey(own, row.umts.rnc ?? "", row.umts.cid, row.umts.psc ?? "", row.umts.arfcn ?? ""), row, own);
      },
    ),
    ...lookups(
      lteValues,
      (chunk) => inChannelIdentifiers([lteCells.enbid, lteCells.clid, lteCells.pci, lteCells.earfcn], chunk),
      (own, row) => {
        if (row.lte) keep(found.lteMissing, identityKey(own, row.lte.enbid, row.lte.clid, row.lte.pci ?? "", row.lte.earfcn ?? ""), row, own);
      },
    ),
    ...lookups(
      nrValues,
      (chunk) => inChannelIdentifiers([nrCells.gnbid, nrCells.clid, nrCells.pci, nrCells.arfcn], chunk),
      (own, row) => {
        if (row.nr) keep(found.nrMissing, identityKey(own, row.nr.gnbid ?? "", row.nr.clid ?? "", row.nr.pci ?? "", row.nr.arfcn ?? ""), row, own);
      },
    ),
  ]);
}

function nonStandaloneKey(stationId: number, pci: number, arfcn: number): string {
  return `${stationId}:${pci}:${arfcn}`;
}

function nonStandaloneLegOf(cell: ObservedCell): NonStandaloneLeg | null {
  if (cell.rat !== "nr" || cell.anchor === undefined || cell.anchor === null) return null;
  if (typeof cell.nci === "number" || typeof cell.gnbid === "number" || typeof cell.pci !== "number" || typeof cell.arfcn !== "number") return null;
  return { anchor: { rat: "lte", plmn: cell.plmn, ...cell.anchor }, pci: cell.pci, arfcn: cell.arfcn };
}

async function findNonStandaloneCells(stationIds: readonly number[], found: StoredCellIndex): Promise<void> {
  await runLimited(
    chunks(stationIds, VALUES_PER_QUERY).map((chunk) => async () => {
      const nonStandaloneOfStations = and(inArray(cells.station_id, chunk), eq(cells.rat, "NR"), eq(nrCells.type, "nsa"));
      for (const row of await selectStoredCells().where(nonStandaloneOfStations)) {
        if (!row.nr || row.nr.pci === null || row.nr.arfcn === null) continue;
        const key = nonStandaloneKey(row.cell.station_id, row.nr.pci, row.nr.arfcn);
        const kept = found.nrNonStandalone.get(key);
        if (!kept || row.cell.id < kept.cell.id) found.nrNonStandalone.set(key, row);
      }
    }),
  );
}

function unmatched(
  operatorId: number | null,
  reason: CellMatchReason,
  nrIdentity: NrIdentity | null = null,
  stationIds: number[] = [],
): ObservedCellMatch {
  return {
    result: {
      operatorId,
      match: "none",
      reason,
      stationId: null,
      stationIds,
      cellId: null,
      isShared: false,
      networkMatch: null,
      differences: [],
      nrIdentity,
    },
    storedCell: null,
  };
}

function matched(
  match: Exclude<CellMatch, "none">,
  network: Network,
  storedCell: StoredCell,
  differences: CellDifference[] = [],
  nrIdentity: NrIdentity | null = null,
  stationIds: number[] = [storedCell.cell.station_id],
): ObservedCellMatch {
  const networkMatch = networkMatchOf(storedCell, network.operatorId);
  return {
    result: {
      operatorId: network.operatorId,
      match,
      reason: null,
      stationId: storedCell.cell.station_id,
      stationIds,
      cellId: match === "station" ? null : storedCell.cell.id,
      isShared: networkMatch === "partner",
      networkMatch,
      differences: networkMatch === "extraCode" ? differences.filter((difference) => !SHARED_AREA_FIELDS.has(difference.field)) : differences,
      nrIdentity,
    },
    storedCell,
  };
}

function matchedMissingCode(network: Network, storedCell: StoredCell, nrIdentity: NrIdentity | null = null): ObservedCellMatch {
  return matched("cell", network, storedCell, [{ field: "network", observed: network.code, stored: null }], nrIdentity);
}

function nearestStations(candidates: readonly NodeStation[], { point, stationPoints }: StationPositions): readonly NodeStation[] {
  if (point === null) return candidates;
  const distances = candidates.map(({ storedCell }) => {
    const at = stationPoints.get(storedCell.cell.station_id);
    return at === undefined ? Number.POSITIVE_INFINITY : calculateDistance(point.latitude, point.longitude, at.latitude, at.longitude);
  });
  const nearest = Math.min(...distances);
  return nearest > NEAREST_STATION_MAX_M ? candidates : candidates.filter((_candidate, index) => distances[index] === nearest);
}

function matchStation(
  network: Network,
  byStation: NodeStations,
  areaCode: number | null | undefined,
  positions: StationPositions,
  nrIdentity: NrIdentity | null = null,
): ObservedCellMatch {
  const stationIds = [...byStation.keys()].sort((a, b) => a - b);
  const stored = [...byStation.values()];
  const active = stored.filter(({ storedCell }) => storedCell.stationStatus !== "inactive");
  const candidates = active.length > 0 ? active : stored;
  const rankOf = ({ storedCell }: NodeStation) => NETWORK_MATCH_RANKS[networkMatchOf(storedCell, network.operatorId)];
  const bestRank = Math.min(...candidates.map(rankOf));
  const ofBestNetwork = candidates.filter((candidate) => rankOf(candidate) === bestRank);
  const withAreaCode = ofBestNetwork.filter((candidate) => typeof areaCode === "number" && candidate.areaCodes.has(areaCode));
  const [chosen, ...others] = nearestStations(withAreaCode.length > 0 ? withAreaCode : ofBestNetwork, positions);
  if (chosen !== undefined && others.length === 0) return matched("station", network, chosen.storedCell, [], nrIdentity, stationIds);
  return unmatched(network.operatorId, "severalStations", nrIdentity, stationIds);
}

function ownStationOverPartnerCell(
  network: Network,
  exact: StoredCell,
  byStation: NodeStations | undefined,
  areaCode: number | null | undefined,
  positions: StationPositions,
  hostStationIds: ReadonlyMap<number, number>,
  nrIdentity: NrIdentity | null = null,
): ObservedCellMatch | null {
  if (byStation === undefined || networkMatchOf(exact, network.operatorId) !== "partner") return null;
  const station = matchStation(network, byStation, areaCode, positions, nrIdentity);
  if (station.result.networkMatch !== "own" || station.storedCell === null) return null;
  return hostStationIds.get(station.storedCell.cell.station_id) === exact.cell.station_id ? station : null;
}

export function isSwitchedOff(field: string, features: Readonly<CountryFeatures>): boolean {
  return (field === "psc" && !features.psc) || (field === "bsic" && !features.bsic);
}

function findDifferences(comparisons: readonly ComparedField[], features: Readonly<CountryFeatures>): CellDifference[] {
  return comparisons.flatMap(([field, observed, stored]) => {
    if (observed === null || observed === undefined || observed === stored) return [];
    if (isSwitchedOff(field, features)) return [];
    return [{ field, observed, stored }];
  });
}

function resolveCell(
  cell: ObservedCell,
  network: Network | undefined,
  found: StoredCellIndex,
  featuresByStation: ReadonlyMap<number, CountryFeatures>,
  positions: StationPositions,
  hostStationIds: ReadonlyMap<number, number>,
): ObservedCellMatch {
  if (!network) return unmatched(null, "operatorUnknown");
  if (!network.isMatchable) return unmatched(null, "analyzerDisabled");
  const own = network.operatorId;
  const compare = (stored: StoredCell, comparisons: readonly ComparedField[]) =>
    findDifferences(comparisons, featuresByStation.get(stored.cell.station_id) ?? disabledCountryFeatures);

  switch (cell.rat) {
    case "gsm": {
      const exact = found.gsm.get(identityKey(own, cell.lac, cell.cid));
      if (!exact?.gsm) return unmatched(own, "cellUnknown");
      return matched("cell", network, exact, compare(exact, [["bsic", cell.bsic, exact.gsm.bsic]]));
    }

    case "umts": {
      const rnc = knownRnc(cell.rnc);
      if (rnc === null && typeof cell.lac !== "number") return unmatched(own, "noIdentifiers");
      const exact = rnc === null ? undefined : found.umtsByRnc.get(identityKey(own, rnc, cell.cid));
      if (exact?.umts) {
        const differences = compare(exact, [
          ["lac", cell.lac, exact.umts.lac],
          ["psc", cell.psc, exact.umts.psc],
          ["uarfcn", cell.uarfcn, exact.umts.arfcn],
        ]);
        return matched("cell", network, exact, differences);
      }

      const byLac = typeof cell.lac === "number" ? found.umtsByLac.get(identityKey(own, cell.lac, cell.cid)) : undefined;
      if (!byLac?.umts) {
        const missing = found.umtsMissing.get(identityKey(own, rnc ?? "", cell.cid, cell.psc ?? "", cell.uarfcn ?? ""));
        return missing ? matchedMissingCode(network, missing) : unmatched(own, "cellUnknown");
      }
      const differences = compare(byLac, [
        ["rnc", rnc, knownRnc(byLac.umts.rnc)],
        ["psc", cell.psc, byLac.umts.psc],
        ["uarfcn", cell.uarfcn, byLac.umts.arfcn],
      ]);
      return matched("cellByLac", network, byLac, differences);
    }

    case "lte": {
      if (cell.enbid === 0) return unmatched(own, "noIdentifiers");

      const exact = found.lte.get(identityKey(own, cell.enbid, cell.clid));
      const byStation = found.lteStations.get(identityKey(own, canonicalEnbid(network, cell.enbid)));
      if (exact?.lte) {
        const ownStation = ownStationOverPartnerCell(network, exact, byStation, cell.tac, positions, hostStationIds);
        if (ownStation) return ownStation;
        const differences = compare(exact, [
          ["tac", cell.tac, exact.lte.tac],
          ["pci", cell.pci, exact.lte.pci],
          ["earfcn", cell.earfcn, exact.lte.earfcn],
        ]);
        return matched("cell", network, exact, differences);
      }

      if (byStation) return matchStation(network, byStation, cell.tac, positions);

      const missing = found.lteMissing.get(identityKey(own, cell.enbid, cell.clid, cell.pci ?? "", cell.earfcn ?? ""));
      return missing ? matchedMissingCode(network, missing) : unmatched(own, "cellUnknown");
    }

    case "nr": {
      const split = nrCellIdentity(network, cell);
      const nci = cell.nci ?? null;
      const byNci = nci === null ? undefined : found.nrByNci.get(identityKey(own, nci));
      const exact = byNci ?? (split === null ? undefined : found.nr.get(identityKey(own, split.gnbid, split.clid)));
      const hasKnownGnbidLength = operatorGnbidLength(network) !== DEFAULT_GNBID_LENGTH;
      const identity = exact !== undefined && !hasKnownGnbidLength ? storedNrIdentity(exact) : split;
      if (identity === null) return unmatched(own, "noIdentifiers");

      const byStation = found.nrStations.get(identityKey(own, identity.gnbid));
      if (exact?.nr) {
        const ownStation = ownStationOverPartnerCell(network, exact, byStation, cell.tac, positions, hostStationIds, identity);
        if (ownStation) return ownStation;
        const differences = compare(exact, [
          ["gnbid", identity.gnbid, exact.nr.gnbid],
          ["clid", identity.clid, exact.nr.clid],
          ["gnbidLength", identity.gnbidLength, exact.nr.gnbid_length ?? DEFAULT_GNBID_LENGTH],
          ["tac", cell.tac, exact.nr.nrtac],
          ["pci", cell.pci, exact.nr.pci],
          ["arfcn", cell.arfcn, exact.nr.arfcn],
        ]);
        return matched("cell", network, exact, differences, identity);
      }

      if (byStation) return matchStation(network, byStation, cell.tac, positions, identity);

      const missing = found.nrMissing.get(identityKey(own, identity.gnbid, identity.clid, cell.pci ?? "", cell.arfcn ?? ""));
      return missing ? matchedMissingCode(network, missing, identity) : unmatched(own, "cellUnknown", identity);
    }
  }
}

function resolveNonStandaloneCell(network: Network | undefined, { leg, anchorMatch }: AnchoredLeg, found: StoredCellIndex): ObservedCellMatch {
  const { result, storedCell } = anchorMatch;
  if (network === undefined || storedCell === null) return anchorMatch;

  const stored = found.nrNonStandalone.get(nonStandaloneKey(storedCell.cell.station_id, leg.pci, leg.arfcn));
  if (stored) return matched("cell", network, { ...stored, through: storedCell.through });
  return matched("station", network, storedCell, [], null, result.stationIds);
}

async function loadStations(stationIds: readonly number[]): Promise<Station[]> {
  if (stationIds.length === 0) return [];

  const rows = await db
    .select()
    .from(stations)
    .where(inArray(stations.id, [...stationIds]))
    .orderBy(asc(stations.id));
  return serializeStations(rows, ["location"]);
}

async function loadStationPoints(stationIds: readonly number[]): Promise<Map<number, Point>> {
  if (stationIds.length === 0) return new Map();

  const rows = await db
    .select({ id: stations.id, latitude: locations.latitude, longitude: locations.longitude })
    .from(stations)
    .innerJoin(locations, eq(locations.id, stations.location_id))
    .where(inArray(stations.id, [...stationIds]));
  return new Map(rows.map(({ id, ...point }) => [id, point]));
}

async function serializeMatchedCells(storedCells: readonly StoredCell[], featuresByStation: ReadonlyMap<number, CountryFeatures>): Promise<Cell[]> {
  const rows = [...new Map(storedCells.map((row) => [row.cell.id, row])).values()].sort((a, b) => a.cell.id - b.cell.id);
  if (rows.length === 0) return [];

  const stationIds = unique(rows.map((row) => row.cell.station_id));
  const [bandRows, cellExtras, ownerCodes] = await Promise.all([db.select().from(bands), loadCellExtras(stationIds), loadOwnerCodes(stationIds)]);
  const bandsById = new Map(bandRows.map((band) => [band.id, band]));
  const extraCodes = extraCodesByCell(cellExtras);
  return rows.flatMap(
    (row) =>
      toCell(
        row,
        bandsById.get(row.cell.band_id),
        false,
        featuresByStation.get(row.cell.station_id) ?? disabledCountryFeatures,
        cellNetworkCodes(ownerCodes.get(row.cell.station_id), extraCodes.get(row.cell.id)),
      ) ?? [],
  );
}

function observedCellKeyOf(cell: ObservedCell, network: Network): number | null {
  switch (cell.rat) {
    case "gsm":
      return cell.lac * CID_RANGE + cell.cid;
    case "umts": {
      const rnc = knownRnc(cell.rnc);
      return rnc === null ? null : rnc * CID_RANGE + cell.cid;
    }
    case "lte":
      return cell.enbid === 0 ? null : cell.enbid * CELLS_PER_ENB + cell.clid;
    case "nr": {
      const identity = nrCellIdentity(network, cell);
      if (identity === null) return null;
      const cellsPerGnb = 2 ** (NCI_BITS - identity.gnbidLength);
      return identity.clid < cellsPerGnb ? identity.gnbid * cellsPerGnb + identity.clid : null;
    }
  }
}

function observedIdentityOf(cell: ObservedCell, network: Network | undefined): ObservedIdentity | null {
  if (!network?.hasMeasurementsTool) return null;
  const cellKey = observedCellKeyOf(cell, network);
  return cellKey === null ? null : { plmn: cell.plmn, rat: DATABASE_RATS[cell.rat], cellKey };
}

function unmatchedCellOf(network: Network, enbid: number): UnmatchedCell {
  return { countryCode: network.countryCode, operator: network.operator, operatorIds: [network.operatorId, ...network.partnerIds], enbid };
}

async function findOfficialSitesForUnknownCells(
  req: FastifyRequest,
  observed: readonly ObservedCell[],
  results: readonly CellMatchResult[],
  networks: ReadonlyMap<string, Network>,
): Promise<OfficialSiteMatches> {
  const unmatchedCells = observed.map((cell, index): UnmatchedCell | null => {
    const network = networks.get(cell.plmn);
    if (!network || cell.rat !== "lte" || results[index]?.reason !== "cellUnknown") return null;
    return unmatchedCellOf(network, cell.enbid);
  });

  return findOfficialSites(req, unmatchedCells).catch((error: unknown) => {
    logger.error("analyzer.officialSites", { error });
    return { siteIds: [], sites: [] };
  });
}

function stationsOnSharedNodes({ lte, nr, nrByNci, lteStations, nrStations }: StoredCellIndex) {
  const partnerStationIds = new Set(
    [...lte, ...nr, ...nrByNci].filter(([key, row]) => networkMatchOf(row, operatorIdOfKey(key)) === "partner").map(([, row]) => row.cell.station_id),
  );
  return [...lteStations.values(), ...nrStations.values()].flatMap((byStation) => {
    const storedCells = [...byStation.values()].map(({ storedCell }) => storedCell);
    if (!storedCells.some(({ cell }) => partnerStationIds.has(cell.station_id))) return [];
    if (unique(storedCells.map(({ operatorId }) => operatorId)).length < 2) return [];
    return storedCells.map(({ cell, locationId, ranHostStationId }) => ({
      id: cell.station_id,
      location_id: locationId,
      ran_host_station_id: ranHostStationId,
    }));
  });
}

async function matchInScope(scope: MatchScope, observed: readonly ObservedCell[], points: readonly (Point | null)[] = []) {
  const networks = await resolveNetworks(unique(observed.map((cell) => cell.plmn)), scope);
  const matchableNetworks = new Map([...networks].filter(([, network]) => network.isMatchable));
  const legs = observed.map(nonStandaloneLegOf);
  const found = await findStoredCells([...observed, ...legs.flatMap((leg) => leg?.anchor ?? [])], matchableNetworks, scope);
  const hostStationIds = await findHostStationIds(stationsOnSharedNodes(found));
  const anchoredLegs = legs.map((leg): AnchoredLeg | null =>
    leg === null
      ? null
      : { leg, anchorMatch: resolveCell(leg.anchor, networks.get(leg.anchor.plmn), found, NO_FEATURES, NO_POSITIONS, hostStationIds) },
  );
  const anchorStationIds = unique(anchoredLegs.flatMap((anchored) => anchored?.anchorMatch.result.stationId ?? []));
  const { lteStations, nrStations, ...cellIndexes } = found;
  const storedStationIds = unique([
    ...Object.values(cellIndexes).flatMap((index) => [...index.values()].map((row) => row.cell.station_id)),
    ...anchorStationIds,
  ]);
  const nodesOnSeveralStations = [...lteStations.values(), ...nrStations.values()].filter((byStation) => byStation.size > 1);
  const candidateIds = points.some((point) => point !== null) ? unique(nodesOnSeveralStations.flatMap((byStation) => [...byStation.keys()])) : [];
  const [featuresByStation, stationPoints] = await Promise.all([
    getStationCountryFeatures(storedStationIds),
    loadStationPoints(candidateIds),
    findNonStandaloneCells(anchorStationIds, found),
  ]);

  const matches = observed.map((cell, index) => {
    const anchored = anchoredLegs[index];
    if (anchored) return resolveNonStandaloneCell(networks.get(cell.plmn), anchored, found);
    return resolveCell(cell, networks.get(cell.plmn), found, featuresByStation, { point: points[index] ?? null, stationPoints }, hostStationIds);
  });
  return { networks, featuresByStation, matches };
}

export async function matchCells(
  req: FastifyRequest,
  observed: readonly ObservedCell[],
  include: readonly CellMatchInclude[],
): Promise<CellMatchAnswer> {
  const scope: MatchScope = { hiddenCountryCodes: await loadHiddenCountryCodes(req), skipsInactive: true, followsAnalyzerSwitch: true };
  const { networks, featuresByStation, matches } = await matchInScope(scope, observed);
  const results = matches.map(({ result }) => result);
  const stationIds = unique(results.flatMap((result) => result.stationIds));
  const matchedCells = matches.flatMap(({ result, storedCell }) => (storedCell && result.cellId !== null ? [storedCell] : []));

  const [stationList, cellList, officialSites, observedSites] = await Promise.all([
    include.includes("stations") ? loadStations(stationIds) : undefined,
    include.includes("cells") ? serializeMatchedCells(matchedCells, featuresByStation) : undefined,
    include.includes("officialSites") ? findOfficialSitesForUnknownCells(req, observed, results, networks) : undefined,
    include.includes("observedSites")
      ? findObservedSites(
          req,
          observed.map((cell) => observedIdentityOf(cell, networks.get(cell.plmn))),
        )
      : undefined,
  ]);

  const answer: CellMatchAnswer = { results };
  if (stationList) answer.stations = stationList;
  if (cellList) answer.cells = cellList;
  if (officialSites) {
    answer.results = answer.results.map((result, index) => ({ ...result, officialSiteIds: officialSites.siteIds[index] ?? [] }));
    answer.officialSites = officialSites.sites;
  }
  if (observedSites) {
    answer.results = answer.results.map((result, index) => ({ ...result, ...observedSites.placements[index] }));
    answer.observedSites = observedSites.sites;
  }
  return answer;
}

export async function findNrConventions(plmnCodes: readonly string[]): Promise<Map<string, NrConventions>> {
  const networks = await resolveNetworks(plmnCodes, SYSTEM_SCOPE);
  return new Map(
    plmnCodes.map((plmn): [string, NrConventions] => {
      const network = networks.get(plmn);
      if (network)
        return [
          plmn,
          { gnbidLength: operatorGnbidLength(network), nodeSpansSites: conventionsFor(network.countryCode).nodeSpansSites(network.operator) },
        ];
      const [mcc, mnc] = [plmn.slice(0, 3), plmn.slice(3)];
      return [plmn, { gnbidLength: knownGnbidLength(mcc, mnc) ?? DEFAULT_GNBID_LENGTH, nodeSpansSites: knownNodeSpansSites(mcc, mnc) }];
    }),
  );
}

export async function findGnbidLengths(plmnCodes: readonly string[]): Promise<Map<string, number>> {
  const conventions = await findNrConventions(plmnCodes);
  return new Map([...conventions].map(([plmn, { gnbidLength }]) => [plmn, gnbidLength]));
}

export async function findNetworkOperators(plmnCodes: readonly string[]): Promise<Map<string, number[]>> {
  const networks = await resolveNetworks(plmnCodes, SYSTEM_SCOPE);
  return new Map([...networks].map(([plmn, network]) => [plmn, [network.operatorId, ...network.partnerIds]]));
}

export async function matchCellsAsSystem(observed: readonly ObservedCell[], points: readonly (Point | null)[]): Promise<SystemCellMatch[]> {
  const { networks, matches } = await matchInScope(SYSTEM_SCOPE, observed, points);
  const officialLookups = observed.map((cell) => {
    const network = networks.get(cell.plmn);
    return network && cell.rat === "lte" ? unmatchedCellOf(network, cell.enbid) : null;
  });
  const officialSiteIds = await findCandidateSiteIds(officialLookups);
  return matches.map(({ result }, index) => ({ result, officialSiteIds: officialSiteIds[index] ?? [] }));
}
