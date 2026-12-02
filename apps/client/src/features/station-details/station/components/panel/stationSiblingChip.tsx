import { Link02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useTranslation } from "react-i18next";

import { SiblingChip } from "../../../components/siblingChip";
import type { Brand, LocationStationRecord } from "../../types";
import { getStationNumber, toV1StationStatus } from "../../utils/stations";
import { StationStatusBadge } from "@/features/stations/components/StationStatusBadge";

type StationSiblingChipProps = {
  station: LocationStationRecord;
  brand: Brand | null;
  isCurrent: boolean;
  onSelect: (stationId: number) => void;
  onPrefetch: (stationId: number) => void;
};

export function StationSiblingChip({ station, brand, isCurrent, onSelect, onPrefetch }: StationSiblingChipProps) {
  const { t } = useTranslation(["stationDetails", "main"]);

  return (
    <SiblingChip
      brand={brand}
      operatorName={station.operator?.name ?? t("main:unknownOperator")}
      number={getStationNumber(station)}
      href={`/stations/${station.id}`}
      isCurrent={isCurrent}
      onSelect={() => onSelect(station.id)}
      onPrefetch={() => onPrefetch(station.id)}
    >
      {station.hostStationId !== null ? (
        <>
          <HugeiconsIcon icon={Link02Icon} className="size-3 shrink-0 text-amber-800 dark:text-amber-300" aria-hidden="true" />
          <span className="sr-only">{t("dialog.virtualStation")}</span>
        </>
      ) : null}
      {station.status !== "active" ? <StationStatusBadge status={toV1StationStatus(station.status)} className="pointer-events-none" /> : null}
    </SiblingChip>
  );
}
