import { ViewOffIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ObservedCellRecord } from "@openbts/shared/contract";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { PopupCoordinatesFooter, PopupGuestMarks, PopupOperatorName, PopupRow, PopupShareButton, PopupStationId } from "../../components/popupParts";
import { TechnologySummary, TechnologySummarySkeleton } from "../../components/technologySummary";
import { type MapLookups, getOperatorLook } from "../../data/mapLookups";
import { listGuests } from "../../data/mapPoints";
import { getObservedSiteMapHash } from "../../mapLinks";
import { getObservedCellTechnologyBands } from "../../utils";
import { observedCellsQueryOptions } from "../api/observedQueries";
import { SwitchRow } from "../card/cardParts";
import { type MeasuredCoverageTarget, hideMeasuredCoverage, showMeasuredCoverage, useIsMeasuredCoverageShownFor } from "../coverage/coverageStore";
import {
  type EstimatedSiteMarker,
  type EstimatedSiteOperator,
  describeMeasuredBy,
  findMatchedStationId,
  findPlaceOperator,
  findPrimarySite,
  findSuggestedStation,
  getEstimatedSiteName,
  getEstimatedSitesName,
  isShownAtStation,
  listEstimatedSiteOperators,
  readSiteVisibility,
} from "./estimatedSites";
import { LinkedStation } from "./linkedStation";
import { SitePlacementLine } from "./sitePlacementLine";
import { CloseButton } from "@/components/ui/close-button";
import { InlineError } from "@/components/ui/error-state";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIsMobile } from "@/hooks/useMobile";
import { APP_NAME } from "@/lib/api";
import { formatShortDate } from "@/lib/format";

type EstimatedSitePopupProps = {
  marker: EstimatedSiteMarker;
  lookups: MapLookups | undefined;
  isStaff: boolean;
  onClose: () => void;
  onOpenStation: (stationId: number) => void;
  onOpenSite: (operator: EstimatedSiteOperator) => void;
};

type OperatorRowProps = {
  operator: EstimatedSiteOperator;
  cells: readonly ObservedCellRecord[] | null;
  lookups: MapLookups | undefined;
  onOpen: () => void;
};

const NO_CELLS: ObservedCellRecord[] = [];
const NOTE_CLASS = "px-3 pt-2 text-[11px] leading-4 text-muted-foreground";

function OperatorRow({ operator, cells, lookups, onOpen }: OperatorRowProps) {
  const { t } = useTranslation("main");
  const sites = operator.entries.map((entry) => entry.site);
  const siteIds = new Set(sites.map((site) => site.id));
  const operatorCells = cells?.filter((cell) => cell.observedSiteId !== null && siteIds.has(cell.observedSiteId)) ?? null;
  const look = getOperatorLook(lookups, operator.operatorId);
  const guestOperatorIds = [...new Set(sites.flatMap((site) => site.guestOperatorIds))];
  const guests = lookups === undefined ? [] : listGuests(guestOperatorIds, lookups);

  return (
    <PopupRow
      brand={look.brand}
      color={look.color}
      onOpen={onOpen}
      title={
        <>
          <PopupOperatorName name={look.operator?.name ?? t("unknownOperator")} />
          {guests.length > 0 ? <PopupGuestMarks guests={guests} /> : null}
          <PopupStationId id={getEstimatedSitesName(sites)} />
        </>
      }
    >
      {operatorCells === null ? (
        <TechnologySummarySkeleton />
      ) : (
        <TechnologySummary bands={getObservedCellTechnologyBands(operatorCells, lookups?.bandsById)} className="pl-0" />
      )}
    </PopupRow>
  );
}

