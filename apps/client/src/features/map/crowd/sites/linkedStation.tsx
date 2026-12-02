import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ObservedSite } from "@openbts/shared/contract";
import { calculateDistance, formatDistance } from "@openbts/shared/geo";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { PopupOperatorName, PopupStationId } from "../../components/popupParts";
import { type MapLookups, getOperatorLook, toBrandLook } from "../../data/mapLookups";
import { BrandMark } from "@/components/cellular/brandMark";
import { InlineError } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { stationRecordQueryOptions } from "@/features/station-details/station/api";
import { getOperatorTintGradient } from "@/lib/cellular/operators";
import { cn } from "@/lib/utils";

type LinkedStationProps = {
  site: ObservedSite;
  stationId: number;
  isMatched: boolean;
  lookups: MapLookups | undefined;
  onOpenStation: (stationId: number) => void;
  className?: string;
};

export function LinkedStation({ site, stationId, isMatched, lookups, onOpenStation, className }: LinkedStationProps) {
  const { t } = useTranslation("main");
  const { data: station, isError, isFetching, refetch } = useQuery(stationRecordQueryOptions(stationId));

  if (isError && station === undefined) return <InlineError size="sm" onRetry={() => void refetch()} isRetrying={isFetching} className="mx-1 mt-1" />;

  const look = getOperatorLook(lookups, station?.operatorId);
  const location = station?.location;
  const distance =
    location === null || location === undefined || site.latitude === null || site.longitude === null
      ? null
      : formatDistance(calculateDistance(site.latitude, site.longitude, location.latitude, location.longitude));
  let lead = isMatched ? t("crowd.popup.matchedHere") : t("crowd.popup.suggestedHere");
  if (distance !== null) lead = isMatched ? t("crowd.popup.matched", { distance }) : t("crowd.popup.suggested", { distance });

  return (
    <div className={cn("min-w-0", className)}>
      {station === undefined ? <Skeleton className="h-3 w-40" /> : <p className="text-[11px] leading-4 font-normal text-muted-foreground">{lead}</p>}
      <button
        type="button"
        onClick={() => onOpenStation(stationId)}
        className="mt-1.5 flex w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-md border border-border/60 px-2 py-1.5 text-left outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50"
        style={{ backgroundImage: getOperatorTintGradient(look.color) }}
      >
        <BrandMark brand={toBrandLook(look)} size={16} />
        <PopupOperatorName name={look.operator?.name ?? t("unknownOperator")} />
        <PopupStationId id={station?.siteId ?? station?.nodeName ?? ""} />
        <HugeiconsIcon icon={ArrowRight01Icon} className="ml-auto size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>
    </div>
  );
}
