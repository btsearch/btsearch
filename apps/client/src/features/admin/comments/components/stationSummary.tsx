import type { CommentStation } from "@openbts/shared/contract";
import { Link } from "@tanstack/react-router";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";

import { SHEET_SECTION_TITLE_CLASS } from "./sheetStyles";
import { BrandMark } from "@/components/cellular/brandMark";
import { Button, buttonVariants } from "@/components/ui/button";
import { EDITOR_STATION_SEARCH } from "@/features/admin/stations/editorStationSearch";
import { type MapLookups, getOperatorLook } from "@/features/map/data/mapLookups";
import { getStationNumber } from "@/features/station-details/station/utils/stations";
import { getCountryName } from "@/lib/geo/countryName";

type StationSummaryProps = {
  station: CommentStation;
  lookups: MapLookups | undefined;
  onOpen: () => void;
};

function isFilledText(text: string | null | undefined): text is string {
  return typeof text === "string" && text !== "";
}

export function StationSummary({ station, lookups, onOpen }: StationSummaryProps) {
  const { t, i18n } = useTranslation(["admin", "common"]);
  const { operator, brand } = getOperatorLook(lookups, station.operatorId);
  const location = station.location ?? null;
  const placeParts =
    location === null
      ? []
      : [location.city, lookups?.regionsById.get(location.regionId)?.name, getCountryName(location.countryCode, i18n.language)].filter(isFilledText);

  return (
    <section className="flex flex-col gap-3">
      <h3 className={SHEET_SECTION_TITLE_CLASS}>{t("common:labels.station")}</h3>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5 rounded-lg border bg-muted/30 p-3">
        <div className="min-w-0 flex-[1_1_200px]">
          <p className="flex min-w-0 items-center gap-1.5">
            <BrandMark brand={brand} />
            {operator === null ? null : <span className="text-sm font-medium whitespace-nowrap">{operator.name}</span>}
            <span className="min-w-0 truncate font-mono text-[13px] leading-5 text-muted-foreground">{getStationNumber(station)}</span>
          </p>
          {placeParts.length === 0 ? null : (
            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
              {placeParts.map((part, index) => (
                <Fragment key={index}>
                  {index === 0 ? null : <span aria-hidden="true">·</span>}
                  <span>{part}</span>
                </Fragment>
              ))}
            </p>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          <Button type="button" variant="outline" size="sm" className="cursor-pointer" aria-haspopup="dialog" onClick={onOpen}>
            {t("admin:comments.openStation")}
          </Button>
          <Link
            to="/admin/stations/$id"
            params={{ id: String(station.id) }}
            search={EDITOR_STATION_SEARCH}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            {t("admin:breadcrumbs.editStation")}
          </Link>
        </div>
      </div>
    </section>
  );
}
