import type { OfficialPermit, OfficialPermitInclude } from "@openbts/shared/contract";
import { queryOptions } from "@tanstack/react-query";

import { type OfficialPermitListParams, fetchOfficialPermits } from "@/features/official/api";
import { fetchAllPages } from "@/lib/api";

const PERMITS_PER_PAGE = 200;
const STATION_PERMIT_INCLUDE: OfficialPermitInclude[] = ["sectors", "officialSite", "officialSite.location"];
const ELEVATION_STALE_TIME = 1000 * 60 * 60 * 24;

export function fetchAllOfficialPermits(query: OfficialPermitListParams, signal?: AbortSignal): Promise<OfficialPermit[]> {
  return fetchAllPages((cursor) => fetchOfficialPermits({ ...query, limit: PERMITS_PER_PAGE, cursor }, signal));
}

export function fetchStationPermits(stationId: number, signal?: AbortSignal): Promise<OfficialPermit[]> {
  return fetchAllOfficialPermits({ stationIds: [stationId], include: STATION_PERMIT_INCLUDE }, signal);
}

async function fetchElevation(latitude: number, longitude: number): Promise<number> {
  const res = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${latitude}&longitude=${longitude}`);
  if (!res.ok) throw new Error("Failed to fetch elevation");
  const data = (await res.json()) as { elevation: number[] };
  return data.elevation[0];
}

export function elevationQueryOptions(latitude: number, longitude: number) {
  return queryOptions({
    queryKey: ["elevation", latitude, longitude],
    queryFn: () => fetchElevation(latitude, longitude),
    staleTime: ELEVATION_STALE_TIME,
    retry: false,
  });
}
