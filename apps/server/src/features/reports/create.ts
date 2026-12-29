import { contentReports, reportedContent } from "@openbts/drizzle";
import type { ReportCreate } from "@openbts/shared/contract";
import { and, eq } from "drizzle-orm";
import type { FastifyRequest } from "fastify";

import db from "../../database/psql.js";
import { ErrorResponse } from "../../errors.js";
import type { DbTx } from "../../types/global.js";
import { hideTarget } from "../blocks/hiddenContent.js";
import { type FoundTarget, findReportTarget } from "./targets.js";

const OPEN_ITEM_ATTEMPTS = 3;

function targetColumns(target: FoundTarget) {
  switch (target.type) {
    case "comment":
      return { commentId: target.commentId };
    case "photo":
      return { locationPhotoId: target.locationPhotoId };
    case "list":
      return { listId: target.listId };
    case "user":
      return { reportedUserId: target.reportedUserId };
  }
}

function targetCondition(target: FoundTarget) {
  switch (target.type) {
    case "comment":
      return eq(reportedContent.commentId, target.commentId);
    case "photo":
      return eq(reportedContent.locationPhotoId, target.locationPhotoId);
    case "list":
      return eq(reportedContent.listId, target.listId);
    case "user":
      return eq(reportedContent.reportedUserId, target.reportedUserId);
  }
}

async function ensureOpenItem(tx: DbTx, target: FoundTarget): Promise<string> {
  const { type, authorId, stationId, excerpt } = target;
  for (let attempt = 0; attempt < OPEN_ITEM_ATTEMPTS; attempt++) {
    // eslint-disable-next-line no-await-in-loop
    const [created] = await tx
      .insert(reportedContent)
      .values({ targetType: type, authorId, stationId, excerpt, ...targetColumns(target) })
      .onConflictDoNothing()
      .returning({ id: reportedContent.id });
    if (created) return created.id;

    // eslint-disable-next-line no-await-in-loop
    const [open] = await tx
      .select({ id: reportedContent.id })
      .from(reportedContent)
      .where(and(eq(reportedContent.status, "open"), targetCondition(target)))
      .limit(1)
      .for("update");
    if (open) return open.id;
  }
  throw new ErrorResponse("CONFLICT");
}

export async function reportContent(req: FastifyRequest, reporterId: string, { targetType, targetId, reason, note }: ReportCreate): Promise<void> {
  const target = await findReportTarget(req, targetType, targetId);
  if (target.authorId === reporterId) throw new ErrorResponse("BAD_REQUEST", { message: "You cannot report yourself or your own content" });

  await db.transaction(async (tx) => {
    const reportedContentId = await ensureOpenItem(tx, target);
    await tx
      .insert(contentReports)
      .values({ reportedContentId, reporterId, reason, note: note || null })
      .onConflictDoNothing({ target: [contentReports.reportedContentId, contentReports.reporterId] });
    await hideTarget(tx, reporterId, target);
  });
}
