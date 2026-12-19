import type { ObservedSite } from "@openbts/shared/contract";
import { useQueries } from "@tanstack/react-query";

import type { EstimatedSiteDialogPayload } from "@/features/floating-dialogs/types";
import { observedSiteQueryOptions } from "@/features/map/crowd/api/observedQueries";
import type { EstimatedSiteCoverageTarget } from "@/features/map/crowd/coverage/coverageStore";
import { type EstimatedSiteEntry, findPrimarySite, getEstimatedSitesName, isShownAtStation } from "@/features/map/crowd/sites/estimatedSites";

export type EstimatedSite = {
  entries: EstimatedSiteEntry[];
  sites: ObservedSite[];
  primaryEntry: EstimatedSiteEntry;
  primary: ObservedSite;
  name: string;
  target: EstimatedSiteCoverageTarget;
};

type EstimatedSitePlace = Omit<EstimatedSiteDialogPayload, "markerKey">;

export function useEstimatedSite({ latitude, longitude, operatorId, placeEntries }: EstimatedSitePlace): EstimatedSite {
  const operatorEntries = placeEntries.filter((entry) => entry.site.operatorId === operatorId);
  const entries = useQueries({
    queries: operatorEntries.map((entry) => ({
      ...observedSiteQueryOptions(entry.site.id),
      initialData: entry.site,
      staleTime: Number.POSITIVE_INFINITY,
    })),
    combine: (results) => operatorEntries.map((entry, index) => ({ ...entry, site: results[index].data ?? entry.site })),
  });

  const sites = entries.map((entry) => entry.site);
  const primary = findPrimarySite(sites);
  const name = getEstimatedSitesName(sites);

  return {
    entries,
    sites,
    primaryEntry: entries[sites.indexOf(primary)],
    primary,
    name,
    target: {
      kind: "estimatedSite",
      observedSiteIds: [primary, ...sites.filter((site) => site !== primary)].map((site) => site.id),
      placeSiteIds: placeEntries.map((entry) => entry.site.id),
      hasOwnSites: entries.some((entry) => entry.source === "mine"),
      isAtStation: isShownAtStation(primary),
      operatorId,
      title: name,
      latitude: primary.latitude ?? latitude,
      longitude: primary.longitude ?? longitude,
    },
  };
}
