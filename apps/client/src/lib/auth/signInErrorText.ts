import i18next, { type TFunction } from "i18next";

import { BANNED_CODE } from "./errorCodes";
import { formatFullDate } from "@/lib/format";

type SignInError = { code?: string; message?: string | null };
type BanDetails = { reason: string | null; expiresAt: string | null };

function readBanDetails(message: string | null | undefined): BanDetails {
  try {
    const { reason, expiresAt } = JSON.parse(message ?? "") as Partial<BanDetails>;
    return { reason: reason ?? null, expiresAt: expiresAt ?? null };
  } catch {
    return { reason: null, expiresAt: null };
  }
}

function getBanText(t: TFunction, message: string | null | undefined): string {
  const { reason, expiresAt } = readBanDetails(message);
  const ban = expiresAt === null ? t("auth:banned.indefinitely") : t("auth:banned.until", { date: formatFullDate(expiresAt, i18next.language) });
  return reason === null ? ban : `${ban}. ${t("auth:banned.reason", { reason })}`;
}

export function getSignInErrorText(t: TFunction, { code, message }: SignInError, fallback: string): string {
  return code === BANNED_CODE ? getBanText(t, message) : (message ?? fallback);
}
