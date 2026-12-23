import { Add01Icon, CompassIcon, SignalFull02Icon, ViewOffIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { Band, ObservedSite } from "@openbts/shared/contract";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useLayoutEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { ShareButton } from "../components/shareButton";
import { stationDialogHeaderIconActionClassName, stationDialogPrimaryActionClassName } from "../components/stationDialogHeaderStyles";
import { StationDialogHeading, StationDialogShell } from "../components/stationDialogShell";
import { StationTabBar } from "../station/components/panel/stationTabBar";
import { MeasuredCoverageSection } from "../station/measurements/measuredCoveragePanel";
import { EstimatedCellTables } from "./estimatedCellTables";
import { EstimatedDirectionsTab } from "./estimatedDirectionsTab";
import { EstimatedSiteOverview } from "./estimatedSiteOverview";
import { EstimatedSiteSiblingStrip } from "./estimatedSiteSiblingStrip";
import { EstimatedSiteStaffActions } from "./estimatedSiteStaffActions";
import { useEstimatedSite } from "./useEstimatedSite";
import { useEstimatedSiteMeasurements } from "./useEstimatedSiteMeasurements";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { invalidateSiteQueries } from "@/features/admin/observation-flags/api/sites";
import { ConflictStrip } from "@/features/admin/observation-flags/components/conflictStrip";
import type { QueueConflict } from "@/features/admin/observation-flags/model/conflicts";
import { useFloatingDialogStack } from "@/features/floating-dialogs/components/floatingDialogStackProvider";
import type { EstimatedSiteDialogPayload, EstimatedSiteSwitchRequest, FloatingDialogPanelFrameProps } from "@/features/floating-dialogs/types";
import { useCrowdAccess } from "@/features/map/crowd/access/useCrowdAccess";
import {
  type EstimatedSiteOperator,
  describeMeasuredBy,
  findMatchedStationId,
  readSeenDays,
  readSiteVisibility,
} from "@/features/map/crowd/sites/estimatedSites";
import { SitePlacementLine } from "@/features/map/crowd/sites/sitePlacementLine";
import { getOperatorLook, toBrandLook, useMapLookups } from "@/features/map/data/mapLookups";
import { getObservedSiteMapHash } from "@/features/map/mapLinks";
import { listOperatorMarks } from "@/features/shared/operatorMarks";
import { APP_NAME } from "@/lib/api";

type EstimatedSiteDialogPanelProps = FloatingDialogPanelFrameProps &
  EstimatedSiteDialogPayload & {
    onContentLayoutChange?: () => void;
    onSwitchEstimatedSite?: (request: EstimatedSiteSwitchRequest) => void;
  };

type EstimatedSiteTabId = "specs" | "directions";

type VisibilityStripProps = {
  note: string;
  reasons: string;
};

const TABS = [
  { id: "specs", labelKey: "stationDetails:tabs.specs", icon: SignalFull02Icon },
  { id: "directions", labelKey: "stationDetails:tabs.measuredDirections", icon: CompassIcon },
] as const;
const DECIDABLE_STATUSES: ReadonlySet<ObservedSite["status"]> = new Set(["unmatched", "suggested"]);
const NO_BANDS: ReadonlyMap<number, Band> = new Map();

function VisibilityStrip({ note, reasons }: VisibilityStripProps) {
  return (
    <div className="flex items-start gap-2 border-t px-4 py-2 text-xs leading-4 sm:px-6">
      <HugeiconsIcon icon={ViewOffIcon} aria-hidden="true" className="mt-px size-3.5 shrink-0 text-muted-foreground" />
      <p className="min-w-0 flex-1">
        <span className="font-semibold">{note}</span>
        {reasons === "" ? null : (
          <>
            <span aria-hidden="true" className="hidden text-muted-foreground sm:inline">
              {" · "}
            </span>
            <span className="block text-muted-foreground sm:inline">{reasons}</span>
          </>
        )}
      </p>
    </div>
  );
}

export function EstimatedSiteDialogPanel({
  markerKey,
  latitude,
  longitude,
  operatorId,
  placeEntries,
  onContentLayoutChange,
  onSwitchEstimatedSite,
  onClose,
  ...frameProps
}: EstimatedSiteDialogPanelProps) {
  const { t, i18n } = useTranslation(["stationDetails", "main", "common"]);
  const queryClient = useQueryClient();
  const access = useCrowdAccess();
  const { lookups } = useMapLookups();
  const { openStationDialog } = useFloatingDialogStack();
  const [activeTab, setActiveTab] = useState<EstimatedSiteTabId>("specs");
  const [conflict, setConflict] = useState<QueueConflict | null>(null);
  const estimatedSite = useEstimatedSite({ latitude, longitude, operatorId, placeEntries });
  const measurements = useEstimatedSiteMeasurements(estimatedSite.target, estimatedSite.primary.countryCode);

  useLayoutEffect(() => {
    onContentLayoutChange?.();
  }, [
    activeTab,
    measurements.directions.length,
    measurements.state,
    placeEntries,
    estimatedSite.primary,
    conflict,
    access.isStaff,
    onContentLayoutChange,
  ]);

  const { sites, primary, primaryEntry, name, target, choices } = estimatedSite;
  const { directions } = measurements;
  const shownTab: EstimatedSiteTabId = directions.length === 0 ? "specs" : activeTab;
  const look = getOperatorLook(lookups, operatorId);
  const operatorName = look.operator?.name ?? t("main:unknownOperator");
  const guestOperatorIds = [...new Set(sites.flatMap((site) => site.guestOperatorIds))];
  const visibility = readSiteVisibility(primaryEntry, access.isStaff, t);
  const measuredLine = describeMeasuredBy(sites, visibility.isOwn, i18n.language, t);
  const isPrimarySite = primary.copyOfObservedSiteId === null && primary.node !== "station";
  const canDecide = access.isStaff && isPrimarySite && DECIDABLE_STATUSES.has(primary.status);
  const shareTitle = `${name} (${operatorName})`;

  let visibilityStrip: VisibilityStripProps | null = null;
  if (visibility.needsOnlyConfirmation) visibilityStrip = { note: t("main:crowd.popup.ownNote"), reasons: "" };
  else if (visibility.staffReasons !== null) visibilityStrip = { note: t("main:crowd.popup.staffNote"), reasons: visibility.staffReasons };

  const switchOperator = (operator: EstimatedSiteOperator) => {
    const matchedStationId = findMatchedStationId(operator);
    if (matchedStationId === null)
      onSwitchEstimatedSite?.({ kind: "estimated-site", markerKey, latitude, longitude, operatorId: operator.operatorId, placeEntries });
    else onSwitchEstimatedSite?.({ kind: "station", id: matchedStationId, source: "internal" });
  };

  return (
    <StationDialogShell
      {...frameProps}
      onClose={onClose}
      operatorBrand={toBrandLook(look)}
      heading={
        <div className="min-w-0 space-y-1.5">
          <StationDialogHeading
            operatorName={operatorName}
            operatorBrand={toBrandLook(look)}
            stationCode={name}
            guests={listOperatorMarks(guestOperatorIds, lookups?.operators, lookups?.brands)}
            badges={
              <Tooltip>
                <TooltipTrigger render={<span className="cursor-help text-[11px] leading-4 font-semibold whitespace-nowrap text-muted-foreground" />}>
                  {t("main:crowd.estimated")}
                </TooltipTrigger>
                <TooltipContent>
                  {t(target.isAtStation ? "main:crowd.estimatedAtStationHint" : "main:crowd.estimatedHint", { appName: APP_NAME })}
                </TooltipContent>
              </Tooltip>
            }
          />
          <SitePlacementLine site={primary} lookups={lookups} />
          {measuredLine === null ? null : <p className="text-[11px] leading-4 text-muted-foreground">{measuredLine}</p>}
        </div>
      }
      actions={
        <>
          <ShareButton
            title={shareTitle}
            text={shareTitle}
            url={`${window.location.origin}/#${getObservedSiteMapHash(primary.id, target)}`}
            size="md"
            className={stationDialogHeaderIconActionClassName}
          />
          {canDecide && primary.status === "unmatched" ? (
            <Link
              to="/admin/observation-flags/sites/$id/station"
              params={{ id: String(primary.id) }}
              className={stationDialogPrimaryActionClassName}
              onClick={onClose}
            >
              <HugeiconsIcon icon={Add01Icon} className="size-3.5" />
              <span className="hidden sm:inline">{t("common:actions.createStation")}</span>
            </Link>
          ) : null}
        </>
      }
      toolbar={
        access.isStaff ? (
          <EstimatedSiteStaffActions
            site={primary}
            otherSites={sites.filter((site) => site !== primary)}
            cellCount={measurements.records?.length ?? 0}
            canDecide={canDecide}
            lookups={lookups}
            onConflict={setConflict}
            onClose={onClose}
          />
        ) : undefined
      }
      strip={
        <EstimatedSiteSiblingStrip
          placeEntries={placeEntries}
          operatorId={operatorId}
          latitude={latitude}
          longitude={longitude}
          lookups={lookups}
          onSelect={switchOperator}
        />
      }
      banners={
        <>
          {visibilityStrip === null ? null : <VisibilityStrip note={visibilityStrip.note} reasons={visibilityStrip.reasons} />}
          {conflict === null ? null : (
            <ConflictStrip
              conflict={conflict}
              place="review"
              onRefresh={() => {
                setConflict(null);
                void invalidateSiteQueries(queryClient);
              }}
            />
          )}
        </>
      }
    >
      <div className="space-y-6 px-3 py-4 sm:space-y-8 sm:p-6">
        {directions.length === 0 ? null : (
          <StationTabBar tabs={TABS} activeTab={shownTab} counts={{ directions: directions.length }} onTabChange={setActiveTab} />
        )}
        {shownTab === "specs" ? (
          <div className="space-y-8">
            <EstimatedSiteOverview
              sites={sites}
              primary={primary}
              latitude={target.latitude}
              longitude={target.longitude}
              lookups={lookups}
              onOpenStation={(stationId) => openStationDialog(stationId, "internal")}
              onClose={onClose}
            />
            {measurements.state !== "ready" || measurements.records?.length === 0 ? null : (
              <MeasuredCoverageSection
                target={target}
                choices={choices}
                measurements={measurements}
                seenDays={readSeenDays(sites)}
                onClose={onClose}
              />
            )}
            <EstimatedCellTables measurements={measurements} />
          </div>
        ) : (
          <EstimatedDirectionsTab directions={directions} bandsById={measurements.bandsById ?? NO_BANDS} />
        )}
      </div>
    </StationDialogShell>
  );
}
