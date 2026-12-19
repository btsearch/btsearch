import { CID_RANGE } from "@openbts/shared/contract";

import type { Brand, CellType, NrCell, NrMode, Operator, StationCell } from "../types";
import { getBandSortValue, getCellChannel, toRatType } from "./bands";
import { type SectorIndex, findCellSector } from "./sectors";
import { RAT_ORDER, type RatType } from "@/features/shared/rat";
import { getRatDetailFields } from "@/features/shared/ratCellFields";
import { isRecent } from "@/lib/dateUtils";

export type CellIdentifierField = "lac" | "rnc" | "cid" | "longCid" | "bsic" | "psc" | "tac" | "enbid" | "gnbid" | "clid" | "eci" | "nci" | "pci";

export type CellColumn =
  | { kind: "band" }
  | { kind: "networks" }
  | { kind: "sector" }
  | { kind: "identifier"; field: CellIdentifierField; label: string; tooltip?: string }
  | { kind: "channel"; label: string; tooltip?: string }
  | { kind: "notes" };

export type IdentifierColumn = Extract<CellColumn, { kind: "identifier" }>;
export type ChannelColumn = Extract<CellColumn, { kind: "channel" }>;

export type SharedCellValue = { field: CellIdentifierField; label: string; value: number };

export type CellFreshness = "new" | "updated";

export type CellNetworks = {
  ownerPlmn: string | null;
  operators: readonly Operator[] | undefined;
  brands: readonly Brand[] | undefined;
};

export type CellTable = {
  rat: RatType;
  cells: StationCell[];
  sharedValues: SharedCellValue[];
  sharedExtraPlmns: string[];
  sharedCellType: CellType | null;
  columns: CellColumn[];
};

type TableLayout = {
  channel: string | null;
  hoistable: readonly CellIdentifierField[];
};

export type CellIdentifiers = Partial<Record<CellIdentifierField, number | null>>;

export const CELL_IDENTIFIER_FIELDS: Record<RatType, readonly CellIdentifierField[]> = {
  GSM: ["lac", "cid", "bsic"],
  UMTS: ["lac", "rnc", "cid", "longCid", "psc"],
  LTE: ["tac", "enbid", "clid", "eci", "pci"],
  NR: ["tac", "gnbid", "clid", "nci", "pci"],
};

const PCI_GROUP_SIZE = 3;

const TABLE_LAYOUTS: Record<RatType, TableLayout> = {
  GSM: { channel: null, hoistable: ["lac"] },
  UMTS: { channel: "UARFCN", hoistable: ["rnc", "lac"] },
  LTE: { channel: "EARFCN", hoistable: ["tac"] },
  NR: { channel: "ARFCN", hoistable: ["gnbid", "tac"] },
};

const IDENTIFIER_LABELS: Record<CellIdentifierField, string> = {
  lac: "LAC",
  rnc: "RNC",
  cid: "CID",
  longCid: "LongCID",
  bsic: "BSIC",
  psc: "PSC",
  tac: "TAC",
  enbid: "eNBID",
  gnbid: "gNBID",
  clid: "CLID",
  eci: "ECI",
  nci: "NCI",
  pci: "PCI",
};
const IDENTIFIER_LABELS_BY_FIELD: ReadonlyMap<string, string> = new Map(Object.entries(IDENTIFIER_LABELS));
const SITE_SWITCH_IDENTIFIER_TOOLTIPS: Partial<Record<CellIdentifierField, string>> = {
  bsic: "Base Station Identity Code",
  psc: "Primary Scrambling Code",
};
const CELL_TYPE_NAME_KEYS: Record<CellType, string> = {
  macro: "stations:cells.cellTypes.macrocell",
  micro: "stations:cells.cellTypes.microcell",
  pico: "stations:cells.cellTypes.picocell",
  femto: "stations:cells.cellTypes.femtocell",
};
const CELL_TYPE_NAME_KEYS_BY_TYPE: ReadonlyMap<string, string> = new Map(Object.entries(CELL_TYPE_NAME_KEYS));

const NCI_BITS = 36;
const ECI_ENBID_FACTOR = 256;
const NO_AZIMUTH_SORT_VALUE = Number.MAX_SAFE_INTEGER;

