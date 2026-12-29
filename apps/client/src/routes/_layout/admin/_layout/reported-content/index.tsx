import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { ReportedContentPage } from "@/features/admin/reported-content/page/reportedContentPage";
import {
  type ReportedContentCriteria,
  parseReportedContentSearch,
  readReportedContentCriteria,
  toReportedContentSearch,
} from "@/features/admin/reported-content/reportedContentSearch";
import { useSettledSession } from "@/hooks/useSettledSession";

function ReportedContentRoutePage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const { data: session } = useSettledSession();

  function changeCriteria(changes: Partial<ReportedContentCriteria>) {
    void navigate({
      from: Route.fullPath,
      search: (current) => toReportedContentSearch({ ...readReportedContentCriteria(current), ...changes }),
      replace: true,
    });
  }

  return (
    <ReportedContentPage criteria={readReportedContentCriteria(search)} isAdmin={session?.user.role === "admin"} onCriteriaChange={changeCriteria} />
  );
}

export const Route = createFileRoute("/_layout/admin/_layout/reported-content/")({
  validateSearch: parseReportedContentSearch,
  component: ReportedContentRoutePage,
  staticData: {
    titleKey: "items.reportedContent",
    i18nNamespace: "nav",
    breadcrumbs: [{ titleKey: "sections.admin", i18nNamespace: "nav" }],
    allowedRoles: ["admin", "editor"],
  },
});
