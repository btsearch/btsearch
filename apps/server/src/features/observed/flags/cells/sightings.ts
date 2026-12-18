import { CONFIRMING_PEOPLE, countPeople } from "../../cells/confirmation.js";

export type Sighting = { sampleCount: number; contributorBits: bigint; lastSeenOn: string; observedCellId: number; observedSiteId: number | null };
export type SightingSum = { samples: number; people: number; lastSeenOn: string; observedCellId: number; observedSiteId: number | null };
export type ConfirmedValue = SightingSum & { value: number };

export function sumSightings(seen: readonly Sighting[]): SightingSum {
  const strongest = seen.reduce((best, row) => (row.sampleCount > best.sampleCount ? row : best));
  return {
    samples: seen.reduce((total, row) => total + row.sampleCount, 0),
    people: countPeople(seen.reduce((bits, row) => bits | row.contributorBits, 0n)),
    lastSeenOn: seen.reduce((latest, row) => (row.lastSeenOn > latest ? row.lastSeenOn : latest), ""),
    observedCellId: strongest.observedCellId,
    observedSiteId: strongest.observedSiteId,
  };
}

export function namedByTwoPeopleSince(sum: SightingSum, seenSince: string): boolean {
  return sum.people >= CONFIRMING_PEOPLE && sum.lastSeenOn >= seenSince;
}

export function confirmedSum<T extends Sighting>(seen: readonly T[], seenSince: string, isOnConfirmedCell: (row: T) => boolean): SightingSum | null {
  const sum = sumSightings(seen);
  if (sum.people >= CONFIRMING_PEOPLE) return sum.lastSeenOn >= seenSince ? sum : null;
  const onConfirmedCells = seen.filter(isOnConfirmedCell);
  if (onConfirmedCells.length === 0) return null;
  const confirmed = sumSightings(onConfirmedCells);
  return confirmed.lastSeenOn >= seenSince ? confirmed : null;
}

export function confirmedValues<T extends Sighting & { value: number }>(
  rows: readonly T[],
  seenSince: string,
  isOnConfirmedCell: (row: T) => boolean,
): ConfirmedValue[] {
  return [...Map.groupBy(rows, (row) => row.value)].flatMap(([value, seen]) => {
    const sum = confirmedSum(seen, seenSince, isOnConfirmedCell);
    return sum === null ? [] : [{ ...sum, value }];
  });
}

export function mostRecent(values: readonly ConfirmedValue[]): ConfirmedValue | undefined {
  return values.toSorted((a, b) => b.lastSeenOn.localeCompare(a.lastSeenOn) || b.samples - a.samples || a.value - b.value)[0];
}

export function latestConfirmedValue<T extends Sighting & { value: number }>(
  rows: readonly T[],
  isOnConfirmedCell: (row: T) => boolean,
): number | null {
  return mostRecent(confirmedValues(rows, "", isOnConfirmedCell))?.value ?? null;
}
