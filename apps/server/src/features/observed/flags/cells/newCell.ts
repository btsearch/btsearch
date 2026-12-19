import { cellNetworks, cells, observedCellValues, observedCells } from "@openbts/drizzle";
import { CID_RANGE, DEFAULT_GNBID_LENGTH } from "@openbts/shared/contract";
import type { CellApplyNewCell, CellType, CountryFeatures } from "@openbts/shared/contract";
import { and, eq, inArray } from "drizzle-orm";

import { unique } from "../../../../lib/collections.js";
import type { DbTx } from "../../../../types/global.js";
import type { BandRow } from "../../../bands/serialize.js";
import { cellNetworkCodes } from "../../../cells/networks.js";
import { type KnownPlmns, extraCodeLimit } from "../../../cells/networkWrites.js";
import { disabledCountryFeatures } from "../../../stations/countryFeatures.js";
import { CELL_TYPES } from "../../../stations/serialize.js";
import { bandsHolding } from "../../bandPlans.js";
import { CELLS_PER_ENB, MATCHED_FIELDS, type MatchedField, NCI_BITS, gnbidOf, isMatchedField } from "../../cells/identity.js";
import { narrowestBand } from "../bands.js";
import { confirmedListings, isSameCountry, knownCode } from "./networks.js";
import { type Sighting, latestConfirmedValue } from "./sightings.js";

export type NewCellSource = {
  rat: BandRow["rat"];
  plmn: string;
  cellKey: number;
  isConfirmed: true;
  values: readonly (Sighting & { field: MatchedField; value: number })[];
  listedNetworks: readonly (Sighting & { plmn: string })[];
};
export type StationCellType = { rat: BandRow["rat"]; cellType: CellType | null };
export type NewCellStation = {
  ownerCode: string | undefined;
  countryCode: string | null;
  planBands: readonly BandRow[];
  features?: Readonly<CountryFeatures>;
  cellTypes: readonly StationCellType[];
};
export type NewCellContext = { known: KnownPlmns; gnbidLengths: ReadonlyMap<string, number> };

export async function loadObservedCellValues(tx: DbTx, observedCellIds: readonly number[]): Promise<NewCellSource["values"]> {
  const rows = await tx
    .select({
      observedCellId: observedCellValues.observedCellId,
      observedSiteId: observedCells.observedSiteId,
      field: observedCellValues.field,
      value: observedCellValues.value,
      sampleCount: observedCellValues.sampleCount,
      contributorBits: observedCellValues.contributorBits,
      lastSeenOn: observedCellValues.lastSeenOn,
    })
    .from(observedCellValues)
    .innerJoin(observedCells, eq(observedCells.id, observedCellValues.observedCellId))
    .where(and(inArray(observedCellValues.observedCellId, [...observedCellIds]), inArray(observedCellValues.field, [...MATCHED_FIELDS])));
  return rows.flatMap(({ field, ...row }) => (isMatchedField(field) ? [{ ...row, field }] : []));
}

export async function loadListedNetworksByObservedCellId(tx: DbTx, observedCellIds: readonly number[]): Promise<NewCellSource["listedNetworks"]> {
  return tx
    .select({
      observedCellId: cellNetworks.observedCellId,
      observedSiteId: observedCells.observedSiteId,
      plmn: cellNetworks.plmn,
      sampleCount: cellNetworks.sampleCount,
      contributorBits: cellNetworks.contributorBits,
      lastSeenOn: cellNetworks.lastSeenOn,
    })
    .from(cellNetworks)
    .innerJoin(observedCells, eq(observedCells.id, cellNetworks.observedCellId))
    .where(inArray(cellNetworks.observedCellId, [...observedCellIds]));
}

export async function loadStationCellTypes(tx: DbTx, stationIds: readonly number[]): Promise<Map<number, StationCellType[]>> {
  if (stationIds.length === 0) return new Map();

  const rows = await tx
    .selectDistinct({ stationId: cells.station_id, rat: cells.rat, type: cells.type })
    .from(cells)
    .where(inArray(cells.station_id, [...stationIds]));
  return new Map(
    [...Map.groupBy(rows, (row) => row.stationId)].map(([stationId, stationCells]) => [
      stationId,
      stationCells.map(({ rat, type }) => ({ rat, cellType: type === null ? null : CELL_TYPES[type] })),
    ]),
  );
}

