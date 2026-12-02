import { MapsLocation01Icon, ViewOffSlashIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ObservedSite } from "@openbts/shared/contract";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { stationDialogInlineActionClassName, stationDialogInlineActionLabelClassName } from "../components/stationDialogActionBar";
import { invalidateSiteQueries, updateObservedSite } from "@/features/admin/observation-flags/api/sites";
import { IgnoreSiteDialog } from "@/features/admin/observation-flags/components/dialogs/ignoreSiteDialog";
import { showUndoToast } from "@/features/admin/observation-flags/components/undoToast";
import { describeSiteForDialog } from "@/features/admin/observation-flags/evidence/evidenceText";
import type { QueueConflict } from "@/features/admin/observation-flags/model/conflicts";
import { formatSiteLabel } from "@/features/admin/observation-flags/model/format";
import { getEstimatedSiteName } from "@/features/map/crowd/sites/estimatedSites";
import type { MapLookups } from "@/features/map/data/mapLookups";
import { usePreferences } from "@/hooks/usePreferences";

type EstimatedSiteStaffActionsProps = {
  site: ObservedSite;
  otherSites: readonly ObservedSite[];
  cellCount: number;
  canDecide: boolean;
  lookups: MapLookups | undefined;
  onConflict: (conflict: QueueConflict) => void;
  onClose: () => void;
};

export function EstimatedSiteStaffActions({ site, otherSites, cellCount, canDecide, lookups, onConflict, onClose }: EstimatedSiteStaffActionsProps) {
  const { t, i18n } = useTranslation(["admin", "common"]);
  const queryClient = useQueryClient();
  const { preferences } = usePreferences();
  const [isIgnoring, setIsIgnoring] = useState(false);
  const siteName = formatSiteLabel(site, lookups);
  const groupNames = otherSites.map(getEstimatedSiteName);

  function handleIgnored() {
    setIsIgnoring(false);
    void invalidateSiteQueries(queryClient);
    showUndoToast(
      t("observationFlags.evidence.toasts.ignored", { name: siteName }),
      t("observationFlags.actions.undo"),
      () => updateObservedSite(site.id, { ignore: null }).finally(() => void invalidateSiteQueries(queryClient)),
      () => toast.success(t("observationFlags.evidence.toasts.restored", { name: siteName })),
    );
  }

  return (
    <>
      <Link to="/admin/observation-flags/sites/$id" params={{ id: String(site.id) }} onClick={onClose} className={stationDialogInlineActionClassName}>
        <HugeiconsIcon icon={MapsLocation01Icon} aria-hidden="true" />
        <span className={stationDialogInlineActionLabelClassName}>{t("observationFlags.evidence.title")}</span>
      </Link>
      {canDecide ? (
        <>
          <button type="button" onClick={() => setIsIgnoring(true)} className={stationDialogInlineActionClassName}>
            <HugeiconsIcon icon={ViewOffSlashIcon} aria-hidden="true" />
            <span className={stationDialogInlineActionLabelClassName}>{t("observationFlags.actions.ignore")}</span>
          </button>
          <IgnoreSiteDialog
            site={site}
            details={describeSiteForDialog(site, groupNames, cellCount, { t, language: i18n.language, lookups, gpsFormat: preferences.gpsFormat })}
            isGroup={site.groupId !== null}
            open={isIgnoring}
            onOpenChange={setIsIgnoring}
            onIgnored={handleIgnored}
            onConflict={(conflict) => {
              setIsIgnoring(false);
              onConflict(conflict);
            }}
          />
        </>
      ) : null}
    </>
  );
}
