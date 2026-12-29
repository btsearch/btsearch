import { Image01Icon, Message01Icon, TaskDaily01Icon, UserIcon } from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";
import type { ReportTarget, ReportedContent } from "@openbts/shared/contract";
import type { TFunction } from "i18next";

import { getPickerUserName } from "@/features/admin/users/picker/pickerUser";

export const TARGET_ICONS: Record<ReportTarget, IconSvgElement> = {
  comment: Message01Icon,
  photo: Image01Icon,
  list: TaskDaily01Icon,
  user: UserIcon,
};

export function getReportedItemTitle(item: ReportedContent, t: TFunction): string {
  if (item.targetType === "user") return (item.author === null ? null : getPickerUserName(item.author)) ?? t("admin:measurements.deletedAccount");
  if (item.targetType !== "photo" && item.excerpt === null) return t("admin:reportedContent.textCleared");
  return item.excerpt?.trim() || t("admin:reportedContent.noText");
}
