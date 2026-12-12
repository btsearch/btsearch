import { BAND_CATALOG } from "@openbts/shared/bandCatalog";
import { type Band, CID_RANGE, type ObservedCellRecord } from "@openbts/shared/contract";
import { calcExactFrequency } from "@openbts/shared/frequency";

import { DUPLEX_MARKS, UNLABELLED_BAND_MHZ, getBandSortValue, toRatType } from "../station/utils/bands";
import {
  CELL_IDENTIFIER_FIELDS,
  type CellIdentifierField,
  type ChannelColumn,
  type IdentifierColumn,
  type SharedCellValue,
  findSharedValue,
  getCellIdentifier,
  toChannelColumn,
  toIdentifierColumn,
} from "../station/utils/cells";
import { RAT_ORDER, type RatType } from "@/features/shared/rat";

export type EstimatedCellColumn = { kind: "band" } | { kind: "direction" } | IdentifierColumn | ChannelColumn | { kind: "notes" };

export type EstimatedCellFlag = "barred" | "accessClosed" | "reservedForOperator";

export type EstimatedCellTable = {
  rat: RatType;
  cells: ObservedCellRecord[];
  sharedValues: SharedCellValue[];
  columns: EstimatedCellColumn[];
};

type TableLayout = {
  channel: string;
  hoistable: readonly CellIdentifierField[];
};

const TABLE_LAYOUTS: Record<RatType, TableLayout> = {
  GSM: { channel: "ARFCN", hoistable: ["lac"] },
  UMTS: { channel: "UARFCN", hoistable: ["rnc", "lac"] },
  LTE: { channel: "EARFCN", hoistable: ["enbid", "tac"] },
  NR: { channel: "ARFCN", hoistable: ["gnbid", "tac"] },
};
const REPORTED_BAND_PREFIXES: Record<Exclude<ObservedCellRecord["rat"], "umts">, string> = { gsm: "", lte: "B", nr: "n" };
const UMTS_BAND_CODES = new Map(BAND_CATALOG.filter((band) => band.rat === "UMTS").map((band) => [band.number, band.code]));

export function findObservedCellBand(record: ObservedCellRecord, bandsById: ReadonlyMap<number, Band>): Band | undefined {
  return record.bandId === null ? undefined : bandsById.get(record.bandId);
}

export function getObservedCellChannel(record: ObservedCellRecord): number | null {
  if (record.rat === "umts") return record.uarfcn;
  if (record.rat === "lte") return record.earfcn;
  return record.arfcn;
}

export function getObservedCellFrequency(record: ObservedCellRecord, band: Band | undefined): string | null {
  if (band === undefined) return null;

  const duplex = band.duplex === null ? null : DUPLEX_MARKS[band.duplex];
  return calcExactFrequency(toRatType(record.rat), band.labelMhz ?? UNLABELLED_BAND_MHZ, getObservedCellChannel(record), duplex);
}

function formatReportedBand(rat: ObservedCellRecord["rat"], band: number): string {
  if (rat === "umts") return UMTS_BAND_CODES.get(band) ?? String(band);
  return `${REPORTED_BAND_PREFIXES[rat]}${band}`;
}

export function formatReportedBands(record: ObservedCellRecord): string | null {
  if (record.reportedBands.length === 0) return null;
  return record.reportedBands.map((band) => formatReportedBand(record.rat, band)).join(", ");
}

export function listObservedCellFlags(record: ObservedCellRecord): EstimatedCellFlag[] {
  const flags: EstimatedCellFlag[] = [];
  if (record.isBarred === true) flags.push("barred");
  if (record.isAccessClosed === true) flags.push("accessClosed");
  if (record.isReservedForOperatorUse === true) flags.push("reservedForOperator");
  return flags;
}

function getIdentitySortValue(record: ObservedCellRecord): number {
  if (record.rat === "gsm") return record.lac * CID_RANGE + record.cid;
  if (record.rat === "umts") return record.longCid;
  return record.rat === "lte" ? record.eci : record.nci;
}

function hasColumnContent(column: EstimatedCellColumn, cells: readonly ObservedCellRecord[]): boolean {
  if (column.kind === "band") return true;
  if (column.kind === "direction") return cells.some((cell) => cell.geometry !== null);
  if (column.kind === "channel") return cells.some((cell) => getObservedCellChannel(cell) !== null);
  if (column.kind === "notes") return cells.some((cell) => listObservedCellFlags(cell).length > 0);

  const { field } = column;
  return cells.some((cell) => getCellIdentifier(cell, field) !== null);
}

function buildCellTable(rat: RatType, cells: readonly ObservedCellRecord[], bandsById: ReadonlyMap<number, Band>): EstimatedCellTable {
  const { channel, hoistable } = TABLE_LAYOUTS[rat];
  const sortedCells = [...cells].sort(
    (left, right) =>
      getBandSortValue(findObservedCellBand(left, bandsById)) - getBandSortValue(findObservedCellBand(right, bandsById)) ||
      getIdentitySortValue(left) - getIdentitySortValue(right),
  );
  const sharedValues = hoistable.flatMap((field) => {
    const value = findSharedValue(sortedCells, field);
    return value === null ? [] : [{ field, label: toIdentifierColumn(rat, field).label, value }];
  });
  const hoistedFields = new Set(sharedValues.map((shared) => shared.field));
  const columns: EstimatedCellColumn[] = [
    { kind: "band" },
    { kind: "direction" },
    ...CELL_IDENTIFIER_FIELDS[rat].filter((field) => !hoistedFields.has(field)).map((field) => toIdentifierColumn(rat, field)),
    toChannelColumn(rat, channel),
    { kind: "notes" },
  ];

  return { rat, cells: sortedCells, sharedValues, columns: columns.filter((column) => hasColumnContent(column, sortedCells)) };
}

export function listEstimatedCellTables(cells: readonly ObservedCellRecord[], bandsById: ReadonlyMap<number, Band>): EstimatedCellTable[] {
  return RAT_ORDER.flatMap((rat) => {
    const ratCells = cells.filter((cell) => toRatType(cell.rat) === rat);
    return ratCells.length === 0 ? [] : [buildCellTable(rat, ratCells, bandsById)];
  });
}
