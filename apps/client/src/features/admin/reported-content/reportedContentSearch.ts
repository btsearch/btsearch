import type { ReportTarget, ReportedContentStatus } from "@openbts/shared/contract";

import type { ReportedContentListParams } from "./api";
import { getLastOffsetPage, parseSearchWholeNumber } from "@/lib/urlSearch";

export type ReportedContentQueue = "open" | "resolved";
export type ReportedContentTypeFilter = ReportTarget | "all";

type ReportedContentSearch = {
  queue?: "resolved";
  type?: ReportTarget;
  page?: number;
  size?: number;
};

export type ReportedContentCriteria = {
  queue: ReportedContentQueue;
  type: ReportedContentTypeFilter;
  page: number;
  pageSize: number | null;
};

export const REPORTED_CONTENT_MAX_LIMIT = 200;

const ADMIN_TARGETS: readonly ReportTarget[] = ["comment", "photo", "list", "user"];
const EDITOR_TARGETS: readonly ReportTarget[] = ["comment", "photo"];
const REPORTED_CONTENT_OFFSET_LIMIT = 100_000;
const STATUSES_BY_QUEUE: Record<ReportedContentQueue, readonly ReportedContentStatus[]> = { open: ["open"], resolved: ["kept", "removed"] };

export function getModeratedTargets(isAdmin: boolean): readonly ReportTarget[] {
  return isAdmin ? ADMIN_TARGETS : EDITOR_TARGETS;
}

export function parseReportedContentSearch(search: Record<string, unknown>): ReportedContentSearch {
  return {
    queue: search.queue === "resolved" ? "resolved" : undefined,
    type: ADMIN_TARGETS.find((target) => target === search.type),
    page: parseSearchWholeNumber(search.page, 1, REPORTED_CONTENT_OFFSET_LIMIT),
    size: parseSearchWholeNumber(search.size, 1, REPORTED_CONTENT_MAX_LIMIT),
  };
}

export function readReportedContentCriteria(search: ReportedContentSearch): ReportedContentCriteria {
  return { queue: search.queue ?? "open", type: search.type ?? "all", page: search.page ?? 0, pageSize: search.size ?? null };
}

export function toReportedContentSearch({ queue, type, page, pageSize }: ReportedContentCriteria): ReportedContentSearch {
  return {
    queue: queue === "resolved" ? "resolved" : undefined,
    type: type === "all" ? undefined : type,
    page: page > 0 ? page : undefined,
    size: pageSize ?? undefined,
  };
}

export function getLastReportedContentPage(total: number, pageSize: number): number {
  return getLastOffsetPage(total, pageSize, REPORTED_CONTENT_OFFSET_LIMIT);
}

export function toReportedContentListParams({ queue, type, page }: ReportedContentCriteria, pageSize: number): ReportedContentListParams {
  return {
    statuses: STATUSES_BY_QUEUE[queue],
    ...(type === "all" ? {} : { targetTypes: [type] }),
    limit: pageSize,
    offset: Math.min(page * pageSize, REPORTED_CONTENT_OFFSET_LIMIT),
  };
}
