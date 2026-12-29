import { commentMentions, userBlocks, users } from "@openbts/drizzle";
import { findMentions, findMentionsOf } from "@openbts/shared/commentMentions";
import { COMMENT_MENTION_LIMIT } from "@openbts/shared/contract";
import { and, asc, eq, inArray, isNull, lte, ne, notExists, or, sql } from "drizzle-orm";

import db from "../../database/psql.js";
import { unique } from "../../lib/collections.js";
import type { DbTx } from "../../types/global.js";
import type { PublicUserRow } from "../users/userRef.js";

type CommentText = { id: string; content: string };
type MentionedUser = { username: string; user: PublicUserRow };

export async function saveMentions(tx: DbTx, { id, content }: CommentText): Promise<void> {
  const written = findMentions(content).map(({ names }) => names.map((name) => name.toLowerCase()));
  if (written.length === 0) return;

  const saved = await tx
    .select({ userId: commentMentions.userId, username: commentMentions.username })
    .from(commentMentions)
    .where(eq(commentMentions.commentId, id));
  const savedNames = new Set(saved.map((mention) => mention.username));
  const newNames = unique(written.flat()).filter((name) => !savedNames.has(name));
  if (newNames.length === 0) return;

  const found = await tx.select({ id: users.id, username: users.username }).from(users).where(inArray(users.username, newNames));
  const userIdByNewName = new Map(found.map((user) => [user.username, user.id]));

  const mentionedNames = unique(written.map((names) => names.find((name) => savedNames.has(name) || userIdByNewName.has(name))));
  const newMentions = mentionedNames.flatMap((username) => {
    const userId = userIdByNewName.get(username);
    return userId === undefined ? [] : [{ commentId: id, userId, username }];
  });

  const savedUserIds = new Set(saved.map((mention) => mention.userId));
  const renamed = newMentions.filter(({ userId }) => savedUserIds.has(userId));
  const added = newMentions.filter(({ userId }) => !savedUserIds.has(userId)).slice(0, COMMENT_MENTION_LIMIT - saved.length);
  const mentions = [...renamed, ...added];
  if (mentions.length === 0) return;

  await tx
    .insert(commentMentions)
    .values(mentions)
    .onConflictDoUpdate({ target: [commentMentions.commentId, commentMentions.userId], set: { username: sql`excluded.username` } });
}

export async function loadMentions(comments: readonly CommentText[]): Promise<Map<string, MentionedUser[]>> {
  const commentIds = comments.filter(({ content }) => findMentions(content).length > 0).map(({ id }) => id);
  if (commentIds.length === 0) return new Map();

  const rows = await db
    .select({
      commentId: commentMentions.commentId,
      username: commentMentions.username,
      user: { id: users.id, username: users.username, name: users.name, image: users.image, profileVisibility: users.profileVisibility },
    })
    .from(commentMentions)
    .innerJoin(users, eq(users.id, commentMentions.userId))
    .where(inArray(commentMentions.commentId, commentIds))
    .orderBy(asc(commentMentions.username));
  const savedByComment = Map.groupBy(rows, (row) => row.commentId);

  return new Map(
    comments.map(({ id, content }) => {
      const saved = savedByComment.get(id) ?? [];
      const written = findMentionsOf(new Set(saved.map((mention) => mention.username)), content);
      const writtenNames = new Set(written.map(({ name }) => name.toLowerCase()));
      return [id, saved.filter((mention) => writtenNames.has(mention.username))];
    }),
  );
}

export async function findUsersToNotify(comment: CommentText & { user_id: string }): Promise<string[]> {
  const mentions = (await loadMentions([comment])).get(comment.id) ?? [];
  if (mentions.length === 0) return [];

  const authorBlock = db
    .select({ userId: userBlocks.userId })
    .from(userBlocks)
    .where(and(eq(userBlocks.userId, commentMentions.userId), eq(userBlocks.blockedUserId, comment.user_id)));
  const isNotBanned = or(isNull(users.banned), eq(users.banned, false), lte(users.banExpires, sql`now()`));

  const waiting = await db
    .select({ userId: commentMentions.userId })
    .from(commentMentions)
    .innerJoin(users, eq(users.id, commentMentions.userId))
    .where(
      and(
        eq(commentMentions.commentId, comment.id),
        inArray(
          commentMentions.userId,
          mentions.map(({ user }) => user.id),
        ),
        isNull(commentMentions.notifiedAt),
        ne(commentMentions.userId, comment.user_id),
        eq(users.pendingApproval, false),
        isNotBanned,
        notExists(authorBlock),
      ),
    );
  return waiting.map((mention) => mention.userId);
}

export async function markAsNotified(tx: DbTx, commentId: string, userId: string): Promise<boolean> {
  const marked = await tx
    .update(commentMentions)
    .set({ notifiedAt: new Date() })
    .where(and(eq(commentMentions.commentId, commentId), eq(commentMentions.userId, userId), isNull(commentMentions.notifiedAt)))
    .returning({ userId: commentMentions.userId });
  return marked.length > 0;
}
