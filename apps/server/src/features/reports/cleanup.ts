import { contentReports, reportedContent } from "@openbts/drizzle";
import { and, inArray, isNotNull, lt } from "drizzle-orm";

import db from "../../database/psql.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const TEXT_RETENTION_DAYS = 30;

export async function clearOldReportedTexts(): Promise<void> {
  const isOld = lt(reportedContent.resolvedAt, new Date(Date.now() - TEXT_RETENTION_DAYS * DAY_MS));
  const oldContent = db.select({ id: reportedContent.id }).from(reportedContent).where(isOld);
  await Promise.all([
    db
      .update(reportedContent)
      .set({ excerpt: null })
      .where(and(isNotNull(reportedContent.excerpt), isOld)),
    db
      .update(contentReports)
      .set({ note: null })
      .where(and(isNotNull(contentReports.note), inArray(contentReports.reportedContentId, oldContent))),
  ]);
}
