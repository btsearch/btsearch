import { CID_RANGE, type ObservedSite, type ObservedSiteNotPublicReason, type ObservedSitePlacement } from "@openbts/shared/contract";
import type { CellRat } from "@openbts/shared/contract/constants";
import type { TFunction } from "i18next";

import type { EstimatedSiteStatus } from "../../data/mapFilters";
import { type MapLookups, getOperatorLook } from "../../data/mapLookups";
import type { EstimatedSiteSource } from "../api/observedQueries";
import type { EstimatedSiteCoverageTarget } from "../coverage/coverageStore";
import { type CrowdTheme, MUTED_MARK_COLORS } from "../style/palette";
import { type RingLook, getRingImageId } from "./siteRingImages";
import { formatShortUtcDate } from "@/lib/format";

export type EstimatedSiteEntry = { site: ObservedSite; source: EstimatedSiteSource };

export type EstimatedSiteOperator = {
  operatorId: number | null;
  entries: EstimatedSiteEntry[];
};

export type EstimatedSiteMarker = {
  key: string;
  latitude: number;
  longitude: number;
  entries: EstimatedSiteEntry[];
  placeEntries: EstimatedSiteEntry[];
  ringImageId: string;
  ring: RingLook;
};

type EstimatedSiteFilter = {
  operatorIds: readonly number[];
  rats: readonly CellRat[];
  statuses: readonly EstimatedSiteStatus[] | null;
};

export type SeenDays = { firstSeenOn: string; lastSeenOn: string };

export type SiteVisibility = { isOwn: boolean; needsOnlyConfirmation: boolean; staffReasons: string | null };

export type SuggestedStation = { site: ObservedSite; stationId: number };

export type LinkedStationSite = SuggestedStation & { isMatched: boolean };

type EstimatePlace = Pick<ObservedSite, "latitude" | "longitude"> & { placement: Exclude<ObservedSitePlacement, { kind: "station" }> | null };

type SiteList = readonly [source: EstimatedSiteSource, sites: readonly ObservedSite[] | undefined];

const SOURCE_RANK: Record<EstimatedSiteSource, number> = { staff: 0, mine: 1, public: 2 };
const NODE_RATS: Record<ObservedSite["node"], CellRat | null> = { enb: "lte", gnb: "nr", gsmCell: "gsm", umtsCell: "umts", station: null };
const STATION_SITE_RATS: ReadonlySet<CellRat> = new Set(["gsm", "umts"]);
const NO_FILTER: EstimatedSiteFilter = { operatorIds: [], rats: [], statuses: null };
const NAME_NODE_ORDER: readonly ObservedSite["node"][] = ["enb", "gnb", "umtsCell", "gsmCell", "station"];
const HIDDEN_STAFF_REASONS: ReadonlySet<ObservedSiteNotPublicReason> = new Set(["ignored", "replaced"]);

export function getEstimatedSiteName(site: ObservedSite): string {
  switch (site.node) {
    case "enb":
      return `4G ${site.enbid}`;
    case "gnb":
      return `5G ${site.gnbid}`;
    case "umtsCell":
      return `3G ${site.rnc}:${site.cid}`;
    case "gsmCell":
      return `2G ${site.lac}:${site.cid}`;
    case "station":
      return `#${site.id}`;
  }
}

function getNameSortValue(site: ObservedSite): number {
  switch (site.node) {
    case "enb":
      return site.enbid;
    case "gnb":
      return site.gnbid;
    case "umtsCell":
      return site.rnc * CID_RANGE + site.cid;
    case "gsmCell":
      return site.lac * CID_RANGE + site.cid;
    case "station":
      return site.id;
  }
}

export function getEstimatedSitesName(sites: readonly ObservedSite[]): string {
  const [named] = [...sites].sort(
    (left, right) => NAME_NODE_ORDER.indexOf(left.node) - NAME_NODE_ORDER.indexOf(right.node) || getNameSortValue(left) - getNameSortValue(right),
  );
  return getEstimatedSiteName(named);
}

export function findPrimarySite(sites: readonly ObservedSite[]): ObservedSite {
  return sites.find((site) => site.copyOfObservedSiteId === null) ?? sites[0];
}

export function getPlaceKey(latitude: number, longitude: number): string {
  return `${latitude},${longitude}`;
}

export function listEstimatedSiteOperators(entries: readonly EstimatedSiteEntry[]): EstimatedSiteOperator[] {
  const operators = new Map<number | null, EstimatedSiteOperator>();
  for (const entry of entries) {
    const { operatorId } = entry.site;
    const operator = operators.get(operatorId) ?? { operatorId, entries: [] };
    operator.entries.push(entry);
    operators.set(operatorId, operator);
  }
  return [...operators.values()];
}

