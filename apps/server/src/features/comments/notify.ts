import { findMentions } from "@openbts/shared/commentMentions";

import db from "../../database/psql.js";
import { logger } from "../../utils/logger.js";
import { buildInternalStationActionUrl } from "../notifications/actionUrls.js";
import {
  type CreateNotificationParams,
  deliverPreparedNotificationPush,
  insertPreparedNotification,
  notifyStationWatchers,
  prepareNotification,
} from "../notifications/service.js";
import { stationLabelMetadata } from "../submissions/stationLabels.js";
import { findUsersToNotify, markAsNotified } from "./mentions.js";
import type { CommentRow } from "./write.js";

type CommentStation = { siteId: string | null; actionUrl: string | undefined };

async function loadCommentStation(stationId: number): Promise<CommentStation> {
  const station = await db.query.stations.findFirst({
    where: { id: stationId },
    columns: { id: true, station_id: true },
    with: { location: { columns: { latitude: true, longitude: true } } },
  });
  return { siteId: station?.station_id ?? null, actionUrl: station ? buildInternalStationActionUrl(station) : undefined };
}

async function notifyMentionedUser(commentId: string, params: CreateNotificationParams): Promise<void> {
  const prepared = await prepareNotification(params);
  const notificationId = await db.transaction(async (tx) => {
    const isFirstNotification = await markAsNotified(tx, commentId, params.userId);
    return isFirstNotification ? insertPreparedNotification(tx, params, prepared) : null;
  });
  if (notificationId === null) return;

  await deliverPreparedNotificationPush(params, prepared, notificationId).catch((error) =>
    logger.error("Failed to push a comment mention", { error }),
  );
}

async function notifyMentionedUsers(comment: CommentRow, station: CommentStation): Promise<string[]> {
  const userIds = await findUsersToNotify(comment);
  if (userIds.length === 0) return [];

  const author = await db.query.users.findFirst({ where: { id: comment.user_id }, columns: { username: true } });
  const metadata = {
    ...stationLabelMetadata({ stationId: station.siteId }),
    ...(author?.username ? { comment_author: `@${author.username}` } : {}),
  };
  const notified = await Promise.all(
    userIds.map(async (userId) => {
      try {
        await notifyMentionedUser(comment.id, {
          userId,
          type: "comment_mention",
          stationId: comment.station_id,
          commentId: comment.id,
          metadata,
          actionUrl: station.actionUrl,
        });
        return [userId];
      } catch (error) {
        logger.error("Failed to notify a user mentioned in a comment", { error });
        return [];
      }
    }),
  );
  return notified.flat();
}

async function notifyAboutComment(comment: CommentRow, isNewlyApproved: boolean): Promise<void> {
  const station = await loadCommentStation(comment.station_id);
  const mentionedUserIds = await notifyMentionedUsers(comment, station).catch((error) => {
    logger.error("Failed to notify the users mentioned in a comment", { error });
    return [];
  });
  if (!isNewlyApproved) return;

  await notifyStationWatchers({
    stationId: comment.station_id,
    stationStringId: station.siteId,
    type: "station_comment_approved",
    actionUrl: station.actionUrl,
    exceptUserIds: mentionedUserIds,
  });
}

export function startCommentNotifications(comment: CommentRow, isNewlyApproved: boolean): void {
  if (comment.status !== "approved") return;
  if (!isNewlyApproved && findMentions(comment.content).length === 0) return;

  void notifyAboutComment(comment, isNewlyApproved).catch((error) => logger.error("Failed to notify users about a comment", { error }));
}
