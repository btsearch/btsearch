import { useTranslation } from "react-i18next";

import type { UserIdentity } from "./api";

export function useUserLabel(user: Pick<UserIdentity, "username" | "name"> | null): string {
  const { t } = useTranslation("common");
  if (user?.username) return `@${user.username}`;
  return user?.name || t("labels.unknown");
}