export function readEstimatePlace({ latitude, longitude, placement }: ObservedSite): EstimatePlace {
  if (placement?.kind !== "station") return { latitude, longitude, placement };
  const { fit, snap } = placement;
  if (fit === undefined) return { latitude: null, longitude: null, placement: null };
  if (snap) return { latitude: snap.latitude, longitude: snap.longitude, placement: snap };
  return { latitude: fit.latitude, longitude: fit.longitude, placement: { kind: "fit", ...fit, levelLimitMeters: null } };
}

export function readEstimatePoint(site: ObservedSite): { latitude: number; longitude: number } | null {
  const { latitude, longitude } = readEstimatePlace(site);
  return latitude === null || longitude === null ? null : { latitude, longitude };
}

export function isShownAtStation(site: ObservedSite): boolean {
  return site.placement?.kind === "station";
}

export function readMatchedStationId(site: ObservedSite): number | null {
  return site.status === "matched" ? site.matchedStationId : null;
}

export function findPlaceOperator(placeEntries: readonly EstimatedSiteEntry[], operatorId: number | null): EstimatedSiteOperator {
  return { operatorId, entries: placeEntries.filter((entry) => entry.site.operatorId === operatorId) };
}

export function toEstimatedSiteCoverageTarget(
  { operatorId, entries }: EstimatedSiteOperator,
  placeEntries: readonly EstimatedSiteEntry[],
  place: { latitude: number; longitude: number },
): EstimatedSiteCoverageTarget {
  const sites = entries.map((entry) => entry.site);
  const primary = findPrimarySite(sites);
  return {
    kind: "estimatedSite",
    observedSiteIds: [primary, ...sites.filter((site) => site !== primary)].map((site) => site.id),
    placeSiteIds: placeEntries.map((entry) => entry.site.id),
    hasOwnSites: entries.some((entry) => entry.source === "mine"),
    isAtStation: isShownAtStation(primary),
    operatorId,
    title: getEstimatedSitesName(sites),
    latitude: primary.latitude ?? place.latitude,
    longitude: primary.longitude ?? place.longitude,
  };
}

export function listEstimatedSiteCoverageTargets(
  placeEntries: readonly EstimatedSiteEntry[],
  place: { latitude: number; longitude: number },
): EstimatedSiteCoverageTarget[] {
  return listEstimatedSiteOperators(placeEntries).map((operator) => toEstimatedSiteCoverageTarget(operator, placeEntries, place));
}

export function findMatchedStationId(operator: EstimatedSiteOperator): number | null {
  for (const { site } of operator.entries) {
    const stationId = readMatchedStationId(site);
    if (stationId !== null) return stationId;
  }
  return null;
}

export function findSuggestedStation(sites: readonly ObservedSite[]): SuggestedStation | null {
  for (const site of sites) if (site.status === "suggested" && site.suggestedStationId !== null) return { site, stationId: site.suggestedStationId };
  return null;
}

export function findLinkedStation(sites: readonly ObservedSite[]): LinkedStationSite | null {
  for (const site of sites) {
    const stationId = readMatchedStationId(site);
    if (stationId !== null) return { site, stationId, isMatched: true };
  }
  const suggested = findSuggestedStation(sites);
  return suggested === null ? null : { ...suggested, isMatched: false };
}

export function readSeenDays(sites: readonly ObservedSite[]): SeenDays | null {
  const firstDays = sites.flatMap((site) => (site.firstSeenOn === null ? [] : [site.firstSeenOn])).sort();
  const lastDays = sites.flatMap((site) => (site.lastSeenOn === null ? [] : [site.lastSeenOn])).sort();
  const firstSeenOn = firstDays.at(0);
  const lastSeenOn = lastDays.at(-1);
  return firstSeenOn === undefined || lastSeenOn === undefined ? null : { firstSeenOn, lastSeenOn };
}

export function readHighestPeople(sites: readonly ObservedSite[]): number | null {
  const counts = sites.flatMap((site) => (site.evidence === null ? [] : [site.evidence.people]));
  return counts.length === 0 ? null : Math.max(...counts);
}

export function hasTooFewReadings({ placement, evidence, notPublicReasons }: ObservedSite): boolean {
  if (placement?.kind !== "fit" || placement.levelLimitMeters !== null) return false;
  return evidence?.timingAdvanceShare === 0 && notPublicReasons.includes("looseFit");
}

export function readSiteVisibility(entry: EstimatedSiteEntry, isStaff: boolean, t: TFunction): SiteVisibility {
  const { isPublic, notPublicReasons } = entry.site;
  const isOwn = entry.source === "mine" && !isPublic;
  const needsOnlyConfirmation = isOwn && notPublicReasons.every((reason) => reason === "unconfirmed");
  if (isOwn || !isStaff || isPublic) return { isOwn, needsOnlyConfirmation, staffReasons: null };

  const reasons = notPublicReasons.filter((reason) => !HIDDEN_STAFF_REASONS.has(reason));
  return { isOwn, needsOnlyConfirmation, staffReasons: reasons.map((reason) => t(`main:crowd.notPublicReasons.${reason}`)).join(", ") };
}

