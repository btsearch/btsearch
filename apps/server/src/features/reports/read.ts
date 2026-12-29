import { attachments, contentReports, locationPhotos, reportedContent, stationComments, userLists, users } from "@openbts/drizzle";
import type { ReportReason, ReportedContent, ReportedContentInclude, ReportedContentListQuery, UserRef } from "@openbts/shared/contract";
import { type SQL, and, asc, count, desc, eq, inArray, isNotNull, isNull, ne, or } from "drizzle-orm";
import { createSelectSchema } from "drizzle-orm/zod";
import type { z } from "zod/v4";

import db from "../../database/psql.js";
import { unique } from "../../lib/collections.js";
import type { ActorAccess } from "../access/access.js";
import { stationInArea } from "../access/filters.js";
import { photoUrls } from "../photos/read.js";
import { loadUserRefs } from "../users/userRef.js";
import { loadTargetStations } from "./targets.js";

const reportedContentSelectSchema = createSelectSchema(reportedContent);
const contentReportSelectSchema = createSelectSchema(contentReports);

export type ReportedContentRow = z.infer<typeof reportedContentSelectSchema>;
type ContentReportRow = z.infer<typeof contentReportSelectSchema>;
type Target = { id: string; images: string[] };
type Page = { limit: number; offset: number };

function reachOf(access: ActorAccess): SQL | undefined {
  if (access.role === "admin") return undefined;
  return and(
    inArray(reportedContent.targetType, ["comment", "photo"]),
    stationInArea(access.grants, reportedContent.stationId),
    or(isNull(reportedContent.authorId), ne(reportedContent.authorId, access.userId)),
  );
}

const isResolvedOrPresent = or(
  ne(reportedContent.status, "open"),
  isNotNull(reportedContent.commentId),
  isNotNull(reportedContent.locationPhotoId),
  isNotNull(reportedContent.listId),
  isNotNull(reportedContent.reportedUserId),
);

function listConditions(access: ActorAccess, { statuses, targetTypes }: Pick<ReportedContentListQuery, "statuses" | "targetTypes">): SQL | undefined {
  return and(
    reachOf(access),
    isResolvedOrPresent,
    statuses ? inArray(reportedContent.status, statuses) : undefined,
    targetTypes ? inArray(reportedContent.targetType, targetTypes) : undefined,
  );
}

export async function listReportedContent(
  access: ActorAccess,
  query: Pick<ReportedContentListQuery, "statuses" | "targetTypes" | "includeTotal">,
  { limit, offset }: Page,
): Promise<{ rows: ReportedContentRow[]; total: number | null }> {
  const conditions = listConditions(access, query);
  const isOpenQueue = query.statuses?.length === 1 && query.statuses[0] === "open";
  const direction = isOpenQueue ? asc : desc;
  const [rows, totals] = await Promise.all([
    db
      .select()
      .from(reportedContent)
      .where(conditions)
      .orderBy(direction(reportedContent.createdAt), direction(reportedContent.id))
      .limit(limit)
      .offset(offset),
    query.includeTotal ? db.select({ total: count() }).from(reportedContent).where(conditions) : null,
  ]);
  return { rows, total: totals ? (totals[0]?.total ?? 0) : null };
}

export async function findReportedContent(access: ActorAccess, id: string): Promise<ReportedContentRow | undefined> {
  const [row] = await db
    .select()
    .from(reportedContent)
    .where(and(eq(reportedContent.id, id), reachOf(access), isResolvedOrPresent))
    .limit(1);
  return row;
}

async function loadCommentTargets(commentIds: string[]): Promise<Map<string, Target>> {
  if (commentIds.length === 0) return new Map();

  const rows = await db
    .select({ id: stationComments.id, attachments: stationComments.attachments })
    .from(stationComments)
    .where(inArray(stationComments.id, commentIds));
  return new Map(rows.map((row) => [row.id, { id: row.id, images: (row.attachments ?? []).map(({ uuid }) => `/uploads/${uuid}.webp`) }]));
}

async function loadPhotoTargets(locationPhotoIds: number[]): Promise<Map<number, Target>> {
  if (locationPhotoIds.length === 0) return new Map();

  const rows = await db
    .select({ id: locationPhotos.id, fileId: attachments.uuid, hasThumb: attachments.has_thumb, hasFull: attachments.has_full })
    .from(locationPhotos)
    .innerJoin(attachments, eq(attachments.id, locationPhotos.attachment_id))
    .where(inArray(locationPhotos.id, locationPhotoIds));
  return new Map(rows.map((row) => [row.id, { id: row.fileId, images: [photoUrls(row.fileId, row.hasThumb, row.hasFull).display] }]));
}

