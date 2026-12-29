import type { ReportedContent } from "@openbts/shared/contract";
import { useTranslation } from "react-i18next";

import { StatusBadge } from "@/features/settings/components/settingsPrimitives";

const TONES = { open: "warning", kept: "muted", removed: "destructive" } as const;

export function ReportedItemBadge({ item }: { item: ReportedContent }) {
  const { t } = useTranslation("admin");
  const isClearedProfile = item.status === "removed" && item.targetType === "user";

  return <StatusBadge tone={TONES[item.status]}>{t(`reportedContent.status.${isClearedProfile ? "cleared" : item.status}`)}</StatusBadge>;
}