function sharedCellType(cellTypes: readonly (CellType | null)[]): CellType | null {
  const distinct = new Set(cellTypes);
  const [cellType = null] = distinct;
  return distinct.size === 1 ? cellType : null;
}

function cellTypeOf(rat: NewCellSource["rat"], cellTypes: readonly StationCellType[]): CellType | null {
  if (cellTypes.length === 0) return "macro";
  const sameRat = cellTypes.filter((cell) => cell.rat === rat);
  return sharedCellType((sameRat.length > 0 ? sameRat : cellTypes).map((cell) => cell.cellType));
}

function latestOf(source: NewCellSource, field: MatchedField): number | null {
  const seen = source.values.filter((value) => value.field === field);
  return latestConfirmedValue(seen, () => source.isConfirmed);
}

function networksOf(source: NewCellSource, station: NewCellStation, known: KnownPlmns): string[] {
  const listed = confirmedListings(source.listedNetworks, "", () => source.isConfirmed).toSorted((a, b) => b.seen.samples - a.seen.samples);
  const byEvidence = [source.plmn, ...listed.map(({ code }) => code)];
  const guests = unique(
    byEvidence.map((code) => {
      const network = knownCode(code, known);
      const isGuest = network !== undefined && network !== station.ownerCode && isSameCountry(network, station.countryCode, known);
      return isGuest ? network : null;
    }),
  );
  return cellNetworkCodes(station.ownerCode, guests.slice(0, extraCodeLimit(source.rat, station.countryCode)).toSorted());
}

export function buildNewCell(source: NewCellSource, station: NewCellStation, { known, gnbidLengths }: NewCellContext): CellApplyNewCell | null {
  const channel = latestOf(source, "channel");
  const band = channel === null ? undefined : narrowestBand(bandsHolding(source.rat, channel, station.planBands));
  if (channel === null || band === undefined) return null;

  const areaCode = latestOf(source, "areaCode");
  const pci = latestOf(source, "pci");
  const plmns = networksOf(source, station, known);
  const features = station.features ?? disabledCountryFeatures;
  const cellType = cellTypeOf(source.rat, station.cellTypes);
  const cellTypeField = cellType === null ? {} : { cellType };
  if (source.rat === "GSM") {
    const lac = Math.floor(source.cellKey / CID_RANGE);
    return { rat: "gsm", bandId: band.id, lac, cid: source.cellKey % CID_RANGE, ...(features.bsic ? { bsic: pci } : {}), plmns, ...cellTypeField };
  }
  if (source.rat === "UMTS") {
    const rnc = Math.floor(source.cellKey / CID_RANGE);
    return {
      rat: "umts",
      bandId: band.id,
      lac: areaCode,
      rnc,
      cid: source.cellKey % CID_RANGE,
      ...(features.psc ? { psc: pci } : {}),
      uarfcn: channel,
      plmns,
      ...cellTypeField,
    };
  }
  if (source.rat === "LTE") {
    const enbid = Math.floor(source.cellKey / CELLS_PER_ENB);
    return { rat: "lte", bandId: band.id, tac: areaCode, enbid, clid: source.cellKey % CELLS_PER_ENB, pci, earfcn: channel, plmns, ...cellTypeField };
  }
  if (source.rat === "NR") {
    const gnbidLength = gnbidLengths.get(source.plmn) ?? DEFAULT_GNBID_LENGTH;
    const gnbid = gnbidOf(source.cellKey, gnbidLength);
    const clid = source.cellKey - gnbid * 2 ** (NCI_BITS - gnbidLength);
    return { rat: "nr", bandId: band.id, mode: "sa", tac: areaCode, gnbid, gnbidLength, clid, pci, arfcn: channel, plmns, ...cellTypeField };
  }
  return null;
}
