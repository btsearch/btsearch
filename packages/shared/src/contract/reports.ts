import { z } from "zod/v4";

import { contentStationSchema } from "./comments.ts";
import {
  CURSOR_OR_OFFSET_ISSUE,
  INCLUDE_NOTE,
  booleanQuerySchema,
  csvEnumSchema,
  cursorSchema,
  limitSchema,
  offsetSchema,
  pagingSchema,
  userRefSchema,
  usesCursorOrOffset,
} from "./common.ts";

export const REPORT_TARGETS = ["comment", "photo", "list", "user"] as const;
export type ReportTarget = (typeof REPORT_TARGETS)[number];

export const REPORT_REASONS = ["spam", "harassment", "hate", "explicit", "illegal", "privacy", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORTED_CONTENT_STATUSES = ["open", "kept", "removed"] as const;
export type ReportedContentStatus = (typeof REPORTED_CONTENT_STATUSES)[number];

export const REPORTED_CONTENT_INCLUDES = ["reports"] as const;
export type ReportedContentInclude = (typeof REPORTED_CONTENT_INCLUDES)[number];

export const REPORT_NOTE_MAX_LENGTH = 500;

const TARGET_ID_NOTE = "The `id` the API returns for the comment, photo, list or user";
const REASON_NOTE = "`explicit` covers nudity and violence. `privacy` covers someone's personal data or likeness. Use `other` when nothing else fits";

export const reportCreateSchema = z
  .object({
    targetType: z.enum(REPORT_TARGETS),
    targetId: z.string().min(1).max(64).describe(TARGET_ID_NOTE),
    reason: z.enum(REPORT_REASONS).describe(REASON_NOTE),
    note: z.string().trim().max(REPORT_NOTE_MAX_LENGTH).nullable().optional().describe("Required when `reason` is `other`"),
  })
  .strict()
  .refine((report) => report.reason !== "other" || Boolean(report.note), { path: ["note"], error: "A note is required when the reason is other" });
export type ReportCreate = z.infer<typeof reportCreateSchema>;

export const contentReportSchema = z.object({
  id: z.uuid(),
  reporter: userRefSchema.nullable().describe("`null` if the account has been deleted, or if the report is about you or something you added"),
  reason: z.enum(REPORT_REASONS).describe(REASON_NOTE),
  note: z.string().nullable().describe("What the reporter wrote. Cleared 30 days after the item is resolved"),
  createdAt: z.iso.datetime(),
});
export type ContentReport = z.infer<typeof contentReportSchema>;

export const reportedContentSchema = z.object({
  id: z.uuid(),
  targetType: z.enum(REPORT_TARGETS),
  targetId: z.string().nullable().describe(`${TARGET_ID_NOTE}. \`null\` once it has been deleted`),
  status: z.enum(REPORTED_CONTENT_STATUSES).describe("`open` waits for a moderator. A new report on something that was `kept` opens a new item"),
  excerpt: z
    .string()
    .nullable()
    .describe(
      "The comment's text, the photo's note, the list's name and description or the user's bio, as it was when it was first reported. Cleared 30 days after the item is resolved",
    ),
  images: z
    .array(z.string())
    .describe(
      "The comment's photos, the reported photo or the user's avatar. Paths from the site root, or a full URL for an avatar from Google or GitHub",
    ),
  author: userRefSchema.nullable().describe("Who added it, or the reported user. `null` if the account has been deleted"),
  station: contentStationSchema.nullable().describe("The station a comment is on, or one that shows the photo"),
  reportCount: z.number().int().positive(),
  reasons: z.array(z.enum(REPORT_REASONS)).describe("Every reason people gave, the most frequent first"),
  createdAt: z.iso.datetime().describe("When it was first reported"),
  resolvedAt: z.iso.datetime().nullable(),
  resolvedBy: userRefSchema.nullable(),
  reports: z.array(contentReportSchema).optional().describe(`${INCLUDE_NOTE}, oldest first`),
});
export type ReportedContent = z.infer<typeof reportedContentSchema>;

export const reportedContentParamsSchema = z.object({ id: z.uuid() });

const reportedContentIncludeSchema = csvEnumSchema(REPORTED_CONTENT_INCLUDES);

export const reportedContentQuerySchema = z.object({ include: reportedContentIncludeSchema.optional() }).strict();
export type ReportedContentQuery = z.infer<typeof reportedContentQuerySchema>;

export const reportedContentListQuerySchema = z
  .object({
    statuses: csvEnumSchema(REPORTED_CONTENT_STATUSES).optional(),
    targetTypes: csvEnumSchema(REPORT_TARGETS).optional(),
    include: reportedContentIncludeSchema.optional(),
    limit: limitSchema,
    cursor: cursorSchema.optional(),
    offset: offsetSchema.optional(),
    includeTotal: booleanQuerySchema.optional(),
  })
  .strict()
  .refine(usesCursorOrOffset, CURSOR_OR_OFFSET_ISSUE);
export type ReportedContentListQuery = z.infer<typeof reportedContentListQuerySchema>;

export const reportedContentListSchema = z.object({ data: z.array(reportedContentSchema), paging: pagingSchema });
export type ReportedContentList = z.infer<typeof reportedContentListSchema>;

export const reportedContentUpdateSchema = z
  .object({
    status: z
      .enum(["kept", "removed"])
      .describe(
        "`removed` deletes the comment, photo or list. For a user it clears the avatar, the bio and the contact details, and the account stays. " +
          "`kept` leaves everything as it is",
      ),
  })
  .strict();
export type ReportedContentUpdate = z.infer<typeof reportedContentUpdateSchema>;
