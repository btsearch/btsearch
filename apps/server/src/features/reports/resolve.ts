import { reportedContent, users } from "@openbts/drizzle";
import type { AuditOperationKind } from "@openbts/shared/audit";
import type { ReportedContentUpdate } from "@openbts/shared/contract";
import { and, eq } from "drizzle-orm";
import type { FastifyRequest } from "fastify";

import db from "../../database/psql.js";
import { ErrorResponse } from "../../errors.js";
import { refreshUserSessions } from "../../plugins/auth/utils.js";
import type { DbTx } from "../../types/global.js";
import { logger } from "../../utils/logger.js";
import { deletePhotoFiles } from "../../utils/photoFiles.js";
import { requestCovers } from "../access/scope.js";
import { type AuditRecorder, runAuditedOperation, standaloneAuditContext } from "../audit/index.js";
import { deleteComment, deleteCommentFiles } from "../comments/write.js";
import { removeUserList } from "../lists/remove.js";
import { removeLocationPhoto } from "../photos/write.js";
import { deleteAvatarFile } from "../users/avatarFile.js";
import type { ReportedContentRow } from "./read.js";

type CleanUp = () => Promise<void>;

const REMOVAL_KINDS = {
  comment: "comment.delete",
  photo: "location.photos",
  list: "list.delete",
  user: "user.update",
} as const satisfies Record<ReportedContentRow["targetType"], AuditOperationKind>;
const NOTHING_LEFT: CleanUp = async () => undefined;

async function closeItem(database: Pick<DbTx, "update">, id: string, status: ReportedContentUpdate["status"], moderatorId: string): Promise<void> {
  const [closed] = await database
    .update(reportedContent)
    .set({ status, resolvedById: moderatorId, resolvedAt: new Date() })
    .where(and(eq(reportedContent.id, id), eq(reportedContent.status, "open")))
    .returning({ id: reportedContent.id });
  if (!closed) throw new ErrorResponse("CONFLICT", { message: "This item has already been resolved" });
}

async function removeComment(tx: DbTx, audit: AuditRecorder, commentId: string): Promise<CleanUp> {
  const comment = await tx.query.stationComments.findFirst({ where: { id: commentId } });
  if (!comment) return NOTHING_LEFT;

  await deleteComment(tx, audit, comment);
  return () => deleteCommentFiles(comment);
}

async function removePhoto(tx: DbTx, audit: AuditRecorder, locationPhotoId: number): Promise<CleanUp> {
  const photo = await tx.query.locationPhotos.findFirst({ where: { id: locationPhotoId }, columns: { location_id: true } });
  if (!photo) return NOTHING_LEFT;

  const fileId = await removeLocationPhoto(tx, audit, photo.location_id, locationPhotoId);
  return fileId === null ? NOTHING_LEFT : () => deletePhotoFiles([fileId]);
}

async function removeList(tx: DbTx, audit: AuditRecorder, listId: number): Promise<CleanUp> {
  const list = await tx.query.userLists.findFirst({ where: { id: listId } });
  if (list) await removeUserList(tx, audit, list);
  return NOTHING_LEFT;
}

async function clearProfile(tx: DbTx, audit: AuditRecorder, userId: string): Promise<CleanUp> {
  const profile = await tx.query.users.findFirst({ where: { id: userId }, columns: { username: true, image: true, bio: true } });
  if (!profile) return NOTHING_LEFT;

  const { username, image, bio } = profile;
  await tx.update(users).set({ image: null, bio: null, contactInfo: null }).where(eq(users.id, userId));
  await audit.log({
    entity: "users",
    op: "update",
    recordId: userId,
    old: { image, bio },
    new: { image: null, bio: null },
    metadata: { username },
  });
  return async () => {
    await refreshUserSessions(userId).catch((error) => logger.error("reports.refreshUserSessions", { error }));
    if (image) await deleteAvatarFile(userId, image);
  };
}

function removeTarget(tx: DbTx, audit: AuditRecorder, item: ReportedContentRow): Promise<CleanUp> {
  if (item.commentId !== null) return removeComment(tx, audit, item.commentId);
  if (item.locationPhotoId !== null) return removePhoto(tx, audit, item.locationPhotoId);
  if (item.listId !== null) return removeList(tx, audit, item.listId);
  if (item.reportedUserId !== null) return clearProfile(tx, audit, item.reportedUserId);
  return Promise.resolve(NOTHING_LEFT);
}

async function removeReported(req: FastifyRequest, item: ReportedContentRow, moderatorId: string): Promise<void> {
  if (item.locationPhotoId !== null && !(await requestCovers(req, { locationPhotoIds: [item.locationPhotoId] })))
    throw new ErrorResponse("INSUFFICIENT_PERMISSIONS", { message: "Your editor access does not cover every location that uses the photo" });

  const cleanUp = await runAuditedOperation(standaloneAuditContext(req), { kind: REMOVAL_KINDS[item.targetType] }, async (tx, audit) => {
    await closeItem(tx, item.id, "removed", moderatorId);
    return removeTarget(tx, audit, item);
  });
  await cleanUp();
}

export async function resolveReportedContent(
  req: FastifyRequest,
  item: ReportedContentRow,
  status: ReportedContentUpdate["status"],
  moderatorId: string,
): Promise<void> {
  if (status === "removed") await removeReported(req, item, moderatorId);
  else await closeItem(db, item.id, status, moderatorId);
}
