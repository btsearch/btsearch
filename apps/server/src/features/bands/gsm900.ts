import { bands } from "@openbts/drizzle";
import { E_GSM900_CODE, P_GSM900_CODE, isEGsmBand } from "@openbts/shared/contract/constants";
import { and, eq, inArray } from "drizzle-orm";

import db from "../../database/psql.js";
import type { DbTx } from "../../types/global.js";
import type { BandRow } from "./serialize.js";

export type Gsm900Bands = { pGsm?: BandRow; eGsm?: BandRow };

export async function loadGsm900Bands(reader: Pick<DbTx, "select"> = db): Promise<Gsm900Bands> {
  const rows = await reader
    .select()
    .from(bands)
    .where(and(inArray(bands.code, [P_GSM900_CODE, E_GSM900_CODE]), eq(bands.variant, "commercial")));
  return { pGsm: rows.find((band) => !isEGsmBand(band)), eGsm: rows.find((band) => isEGsmBand(band)) };
}
