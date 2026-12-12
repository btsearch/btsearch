import type { Structure, StructureType } from "@openbts/shared/contract";

import { getStructureTypeKey } from "@/features/station-details/station/utils/structure";

export type ListRowStructure = {
  type: StructureType | null;
  typeKey: string | null;
  ownerName: string | null;
  note: string | null;
};

const STRUCTURE_TYPE_WORDS: Record<StructureType, StructureType> = {
  latticeTower: "latticeTower",
  tubularTower: "tubularTower",
  concreteTower: "concreteTower",
  tower: "tower",
  mast: "mast",
  rooftopMast: "rooftopMast",
  rooftop: "rooftop",
  buildingTower: "buildingTower",
  facade: "facade",
  chimney: "chimney",
  church: "church",
  waterTower: "waterTower",
  floodlightTower: "floodlightTower",
  silo: "silo",
  pole: "pole",
  advertisingPylon: "advertisingPylon",
  relocatableMast: "relocatableMast",
  mobileMast: "mobileMast",
  tunnel: "tunnel",
  indoor: "indoor",
};

export const LIST_STRUCTURE_TYPES: readonly StructureType[] = Object.values(STRUCTURE_TYPE_WORDS);
export const COMMON_STRUCTURE_TYPES: readonly StructureType[] = ["latticeTower", "tower", "rooftop", "church", "chimney"];
export const UNKNOWN_STRUCTURE_TYPE_WORD = "unknown";

const NO_STRUCTURE: ListRowStructure = {
  type: null,
  typeKey: null,
  ownerName: null,
  note: null,
};

export function toShownText(text: string | null | undefined): string | null {
  const shownText = text?.trim() ?? "";
  return shownText === "" ? null : shownText;
}

export function toListRowStructure(structure: Structure | null | undefined): ListRowStructure {
  if (structure === null || structure === undefined) return NO_STRUCTURE;

  const ownerName = toShownText(structure.owner?.name);
  const note = toShownText(structure.note);

  return {
    type: structure.type,
    typeKey: structure.type === null ? null : getStructureTypeKey(structure.type),
    ownerName,
    note,
  };
}
