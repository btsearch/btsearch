import { officialLocations, officialSites, officialSources, siteOfficialLinks, stations } from "@openbts/drizzle";
import { and, eq, inArray, isNotNull } from "drizzle-orm";

import { unique } from "../../../lib/collections.js";
import type { DbTx } from "../../../types/global.js";
import type { Point } from "../tiles/squares.js";

export type RegisterLink = {
  observedSiteId: number;
  officialSiteId: number;
  operatorId: number;
  siteId: string;
  stationId: number | null;
  point: Point;
};
export type RegisteredSite = Omit<RegisterLink, "observedSiteId">;

export function registeredSiteOf(links: readonly RegisterLink[], operatorIds: readonly number[]): RegisteredSite | null {
  const named = links.filter((link) => operatorIds.includes(link.operatorId) && link.siteId.trim().length > 0);
  const numbers = unique(named.map((link) => `${link.operatorId}:${link.siteId}`));
  const [first] = named.toSorted((a, b) => a.officialSiteId - b.officialSiteId);
  if (first === undefined || numbers.length > 1) return null;

  return { officialSiteId: first.officialSiteId, operatorId: first.operatorId, siteId: first.siteId, stationId: first.stationId, point: first.point };
}

export function registerNumberOf(links: readonly RegisterLink[], operatorId: number): RegisteredSite | null {
  const registered = registeredSiteOf(links, [operatorId]);
  return registered !== null && registered.stationId === null ? registered : null;
}

export function decisiveRegisteredSite(links: readonly RegisterLink[], operatorIds: readonly number[]): RegisteredSite | null {
  const [ownOperatorId] = operatorIds;
  const found = registeredSiteOf(links, operatorIds.slice(0, 1)) ?? registeredSiteOf(links, operatorIds);
  return found !== null && (found.stationId !== null || found.operatorId === ownOperatorId) ? found : null;
}

export async function loadRegisterLinks(tx: DbTx, siteIds: readonly number[]): Promise<RegisterLink[]> {
  if (siteIds.length === 0) return [];

  const rows = await tx
    .select({
      observedSiteId: siteOfficialLinks.observedSiteId,
      officialSiteId: officialSites.id,
      operatorId: officialSites.operator_id,
      siteId: officialSites.station_id,
      stationId: stations.id,
      latitude: officialLocations.latitude,
      longitude: officialLocations.longitude,
    })
    .from(siteOfficialLinks)
    .innerJoin(officialSites, eq(officialSites.id, siteOfficialLinks.officialSiteId))
    .innerJoin(officialSources, and(eq(officialSources.id, officialSites.source_id), eq(officialSources.isVisible, true)))
    .innerJoin(officialLocations, eq(officialLocations.id, officialSites.location_id))
    .leftJoin(stations, and(eq(stations.operator_id, officialSites.operator_id), eq(stations.station_id, officialSites.station_id)))
    .where(and(inArray(siteOfficialLinks.observedSiteId, [...siteIds]), isNotNull(officialSites.station_id)));
  return rows.flatMap(({ siteId, latitude, longitude, ...link }) => (siteId === null ? [] : [{ ...link, siteId, point: { latitude, longitude } }]));
}
