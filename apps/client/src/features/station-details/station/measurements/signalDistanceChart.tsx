import { type CSSProperties, useId } from "react";

import { LEVEL_COLORS } from "@/features/map/crowd/style/palette";
import { formatDistance } from "@/lib/format";

export type DistanceRing = {
  fromMeters: number;
  toMeters: number;
  value: number;
};

type ChartScale = {
  top: number;
  span: number;
};

type SignalDistanceChartProps = {
  caption: string;
  summary: string;
  rings: readonly DistanceRing[];
  maxMeters: number;
  cuts: readonly number[];
  formatValue: (value: number) => string;
  language: string;
};

const WIDTH = 300;
const HEIGHT = 120;
const PLOT_LEFT = 34;
const PLOT_RIGHT = WIDTH - 8;
const PLOT_TOP = 8;
const PLOT_HEIGHT = 92;
const AXIS_Y = PLOT_TOP + PLOT_HEIGHT;
const VALUE_LABEL_X = 28;
const VALUE_LABEL_SHIFT = 3.5;
const DISTANCE_LABEL_Y = 114;
const DISTANCE_STEPS_METERS = [250, 500, 1000, 2000, 5000, 10000, 20000, 50000];
const MAX_DISTANCE_INTERVALS = 4;
const SCALE_MARGIN = 0.06;
const LEVEL_COLOR_CLASS = "[--level-color:var(--level-color-light)] dark:[--level-color:var(--level-color-dark)]";

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

function levelOf(value: number, cuts: readonly number[]): number {
  return cuts.filter((cut) => value >= cut).length;
}

function getLevelColorStyle(level: number): CSSProperties {
  return { "--level-color-light": LEVEL_COLORS.light[level], "--level-color-dark": LEVEL_COLORS.dark[level] } as CSSProperties;
}

function fitScale(rings: readonly DistanceRing[], cuts: readonly number[]): ChartScale {
  const values = [...rings.map((ring) => ring.value), ...cuts];
  const highest = Math.max(...values);
  const lowest = Math.min(...values);
  const margin = (highest - lowest) * SCALE_MARGIN;
  return { top: highest + margin, span: highest - lowest + 2 * margin };
}

function listGradientStops(scale: ChartScale, cuts: readonly number[]): { offset: number; level: number }[] {
  const bottom = scale.top - scale.span;
  const crossings = cuts.flatMap((cut, index) => {
    const offset = (cut - bottom) / scale.span;
    return [
      { offset, level: index },
      { offset, level: index + 1 },
    ];
  });
  return [{ offset: 0, level: 0 }, ...crossings, { offset: 1, level: cuts.length }];
}

function pickDistanceStep(maxMeters: number): number {
  return DISTANCE_STEPS_METERS.find((step) => maxMeters / step <= MAX_DISTANCE_INTERVALS) ?? DISTANCE_STEPS_METERS[DISTANCE_STEPS_METERS.length - 1];
}

export function SignalDistanceChart({ caption, summary, rings, maxMeters, cuts, formatValue, language }: SignalDistanceChartProps) {
  const gradientId = useId();
  const scale = fitScale(rings, cuts);
  const xOf = (meters: number) => round(PLOT_LEFT + (meters / maxMeters) * (PLOT_RIGHT - PLOT_LEFT));
  const yOf = (value: number) => round(PLOT_TOP + ((scale.top - value) / scale.span) * PLOT_HEIGHT);
  const step = pickDistanceStep(maxMeters);
  const distanceTicks = Array.from({ length: Math.floor(maxMeters / step) + 1 }, (_, index) => index * step);
  const points = rings.map((ring) => ({ ring, x: xOf((ring.fromMeters + ring.toMeters) / 2), y: yOf(ring.value) }));

  return (
    <figure className="min-w-0">
      <figcaption className="text-xs leading-4 font-medium text-muted-foreground">{caption}</figcaption>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={summary} className="mt-1.5 block w-full overflow-visible">
        <defs>
          <linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={AXIS_Y} y2={PLOT_TOP}>
            {listGradientStops(scale, cuts).map((stop, index) => (
              <stop
                key={index}
                offset={stop.offset}
                className={LEVEL_COLOR_CLASS}
                style={{ ...getLevelColorStyle(stop.level), stopColor: "var(--level-color)" }}
              />
            ))}
          </linearGradient>
        </defs>
        {cuts.map((cut) => (
          <line key={cut} x1={PLOT_LEFT} x2={PLOT_RIGHT} y1={yOf(cut)} y2={yOf(cut)} className="stroke-border/60" />
        ))}
        <line x1={PLOT_LEFT} x2={PLOT_RIGHT} y1={AXIS_Y} y2={AXIS_Y} className="stroke-border" />
        {cuts.map((cut) => (
          <text key={cut} x={VALUE_LABEL_X} y={yOf(cut) + VALUE_LABEL_SHIFT} textAnchor="end" fontSize="10" className="fill-muted-foreground">
            {cut}
          </text>
        ))}
        {distanceTicks.map((meters) => (
          <text key={meters} x={xOf(meters)} y={DISTANCE_LABEL_Y} textAnchor="middle" fontSize="10" className="fill-muted-foreground">
            {meters === 0 ? "0" : formatDistance(meters, language)}
          </text>
        ))}
        <polyline
          points={points.map((point) => `${point.x},${point.y}`).join(" ")}
          fill="none"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
          stroke={`url(#${gradientId})`}
        />
        {points.map((point) => (
          <circle
            key={point.ring.fromMeters}
            cx={point.x}
            cy={point.y}
            r="4"
            strokeWidth="2"
            className={`stroke-popover ${LEVEL_COLOR_CLASS}`}
            style={{ ...getLevelColorStyle(levelOf(point.ring.value, cuts)), fill: "var(--level-color)" }}
          >
            <title>{`${point.ring.fromMeters}-${point.ring.toMeters} m: ${formatValue(point.ring.value)}`}</title>
          </circle>
        ))}
      </svg>
    </figure>
  );
}
