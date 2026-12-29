import type { BlockedUser, HiddenContent, HiddenContentTarget, ReportCreate } from "@openbts/shared/contract";
import { type QueryClient, queryOptions } from "@tanstack/react-query";

import { huntersQueryOptions } from "@/features/hunters/queries";
import { listKeys } from "@/features/lists/api";
import { stationCommentKeys } from "@/features/station-details/station/comments/api";
import { USER_PROFILE_QUERY_KEY } from "@/features/user-profile/queries";
import { API_V2_BASE, JSON_HEADERS, fetchJson, fetchV2Data } from "@/lib/api";

export type HiddenContentRef = { type: HiddenContentTarget; id: string };
export type UserIdentity = { id: string; username: string | null; name: string | null };

const moderationKeys = {
  all: ["moderation"] as const,
  blockedUsers: (userId: string) => ["moderation", "blocked-users", userId] as const,
  hiddenContent: (userId: string) => ["moderation", "hidden-content", userId] as const,
};

function blockedUserUrl(userId: string): string {
  return `${API_V2_BASE}/me/blocked-users/${encodeURIComponent(userId)}`;
}

function hiddenContentUrl({ type, id }: HiddenContentRef): string {
  return `${API_V2_BASE}/me/hidden-content/${type}/${encodeURIComponent(id)}`;
}

export function sendReport(report: ReportCreate): Promise<void> {
  return fetchJson(`${API_V2_BASE}/reports`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(report) });
}

export function blockUser(userId: string): Promise<void> {
  return fetchJson(blockedUserUrl(userId), { method: "PUT" });
}

export function unblockUser(userId: string): Promise<void> {
  return fetchJson(blockedUserUrl(userId), { method: "DELETE" });
}

export function hideContent(content: HiddenContentRef): Promise<void> {
  return fetchJson(hiddenContentUrl(content), { method: "PUT" });
}

export function unhideContent(content: HiddenContentRef): Promise<void> {
  return fetchJson(hiddenContentUrl(content), { method: "DELETE" });
}

export function blockedUsersQueryOptions(userId: string) {
  return queryOptions({
    queryKey: moderationKeys.blockedUsers(userId),
    queryFn: ({ signal }) => fetchV2Data<BlockedUser[]>("me/blocked-users", { signal }),
  });
}

export function hiddenContentQueryOptions(userId: string) {
  return queryOptions({
    queryKey: moderationKeys.hiddenContent(userId),
    queryFn: ({ signal }) => fetchV2Data<HiddenContent[]>("me/hidden-content", { signal }),
  });
}

export async function refreshVisibleContent(queryClient: QueryClient): Promise<void> {
  const queryKeys = [moderationKeys.all, stationCommentKeys.all, USER_PROFILE_QUERY_KEY, huntersQueryOptions().queryKey, listKeys.everyList()];
  await Promise.all(queryKeys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
}
