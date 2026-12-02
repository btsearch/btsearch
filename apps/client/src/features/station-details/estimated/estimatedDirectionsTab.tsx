import type { Band } from "@openbts/shared/contract";
import { useTranslation } from "react-i18next";

import { MeasuredBearingLegend } from "../station/components/sectors/measuredBearingLegend";
import { SectorBandChips } from "../station/components/sectors/stationSectorsTab";
import { type EstimatedDirection, listDirectionBands } from "./estimatedDirections";
import { AzimuthCompass } from "@/components/cellular/azimuthCompass";
import { cn } from "@/lib/utils";

const HEAD_CELL_CLASS = "pb-1.5 text-left font-normal";
const NARROW_COLUMN_CLASS = "w-px whitespace-nowrap pr-3";
const MEASURED_COLUMN_CLASS = "w-30 pl-3 sm:w-48";

type EstimatedDirectionsTabProps = {
  directions: readonly EstimatedDirection[];
  bandsById: ReadonlyMap<number, Band>;
};

export function EstimatedDirectionsTab({ directions, bandsById }: EstimatedDirectionsTabProps) {
  const { t, i18n } = useTranslation("stationDetails");

  return (
    <section className="flex min-h-72 flex-wrap items-center justify-center gap-x-12 gap-y-8">
      <div className="flex flex-col items-center gap-2.5">
        <AzimuthCompass
          directions={directions.map((direction) => ({ azimuth: direction.bearing, name: `${direction.bearing}°` }))}
          measuredDirections={directions}
          color={null}
          className="size-56 sm:size-60"
        />
        <MeasuredBearingLegend color={null} />
      </div>
      <div className="min-w-0 grow basis-80">
        <table aria-label={t("tabs.measuredDirections")} className="w-full">
          <thead>
            <tr className="border-b text-xs text-muted-foreground">
              <th scope="col" colSpan={2} className={cn(HEAD_CELL_CLASS, NARROW_COLUMN_CLASS)}>
                {t("measurements.popover.bearing")}
              </th>
              <th scope="col" className={HEAD_CELL_CLASS}>
                {t("estimated.bandsInDirection")}
              </th>
              <th scope="col" className={cn(HEAD_CELL_CLASS, MEASURED_COLUMN_CLASS)}>
                {t("measurements.popover.measurements")}
              </th>
            </tr>
          </thead>
          <tbody>
            {directions.map((direction) => (
              <tr key={direction.id} className="border-b border-border/60 last:border-b-0">
                <th scope="row" className={cn(NARROW_COLUMN_CLASS, "py-2.5 text-left text-xs font-semibold text-foreground/80 tabular-nums")}>
                  {direction.label}
                </th>
                <td className={cn(NARROW_COLUMN_CLASS, "py-2.5 font-mono text-sm font-medium")}>{direction.bearing}°</td>
                <td className="py-2.5">
                  <SectorBandChips bands={listDirectionBands(direction.cells, bandsById, i18n.language)} />
                </td>
                <td className={cn(MEASURED_COLUMN_CLASS, "py-2.5 text-xs text-muted-foreground")}>
                  {t("measurements.spread", { degrees: direction.spread })} · {t("measurements.people", { count: direction.people })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-muted-foreground">{t("estimated.directionsNote")}</p>
      </div>
    </section>
  );
}
