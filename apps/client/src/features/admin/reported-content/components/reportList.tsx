import type { ContentReport, ReportTarget } from "@openbts/shared/contract";
import { useTranslation } from "react-i18next";

import { UserAvatar } from "@/components/app/userAvatar";
import { InlineError } from "@/components/ui/error-state";
import { RelativeTime } from "@/components/ui/relative-time";
import { Skeleton } from "@/components/ui/skeleton";
import { SHEET_SECTION_TITLE_CLASS } from "@/features/admin/comments/components/sheetStyles";
import { getPickerUserName, toPickerAvatarUser } from "@/features/admin/users/picker/pickerUser";
import { UserLink } from "@/features/user-profile/components/userLink";
import { formatFullDate } from "@/lib/format";

type ReportListProps = {
  targetType: ReportTarget;
  reports: ContentReport[] | undefined;
  reportCount: number;
  hasFailed: boolean;
  isRetrying: boolean;
  isAboutViewer: boolean;
  onRetry: () => unknown;
};

const NO_ACCOUNT = { name: "", image: null };

function ReportRow({ report, isAboutViewer }: { report: ContentReport; isAboutViewer: boolean }) {
  const { t, i18n } = useTranslation(["admin", "moderation"]);
  const { reporter } = report;
  const reporterName = reporter === null ? null : getPickerUserName(reporter);
  const missingName = isAboutViewer ? t("reportedContent.sheet.hiddenReporter") : t("measurements.deletedAccount");

  return (
    <li className="flex gap-2.5 p-3">
      <UserAvatar user={reporter === null ? NO_ACCOUNT : toPickerAvatarUser(reporter)} className="size-7 *:data-[slot=avatar-fallback]:text-[10px]" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <UserLink user={reporter} className="min-w-0 truncate text-sm font-medium">
            {reporterName ?? missingName}
          </UserLink>
          <time
            dateTime={report.createdAt}
            title={formatFullDate(report.createdAt, i18n.language)}
            className="ml-auto shrink-0 text-xs text-muted-foreground"
          >
            <RelativeTime date={report.createdAt} />
          </time>
        </div>
        <p className="text-[0.8125rem] leading-4.5 text-muted-foreground">{t(`moderation:reasons.${report.reason}`)}</p>
        {report.note ? <p className="mt-1 text-sm whitespace-pre-wrap wrap-anywhere">{report.note}</p> : null}
      </div>
    </li>
  );
}

export function ReportList({ targetType, reports, reportCount, hasFailed, isRetrying, isAboutViewer, onRetry }: ReportListProps) {
  const { t } = useTranslation("admin");

  return (
    <section className="flex flex-col gap-3">
      <h3 className={SHEET_SECTION_TITLE_CLASS}>{t("reportedContent.sheet.reportedBy", { count: reportCount })}</h3>
      {reports === undefined && hasFailed ? <InlineError size="sm" onRetry={onRetry} isRetrying={isRetrying} /> : null}
      {reports === undefined && !hasFailed ? <Skeleton className="h-16 w-full rounded-lg" /> : null}
      {reports === undefined ? null : (
        <ul className="divide-y rounded-lg border bg-muted/30">
          {reports.map((report) => (
            <ReportRow key={report.id} report={report} isAboutViewer={isAboutViewer} />
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        {isAboutViewer ? t("reportedContent.sheet.reportersHiddenFromYou") : t(`reportedContent.targets.${targetType}.reportersHidden`)}
      </p>
    </section>
  );
}
