import type { ReportedContent } from "@openbts/shared/contract";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { type ReportDecision, useReportResolution } from "../mutations";
import { openReportedContentCountQueryOptions, reportedContentListQueryOptions } from "../queries";
import {
  REPORTED_CONTENT_MAX_LIMIT,
  type ReportedContentCriteria,
  getLastReportedContentPage,
  getModeratedTargets,
  toReportedContentListParams,
} from "../reportedContentSearch";
import { ReportedContentContext } from "./reportedContentContext";
import { ReportedContentMobileFilterRail, ReportedContentQueueSwitch, ReportedContentTypeSwitch } from "./reportedContentFilters";
import { ReportedContentSheet } from "./reportedContentSheet";
import { ReportedContentTable } from "./reportedContentTable";
import { FLOATING_NAV_ACTION_TARGET_ID } from "@/components/layout/floatingNav";
import { DataTable, getDataTableViewState } from "@/components/ui/data-table";
import { STALE_NOTICE_CORNER_CLASS, StaleDataNotice } from "@/components/ui/error-state";
import { useNavActionTarget } from "@/contexts/navActions";
import { useCommentsArea } from "@/features/admin/comments/page/useCommentsArea";
import { useFloatingDialogStack } from "@/features/floating-dialogs/components/floatingDialogStackProvider";
import { useMapLookups } from "@/features/map/data/mapLookups";
import { MobileFilterRailFloating, MobileFilterRailInline } from "@/features/shared/filterPanel";
import { useFittedListPagination } from "@/hooks/useFittedListPagination";
import { cn } from "@/lib/utils";

type ReportedContentPageProps = {
  criteria: ReportedContentCriteria;
  isAdmin: boolean;
  onCriteriaChange: (changes: Partial<ReportedContentCriteria>) => void;
};

type SheetState = { item: ReportedContent | null; isOpen: boolean };

const MOBILE_PAGE_SIZE = 20;
const NO_ITEMS: ReportedContent[] = [];