export function getCellIdentifier(cell: CellIdentifiers, field: CellIdentifierField): number | null {
  return cell[field] ?? null;
}

export function formatPciMod3(pci: number): string {
  return `mod 3: ${pci % PCI_GROUP_SIZE}`;
}

export function findCellIdentifierLabel(field: string): string | undefined {
  return IDENTIFIER_LABELS_BY_FIELD.get(field);
}

export function getNrMode(cell: StationCell): NrMode | null {
  return cell.rat === "nr" ? cell.mode : null;
}

export function isEGsmCell(cell: StationCell): boolean {
  return cell.rat === "gsm" && cell.isEGsm;
}

export function hasIotSupport(cell: StationCell): boolean {
  return cell.rat === "lte" && cell.supportsIot;
}

export function hasRedCapSupport(cell: StationCell): boolean {
  return cell.rat === "nr" && cell.supportsRedCap;
}

export function getCellNote(cell: StationCell): string | null {
  return cell.notes === null || cell.notes === "" ? null : cell.notes;
}

export function getExtraPlmns(cell: StationCell, ownerPlmn: string | null): string[] {
  return cell.plmns.filter((code) => code !== ownerPlmn);
}

export function getCellFreshness(cell: StationCell): CellFreshness | null {
  if (isRecent(cell.createdAt)) return "new";
  return isRecent(cell.updatedAt) ? "updated" : null;
}

export function getCellTypeNameKey(cellType: CellType): string {
  return CELL_TYPE_NAME_KEYS[cellType];
}

export function findCellTypeNameKey(cellType: string): string | undefined {
  return CELL_TYPE_NAME_KEYS_BY_TYPE.get(cellType);
}

export function getColumnKey(column: { kind: string; field?: CellIdentifierField }): string {
  return column.field ?? column.kind;
}

function isNsaCell(cell: StationCell): boolean {
  return cell.rat === "nr" && cell.mode !== "sa";
}

function getModeSortValue(cell: StationCell): number {
  return isNsaCell(cell) ? 1 : 0;
}

function getStandaloneIdentity(cell: NrCell): number {
  if (cell.nci !== null) return cell.nci;

  const gnbid = cell.gnbid ?? 0;
  const gnbidBits = gnbid.toString(2).length;
  return gnbid * 2 ** (NCI_BITS - gnbidBits) + (cell.clid ?? 0);
}

function getIdentitySortValue(cell: StationCell): number {
  if (cell.rat === "gsm") return cell.cid;
  if (cell.rat === "umts") return cell.longCid ?? (cell.rnc ?? 0) * CID_RANGE + (cell.cid ?? 0);
  if (cell.rat === "lte") return cell.eci ?? (cell.enbid ?? 0) * ECI_ENBID_FACTOR + (cell.clid ?? 0);
  return cell.mode === "sa" ? getStandaloneIdentity(cell) : (cell.pci ?? 0);
}

function getAzimuthSortValue(cell: StationCell, sectorsById: SectorIndex): number {
  if (!isNsaCell(cell)) return 0;
  return findCellSector(cell, sectorsById)?.azimuth ?? NO_AZIMUTH_SORT_VALUE;
}

function compareCells(left: StationCell, right: StationCell, sectorsById: SectorIndex): number {
  return (
    getModeSortValue(left) - getModeSortValue(right) ||
    getBandSortValue(left.band) - getBandSortValue(right.band) ||
    getAzimuthSortValue(left, sectorsById) - getAzimuthSortValue(right, sectorsById) ||
    getIdentitySortValue(left) - getIdentitySortValue(right)
  );
}

function findOnlyValue<T>(values: readonly T[]): T | null {
  const distinct = new Set(values);
  if (distinct.size !== 1) return null;

  const [value] = distinct;
  return value;
}

export function findSharedValue(cells: readonly CellIdentifiers[], field: CellIdentifierField): number | null {
  return findOnlyValue(cells.map((cell) => getCellIdentifier(cell, field)));
}

