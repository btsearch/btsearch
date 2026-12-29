import { hiddenContent, stationComments, userBlocks, userLists, users } from "@openbts/drizzle";
import { type SQL, type SQLWrapper, and, eq, exists, ne, notExists, or } from "drizzle-orm";
import type { FastifyRequest } from "fastify";

import db from "../../database/psql.js";
import { actorIdFromRequest } from "../access/access.js";

function blockOf(viewerId: string, authorId: SQLWrapper) {
  return db
    .select({ id: userBlocks.blockedUserId })
    .from(userBlocks)
    .where(and(eq(userBlocks.userId, viewerId), eq(userBlocks.blockedUserId, authorId)));
}

export function notBlockedBy(viewerId: string | null, authorId: SQLWrapper): SQL | undefined {
  return viewerId === null ? undefined : notExists(blockOf(viewerId, authorId));
}

export function commentShownTo(viewerId: string | null): SQL | undefined {
  if (viewerId === null) return undefined;

  const hiddenComment = db
    .select({ id: hiddenContent.id })
    .from(hiddenContent)
    .where(and(eq(hiddenContent.userId, viewerId), eq(hiddenContent.commentId, stationComments.id)));
  return or(eq(stationComments.user_id, viewerId), and(notBlockedBy(viewerId, stationComments.user_id), notExists(hiddenComment)));
}

export async function hasBlockedUsername(req: FastifyRequest, username: string): Promise<boolean> {
  const viewerId = actorIdFromRequest(req);
  if (viewerId === null) return false;

  const [block] = await db
    .select({ blockedUserId: userBlocks.blockedUserId })
    .from(userBlocks)
    .innerJoin(users, eq(users.id, userBlocks.blockedUserId))
    .where(and(eq(userBlocks.userId, viewerId), eq(users.username, username.toLowerCase())))
    .limit(1);
  return block !== undefined;
}

export async function isListHiddenFrom(req: FastifyRequest, publicId: string): Promise<boolean> {
  const viewerId = actorIdFromRequest(req);
  if (viewerId === null) return false;

  const hiddenList = db
    .select({ id: hiddenContent.id })
    .from(hiddenContent)
    .where(and(eq(hiddenContent.userId, viewerId), eq(hiddenContent.listId, userLists.id)));
  const [list] = await db
    .select({ id: userLists.id })
    .from(userLists)
    .where(
      and(eq(userLists.uuid, publicId), ne(userLists.created_by, viewerId), or(exists(hiddenList), exists(blockOf(viewerId, userLists.created_by)))),
    )
    .limit(1);
  return list !== undefined;
}
