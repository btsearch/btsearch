import { bandsForChannel, channelKhz, isChannelValidForBand, nrChannelKhz, resolveCatalogBand } from "./bandCatalog.ts";

export function calcChannelFrequencyKhz(rat: string, bandValue: number, arfcn: number | null | undefined, duplex?: string | null): number | null {
  if (arfcn === null || arfcn === undefined) return null;
  if (rat === "NR") return nrChannelKhz(arfcn);
  if (bandValue === 0 || (rat !== "UMTS" && rat !== "LTE")) return null;

  const labelled = resolveCatalogBand({ rat, value: bandValue, duplex });
  const candidates = bandsForChannel(rat, arfcn);
  const band = candidates.find((candidate) => candidate.code === labelled?.code) ?? candidates[0];
  if (!band) return null;

  return channelKhz(band, arfcn);
}

/**
 * Validates that the given ARFCN falls within the expected range for the specified band
 * @param rat - "UMTS", "LTE", "NR"
 * @param bandFreqValue - Band frequency value
 * @param arfcn - The ARFCN/EARFCN/NR-ARFCN to validate
 * @param duplex - "FDD" or "TDD" (required to distinguish e.g. B7 vs B38 at 2600 MHz)
 */
export function isARFCNValidForBand(rat: string, bandFreqValue: number, arfcn: number, duplex?: string | null): boolean {
  return isChannelValidForBand({ rat, value: bandFreqValue, duplex }, arfcn);
}
