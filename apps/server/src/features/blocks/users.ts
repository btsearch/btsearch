import { userBlocks, users } from "@openbts/drizzle";
import type { BlockedUser } from "@openbts/shared/contract";
import { and, desc, eq } from "drizzle-orm";

import db from "../../database/psql.js";
import { ErrorResponse } from "../../errors.js";

export async function loadBlockedUsers(userId: string): Promise<BlockedUser[]> {
  const rows = await db
    .select({ id: users.id, username: users.username, blockedAt: userBlocks.createdAt })
    .from(userBlocks)
    .innerJoin(users, eq(users.id, userBlocks.blockedUserId))
    .where(eq(userBlocks.userId, userId))
    .orderBy(desc(userBlocks.createdAt), desc(users.id));
  return rows.map(({ id, username, blockedAt }) => ({ user: { id, username, name: null, image: null }, blockedAt: blockedAt.toISOString() }));
}

export async function blockUser(userId: string, blockedUserId: string): Promise<void> {
  if (blockedUserId === userId) throw new ErrorResponse("BAD_REQUEST", { message: "You cannot block yourself" });

  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.id, blockedUserId)).limit(1);
  if (!user) throw new ErrorResponse("NOT_FOUND");

  await db
    .insert(userBlocks)
    .values({ userId, blockedUserId })
    .onConflictDoNothing({ target: [userBlocks.userId, userBlocks.blockedUserId] });
}

export async function unblockUser(userId: string, blockedUserId: string): Promise<void> {
  await db.delete(userBlocks).where(and(eq(userBlocks.userId, userId), eq(userBlocks.blockedUserId, blockedUserId)));
}
