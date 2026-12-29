import { CheckmarkCircle02Icon, Flag02Icon, Search01Icon } from "@hugeicons/core-free-icons";
import type { ReportedContent } from "@openbts/shared/contract";
import { useTable } from "@tanstack/react-table";
import { useTranslation } from "react-i18next";

import { getReportedItemTitle } from "../reportedItem";
import { REPORTED_CONTENT_COLUMNS } from "./reportedContentColumns";
import { useReportedContentList } from "./reportedContentContext";
import { ReportedContentMobileList } from "./reportedContentMobileList";
import { DataTable, type DataTableViewState } from "@/components/ui/data-table";
import { DataTablePagination } from "@/components/ui/data-table-pagination";
import { Skeleton } from "@/components/ui/skeleton";
import type { RecordListEmptyState } from "@/features/admin/reference/components/shared/recordListPrimitives";
import { ClearFiltersButton } from "@/features/shared/filterPanel";
import type { FittedListPagination } from "@/hooks/useFittedListPagination";
import { appTableFeatures } from "@/lib/tableFeatures";
import { cn } from "@/lib/utils";

type ReportedContentTableProps = {
  items: ReportedContent[];
  total: number;
  viewState: DataTableViewState;
  paging: FittedListPagination;
  hasTypeFilter: boolean;
  isRetrying: boolean;
  onOpen: (item: ReportedContent) => void;
  onClearFilters: () => void;
  onRetry: () => unknown;
};

const COLUMN_COUNT = REPORTED_CONTENT_COLUMNS.length;
const SKELETON_BAR_WIDTHS = ["w-28", "w-36", "w-16", "w-20"];

function getItemId(item: ReportedContent): string {
  return item.id;
}

function ReportedContentSkeletonBody({ rowCount }: { rowCount: number }) {
  return (
    <tbody aria-hidden="true" className="[&_tr:last-child]:border-0">
      {Array.from({ length: rowCount }, (_, rowIndex) => (
        <tr key={rowIndex} className="h-16 border-b">
          <td className="p-2 align-middle">
            <div className="flex items-center gap-3">
              <Skeleton className="size-8 shrink-0 rounded-lg" />
              <Skeleton className="h-4 w-60" />
            </div>
          </td>
          {SKELETON_BAR_WIDTHS.map((width) => (
            <td key={width} className="p-2 align-middle">
              <Skeleton className={cn("h-4 max-w-full", width)} />
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  );
}

export function ReportedContentTable({
  items,
  total,
  viewState,
  paging,
  hasTypeFilter,
  isRetrying,
  onOpen,
  onClearFilters,
  onRetry,
}: ReportedContentTableProps) {
  const { t } = useTranslation("admin");
  const { queue } = useReportedContentList();
  const { pagination, autoPageSize, pageSizeOptions } = paging;
  const table = useTable({
    features: appTableFeatures,
    data: items,
    columns: REPORTED_CONTENT_COLUMNS,
    getRowId: getItemId,
    manualPagination: true,
    rowCount: total,
    state: { pagination },
    onPaginationChange: paging.setPagination,
  });

  let emptyState: RecordListEmptyState = {
    icon: Flag02Icon,
    title: t("reportedContent.empty.resolvedTitle"),
    description: t("reportedContent.empty.resolvedDescription"),
  };
  if (hasTypeFilter) {
    emptyState = {
      icon: Search01Icon,
      title: t("reportedContent.empty.noMatchTitle"),
      action: <ClearFiltersButton count={1} onClick={onClearFilters} className="cursor-pointer" />,
    };
  } else if (queue === "open") {
    emptyState = {
      icon: CheckmarkCircle02Icon,
      title: t("dashboard.queueClear"),
      description: t("reportedContent.empty.openDescription"),
    };
  }

  if (paging.isMobile) {
    return (
      <div className="flex flex-col">
        <ReportedContentMobileList
          items={items}
          viewState={viewState}
          emptyState={emptyState}
          isRetrying={isRetrying}
          onOpen={onOpen}
          onRetry={onRetry}
        />
        <DataTable.PaginationFooter>
          <DataTablePagination table={table} totalItems={total} pageSizeOptions={pageSizeOptions} showRowsPerPage={false} />
        </DataTable.PaginationFooter>
      </div>
    );
  }

  return (
    <div className="min-w-full">
      <div className="custom-scrollbar overflow-x-auto">
        <DataTable.Root table={table} className="block rounded-b-none border-b-0">
          <DataTable.Table>
            <DataTable.Header />
            {viewState === "loading" ? <ReportedContentSkeletonBody rowCount={pagination.pageSize} /> : null}
            {viewState === "error" ? <DataTable.Error columns={COLUMN_COUNT} rows={autoPageSize} onRetry={onRetry} isRetrying={isRetrying} /> : null}
            {viewState === "empty" ? <DataTable.EmptyState columns={COLUMN_COUNT} rows={autoPageSize} {...emptyState} /> : null}
            {viewState === "ready" ? <DataTable.Body onRowClick={onOpen} getRowAriaLabel={(item) => getReportedItemTitle(item, t)} /> : null}
          </DataTable.Table>
        </DataTable.Root>
      </div>
      <DataTable.PaginationFooter>
        <DataTablePagination table={table} totalItems={total} pageSizeOptions={pageSizeOptions} />
      </DataTable.PaginationFooter>
    </div>
  );
}