export function ReportedContentPage({ criteria, isAdmin, onCriteriaChange }: ReportedContentPageProps) {
  const { t } = useTranslation(["admin", "nav"]);
  const navActionTarget = useNavActionTarget();
  const { openStationDialog } = useFloatingDialogStack();
  const { lookups, isError: haveLookupsFailed } = useMapLookups();
  const area = useCommentsArea(lookups, haveLookupsFailed);
  const { pending, resolve } = useReportResolution();
  const [sheet, setSheet] = useState<SheetState>({ item: null, isOpen: false });
  const paging = useFittedListPagination({
    page: criteria.page,
    chosenPageSize: criteria.pageSize,
    maxPageSize: REPORTED_CONTENT_MAX_LIMIT,
    mobilePageSize: MOBILE_PAGE_SIZE,
    onPagingChange: onCriteriaChange,
  });
  const {
    isMobile,
    isPageSizeMeasured,
    autoPageSize,
    containerRef,
    pagination: { pageSize },
  } = paging;
  const { queue, type } = criteria;
  const targets = getModeratedTargets(isAdmin);
  const shownType = type === "all" || targets.includes(type) ? type : "all";
  const listParams = toReportedContentListParams({ ...criteria, type: shownType }, pageSize);
  const listQuery = useQuery({ ...reportedContentListQueryOptions(listParams), enabled: isPageSizeMeasured });
  const { data: openCountPage } = useQuery(openReportedContentCountQueryOptions());
  const items = listQuery.data?.items ?? NO_ITEMS;
  const total = listQuery.data?.total ?? 0;
  const hasRows = items.length > 0;
  const hasRequestedPage = listQuery.data !== undefined && !listQuery.isPlaceholderData;
  const lastPage = getLastReportedContentPage(total, pageSize);
  const isPastLastPage = hasRequestedPage && !hasRows && criteria.page > lastPage;

  useEffect(() => {
    if (isPastLastPage) onCriteriaChange({ page: lastPage });
  }, [isPastLastPage, lastPage, onCriteriaChange]);

  const hasFloatingMobileFilters = isMobile && navActionTarget?.id === FLOATING_NAV_ACTION_TARGET_ID;
  const isRefillingPage = total > 0 && listQuery.isFetching;
  const isLoading = !isPageSizeMeasured || listQuery.isLoading || (!hasRows && (listQuery.isPlaceholderData || isPastLastPage || isRefillingPage));
  const viewState = getDataTableViewState(isLoading, listQuery.isError && !hasRows, hasRows);
  const isTableScrollable = pageSize > autoPageSize || viewState === "error" || viewState === "empty";

  let scrollClass = isTableScrollable ? "overflow-y-auto" : "overflow-y-clip";
  if (isMobile) scrollClass = "overflow-y-auto overscroll-y-contain";

  let listNotice: ReactNode = null;
  if (listQuery.isError && hasRows) {
    listNotice = <StaleDataNotice onRetry={listQuery.refetch} isRetrying={listQuery.isFetching} className={STALE_NOTICE_CORNER_CLASS} />;
  } else if (listQuery.isFetching && !isLoading && !listQuery.isError) {
    listNotice = <DataTable.UpdatingIndicator className="z-40" />;
  }

  function changeSheetOpen(isOpen: boolean) {
    setSheet((current) => ({ ...current, isOpen }));
  }

  function openItem(item: ReportedContent) {
    setSheet({ item, isOpen: true });
  }

  function decide(item: ReportedContent, decision: ReportDecision) {
    resolve(
      { item, decision },
      {
        onSuccess: () => setSheet((current) => (current.item?.id === item.id ? { ...current, isOpen: false } : current)),
      },
    );
  }

  function openItemStation({ station }: ReportedContent) {
    if (station === null) return;
    changeSheetOpen(false);
    openStationDialog(station.id, "internal", station.locationId ?? undefined);
  }

  const queueProps = {
    queue,
    openCount: openCountPage?.total,
    onQueueChange: (nextQueue: ReportedContentCriteria["queue"]) => onCriteriaChange({ queue: nextQueue, page: 0 }),
  };
  const typeProps = {
    type: shownType,
    targets,
    onTypeChange: (nextType: ReportedContentCriteria["type"]) => onCriteriaChange({ type: nextType, page: 0 }),
  };
  const mobileFilterRail = isMobile ? <ReportedContentMobileFilterRail {...queueProps} {...typeProps} /> : null;

  return (
    <ReportedContentContext.Provider value={{ queue, lookups }}>
      <div className="flex-1 flex flex-col pl-3 pt-3 pr-3 gap-3 min-h-0 overflow-hidden">
        <header className="flex shrink-0 flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight">{t("nav:items.reportedContent")}</h1>
            <p className="mt-1 text-sm text-muted-foreground max-md:hidden">
              {isAdmin ? t("admin:reportedContent.description") : t("admin:reportedContent.editorDescription")}
              {area === null ? null : (
                <>
                  <span aria-hidden="true" className="mx-1.5">
                    ·
                  </span>
                  <span>{area}</span>
                </>
              )}
            </p>
          </div>
          {isMobile ? null : <ReportedContentQueueSwitch {...queueProps} />}
        </header>

        {isMobile ? null : <ReportedContentTypeSwitch {...typeProps} />}
        {isMobile && !hasFloatingMobileFilters ? <MobileFilterRailInline>{mobileFilterRail}</MobileFilterRailInline> : null}

        <div
          ref={containerRef}
          className={cn("custom-scrollbar relative min-h-0 flex-1 overflow-x-hidden", scrollClass, hasFloatingMobileFilters && "max-md:mb-10")}
          aria-busy={isLoading || listQuery.isFetching}
        >
          {listNotice}
          <ReportedContentTable
            items={items}
            total={total}
            viewState={viewState}
            paging={paging}
            hasTypeFilter={shownType !== "all"}
            isRetrying={listQuery.isFetching}
            onOpen={openItem}
            onClearFilters={() => onCriteriaChange({ type: "all", page: 0 })}
            onRetry={listQuery.refetch}
          />
        </div>

        {hasFloatingMobileFilters && navActionTarget ? (
          <MobileFilterRailFloating target={navActionTarget}>{mobileFilterRail}</MobileFilterRailFloating>
        ) : null}
      </div>

      <ReportedContentSheet
        item={sheet.item}
        open={sheet.isOpen}
        isMobile={isMobile}
        isAdmin={isAdmin}
        lookups={lookups}
        pending={pending}
        onOpenChange={changeSheetOpen}
        onDecide={decide}
        onStationOpen={openItemStation}
      />
    </ReportedContentContext.Provider>
  );
}
