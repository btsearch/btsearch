import { bandsForChannel, channelKhz, isChannelValidForBand, nrChannelKhz, resolveCatalogBand } from "./bandCatalog.ts";

function formatMhz(frequencyKhz: number): string {
  const freq = frequencyKhz / 1000;
  const formatted = freq % 1 === 0 ? `${freq}.0` : freq.toFixed(2).replace(/0+$/, "");
  return `${formatted} MHz`;
}

export function calcExactFrequency(rat: string, bandValue: number, arfcn: number | null | undefined, duplex?: string | null): string | null {
  if (arfcn === null || arfcn === undefined || bandValue === 0) return null;
  if (rat !== "UMTS" && rat !== "LTE" && rat !== "NR") return null;

  if (rat === "NR") {
    const frequencyKhz = nrChannelKhz(arfcn);
    return frequencyKhz === null ? null : formatMhz(frequencyKhz);
  }

  const labelled = resolveCatalogBand({ rat, value: bandValue, duplex });
  const candidates = bandsForChannel(rat, arfcn);
  const band = candidates.find((candidate) => candidate.code === labelled?.code) ?? candidates[0];
  if (!band) return null;

  const frequencyKhz = channelKhz(band, arfcn);
  return frequencyKhz === null ? null : formatMhz(frequencyKhz);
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