export function describeMeasuredBy(sites: readonly ObservedSite[], isOwn: boolean, language: string, t: TFunction): string | null {
  const people = readHighestPeople(sites);
  if (people === null) return null;

  const date = formatShortUtcDate(readSeenDays(sites)?.lastSeenOn ?? null, language);
  if (isOwn && people <= 1) return t("main:crowd.popup.measuredByYou", { date });
  return t("main:crowd.popup.measuredBy", { people: t("main:crowd.popup.people", { count: people }), date });
}

export function getSiteRat(site: ObservedSite): CellRat | null {
  return NODE_RATS[site.node];
}

export function mergeEstimatedSites(lists: readonly SiteList[]): EstimatedSiteEntry[] {
  const entries = new Map<number, EstimatedSiteEntry>();
  for (const [source, sites] of lists) {
    for (const site of sites ?? []) {
      const known = entries.get(site.id);
      if (known === undefined || SOURCE_RANK[source] < SOURCE_RANK[known.source]) entries.set(site.id, { site, source });
    }
  }
  return [...entries.values()];
}

function listSiteOperatorIds(site: ObservedSite): number[] {
  return site.operatorId === null ? site.guestOperatorIds : [site.operatorId, ...site.guestOperatorIds];
}

function matchesRats(site: ObservedSite, rats: readonly CellRat[]): boolean {
  if (rats.length === 0) return true;
  const siteRat = getSiteRat(site);
  if (siteRat === null) return rats.some((rat) => STATION_SITE_RATS.has(rat));
  return rats.includes(siteRat);
}

function matchesFilter({ site }: EstimatedSiteEntry, { operatorIds, rats, statuses }: EstimatedSiteFilter): boolean {
  if (statuses !== null && site.status !== "replaced" && !statuses.includes(site.status)) return false;
  if (operatorIds.length > 0 && !listSiteOperatorIds(site).some((operatorId) => operatorIds.includes(operatorId))) return false;
  return matchesRats(site, rats);
}

function compareEntries(left: EstimatedSiteEntry, right: EstimatedSiteEntry): number {
  return (left.site.groupId ?? left.site.id) - (right.site.groupId ?? right.site.id) || left.site.id - right.site.id;
}

function describeRing(entries: readonly EstimatedSiteEntry[], lookups: MapLookups | undefined, theme: CrowdTheme): RingLook {
  const isCrossed = entries.every((entry) => entry.site.status === "ignored");
  const operatorIds = entries.flatMap((entry) => listSiteOperatorIds(entry.site));
  const colors = isCrossed ? [MUTED_MARK_COLORS[theme]] : [...new Set(operatorIds.map((operatorId) => getOperatorLook(lookups, operatorId).color))];
  return {
    colors: colors.length > 0 ? colors : [getOperatorLook(lookups, null).color],
    isDashed: entries.some((entry) => !entry.site.isPublic),
    isCrossed,
  };
}

export function listEstimatedSiteMarkers(
  entries: readonly EstimatedSiteEntry[],
  filter: EstimatedSiteFilter,
  lookups: MapLookups | undefined,
  theme: CrowdTheme,
): EstimatedSiteMarker[] {
  const groups = new Map<string, Pick<EstimatedSiteMarker, "key" | "latitude" | "longitude" | "entries" | "placeEntries">>();
  for (const entry of entries) {
    const { latitude, longitude } = entry.site;
    if (latitude === null || longitude === null) continue;
    const key = getPlaceKey(latitude, longitude);
    const group = groups.get(key) ?? { key, latitude, longitude, entries: [], placeEntries: [] };
    group.placeEntries.push(entry);
    if (matchesFilter(entry, filter)) group.entries.push(entry);
    groups.set(key, group);
  }

  return [...groups.values()]
    .filter((group) => group.entries.length > 0)
    .map((group) => {
      const sorted = group.entries.sort(compareEntries);
      const ring = describeRing(sorted, lookups, theme);
      return { ...group, entries: sorted, placeEntries: group.placeEntries.sort(compareEntries), ring, ringImageId: getRingImageId(ring) };
    });
}

export function findPlaceMarker(
  entries: readonly EstimatedSiteEntry[],
  site: ObservedSite,
  lookups: MapLookups | undefined,
  theme: CrowdTheme,
): EstimatedSiteMarker | null {
  const markers = listEstimatedSiteMarkers(entries, NO_FILTER, lookups, theme);
  return markers.find((marker) => marker.placeEntries.some((entry) => entry.site.id === site.id)) ?? null;
}