function VisibilityNote({ children }: { children: string }) {
  return (
    <p className="flex gap-1.5 px-3 pt-1.5 text-[11px] leading-4 text-foreground/80">
      <HugeiconsIcon icon={ViewOffIcon} className="mt-0.5 size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

export function EstimatedSitePopupContent({ marker, lookups, isStaff, onClose, onOpenStation, onOpenSite }: EstimatedSitePopupProps) {
  const { t, i18n } = useTranslation("main");
  const isMobile = useIsMobile();
  const [first] = marker.entries;
  const { site } = first;
  const placeSiteIds = marker.placeEntries.map((entry) => entry.site.id);
  const cellsQuery = useQuery(observedCellsQueryOptions({ kind: "sites", observedSiteIds: placeSiteIds }));
  const cells = cellsQuery.data ?? (cellsQuery.isError ? NO_CELLS : null);
  const title = getEstimatedSiteName(site);
  const isAtStation = isShownAtStation(site);
  const language = i18n.resolvedLanguage ?? i18n.language;
  const coverageTarget: MeasuredCoverageTarget = {
    kind: "estimatedSite",
    observedSiteIds: marker.entries.map((entry) => entry.site.id),
    placeSiteIds,
    hasOwnSites: marker.entries.some((entry) => entry.source === "mine"),
    isAtStation,
    operatorId: site.operatorId,
    title,
    latitude: marker.latitude,
    longitude: marker.longitude,
  };
  const isCoverageShown = useIsMeasuredCoverageShownFor(coverageTarget);
  const visibility = readSiteVisibility(first, isStaff, t);
  const measuredLine = describeMeasuredBy([site], visibility.isOwn, language, t);
  const suggested = findSuggestedStation(marker.placeEntries.map((entry) => entry.site));
  const operators = listEstimatedSiteOperators(marker.entries).map((shown) => findPlaceOperator(marker.placeEntries, shown.operatorId));
  const sharedSite = findPrimarySite(operators[0].entries.map((entry) => entry.site));
  const shareUrl = `${window.location.origin}/#${getObservedSiteMapHash(sharedSite.id, marker)}`;

  function changeCoverage(isOn: boolean) {
    if (!isOn) {
      hideMeasuredCoverage();
      return;
    }
    showMeasuredCoverage(coverageTarget);
    if (isMobile) onClose();
  }

  return (
    <div className="w-72 text-sm">
      <div className="flow-root border-b border-border/50 py-2 pr-1.5 pl-3">
        <div className="float-right -my-0.5 ml-2 flex items-center">
          <PopupShareButton url={shareUrl} title={title} label={t("crowd.popup.share")} />
          <CloseButton size="xs" onClick={onClose} />
        </div>
        <h3 className="overflow-x-clip text-sm leading-5 font-medium tabular-nums">
          {title}
          <Tooltip>
            <TooltipTrigger render={<span className="ml-1.5 cursor-help text-[11px] font-semibold whitespace-nowrap text-muted-foreground" />}>
              {t("crowd.estimated")}
            </TooltipTrigger>
            <TooltipContent>{t(isAtStation ? "crowd.estimatedAtStationHint" : "crowd.estimatedHint", { appName: APP_NAME })}</TooltipContent>
          </Tooltip>
        </h3>
        <SitePlacementLine site={site} lookups={lookups} />
      </div>

      <div className="max-h-72 overflow-y-auto">
        {operators.map((operator) => {
          const matchedStationId = findMatchedStationId(operator);
          return (
            <OperatorRow
              key={String(operator.operatorId)}
              operator={operator}
              cells={cells}
              lookups={lookups}
              onOpen={() => (matchedStationId === null ? onOpenSite(operator) : onOpenStation(matchedStationId))}
            />
          );
        })}
        {cellsQuery.isError ? (
          <InlineError size="sm" onRetry={() => void cellsQuery.refetch()} isRetrying={cellsQuery.isFetching} className="m-1" />
        ) : null}
      </div>

      {suggested === null ? null : (
        <LinkedStation
          site={suggested.site}
          stationId={suggested.stationId}
          isMatched={false}
          lookups={lookups}
          onOpenStation={onOpenStation}
          className="border-t border-border/50 px-3 py-2"
        />
      )}

      <div className="border-t border-border/50">
        {measuredLine === null ? null : <p className={NOTE_CLASS}>{measuredLine}</p>}
        {site.ignore ? (
          <p className={NOTE_CLASS}>
            {t("crowd.popup.ignored", { reason: site.ignore.reason, date: formatShortDate(site.ignore.ignoredAt, language) })}
          </p>
        ) : null}
        {visibility.isOwn ? <VisibilityNote>{t("crowd.popup.ownNote")}</VisibilityNote> : null}
        {visibility.staffReasons === null ? null : (
          <VisibilityNote>
            {visibility.staffReasons === "" ? t("crowd.popup.staffNote") : t("crowd.popup.staffNoteReasons", { reasons: visibility.staffReasons })}
          </VisibilityNote>
        )}
        <SwitchRow
          label={t("crowd.coverage.title")}
          checked={isCoverageShown}
          onCheckedChange={changeCoverage}
          className="h-8 justify-between gap-2 rounded-none px-3 hover:bg-muted/50"
        />
      </div>

      <PopupCoordinatesFooter
        latitude={marker.latitude}
        longitude={marker.longitude}
        detail={isAtStation ? undefined : t("crowd.popup.approximate")}
      />
    </div>
  );
}
