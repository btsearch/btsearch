import type { Band, ObservedCarrier, ObservedCarrierSet, ObservedCellRecord } from "@openbts/shared/contract";

import type { StationCell } from "../types";
import { getBandSortValue } from "../utils/bands";

type CarrierBandRow = {
  key: string;
  band: Band | undefined;
  ownPcis: number[];
  otherStationPcis: number[];
};

export type CarrierAggregation = {
  bandCount: number;
  rows: CarrierBandRow[];
};

type CarrierAggregationSource = {
  carrierSets: readonly ObservedCarrierSet[];
  records: readonly ObservedCellRecord[];
  bandsById: ReadonlyMap<number, Band>;
  shownSiteIds: ReadonlySet<number | null>;
  databaseCells: readonly StationCell[];
};

type PciUse = { sampleCount: number; isFromOtherStation: boolean };
type BandUse = { rat: ObservedCarrier["rat"]; band: Band | undefined; pcis: Map<number, PciUse> };

export const NO_AGGREGATIONS: ReadonlyMap<number, CarrierAggregation> = new Map();

function getChannelKey(cell: ObservedCarrier | ObservedCellRecord | StationCell): string | null {
  if (cell.rat === "lte" && cell.earfcn !== null) return `lte:${cell.earfcn}`;
  if (cell.rat === "nr" && cell.arfcn !== null) return `nr:${cell.arfcn}`;
  return null;
}

function getBandKey(bandId: number | null, channelKey: string | null): string {
  return bandId === null ? `unknown:${channelKey}` : String(bandId);
}

function indexPcisByChannel(cells: readonly StationCell[]): Map<string | null, Set<number>> {
  const pcisByChannel = new Map<string | null, Set<number>>();
  for (const cell of cells) {
    const channelKey = getChannelKey(cell);
    if ((cell.rat !== "lte" && cell.rat !== "nr") || cell.pci === null || channelKey === null) continue;
    pcisByChannel.set(channelKey, (pcisByChannel.get(channelKey) ?? new Set()).add(cell.pci));
  }
  return pcisByChannel;
}

function compareBandUses([, left]: [string, BandUse], [, right]: [string, BandUse]): number {
  if (left.rat !== right.rat) return left.rat === "lte" ? -1 : 1;
  return getBandSortValue(left.band) - getBandSortValue(right.band);
}

function toBandRow([key, { band, pcis }]: [string, BandUse]): CarrierBandRow {
  const sorted = [...pcis].sort(([leftPci, left], [rightPci, right]) => right.sampleCount - left.sampleCount || leftPci - rightPci);
  const listPcis = (isFromOtherStation: boolean) => sorted.flatMap(([pci, use]) => (use.isFromOtherStation === isFromOtherStation ? [pci] : []));
  return { key, band, ownPcis: listPcis(false), otherStationPcis: listPcis(true) };
}

export function indexCarrierAggregations({
  carrierSets,
  records,
  bandsById,
  shownSiteIds,
  databaseCells,
}: CarrierAggregationSource): Map<number, CarrierAggregation> {
  const ownCarriers = carrierSets
    .flatMap((set) => set.carriers)
    .filter((carrier) => carrier.observedSiteId !== null && shownSiteIds.has(carrier.observedSiteId));
  const pcisByChannel = indexPcisByChannel(databaseCells);
  for (const measured of [...records, ...ownCarriers]) {
    if ((measured.rat === "lte" || measured.rat === "nr") && measured.pci !== null) pcisByChannel.get(getChannelKey(measured))?.add(measured.pci);
  }
  const aggregations = new Map<number, CarrierAggregation>();

  for (const record of records) {
    const matchedCell = databaseCells.find((cell) => cell.id === record.matchedCellId);
    const primaryChannelKey = getChannelKey(record) ?? (matchedCell === undefined ? null : getChannelKey(matchedCell));
    const bandUses = new Map<string, BandUse>();
    let bandCount = 0;

    for (const { carriers, sampleCount } of carrierSets.filter((set) => set.primaryObservedCellId === record.id)) {
      const setBandKeys = new Set([getBandKey(record.bandId, primaryChannelKey)]);
      for (const carrier of carriers) {
        const channelKey = getChannelKey(carrier);
        if (channelKey === primaryChannelKey) continue;

        const bandKey = getBandKey(carrier.bandId, channelKey);
        const bandUse = bandUses.get(bandKey) ?? {
          rat: carrier.rat,
          band: carrier.bandId === null ? undefined : bandsById.get(carrier.bandId),
          pcis: new Map<number, PciUse>(),
        };
        const pciUse = bandUse.pcis.get(carrier.pci);
        const isOnOtherSite = carrier.observedSiteId !== null && !shownSiteIds.has(carrier.observedSiteId);
        const isUnknownPci = pcisByChannel.get(channelKey)?.has(carrier.pci) === false;
        bandUse.pcis.set(carrier.pci, {
          sampleCount: (pciUse?.sampleCount ?? 0) + sampleCount,
          isFromOtherStation: pciUse?.isFromOtherStation === true || isOnOtherSite || isUnknownPci,
        });
        bandUses.set(bandKey, bandUse);
        setBandKeys.add(bandKey);
      }
      bandCount = Math.max(bandCount, setBandKeys.size);
    }

    if (bandUses.size > 0) aggregations.set(record.id, { bandCount, rows: [...bandUses].sort(compareBandUses).map(toBandRow) });
  }
  return aggregations;
}

export function indexStationAggregations(source: Omit<CarrierAggregationSource, "shownSiteIds">): Map<number, CarrierAggregation> {
  return indexCarrierAggregations({ ...source, shownSiteIds: new Set(source.records.map((record) => record.observedSiteId)) });
}
