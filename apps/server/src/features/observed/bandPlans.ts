import { bands, countryBands } from "@openbts/drizzle";
import { type ChannelRange, channelRanges, resolveCatalogBand } from "@openbts/shared/bandCatalog";
import { E_GSM900_CODE, P_GSM900_CODE, isEGsmBand } from "@openbts/shared/contract/constants";
import { eq, inArray } from "drizzle-orm";

import db from "../../database/psql.js";
import { unique } from "../../lib/collections.js";
import type { BandRow } from "../bands/serialize.js";
import { isUnknownBand } from "../bands/unknown.js";

type DatabaseRat = BandRow["rat"];

export type PlannedBand = { id: number; rat: DatabaseRat; ranges: ChannelRange[] };
type ChannelBand = { rat: DatabaseRat; firstChannel: number; lastChannel: number; bandId: number };

const GSM900_RANGES: ChannelRange[] = [
  [0, 124],
  [975, 1023],
];
const E_GSM_ONLY_RANGES: ChannelRange[] = [
  [0, 0],
  [975, 1023],
];
const RAILWAY_ONLY_RANGES: Record<string, ChannelRange[]> = {
  "R-GSM900": [[955, 974]],
  "ER-GSM900": [[940, 974]],
};

export async function loadBandPlans(countryCodes?: readonly string[]): Promise<Map<string, BandRow[]>> {
  if (countryCodes?.length === 0) return new Map();

  const rows = await db
    .select({ countryCode: countryBands.countryCode, band: bands })
    .from(countryBands)
    .innerJoin(bands, eq(bands.id, countryBands.bandId))
    .where(countryCodes ? inArray(countryBands.countryCode, [...countryCodes]) : undefined);
  return new Map([...Map.groupBy(rows, (row) => row.countryCode)].map(([countryCode, planned]) => [countryCode, planned.map((row) => row.band)]));
}

function isCommercialGsm900(band: BandRow): boolean {
  const code = resolveCatalogBand(band)?.code;
  return band.variant === "commercial" && (code === P_GSM900_CODE || code === E_GSM900_CODE);
}

export function channelRangesOf(band: BandRow, plan: readonly BandRow[]): ChannelRange[] {
  const catalog = isUnknownBand(band) ? null : resolveCatalogBand(band);
  if (catalog === null) return [];
  const railwayOnly = band.variant === "railway" ? RAILWAY_ONLY_RANGES[catalog.code] : undefined;
  if (railwayOnly && plan.some(isCommercialGsm900)) return railwayOnly;
  if (!isCommercialGsm900(band)) return channelRanges(catalog);

  const hasBothGsm900Bands = plan.some((other) => isCommercialGsm900(other) && resolveCatalogBand(other)?.code !== catalog.code);
  if (!hasBothGsm900Bands) return GSM900_RANGES;
  return isEGsmBand(catalog) ? E_GSM_ONLY_RANGES : channelRanges(catalog);
}

export function bandsHolding(rat: DatabaseRat, channel: number, candidates: readonly BandRow[]): BandRow[] {
  return candidates.filter(
    (band) => band.rat === rat && channelRangesOf(band, candidates).some(([first, last]) => channel >= first && channel <= last),
  );
}

export function bandOfChannel(rat: DatabaseRat, channel: number, plan: readonly BandRow[]): number | null {
  const [only, ...others] = bandsHolding(rat, channel, plan);
  return only && others.length === 0 ? only.id : null;
}

export function toPlannedBand(band: BandRow, plan: readonly BandRow[] = [band]): PlannedBand[] {
  const ranges = channelRangesOf(band, plan);
  return ranges.length > 0 ? [{ id: band.id, rat: band.rat, ranges }] : [];
}

export function channelBandIntervals(plan: readonly BandRow[]): ChannelBand[] {
  const spans = plan
    .flatMap((band) => toPlannedBand(band, plan))
    .flatMap((band) => band.ranges.map(([first, last]) => ({ rat: band.rat, bandId: band.id, first, last })));
  return [...Map.groupBy(spans, (span) => span.rat)].flatMap(([rat, ratSpans]) => {
    const edges = unique(ratSpans.flatMap((span) => [span.first, span.last + 1])).toSorted((a, b) => a - b);
    return edges.slice(0, -1).flatMap((firstChannel, index): ChannelBand[] => {
      const lastChannel = edges[index + 1]! - 1;
      const holders = unique(ratSpans.filter((span) => span.first <= firstChannel && span.last >= lastChannel).map((span) => span.bandId));
      return holders.length === 1 ? [{ rat, firstChannel, lastChannel, bandId: holders[0]! }] : [];
    });
  });
}
