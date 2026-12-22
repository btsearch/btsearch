import type { ObservedSite } from "@openbts/shared/contract";
import { useQueries } from "@tanstack/react-query";

import type { EstimatedSiteDialogPayload } from "@/features/floating-dialogs/types";
import { observedSiteQueryOptions } from "@/features/map/crowd/api/observedQueries";
import type { EstimatedSiteCoverageTarget } from "@/features/map/crowd/coverage/coverageStore";
import {
  type EstimatedSiteEntry,
  findPrimarySite,
  listEstimatedSiteCoverageTargets,
  toEstimatedSiteCoverageTarget,
} from "@/features/map/crowd/sites/estimatedSites";

export type EstimatedSite = {
  entries: EstimatedSiteEntry[];
  sites: ObservedSite[];
  primaryEntry: EstimatedSiteEntry;
  primary: ObservedSite;
  name: string;
  target: EstimatedSiteCoverageTarget;
  choices: EstimatedSiteCoverageTarget[];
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
  const place = { latitude, longitude };
  const target = toEstimatedSiteCoverageTarget({ operatorId, entries }, placeEntries, place);

  return {
    entries,
    sites,
    primaryEntry: entries[sites.indexOf(primary)],
    primary,
    name: target.title,
    target,
    choices: listEstimatedSiteCoverageTargets(placeEntries, place).map((choice) => (choice.operatorId === operatorId ? target : choice)),
  };
}
