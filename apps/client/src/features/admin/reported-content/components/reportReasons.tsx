import type { ReportedContent } from "@openbts/shared/contract";
import { useTranslation } from "react-i18next";

export function ReportReasons({ item }: { item: ReportedContent }) {
  const { t } = useTranslation("moderation");
  const reasons = item.reasons.map((reason) => t(`reasons.${reason}`)).join(", ");

  return (
    <span className="line-clamp-2" title={reasons}>
      {reasons}
    </span>
  );
}
