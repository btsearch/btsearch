const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const FULL_CIRCLE_DEGREES = 360;
const MEASURED_DIRECTION_MAX_SPREAD_DEGREES = 30;
export const SECTOR_DIRECTION_MAX_SPREAD_DEGREES = 20;
export const EARTH_RADIUS_M = 6_371_000;

type MeasuredBearing<T> = { item: T; bearing: number };
type MeasuredDirection<T> = { bearing: number; members: T[] };

export function formatDistance(meters: number): string {
  return meters >= 1000 ? `${(meters / 1000).toFixed(2)} km` : `${Math.round(meters)} m`;
}

export function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const lat1Rad = lat1 * DEG_TO_RAD;
  const lat2Rad = lat2 * DEG_TO_RAD;
  const dLatRad = (lat2 - lat1) * DEG_TO_RAD;
  const dLonRad = (lon2 - lon1) * DEG_TO_RAD;
  const a = Math.sin(dLatRad / 2) ** 2 + Math.cos(lat1Rad) * Math.cos(lat2Rad) * Math.sin(dLonRad / 2) ** 2;
  return EARTH_RADIUS_M * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function destinationPoint(lat: number, lon: number, bearingDeg: number, distanceM: number): [number, number] {
  const lat1Rad = lat * DEG_TO_RAD;
  const lon1Rad = lon * DEG_TO_RAD;
  const bearingRad = bearingDeg * DEG_TO_RAD;
  const angDist = distanceM / EARTH_RADIUS_M;
  const lat2Rad = Math.asin(Math.sin(lat1Rad) * Math.cos(angDist) + Math.cos(lat1Rad) * Math.sin(angDist) * Math.cos(bearingRad));
  const lon2Rad =
    lon1Rad + Math.atan2(Math.sin(bearingRad) * Math.sin(angDist) * Math.cos(lat1Rad), Math.cos(angDist) - Math.sin(lat1Rad) * Math.sin(lat2Rad));
  return [lat2Rad * RAD_TO_DEG, lon2Rad * RAD_TO_DEG];
}

export function calculateBearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const lat1Rad = lat1 * DEG_TO_RAD;
  const lat2Rad = lat2 * DEG_TO_RAD;
  const dLonRad = (lon2 - lon1) * DEG_TO_RAD;
  const y = Math.sin(dLonRad) * Math.cos(lat2Rad);
  const x = Math.cos(lat1Rad) * Math.sin(lat2Rad) - Math.sin(lat1Rad) * Math.cos(lat2Rad) * Math.cos(dLonRad);
  return withinCircle(Math.atan2(y, x) * RAD_TO_DEG);
}

function withinCircle(bearing: number): number {
  return ((bearing % FULL_CIRCLE_DEGREES) + FULL_CIRCLE_DEGREES) % FULL_CIRCLE_DEGREES;
}

function indexOfWidest(gaps: readonly number[]): number {
  return gaps.reduce((widest, gap, index) => (gap > gaps[widest]! ? index : widest), 0);
}

function splitAtWidestGaps<T>(run: MeasuredBearing<T>[], maxSpreadDegrees: number): MeasuredBearing<T>[][] {
  if (run.at(-1)!.bearing - run[0]!.bearing <= maxSpreadDegrees) return [run];

  const cut = indexOfWidest(run.slice(1).map((member, index) => member.bearing - run[index]!.bearing)) + 1;
  return [...splitAtWidestGaps(run.slice(0, cut), maxSpreadDegrees), ...splitAtWidestGaps(run.slice(cut), maxSpreadDegrees)];
}

function smallestBearing(run: readonly MeasuredBearing<unknown>[]): number {
  return Math.min(...run.map((member) => withinCircle(member.bearing)));
}

function circularMeanDegrees(bearings: readonly number[]): number {
  const sin = bearings.reduce((sum, bearing) => sum + Math.sin(bearing * DEG_TO_RAD), 0);
  const cos = bearings.reduce((sum, bearing) => sum + Math.cos(bearing * DEG_TO_RAD), 0);
  return withinCircle(Math.atan2(sin, cos) / DEG_TO_RAD);
}

export function clusterMeasuredBearings<T>(
  items: readonly T[],
  bearingOf: (item: T) => number | null | undefined,
  maxSpreadDegrees = MEASURED_DIRECTION_MAX_SPREAD_DEGREES,
): MeasuredDirection<T>[] {
  const measured = items
    .flatMap((item) => {
      const bearing = bearingOf(item);
      return bearing === null || bearing === undefined ? [] : [{ item, bearing: withinCircle(bearing) }];
    })
    .sort((a, b) => a.bearing - b.bearing);
  if (measured.length === 0) return [];

  const gapsBefore = measured.map((member, index) =>
    index === 0 ? member.bearing + FULL_CIRCLE_DEGREES - measured.at(-1)!.bearing : member.bearing - measured[index - 1]!.bearing,
  );
  const start = indexOfWidest(gapsBefore);
  const pastNorth = measured.slice(0, start).map((member) => ({ ...member, bearing: member.bearing + FULL_CIRCLE_DEGREES }));
  return splitAtWidestGaps([...measured.slice(start), ...pastNorth], maxSpreadDegrees)
    .sort((a, b) => smallestBearing(a) - smallestBearing(b))
    .map((members) => ({ bearing: circularMeanDegrees(members.map((member) => member.bearing)), members: members.map((member) => member.item) }));
}
