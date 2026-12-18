import { calcChannelFrequencyKhz } from "@openbts/shared/frequency";

import type { Band, CellRat } from "../types";
import { DUPLEX_MARKS, UNLABELLED_BAND_MHZ, toRatType } from "./bands";

export function getChannelFrequencyKhz(rat: CellRat, band: Band | undefined, channel: number | null): number | null {
  if (band === undefined) return null;

  const duplex = band.duplex === null ? null : DUPLEX_MARKS[band.duplex];
  return calcChannelFrequencyKhz(toRatType(rat), band.labelMhz ?? UNLABELLED_BAND_MHZ, channel, duplex);
}
