import { useEffect, useSyncExternalStore } from "react";

export type MeasuredCoverageSector = { label: string; azimuth: number | null };

type MeasuredCoveragePlace = {
  operatorId: number | null;
  title: string;
  latitude: number;
  longitude: number;
};

export type MeasuredCoverageTarget =
  | (MeasuredCoveragePlace & {
      kind: "estimatedSite";
      observedSiteIds: readonly number[];
      placeSiteIds: readonly number[];
      hasOwnSites: boolean;
      isAtStation: boolean;
    })
  | (MeasuredCoveragePlace & {
      kind: "station";
      stationId: number;
      countryCode: string | null;
      azimuths: readonly number[];
      sectorsByCellId: ReadonlyMap<number, MeasuredCoverageSector>;
    });

export type StationCoverageTarget = Extract<MeasuredCoverageTarget, { kind: "station" }>;
export type EstimatedSiteCoverageTarget = Extract<MeasuredCoverageTarget, { kind: "estimatedSite" }>;

export type MeasuredCoverageBandId = number | null;

export type MeasuredCoverage = {
  target: MeasuredCoverageTarget;
  choices: readonly MeasuredCoverageTarget[];
  bandId: MeasuredCoverageBandId | undefined;
  observedCellId: number | null;
  colorBySinr: boolean;
};

export type CoverageSelection = Pick<MeasuredCoverage, "bandId" | "observedCellId">;

export type StationCoverageRequest = CoverageSelection & { stationId: number };
export type SiteCoverageRequest = CoverageSelection & { observedSiteId: number };

type CoverageRequest = StationCoverageRequest | SiteCoverageRequest;

const listeners = new Set<() => void>();
let current: MeasuredCoverage | null = null;
let hostCount = 0;
let coverageRequest: CoverageRequest | null = null;

function notify(): void {
  for (const listener of listeners) listener();
}

function publish(next: MeasuredCoverage | null): void {
  if (next === current) return;
  current = next;
  notify();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function changeCoverage(change: Partial<Omit<MeasuredCoverage, "target" | "choices">>): void {
  if (current !== null) publish({ ...current, ...change });
}

function isSameCoverageTarget(left: MeasuredCoverageTarget, right: MeasuredCoverageTarget): boolean {
  if (left.kind === "station") return right.kind === "station" && left.stationId === right.stationId;
  if (right.kind === "station") return false;
  return left.observedSiteIds.length === right.observedSiteIds.length && left.observedSiteIds.every((id) => right.observedSiteIds.includes(id));
}

export function getCoverageTargetKey(target: MeasuredCoverageTarget): string {
  return target.kind === "station" ? `station:${target.stationId}` : `sites:${target.observedSiteIds.join(",")}`;
}

export function showMeasuredCoverage(
  target: MeasuredCoverageTarget,
  choices: readonly MeasuredCoverageTarget[],
  selection: Partial<CoverageSelection> = {},
): void {
  if (hostCount === 0) return;
  const shown = current !== null && isSameCoverageTarget(current.target, target) ? current : null;
  let bandId = shown?.bandId;
  if (selection.bandId !== undefined) bandId = selection.bandId;

  publish({
    target,
    choices,
    bandId,
    observedCellId: selection.observedCellId ?? shown?.observedCellId ?? null,
    colorBySinr: shown?.colorBySinr ?? false,
  });
}

export function switchMeasuredCoverageTarget(target: MeasuredCoverageTarget): void {
  if (current !== null) publish({ ...current, target, bandId: undefined, observedCellId: null, colorBySinr: false });
}

export function offerMeasuredCoverageChoices(choices: readonly MeasuredCoverageTarget[]): void {
  if (current === null) return;
  const keys = choices.map(getCoverageTargetKey);
  if (!keys.includes(getCoverageTargetKey(current.target))) return;
  if (keys.join("|") !== current.choices.map(getCoverageTargetKey).join("|")) publish({ ...current, choices });
}

export function hideMeasuredCoverage(): void {
  publish(null);
}

export function chooseMeasuredCoverageBand(bandId: MeasuredCoverageBandId): void {
  changeCoverage({ bandId, observedCellId: null, colorBySinr: false });
}

export function chooseMeasuredCoverageCell(observedCellId: number | null): void {
  changeCoverage(observedCellId === null ? { observedCellId, colorBySinr: false } : { observedCellId });
}

export function colorMeasuredCoverageBySinr(colorBySinr: boolean): void {
  changeCoverage({ colorBySinr });
}

function isRequestFor(request: CoverageRequest, target: MeasuredCoverageTarget): boolean {
  if ("stationId" in request) return target.kind === "station" && target.stationId === request.stationId;
  return target.kind === "estimatedSite" && target.observedSiteIds.includes(request.observedSiteId);
}

export function requestMeasuredCoverage(request: CoverageRequest): void {
  coverageRequest = request;
}

export function clearRequestedCoverage(): void {
  coverageRequest = null;
}

export function showRequestedCoverage(target: MeasuredCoverageTarget, choices: readonly MeasuredCoverageTarget[]): boolean {
  const request = coverageRequest;
  if (request === null || !isRequestFor(request, target)) return false;
  coverageRequest = null;
  showMeasuredCoverage(target, choices, { bandId: request.bandId, observedCellId: request.observedCellId });
  return true;
}

export function useMeasuredCoverage(): MeasuredCoverage | null {
  return useSyncExternalStore(subscribe, () => current);
}

export function useIsMeasuredCoverageShown(): boolean {
  return useSyncExternalStore(subscribe, () => current !== null);
}

export function useIsMeasuredCoverageShownFor(target: MeasuredCoverageTarget): boolean {
  return useSyncExternalStore(subscribe, () => current !== null && isSameCoverageTarget(current.target, target));
}

export function useIsMeasuredCoverageShownForAny(targets: readonly MeasuredCoverageTarget[]): boolean {
  return useSyncExternalStore(subscribe, () => {
    const shownTarget = current?.target;
    return shownTarget !== undefined && targets.some((target) => isSameCoverageTarget(shownTarget, target));
  });
}

export function useFocusedCoverageTarget(): MeasuredCoverageTarget | null {
  return useSyncExternalStore(subscribe, () => (current === null || current.observedCellId === null ? null : current.target));
}

export function useCanShowMeasuredCoverage(): boolean {
  return useSyncExternalStore(subscribe, () => hostCount > 0);
}

export function useMeasuredCoverageHost(isActive: boolean): void {
  useEffect(() => {
    if (!isActive) return;
    hostCount += 1;
    notify();
    return () => {
      hostCount -= 1;
      if (hostCount === 0) {
        current = null;
        coverageRequest = null;
      }
      notify();
    };
  }, [isActive]);
}
