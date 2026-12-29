import type { ReportTarget, ReportedContent, ReportedContentList, ReportedContentStatus, ReportedContentUpdate } from "@openbts/shared/contract";

import { API_V2_BASE, JSON_HEADERS, appendList, fetchJson, fetchV2Data } from "@/lib/api";

export type ReportedContentListParams = {
  statuses: readonly ReportedContentStatus[];
  targetTypes?: readonly ReportTarget[];
  limit: number;
  offset: number;
};

export type ReportedContentPage = {
  items: ReportedContent[];
  total: number;
  statuses: readonly ReportedContentStatus[];
};

export async function fetchReportedContentPage(params: ReportedContentListParams, signal?: AbortSignal): Promise<ReportedContentPage> {
  const query = new URLSearchParams({ includeTotal: "true", limit: String(params.limit), offset: String(params.offset) });
  appendList(query, "statuses", params.statuses);
  appendList(query, "targetTypes", params.targetTypes);

  const response = await fetchJson<ReportedContentList>(`${API_V2_BASE}/reported-content?${query.toString()}`, { signal });
  return { items: response.data, total: response.paging.total ?? response.data.length, statuses: params.statuses };
}

export function fetchReportedContent(id: string, signal?: AbortSignal): Promise<ReportedContent> {
  return fetchV2Data<ReportedContent>(`reported-content/${id}?include=reports`, { signal });
}

export function resolveReportedContent(id: string, update: ReportedContentUpdate): Promise<ReportedContent> {
  return fetchV2Data<ReportedContent>(`reported-content/${id}`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify(update) });
}
