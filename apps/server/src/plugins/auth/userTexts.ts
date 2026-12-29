import { APIError } from "better-auth/api";

import { errors } from "../../errors.js";
import { hasBlockedWord } from "../../features/textFilter/filter.js";

const EMPTY_TEXTS = { name: "", username: null, displayUsername: null, bio: null };

function blockedFields(user: Record<string, unknown>): (keyof typeof EMPTY_TEXTS)[] {
  return (["name", "username", "displayUsername", "bio"] as const).filter((field) => {
    const text = user[field];
    return typeof text === "string" && hasBlockedWord(text);
  });
}

export function assertUserTextsAllowed(user: Record<string, unknown>): void {
  if (blockedFields(user).length > 0) throw new APIError("BAD_REQUEST", { code: "TEXT_NOT_ALLOWED", message: errors.TEXT_NOT_ALLOWED.message });
}

export function emptyBlockedUserTexts(user: Record<string, unknown>): Partial<typeof EMPTY_TEXTS> {
  return Object.fromEntries(blockedFields(user).map((field) => [field, EMPTY_TEXTS[field]]));
}