async function loadListTargets(listIds: number[]): Promise<Map<number, Target>> {
  if (listIds.length === 0) return new Map();

  const rows = await db.select({ id: userLists.id, publicId: userLists.uuid }).from(userLists).where(inArray(userLists.id, listIds));
  return new Map(rows.map((row) => [row.id, { id: row.publicId, images: [] }]));
}

function avatarUrl(image: string): string {
  return image.startsWith("http") ? image : `/uploads/${image}`;
}

async function loadUserTargets(userIds: string[]): Promise<Map<string, Target>> {
  if (userIds.length === 0) return new Map();

  const rows = await db.select({ id: users.id, image: users.image }).from(users).where(inArray(users.id, userIds));
  return new Map(rows.map((row) => [row.id, { id: row.id, images: row.image ? [avatarUrl(row.image)] : [] }]));
}

async function loadTargets(rows: readonly ReportedContentRow[]): Promise<(row: ReportedContentRow) => Target | undefined> {
  const [comments, photos, lists, reportedUsers] = await Promise.all([
    loadCommentTargets(unique(rows.map((row) => row.commentId))),
    loadPhotoTargets(unique(rows.map((row) => row.locationPhotoId))),
    loadListTargets(unique(rows.map((row) => row.listId))),
    loadUserTargets(unique(rows.map((row) => row.reportedUserId))),
  ]);
  return (row) => {
    if (row.commentId !== null) return comments.get(row.commentId);
    if (row.locationPhotoId !== null) return photos.get(row.locationPhotoId);
    if (row.listId !== null) return lists.get(row.listId);
    return row.reportedUserId === null ? undefined : reportedUsers.get(row.reportedUserId);
  };
}

async function loadReports(reportedContentIds: string[]): Promise<Map<string, ContentReportRow[]>> {
  const rows = await db
    .select()
    .from(contentReports)
    .where(inArray(contentReports.reportedContentId, reportedContentIds))
    .orderBy(asc(contentReports.createdAt), asc(contentReports.id));
  return Map.groupBy(rows, (row) => row.reportedContentId);
}

function reasonsByFrequency(reports: readonly ContentReportRow[]): ReportReason[] {
  const counts = new Map<ReportReason, number>();
  for (const { reason } of reports) counts.set(reason, (counts.get(reason) ?? 0) + 1);
  return [...counts].sort(([, left], [, right]) => right - left).map(([reason]) => reason);
}

export async function serializeReportedContent(
  rows: readonly ReportedContentRow[],
  viewerId: string,
  include: readonly ReportedContentInclude[] = [],
): Promise<ReportedContent[]> {
  if (rows.length === 0) return [];

  const [targetOf, stationsById, reportsByItem] = await Promise.all([
    loadTargets(rows),
    loadTargetStations(rows),
    loadReports(rows.map((row) => row.id)),
  ]);
  const listsReports = include.includes("reports");
  const reporterIds = listsReports ? [...reportsByItem.values()].flat().map((report) => report.reporterId) : [];
  const userRefs = await loadUserRefs([...rows.flatMap((row) => [row.authorId, row.resolvedById]), ...reporterIds]);
  const userRef = (userId: string | null): UserRef | null => (userId === null ? null : (userRefs.get(userId) ?? null));

  return rows.map((row) => {
    const target = targetOf(row);
    const reports = reportsByItem.get(row.id) ?? [];
    const item: ReportedContent = {
      id: row.id,
      targetType: row.targetType,
      targetId: target?.id ?? null,
      status: row.status,
      excerpt: row.excerpt,
      images: target?.images ?? [],
      author: userRef(row.authorId),
      station: row.stationId === null ? null : (stationsById.get(row.stationId) ?? null),
      reportCount: reports.length,
      reasons: reasonsByFrequency(reports),
      createdAt: row.createdAt.toISOString(),
      resolvedAt: row.resolvedAt?.toISOString() ?? null,
      resolvedBy: userRef(row.resolvedById),
    };
    if (listsReports) {
      item.reports = reports.map((report) => ({
        id: report.id,
        reporter: row.authorId === viewerId ? null : userRef(report.reporterId),
        reason: report.reason,
        note: report.note,
        createdAt: report.createdAt.toISOString(),
      }));
    }
    return item;
  });
}
