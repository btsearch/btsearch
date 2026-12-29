import { z } from "zod/v4";

import { contentStationSchema } from "./comments.ts";
import { userRefSchema } from "./common.ts";

export const HIDDEN_CONTENT_TARGETS = ["comment", "list"] as const;
export type HiddenContentTarget = (typeof HIDDEN_CONTENT_TARGETS)[number];

export const blockedUserSchema = z.object({
  user: userRefSchema.describe("`name` and `image` are always `null`, because the profile is hidden from you"),
  blockedAt: z.iso.datetime(),
});
export type BlockedUser = z.infer<typeof blockedUserSchema>;

export const blockedUserParamsSchema = z.object({ userId: z.uuid() });

export const hiddenContentSchema = z.object({
  targetType: z.enum(HIDDEN_CONTENT_TARGETS),
  targetId: z.string(),
  excerpt: z.string().describe("The comment's text or the list's name"),
  station: contentStationSchema.nullable().describe("The station the comment is on. `null` for a list"),
  hiddenAt: z.iso.datetime(),
});
export type HiddenContent = z.infer<typeof hiddenContentSchema>;

export const hiddenContentParamsSchema = z.object({ targetType: z.enum(HIDDEN_CONTENT_TARGETS), targetId: z.string().min(1).max(64) });
