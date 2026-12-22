import {
  CELL_RATS,
  type CellRat,
  HIGHEST_LEVEL_BUCKET,
  LEVEL_BUCKET_DB,
  LOWEST_LEVEL_BUCKET_DBM,
  LOWEST_SINR_BUCKET_DB,
  SINR_BUCKET_DB,
} from "@openbts/shared/contract/constants";
import type { ExpressionSpecification } from "maplibre-gl";

import {
  type CrowdTheme,
  LEVEL_COLORS,
  LEVEL_CUTS_DBM_BY_RAT,
  MY_TRAIL_BUCKETS,
  MY_TRAIL_COLORS,
  NO_SINR_COLORS,
  NO_SINR_OPACITY,
  SINR_CUTS_DB,
  toRgba,
} from "./palette";

type ColorOutput = string | ExpressionSpecification;

export const SHOWN_SQUARE_OPACITY = 0.85;
const LOWEST_LEVEL_ALPHA = 0.18;
const LEVEL_ALPHA_STEP = 0.1;
const RAT_OF_TILES_CACHED_WITHOUT_RAT: CellRat = "umts";

export function matchNumber(property: string, cases: readonly (readonly [number, ColorOutput])[], fallback: string): ExpressionSpecification {
  if (cases.length === 0) return ["to-color", fallback];
  return ["match", ["get", property], ...cases.flat(), fallback] as unknown as ExpressionSpecification;
}

function bucketSteps(
  property: string,
  cuts: readonly number[],
  lowest: number,
  bucketSize: number,
  colors: readonly string[],
): ExpressionSpecification {
  const stops = cuts.flatMap((cut, index) => [(cut - lowest) / bucketSize + 1, colors[index + 1]]);
  return ["step", ["get", property], colors[0], ...stops] as unknown as ExpressionSpecification;
}

function levelSteps(rat: CellRat, colors: readonly string[]): ExpressionSpecification {
  return bucketSteps("level", LEVEL_CUTS_DBM_BY_RAT[rat], LOWEST_LEVEL_BUCKET_DBM[rat], LEVEL_BUCKET_DB, colors);
}

export function levelColorByRat(theme: CrowdTheme): ExpressionSpecification {
  const colors = LEVEL_COLORS[theme];
  const byRat = CELL_RATS.flatMap((rat) => [rat, levelSteps(rat, colors)]);
  return ["match", ["get", "rat"], ...byRat, levelSteps(RAT_OF_TILES_CACHED_WITHOUT_RAT, colors)] as unknown as ExpressionSpecification;
}

export function sinrColor(theme: CrowdTheme): ExpressionSpecification {
  const noSinr = toRgba(NO_SINR_COLORS[theme], NO_SINR_OPACITY / SHOWN_SQUARE_OPACITY);
  return ["case", ["has", "sinr"], bucketSteps("sinr", SINR_CUTS_DB, LOWEST_SINR_BUCKET_DB, SINR_BUCKET_DB, LEVEL_COLORS[theme]), noSinr];
}

export function myTrailColor(theme: CrowdTheme): ExpressionSpecification {
  const color = MY_TRAIL_COLORS[theme];
  const [few, some, many] = MY_TRAIL_BUCKETS;
  return [
    "step",
    ["get", "samples"],
    toRgba(color, few.alpha),
    some.minSamples,
    toRgba(color, some.alpha),
    many.minSamples,
    toRgba(color, many.alpha),
  ];
}

export function cellLevelColor(color: string): ExpressionSpecification {
  return [
    "interpolate",
    ["linear"],
    ["get", "level"],
    0,
    toRgba(color, LOWEST_LEVEL_ALPHA),
    HIGHEST_LEVEL_BUCKET,
    toRgba(color, LOWEST_LEVEL_ALPHA + HIGHEST_LEVEL_BUCKET * LEVEL_ALPHA_STEP),
  ];
}
