import { type CellRat, HIGHEST_SINR_BUCKET, LOWEST_SINR_BUCKET_DB, SINR_BUCKET_DB } from "@openbts/shared/contract/constants";

export type CrowdTheme = "light" | "dark";

type ColorsPerBucket<Highest extends number, Colors extends string[] = [string]> = Colors["length"] extends Highest
  ? readonly [...Colors, string]
  : ColorsPerBucket<Highest, [...Colors, string]>;

export const LEVEL_COLORS: Record<CrowdTheme, readonly string[]> = {
  light: ["#d13f45", "#c95d00", "#a87f00", "#2e9a45", "#0d6b3e"],
  dark: ["#e5484d", "#f2890d", "#f7be1d", "#6ee07e", "#1e9e55"],
};

export const SINR_COLORS: Record<CrowdTheme, ColorsPerBucket<typeof HIGHEST_SINR_BUCKET>> = {
  light: ["#fe8c2c", "#e87802", "#cc6904", "#b25b00", "#984d01", "#7e3f02"],
  dark: ["#874300", "#a65402", "#c76600", "#e87802", "#fe933f", "#ffb98a"],
};

export const NO_SINR_COLORS: Record<CrowdTheme, string> = { light: "#9aa0a3", dark: "#5c6366" };
export const NO_SINR_OPACITY = 0.7;

export const MY_TRAIL_COLORS: Record<CrowdTheme, string> = { light: "#6250d6", dark: "#9085e9" };

export const MUTED_MARK_COLORS: Record<CrowdTheme, string> = { light: "#636a6d", dark: "#8f9597" };

export const EDGE_COLORS: Record<CrowdTheme, string> = { light: "#04080b", dark: "#f3f5f7" };

const SECTOR_COLORS: Record<CrowdTheme, readonly string[]> = {
  light: ["#2a78d6", "#eb6834", "#1baf7a", "#636a6d"],
  dark: ["#3987e5", "#d95926", "#199e70", "#8f9597"],
};

export const LEVEL_CUTS_DBM_BY_RAT: Record<CellRat, readonly number[]> = {
  gsm: [-100, -90, -80, -70],
  umts: [-120, -100, -80, -60],
  lte: [-115, -105, -95, -85],
  nr: [-115, -105, -95, -85],
};

export const SINR_TICKS_DB: readonly number[] = Array.from(
  { length: HIGHEST_SINR_BUCKET },
  (_, index) => LOWEST_SINR_BUCKET_DB + index * SINR_BUCKET_DB,
);

export const MY_TRAIL_BUCKETS = [
  { minSamples: 1, label: "1-9", alpha: 0.35 },
  { minSamples: 10, label: "10-49", alpha: 0.65 },
  { minSamples: 50, label: "50+", alpha: 0.95 },
] as const;

export function getSectorColor(index: number, theme: CrowdTheme): string {
  const colors = SECTOR_COLORS[theme];
  return colors[Math.min(index, colors.length - 1)];
}

export function toRgba(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255},${(value >> 8) & 255},${value & 255},${alpha})`;
}
