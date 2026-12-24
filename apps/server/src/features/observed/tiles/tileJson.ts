import {
  CELL_RATS,
  HIGHEST_LEVEL_BUCKET,
  HIGHEST_SINR_BUCKET,
  LEVEL_BUCKET_DB,
  LOWEST_LEVEL_BUCKET_DBM,
  LOWEST_SINR_BUCKET_DB,
  SINR_BUCKET_DB,
  UNKNOWN_BAND,
} from "@openbts/shared/contract";
import type { CellRat, CoverageTileQuery, MyTrailTileQuery, TileJson, TrailTileQuery } from "@openbts/shared/contract";

import { baseUrl } from "../../../config.js";
import { APP_NAME } from "../../../constants.js";
import { COVERAGE_MIN_ZOOM, NSA_COVERAGE_MAX_ZOOM, PERSON_TRAIL_MAX_ZOOM, TILE_JSON_MAX_ZOOM, TRAIL_MIN_ZOOM } from "./vectorTiles.js";

export type TileAudience = "public" | "staff";

type TileQuery = [name: string, values: readonly (string | number)[] | undefined][];

const ATTRIBUTION = `© ${APP_NAME} contributors, ODbL`;
const RAT_FIELD = "String: gsm, umts, lte or nr";
const SAMPLES_FIELD = "Number: capped at 100";
const LAST_SEEN_FIELD = "String: the last day it was measured, as YYYY-MM-DD";
const LEVEL_RANGES_TEXT = `${levelRangeText("GSM RSSI and UMTS RSCP", "gsm")}. ${levelRangeText("LTE and NR RSRP", "lte")}`;
const SINR_RANGE_TEXT = bucketRangeText(LOWEST_SINR_BUCKET_DB, SINR_BUCKET_DB, HIGHEST_SINR_BUCKET, "dB");

const TRAIL_FIELDS = {
  operatorId: "Number: the operator whose network served",
  rat: RAT_FIELD,
  bandId: "Number: the band of the country's band plan that holds the channel. Missing when no single band of the plan holds it",
  level: `Number: 0 to ${HIGHEST_LEVEL_BUCKET}, the ${LEVEL_BUCKET_DB}-dB bucket that 90% of the samples reach or beat. ${LEVEL_RANGES_TEXT}`,
  samples: SAMPLES_FIELD,
  lastSeenOn: LAST_SEEN_FIELD,
};

const MY_TRAIL_FIELDS = {
  plmn: "String: the network code your phone read",
  operatorId: "Number: the operator of that network. Missing when the database does not know the network",
  rat: RAT_FIELD,
  samples: SAMPLES_FIELD,
  lastSeenOn: LAST_SEEN_FIELD,
};

const COVERAGE_FIELDS = {
  observedCellId: "Number: the cell that served most here, or with the most samples where none served. Also the feature id",
  rat: RAT_FIELD,
  level: `Number: 0 to ${HIGHEST_LEVEL_BUCKET}, the ${LEVEL_BUCKET_DB}-dB bucket that 90% of that cell's samples reach or beat, from their mean and spread. ${LEVEL_RANGES_TEXT}`,
  sinr: `Number: 0 to ${HIGHEST_SINR_BUCKET}, that cell's SINR in ${SINR_BUCKET_DB}-dB buckets worked out the same way. ${SINR_RANGE_TEXT}. Missing where no reading had one`,
  servingShare: "Number: 0 to 1, that cell's share of the requested cells' serving weight here",
  samples: "Number: that cell's samples here, capped at 100",
  cellCount: "Number: how many of the requested cells were measured here",
  lastSeenOn: "String: the last day that cell was measured here, as YYYY-MM-DD",
};

const NSA_COVERAGE_FIELDS = {
  cellId: "Number: the cell with the most samples here. Also the feature id",
  rat: "String: always nr",
  level: `Number: 0 to ${HIGHEST_LEVEL_BUCKET}, the ${LEVEL_BUCKET_DB}-dB bucket of that cell's mean level here. ${levelRangeText("NR RSRP", "nr")}`,
  samples: COVERAGE_FIELDS.samples,
  cellCount: COVERAGE_FIELDS.cellCount,
  lastSeenOn: COVERAGE_FIELDS.lastSeenOn,
};

