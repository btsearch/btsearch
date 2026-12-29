const LIBRARY_DEFAULT_BAN_REASON = "No reason";

function readReason(reason: unknown): string | null {
  const text = typeof reason === "string" ? reason.trim() : "";
  return text === "" || text === LIBRARY_DEFAULT_BAN_REASON ? null : text;
}

function readExpiry(expiry: unknown): string | null {
  if (!(expiry instanceof Date) && typeof expiry !== "string") return null;
  return new Date(expiry).toISOString();
}

export function banDetailsForSignIn(user: Record<string, unknown>): string {
  return JSON.stringify({ reason: readReason(user.banReason), expiresAt: readExpiry(user.banExpires) });
}
