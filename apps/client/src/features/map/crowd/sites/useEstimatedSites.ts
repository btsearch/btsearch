import type { ObservedSite, ObservedSiteList } from "@openbts/shared/contract";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { formatV2Bbox } from "../../data/mapBox";
import { ESTIMATED_SITE_STATUSES, type EstimatedSiteStatus, type MapFilters } from "../../data/mapFilters";
import type { MapLookups } from "../../data/mapLookups";
import { listCellRats } from "../../data/mapRequests";
import { useMapQueryHousekeeping } from "../../hooks/useMapQueryHousekeeping";
import type { CrowdAccess } from "../access/useCrowdAccess";
import { ESTIMATED_SITES_FAMILY, type EstimatedSiteSource, estimatedPlaceQueryOptions, estimatedSitesQueryOptions } from "../api/observedQueries";
import type { CrowdTheme } from "../style/palette";
import { type EstimatedSiteEntry, type EstimatedSiteMarker, listEstimatedSiteMarkers, mergeEstimatedSites } from "./estimatedSites";
import { queryClient } from "@/lib/queryClient";

type UseEstimatedSitesArgs = {
  bbox: string;
  isMoving: boolean;
  filters: MapFilters;
  access: CrowdAccess;
  lookups: MapLookups | undefined;
  theme: CrowdTheme;
};

export type EstimatedSitesOverflow = { shown: number; total: number };

const PUBLIC_STATUSES: readonly EstimatedSiteStatus[] = ["unmatched", "suggested"];
const ESTIMATED_SITES_QUERY_FAMILIES = new Set([ESTIMATED_SITES_FAMILY]);
const NO_MARKERS: EstimatedSiteMarker[] = [];
const PLACE_BBOX_DEGREES = 0.0001;

function findOverflow(lists: readonly (ObservedSiteList | undefined)[]): EstimatedSitesOverflow | null {
  for (const list of lists) {
    const total = list?.paging.total;
    if (list !== undefined && total !== undefined && total > list.data.length) return { shown: list.data.length, total };
  }
  return null;
}

function readSharedSiteSource(site: ObservedSite, isStaff: boolean): EstimatedSiteSource {
  if (site.isPublic) return "public";
  return isStaff ? "staff" : "mine";
}

function listSiteSources(access: CrowdAccess): EstimatedSiteSource[] {
  const sources: EstimatedSiteSource[] = access.isStaff ? ["staff"] : [];
  if (access.isAdmin) return sources;
  return access.isSignedIn ? [...sources, "mine", "public"] : [...sources, "public"];
}

async function fetchPlaceSites(bbox: string, source: EstimatedSiteSource): Promise<readonly [EstimatedSiteSource, ObservedSite[] | undefined]> {
  const statuses = source === "staff" ? ESTIMATED_SITE_STATUSES : PUBLIC_STATUSES;
  const sites = await queryClient.fetchQuery(estimatedPlaceQueryOptions(bbox, source, statuses)).then(
    (list) => list.data,
    () => undefined,
  );
  return [source, sites];
}

export async function fetchPlaceEntries(site: ObservedSite, latitude: number, longitude: number, access: CrowdAccess): Promise<EstimatedSiteEntry[]> {
  const bbox = formatV2Bbox({
    west: longitude - PLACE_BBOX_DEGREES,
    south: latitude - PLACE_BBOX_DEGREES,
    east: longitude + PLACE_BBOX_DEGREES,
    north: latitude + PLACE_BBOX_DEGREES,
  });
  const lists = await Promise.all(listSiteSources(access).map((source) => fetchPlaceSites(bbox, source)));
  return mergeEstimatedSites([...lists, [readSharedSiteSource(site, access.isStaff), [site]]]);
}

export function useEstimatedSites({ bbox, isMoving, filters, access, lookups, theme }: UseEstimatedSitesArgs) {
  const isShown = filters.showEstimatedSites && access.isAvailable;
  const canFetch = isShown && !isMoving && bbox !== "";
  const staffStatuses = ESTIMATED_SITE_STATUSES.filter((status) => filters.estimatedSiteStatuses.includes(status));
  const sources = listSiteSources(access);

  useMapQueryHousekeeping({ bounds: bbox, isMoving, queryFamilies: ESTIMATED_SITES_QUERY_FAMILIES });

  const publicQuery = useQuery({
    ...estimatedSitesQueryOptions(bbox, "public", PUBLIC_STATUSES),
    enabled: canFetch && sources.includes("public"),
    placeholderData: keepPreviousData,
  });
  const mineQuery = useQuery({
    ...estimatedSitesQueryOptions(bbox, "mine", PUBLIC_STATUSES),
    enabled: canFetch && sources.includes("mine"),
    placeholderData: keepPreviousData,
  });
  const staffQuery = useQuery({
    ...estimatedSitesQueryOptions(bbox, "staff", staffStatuses),
    enabled: canFetch && sources.includes("staff") && staffStatuses.length > 0,
    placeholderData: keepPreviousData,
  });

  const staffList = sources.includes("staff") ? staffQuery.data : undefined;
  const mineList = sources.includes("mine") ? mineQuery.data : undefined;
  const publicList = sources.includes("public") ? publicQuery.data : undefined;
  const { operatorIds, rat } = filters;
  const statusFilter = access.isStaff ? filters.estimatedSiteStatuses : null;

  const markers = useMemo(() => {
    if (!isShown) return NO_MARKERS;
    const entries = mergeEstimatedSites([
      ["staff", staffList?.data],
      ["mine", mineList?.data],
      ["public", publicList?.data],
    ]);
    return listEstimatedSiteMarkers(entries, { operatorIds, rats: listCellRats(rat), statuses: statusFilter }, lookups, theme);
  }, [isShown, staffList, mineList, publicList, operatorIds, rat, statusFilter, lookups, theme]);

  const overflow = useMemo(() => (isShown ? findOverflow([staffList, publicList, mineList]) : null), [isShown, staffList, publicList, mineList]);

  return { markers, overflow };
}
