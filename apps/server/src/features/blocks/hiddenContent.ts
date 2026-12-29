import { hiddenContent, stationComments, stations, userLists } from "@openbts/drizzle";
import type { HiddenContent, HiddenContentTarget } from "@openbts/shared/contract";
import { type SQL, and, desc, eq, inArray } from "drizzle-orm";
import type { FastifyRequest } from "fastify";
import { z } from "zod/v4";

import db from "../../database/psql.js";
import { ErrorResponse } from "../../errors.js";
import type { DbTx } from "../../types/global.js";
import { loadHiddenCountryCodes } from "../countries/visibility.js";
import { type FoundTarget, findReportTarget, loadTargetStations } from "../reports/targets.js";
import { stationAreaConditions } from "../stations/read.js";

const commentIdSchema = z.uuid();

async function loadHiddenComments(userId: string, hiddenCountryCodes: readonly string[]): Promise<HiddenContent[]> {
  const rows = await db
    .select({
      id: stationComments.id,
      stationId: stationComments.station_id,
      content: stationComments.content,
      hiddenAt: hiddenContent.createdAt,
    })
    .from(hiddenContent)
    .innerJoin(stationComments, eq(stationComments.id, hiddenContent.commentId))
    .innerJoin(stations, eq(stations.id, stationComments.station_id))
    .where(and(eq(hiddenContent.userId, userId), eq(stationComments.status, "approved"), ...stationAreaConditions({}, hiddenCountryCodes)))
    .orderBy(desc(hiddenContent.createdAt));

  const stationsById = await loadTargetStations(rows);
  return rows.map((row) => ({
    targetType: "comment",
    targetId: row.id,
    excerpt: row.content,
    station: stationsById.get(row.stationId) ?? null,
    hiddenAt: row.hiddenAt.toISOString(),
  }));
}

async function loadHiddenLists(userId: string): Promise<HiddenContent[]> {
  const rows = await db
    .select({ id: userLists.uuid, name: userLists.name, hiddenAt: hiddenContent.createdAt })
    .from(hiddenContent)
    .innerJoin(userLists, eq(userLists.id, hiddenContent.listId))
    .where(and(eq(hiddenContent.userId, userId), eq(userLists.is_public, true)));
  return rows.map((row) => ({ targetType: "list", targetId: row.id, excerpt: row.name, station: null, hiddenAt: row.hiddenAt.toISOString() }));
}

export async function loadHiddenContent(req: FastifyRequest, userId: string): Promise<HiddenContent[]> {
  const [comments, lists] = await Promise.all([
    loadHiddenCountryCodes(req).then((codes) => loadHiddenComments(userId, codes)),
    loadHiddenLists(userId),
  ]);
  return [...comments, ...lists].sort((left, right) => right.hiddenAt.localeCompare(left.hiddenAt));
}

export async function hideTarget(database: Pick<DbTx, "insert">, userId: string, target: FoundTarget): Promise<void> {
  if (target.type !== "comment" && target.type !== "list") return;

  await database
    .insert(hiddenContent)
    .values(target.type === "comment" ? { userId, commentId: target.commentId } : { userId, listId: target.listId })
    .onConflictDoNothing();
}

export async function hideContent(req: FastifyRequest, userId: string, targetType: HiddenContentTarget, targetId: string): Promise<void> {
  const target = await findReportTarget(req, targetType, targetId);
  if (target.authorId === userId) throw new ErrorResponse("BAD_REQUEST", { message: "You cannot hide your own content" });

  await hideTarget(db, userId, target);
}

function hiddenTargetCondition(targetType: HiddenContentTarget, targetId: string): SQL | null {
  if (targetType === "list")
    return inArray(hiddenContent.listId, db.select({ id: userLists.id }).from(userLists).where(eq(userLists.uuid, targetId)));

  const commentId = commentIdSchema.safeParse(targetId);
  return commentId.success ? eq(hiddenContent.commentId, commentId.data) : null;
}

export async function showContent(userId: string, targetType: HiddenContentTarget, targetId: string): Promise<void> {
  const condition = hiddenTargetCondition(targetType, targetId);
  if (condition === null) return;

  await db.delete(hiddenContent).where(and(eq(hiddenContent.userId, userId), condition));
}
