import { COVERAGE_CELL_LIMIT } from "@openbts/shared/contract";
import type { RequestParameters } from "maplibre-gl";

import { API_V2_BASE } from "@/lib/api";

export type TileAccess = "public" | "staff" | "mine";

export type CoverageCellsParam = "observedCellIds" | "nsaCellIds";

export type TrailTiles = { kind: TileAccess; operatorId: number };

export const TRAILS_SOURCE_LAYER = "trails";
export const COVERAGE_SOURCE_LAYER = "coverage";
export const COVERAGE_MIN_ZOOM = 12;

const TRAIL_PATHS: Record<TileAccess, string> = { public: "observed/trails", staff: "observed/trails/staff", mine: "observed/trails/mine" };
const COVERAGE_PATHS: Record<TileAccess, string> = { public: "observed/coverage", staff: "observed/coverage/staff", mine: "observed/coverage/mine" };
const PRIVATE_TILE_ACCESS: readonly TileAccess[] = ["staff", "mine"];
const PRIVATE_TILE_PREFIXES = [TRAIL_PATHS, COVERAGE_PATHS].flatMap((paths) =>
  PRIVATE_TILE_ACCESS.map((access) => `${API_V2_BASE}/${paths[access]}/`),
);

export function getTrailTileJsonUrl({ kind, operatorId }: TrailTiles): string {
  return `${API_V2_BASE}/${TRAIL_PATHS[kind]}/tilejson?operatorIds=${operatorId}`;
}

export function getCoverageTileJsonUrl(cellIds: readonly number[], access: TileAccess, cellsParam: CoverageCellsParam = "observedCellIds"): string {
  const sortedIds = [...new Set(cellIds)].sort((left, right) => left - right).slice(0, COVERAGE_CELL_LIMIT);
  return `${API_V2_BASE}/${COVERAGE_PATHS[access]}/tilejson?${cellsParam}=${sortedIds.join(",")}`;
}

export function transformCrowdTileRequest(url: string): RequestParameters | undefined {
  return PRIVATE_TILE_PREFIXES.some((prefix) => url.startsWith(prefix)) ? { url, credentials: "include" } : undefined;
}
