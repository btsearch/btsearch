import type { CellRat } from "@openbts/shared/contract/constants";

export type CrowdTheme = "light" | "dark";

export const LEVEL_COLORS: Record<CrowdTheme, readonly string[]> = {
  light: ["#d13f45", "#c95d00", "#a87f00", "#2e9a45", "#0d6b3e"],
  dark: ["#e5484d", "#f2890d", "#f7be1d", "#6ee07e", "#1e9e55"],
};

export const NO_SINR_COLORS: Record<CrowdTheme, string> = { light: "#9aa0a3", dark: "#5c6366" };
export const NO_SINR_OPACITY = 0.7;

export const MY_TRAIL_COLORS: Record<CrowdTheme, string> = { light: "#6250d6", dark: "#9085e9" };

export const MUTED_MARK_COLORS: Record<CrowdTheme, string> = { light: "#636a6d", dark: "#8f9597" };

export const EDGE_COLORS: Record<CrowdTheme, string> = { light: "#04080b", dark: "#f3f5f7" };

const DIRECTION_COLORS: Record<CrowdTheme, readonly string[]> = {
  light: ["#2a78d6", "#eb6834", "#1baf7a", "#8e0d39", "#43309a", "#b28dcd"],
  dark: ["#3987e5", "#d95926", "#199e70", "#b22578", "#6e41db", "#d19ff5"],
};
const DIRECTION_COLOR_COUNT = DIRECTION_COLORS.light.length;

export const LEVEL_CUTS_DBM_BY_RAT: Record<CellRat, readonly number[]> = {
  gsm: [-100, -90, -80, -70],
  umts: [-120, -100, -80, -60],
  lte: [-115, -105, -95, -85],
  nr: [-115, -105, -95, -85],
};

export const SINR_CUTS_DB: readonly number[] = [0, 5, 15, 20];

export const MY_TRAIL_BUCKETS = [
  { minSamples: 1, label: "1-9", alpha: 0.35 },
  { minSamples: 10, label: "10-49", alpha: 0.65 },
  { minSamples: 50, label: "50+", alpha: 0.95 },
] as const;

export function directionColorIndex(direction: number, directionCount: number): number {
  const endsNextToFirst = directionCount > DIRECTION_COLOR_COUNT && directionCount % DIRECTION_COLOR_COUNT === 1;
  return direction % (endsNextToFirst ? DIRECTION_COLOR_COUNT - 1 : DIRECTION_COLOR_COUNT);
}

export function getSectorColor(colorIndex: number | null, theme: CrowdTheme): string {
  return colorIndex === null ? MUTED_MARK_COLORS[theme] : DIRECTION_COLORS[theme][colorIndex];
}

export function toRgba(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255},${(value >> 8) & 255},${value & 255},${alpha})`;
}