function listSharedValues(rat: RatType, cells: readonly StationCell[]): SharedCellValue[] {
  const identifiedCells = cells.filter((cell) => !isNsaCell(cell));
  return TABLE_LAYOUTS[rat].hoistable.flatMap((field) => {
    const value = findSharedValue(identifiedCells, field);
    return value === null ? [] : [{ field, label: IDENTIFIER_LABELS[field], value }];
  });
}

function findSharedExtraPlmns(cells: readonly StationCell[], ownerPlmn: string | null): string[] {
  const [first, ...rest] = cells.map((cell) => getExtraPlmns(cell, ownerPlmn).sort());
  if (first === undefined) return [];

  const key = first.join();
  return rest.every((codes) => codes.join() === key) ? first : [];
}

function findHeaderTooltip(rat: RatType, label: string): string | undefined {
  return getRatDetailFields(rat).find((field) => field.label === label)?.tooltip;
}

export function toIdentifierColumn(rat: RatType, field: CellIdentifierField): IdentifierColumn {
  const label = IDENTIFIER_LABELS[field];
  return { kind: "identifier", field, label, tooltip: findHeaderTooltip(rat, label) ?? SITE_SWITCH_IDENTIFIER_TOOLTIPS[field] };
}

export function toChannelColumn(rat: RatType, label: string): ChannelColumn {
  return { kind: "channel", label, tooltip: findHeaderTooltip(rat, label) };
}

function listColumns(rat: RatType, sharedValues: readonly SharedCellValue[], hasSharedExtras: boolean): CellColumn[] {
  const { channel } = TABLE_LAYOUTS[rat];
  const hoistedFields = new Set(sharedValues.map((shared) => shared.field));
  const identifierColumns = CELL_IDENTIFIER_FIELDS[rat].filter((field) => !hoistedFields.has(field)).map((field) => toIdentifierColumn(rat, field));
  const channelColumns = channel === null ? [] : [toChannelColumn(rat, channel)];

  const networkColumns: CellColumn[] = hasSharedExtras ? [] : [{ kind: "networks" }];

  return [{ kind: "band" }, ...networkColumns, { kind: "sector" }, ...identifierColumns, ...channelColumns, { kind: "notes" }];
}

function hasNotesContent(cell: StationCell): boolean {
  return getCellNote(cell) !== null || hasIotSupport(cell) || hasRedCapSupport(cell) || getCellFreshness(cell) !== null;
}

function hasColumnContent(column: CellColumn, cells: readonly StationCell[], sectorsById: SectorIndex, ownerPlmn: string | null): boolean {
  if (column.kind === "band") return true;
  if (column.kind === "networks") return cells.some((cell) => getExtraPlmns(cell, ownerPlmn).length > 0);
  if (column.kind === "sector") return cells.some((cell) => findCellSector(cell, sectorsById) !== null);
  if (column.kind === "channel") return cells.some((cell) => getCellChannel(cell) !== null);
  if (column.kind === "notes") return cells.some(hasNotesContent);

  const { field } = column;
  return cells.some((cell) => getCellIdentifier(cell, field) !== null);
}

function buildCellTable(rat: RatType, cells: readonly StationCell[], sectorsById: SectorIndex, ownerPlmn: string | null): CellTable {
  const sortedCells = [...cells].sort((left, right) => compareCells(left, right, sectorsById));
  const sharedValues = listSharedValues(rat, sortedCells);
  const sharedExtraPlmns = findSharedExtraPlmns(sortedCells, ownerPlmn);
  const sharedCellType = findOnlyValue(sortedCells.map((cell) => cell.cellType));
  const columns = listColumns(rat, sharedValues, sharedExtraPlmns.length > 0).filter((column) =>
    hasColumnContent(column, sortedCells, sectorsById, ownerPlmn),
  );

  return { rat, cells: sortedCells, sharedValues, sharedExtraPlmns, sharedCellType, columns };
}

export function listCellTables(cells: readonly StationCell[], sectorsById: SectorIndex, ownerPlmn: string | null): CellTable[] {
  return RAT_ORDER.flatMap((rat) => {
    const ratCells = cells.filter((cell) => toRatType(cell.rat) === rat);
    return ratCells.length === 0 ? [] : [buildCellTable(rat, ratCells, sectorsById, ownerPlmn)];
  });
}