const COVERAGE_TILES = {
  public: { name: "Coverage", path: "observed/coverage" },
  staff: { name: "Coverage for editors", path: "observed/coverage/staff" },
  mine: { name: "Coverage with your sites", path: "observed/coverage/mine" },
};

function bucketRangeText(lowest: number, step: number, highest: number, unit: string): string {
  return `0 is below ${lowest} ${unit} and ${highest} is ${lowest + (highest - 1) * step} ${unit} and above`;
}

function levelRangeText(measures: string, rat: CellRat): string {
  return `For ${measures}, ${bucketRangeText(LOWEST_LEVEL_BUCKET_DBM[rat], LEVEL_BUCKET_DB, HIGHEST_LEVEL_BUCKET, "dBm")}`;
}

function sortedIds(ids: readonly number[]): number[] {
  return [...new Set(ids)].toSorted((a, b) => a - b);
}

function sortedRats(rats: TrailTileQuery["rats"]): string[] | undefined {
  return rats ? CELL_RATS.filter((rat) => rats.includes(rat)) : undefined;
}

function tileAddress(path: string, query: TileQuery): string {
  const parts = query.flatMap(([name, values]) => (values === undefined ? [] : [`${name}=${values.join(",")}`]));
  return `${baseUrl}/api/v2/${path}/{z}/{x}/{y}?${parts.join("&")}`;
}

function tileJsonOf(
  name: string,
  path: string,
  query: TileQuery,
  zooms: Pick<TileJson, "minzoom" | "maxzoom">,
  layer: TileJson["vector_layers"][number],
): TileJson {
  return { tilejson: "3.0.0", name, attribution: ATTRIBUTION, tiles: [tileAddress(path, query)], ...zooms, vector_layers: [layer] };
}

export function trailTileJson(query: TrailTileQuery, audience: TileAudience): TileJson {
  const bandIds = query.bandIds
    ? [
        ...sortedIds(query.bandIds.filter((band): band is number => band !== UNKNOWN_BAND)),
        ...(query.bandIds.includes(UNKNOWN_BAND) ? [UNKNOWN_BAND] : []),
      ]
    : undefined;
  return tileJsonOf(
    audience === "public" ? "Trails" : "Trails with every country",
    audience === "public" ? "observed/trails" : "observed/trails/staff",
    [
      ["operatorIds", sortedIds(query.operatorIds)],
      ["rats", sortedRats(query.rats)],
      ["bandIds", bandIds],
    ],
    { minzoom: TRAIL_MIN_ZOOM, maxzoom: TILE_JSON_MAX_ZOOM },
    { id: "trails", fields: TRAIL_FIELDS },
  );
}

export function myTrailTileJson(query: MyTrailTileQuery): TileJson {
  return tileJsonOf(
    "Your trails",
    "observed/trails/mine",
    [
      ["operatorIds", query.operatorIds ? sortedIds(query.operatorIds) : undefined],
      ["rats", sortedRats(query.rats)],
    ],
    { minzoom: TRAIL_MIN_ZOOM, maxzoom: PERSON_TRAIL_MAX_ZOOM },
    { id: "trails", fields: MY_TRAIL_FIELDS },
  );
}

export function coverageTileJson({ observedCellIds, nsaCellIds }: CoverageTileQuery, audience: keyof typeof COVERAGE_TILES): TileJson {
  const { name, path } = COVERAGE_TILES[audience];
  return tileJsonOf(
    name,
    path,
    [
      ["observedCellIds", observedCellIds ? sortedIds(observedCellIds) : undefined],
      ["nsaCellIds", nsaCellIds ? sortedIds(nsaCellIds) : undefined],
    ],
    { minzoom: COVERAGE_MIN_ZOOM, maxzoom: nsaCellIds ? NSA_COVERAGE_MAX_ZOOM : TILE_JSON_MAX_ZOOM },
    { id: "coverage", fields: nsaCellIds ? NSA_COVERAGE_FIELDS : COVERAGE_FIELDS },
  );
}
