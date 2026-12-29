import type { ReportedContent } from "@openbts/shared/contract";
import { type CellContext, createColumnHelper } from "@tanstack/react-table";
import { useTranslation } from "react-i18next";

import { ReportedItemBadge } from "../components/reportedItemBadge";
import { ReportedItemIdentity } from "../components/reportedItemIdentity";
import { ReportReasons } from "../components/reportReasons";
import { WaitingTime } from "../components/waitingTime";
import { useReportedContentList } from "./reportedContentContext";
import { RelativeTime } from "@/components/ui/relative-time";
import { CommentAuthor } from "@/features/admin/comments/page/adminCommentsCells";
import type { AppTableFeatures } from "@/lib/tableFeatures";

type ReportedContentCellProps = Pick<CellContext<AppTableFeatures, ReportedContent, unknown>, "row">;

const columnHelper = createColumnHelper<AppTableFeatures, ReportedContent>();

function ContentHeader() {
  const { t } = useTranslation("admin");
  return t("comments.table.content");
}

function AuthorHeader() {
  const { t } = useTranslation("common");
  return t("labels.author");
}

function ReasonHeader() {
  const { t } = useTranslation("admin");
  return t("measurements.reason");
}

function ReportersHeader() {
  const { t } = useTranslation("admin");
  return t("reportedContent.table.reporters");
}

function TimeHeader() {
  const { t } = useTranslation("admin");
  const { queue } = useReportedContentList();
  return queue === "open" ? t("reportedContent.table.waiting") : t("reportedContent.table.decision");
}

function ContentCell({ row }: ReportedContentCellProps) {
  const { lookups } = useReportedContentList();
  return <ReportedItemIdentity item={row.original} lookups={lookups} />;
}

function AuthorCell({ row }: ReportedContentCellProps) {
  const { t } = useTranslation("admin");
  const { author } = row.original;
  if (author === null) return <span className="text-sm text-muted-foreground">{t("measurements.deletedAccount")}</span>;
  return <CommentAuthor author={author} />;
}

function ReasonCell({ row }: ReportedContentCellProps) {
  return <ReportReasons item={row.original} />;
}

function ReportersCell({ row }: ReportedContentCellProps) {
  const { t } = useTranslation("admin");
  return <span className="whitespace-nowrap tabular-nums">{t("observationFlags.people", { count: row.original.reportCount })}</span>;
}

function TimeCell({ row }: ReportedContentCellProps) {
  const item = row.original;
  if (item.resolvedAt === null) return <WaitingTime since={item.createdAt} />;

  return (
    <div className="flex flex-col items-start gap-0.5">
      <ReportedItemBadge item={item} />
      <time dateTime={item.resolvedAt} className="text-xs whitespace-nowrap text-muted-foreground">
        <RelativeTime date={item.resolvedAt} />
      </time>
    </div>
  );
}

export const REPORTED_CONTENT_COLUMNS = columnHelper.columns([
  columnHelper.display({ id: "content", size: 380, header: ContentHeader, cell: ContentCell }),
  columnHelper.display({ id: "author", size: 190, header: AuthorHeader, cell: AuthorCell }),
  columnHelper.display({ id: "reason", size: 210, header: ReasonHeader, cell: ReasonCell }),
  columnHelper.display({ id: "reporters", size: 110, header: ReportersHeader, cell: ReportersCell }),
  columnHelper.display({ id: "time", size: 150, header: TimeHeader, cell: TimeCell }),
]);
