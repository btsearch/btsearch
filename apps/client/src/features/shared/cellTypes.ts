import { CELL_TYPE_SHORT_LABELS } from "@openbts/shared/cellTypes";
import type { CellType } from "@openbts/shared/contract";

import type { CellType as LegacyCellType } from "@/types/station";

export const CELL_TYPE_LABELS = CELL_TYPE_SHORT_LABELS;

export const CELL_TYPE_I18N_KEY: Record<LegacyCellType, string> = {
  MACROCELL: "cellTypes.macrocell",
  MICROCELL: "cellTypes.microcell",
  PICOCELL: "cellTypes.picocell",
  FEMTOCELL: "cellTypes.femtocell",
};

export const LEGACY_CELL_TYPES: Record<CellType, LegacyCellType> = { macro: "MACROCELL", micro: "MICROCELL", pico: "PICOCELL", femto: "FEMTOCELL" };
export const CELL_TYPES_BY_LEGACY: Record<LegacyCellType, CellType> = {
  MACROCELL: "macro",
  MICROCELL: "micro",
  PICOCELL: "pico",
  FEMTOCELL: "femto",
};
