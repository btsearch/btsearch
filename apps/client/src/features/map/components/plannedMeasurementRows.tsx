import { useTranslation } from "react-i18next";

import type { PlannedMeasurementEntry } from "../data/plannedMeasurements";
import { PopupOperatorName, PopupRow, PopupStationId } from "./popupParts";
import { formatUtcDateRange } from "@/lib/format";

const MISSING_VALUE = "-";

function formatMeasurementPeriod({ startsOn, endsOn }: PlannedMeasurementEntry, locale: string): string | null {
  const firstDay = startsOn ?? endsOn;
  if (firstDay === null) return null;
  const lastDay = endsOn !== null && endsOn > firstDay ? endsOn : firstDay;
  return formatUtcDateRange(firstDay, lastDay, locale);
}

type PlannedMeasurementRowsProps = {
  entries: readonly PlannedMeasurementEntry[];
  onOpenStation?: (stationId: number) => void;
};

type PlannedMeasurementRowProps = Pick<PlannedMeasurementRowsProps, "onOpenStation"> & { entry: PlannedMeasurementEntry };

function PlannedMeasurementRow({ entry, onOpenStation }: PlannedMeasurementRowProps) {
  const { t, i18n } = useTranslation(["pem", "main"]);
  const { siteId, stationId, operator, brand, color, laboratory } = entry;
  const period = formatMeasurementPeriod(entry, i18n.resolvedLanguage ?? i18n.language);

  return (
    <PopupRow
      brand={brand}
      color={color}
      onOpen={stationId === null || onOpenStation === undefined ? undefined : () => onOpenStation(stationId)}
      title={
        <>
          <PopupOperatorName name={operator?.name || t("main:unknownOperator")} />
          <PopupStationId id={siteId ?? MISSING_VALUE} />
        </>
      }
    >
      {period !== null || laboratory !== null ? (
        <span className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-[11px] leading-4">
          {period !== null ? (
            <>
              <span className="text-muted-foreground">{t("pem:table.measurementDate")}</span>
              <span className="text-foreground/80 tabular-nums">{period}</span>
            </>
          ) : null}
          {laboratory !== null ? (
            <>
              <span className="text-muted-foreground">{t("pem:table.lab")}</span>
              <span className="text-foreground/80">
                {laboratory.name}
                {laboratory.accreditationNumber !== null ? <span className="text-muted-foreground"> ({laboratory.accreditationNumber})</span> : null}
              </span>
            </>
          ) : null}
        </span>
      ) : null}
    </PopupRow>
  );
}

export function PlannedMeasurementRows({ entries, onOpenStation }: PlannedMeasurementRowsProps) {
  return entries.map((entry, index) => <PlannedMeasurementRow key={index} entry={entry} onOpenStation={onOpenStation} />);
}
