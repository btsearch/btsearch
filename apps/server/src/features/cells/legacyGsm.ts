import { gsmCells } from "@openbts/drizzle";
import { isEGsmBand } from "@openbts/shared/contract/constants";
import { createSelectSchema } from "drizzle-orm/zod";
import { z } from "zod/v4";

import { type Gsm900Bands, loadGsm900Bands } from "../bands/gsm900.js";
import type { BandRow } from "../bands/serialize.js";
import { gsmInsertSchema, gsmUpdateSchema } from "./ratCellSchemas.js";

type LegacyCell = { rat?: string; band_id?: number; band?: BandRow | null; gsm?: object | null; details?: unknown };
type StoredCell = { rat: string; band_id: number };
type WithFlag<Details> = Details extends object ? Details & { e_gsm: boolean } : Details;
type WithLegacyGsm<Cell> = { [Key in keyof Cell]: Key extends "gsm" ? WithFlag<Cell[Key]> : Cell[Key] };

export const legacyGsmFields = { e_gsm: z.boolean().nullable().optional() };
export const legacyGsmCellSchema = createSelectSchema(gsmCells).omit({ cell_id: true }).extend({ e_gsm: z.boolean().nullable() });
export const legacyGsmInsertSchema = gsmInsertSchema.extend(legacyGsmFields);
export const legacyGsmUpdateSchema = gsmUpdateSchema.extend(legacyGsmFields);

export async function loadLegacyGsmBands(cells: readonly LegacyCell[]): Promise<Gsm900Bands> {
  const needsBands = cells.some((cell) => cell.rat === "GSM" && (!cell.band || isEGsmBand(cell.band)));
  return needsBands ? loadGsm900Bands() : {};
}

export function toLegacyCell<Cell extends LegacyCell>(cell: Cell, { pGsm, eGsm }: Gsm900Bands): WithLegacyGsm<Cell> {
  if (cell.rat !== "GSM") return cell as WithLegacyGsm<Cell>;

  const isEGsm = isEGsmBand(cell.band) || (eGsm !== undefined && cell.band_id === eGsm.id);
  const withFlag = (details: object) => (isEGsm ? { ...details, e_gsm: true } : { e_gsm: false, ...details });
  const legacy: LegacyCell = { ...cell };
  if (isEGsm && pGsm) {
    if (cell.band) legacy.band = pGsm;
    if (cell.band_id !== undefined) legacy.band_id = pGsm.id;
  }
  if (cell.gsm) legacy.gsm = withFlag(cell.gsm);
  if (cell.details) legacy.details = withFlag(cell.details);
  return legacy as WithLegacyGsm<Cell>;
}

export function fromLegacyCell<Cell extends LegacyCell>(cell: Cell, { pGsm, eGsm }: Gsm900Bands, stored?: StoredCell): Cell {
  if ((stored ?? cell).rat !== "GSM") return cell;

  const { e_gsm: flag, ...details } = (cell.details ?? {}) as { e_gsm?: unknown };
  if (flag !== undefined && flag !== null && typeof flag !== "boolean") return cell;

  const translated = cell.details ? { ...cell, details } : cell;
  const bandId = cell.band_id ?? stored?.band_id;
  const isUntouched = cell.band_id === undefined && flag === undefined;
  if (isUntouched || !pGsm || !eGsm || (bandId !== pGsm.id && bandId !== eGsm.id)) return translated;

  const isEGsm = flag === undefined ? cell.band_id === eGsm.id || stored?.band_id === eGsm.id : flag === true;
  return { ...translated, band_id: isEGsm ? eGsm.id : pGsm.id };
}
