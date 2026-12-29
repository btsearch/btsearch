import type { ReportedContent } from "@openbts/shared/contract";
import { useTranslation } from "react-i18next";

import { ReportedItemBadge } from "../components/reportedItemBadge";
import { ReportedItemIdentity } from "../components/reportedItemIdentity";
import { ReportReasons } from "../components/reportReasons";
import { WaitingTime } from "../components/waitingTime";
import { getReportedItemTitle } from "../reportedItem";
import { useReportedContentList } from "./reportedContentContext";
import type { DataTableViewState } from "@/components/ui/data-table";
import { Skeleton } from "@/components/ui/skeleton";
import { type RecordListEmptyState, RecordListMobileList } from "@/features/admin/reference/components/shared/recordListPrimitives";

type ReportedContentMobileListProps = {
  items: ReportedContent[];
  viewState: DataTableViewState;
  emptyState: RecordListEmptyState;
  isRetrying: boolean;
  onOpen: (item: ReportedContent) => void;
  onRetry: () => unknown;
};

const SKELETON_CARD_COUNT = 6;
const STATE_MIN_HEIGHT = "20rem";

function MobileCardSkeleton() {
  return (
    <div className="flex gap-3 px-3 py-2.5">
      <Skeleton className="size-8 shrink-0 rounded-lg" />
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-3 w-40" />
        <Skeleton className="h-3 w-52" />
      </div>
    </div>
  );
}

function MobileCard({ item, onOpen }: { item: ReportedContent; onOpen: (item: ReportedContent) => void }) {
  const { t } = useTranslation("admin");
  const { lookups } = useReportedContentList();

  return (
    <div className="relative transition-colors hover:bg-muted/50">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`${t(`reportedContent.targets.${item.targetType}.name`)}: ${getReportedItemTitle(item, t)}`}
        className="absolute inset-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        onClick={() => onOpen(item)}
      />
      <div className="pointer-events-none px-3 py-2.5">
        <ReportedItemIdentity item={item} lookups={lookups} />
        <div className="mt-1.5 flex items-center gap-2 pl-11 text-xs text-muted-foreground">
          <div className="min-w-0 flex-1">
            <ReportReasons item={item} />
          </div>
          <span className="shrink-0 tabular-nums">{t("observationFlags.people", { count: item.reportCount })}</span>
          {item.status === "open" ? <WaitingTime since={item.createdAt} /> : <ReportedItemBadge item={item} />}
        </div>
      </div>
    </div>
  );
}

export function ReportedContentMobileList({ items, viewState, emptyState, isRetrying, onOpen, onRetry }: ReportedContentMobileListProps) {
  return (
    <div className="overflow-hidden rounded-t-lg border border-b-0 bg-card">
      <RecordListMobileList
        viewState={viewState}
        emptyState={emptyState}
        isRetrying={isRetrying}
        onRetry={onRetry}
        skeletonRow={<MobileCardSkeleton />}
        skeletonRowCount={SKELETON_CARD_COUNT}
        stateMinHeight={STATE_MIN_HEIGHT}
      >
        {items.map((item) => (
          <li key={item.id}>
            <MobileCard item={item} onOpen={onOpen} />
          </li>
        ))}
      </RecordListMobileList>
    </div>
  );
}
