import { HugeiconsIcon } from "@hugeicons/react";
import type { ReportedContent } from "@openbts/shared/contract";
import { useTranslation } from "react-i18next";

import { TARGET_ICONS, getReportedItemTitle } from "../reportedItem";
import { CommentStationLine } from "@/features/admin/comments/components/commentStationLine";
import { type MapLookups, getOperatorLook } from "@/features/map/data/mapLookups";
import { cn } from "@/lib/utils";

type ReportedItemIdentityProps = {
  item: ReportedContent;
  lookups: MapLookups | undefined;
  className?: string;
};

export function ReportedItemIdentity({ item, lookups, className }: ReportedItemIdentityProps) {
  const { t } = useTranslation("admin");
  const { station } = item;
  const { operator, brand } = getOperatorLook(lookups, station?.operatorId);

  return (
    <div className={cn("flex min-w-0 items-center gap-3", className)}>
      <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <HugeiconsIcon icon={TARGET_ICONS[item.targetType]} className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">
          <span className="sr-only">{t(`reportedContent.targets.${item.targetType}.name`)}: </span>
          {getReportedItemTitle(item, t)}
        </p>
        {station === null ? (
          <p className="truncate text-xs text-muted-foreground">{t(`reportedContent.targets.${item.targetType}.name`)}</p>
        ) : (
          <CommentStationLine station={station} brand={brand} operatorName={operator?.name} />
        )}
      </div>
    </div>
  );
}
