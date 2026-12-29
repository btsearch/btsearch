import type { ReportedContent } from "@openbts/shared/contract";
import { type QueryClient, keepPreviousData, queryOptions } from "@tanstack/react-query";

import { type ReportedContentListParams, type ReportedContentPage, fetchReportedContent, fetchReportedContentPage } from "./api";
import { invalidateAuditOperationQueries } from "@/features/admin/audit-operations/queries";
import { invalidateCommentQueries } from "@/features/admin/comments/queries";
import { discardDeletedListQueries } from "@/features/admin/lists/api";
import { invalidateUserAdminQueries } from "@/features/admin/users/api/queryKeys";
import { userProfileQueryPrefix } from "@/features/user-profile/queries";

const REPORTED_CONTENT_ROOT = ["admin", "reported-content"] as const;
const PHOTO_QUERY_ROOTS = ["station-photos", "location-photos", "photos-gallery"] as const;

const reportedContentKeys = {
  all: () => REPORTED_CONTENT_ROOT,
  lists: () => [...REPORTED_CONTENT_ROOT, "list"] as const,
  list: (params: ReportedContentListParams) => [...REPORTED_CONTENT_ROOT, "list", params] as const,
  detail: (id: string) => [...REPORTED_CONTENT_ROOT, "detail", id] as const,
};

export function reportedContentListQueryOptions(params: ReportedContentListParams) {
  return queryOptions({
    queryKey: reportedContentKeys.list(params),
    queryFn: ({ signal }) => fetchReportedContentPage(params, signal),
    placeholderData: keepPreviousData,
    staleTime: 0,
    refetchOnMount: "always" as const,
  });
}

export function openReportedContentCountQueryOptions() {
  return reportedContentListQueryOptions({ statuses: ["open"], limit: 1, offset: 0 });
}

export function reportedContentQueryOptions(id: string) {
  return queryOptions({
    queryKey: reportedContentKeys.detail(id),
    queryFn: ({ signal }) => fetchReportedContent(id, signal),
    staleTime: 0,
  });
}

function storeInPage(page: ReportedContentPage, resolved: ReportedContent): ReportedContentPage {
  if (!page.items.some((item) => item.id === resolved.id)) return page;
  if (page.statuses.includes(resolved.status)) return { ...page, items: page.items.map((item) => (item.id === resolved.id ? resolved : item)) };
  return { ...page, items: page.items.filter((item) => item.id !== resolved.id), total: Math.max(0, page.total - 1) };
}

export function storeResolvedContent(queryClient: QueryClient, resolved: ReportedContent): void {
  queryClient.setQueriesData<ReportedContentPage>({ queryKey: reportedContentKeys.lists() }, (page) =>
    page === undefined ? page : storeInPage(page, resolved),
  );
  queryClient.setQueryData<ReportedContent>(reportedContentKeys.detail(resolved.id), (detail) =>
    detail === undefined ? undefined : { ...resolved, reports: detail.reports },
  );
}

export function invalidateReportedContentLists(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: reportedContentKeys.lists() });
}

export function invalidateReportedContentQueries(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: reportedContentKeys.all() });
}

export function invalidateRemovedContentQueries(queryClient: QueryClient, removed: ReportedContent): void {
  const { targetType, targetId, author, station } = removed;

  if (targetType === "comment" && station !== null && author !== null) {
    invalidateCommentQueries(queryClient, { stationId: station.id, author });
    return;
  }
  if (targetType === "photo") {
    for (const root of PHOTO_QUERY_ROOTS) void queryClient.invalidateQueries({ queryKey: [root] });
    if (author?.username) void queryClient.invalidateQueries({ queryKey: userProfileQueryPrefix(author.username) });
  } else if (targetType === "list" && targetId !== null) void discardDeletedListQueries(queryClient, targetId);
  else if (targetType === "user" && targetId !== null) void invalidateUserAdminQueries(queryClient, targetId);
  invalidateAuditOperationQueries(queryClient);
}
