import { Globe02Icon, Location01Icon, MountainIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { elevationQueryOptions } from "../../../api";
import { CopyButton } from "../../../components/copyButton";
import { NavigationLinks } from "../../../components/navLinks";
import { StationInfoItem } from "../../../components/stationInfoItem";
import { CountryCodeTile } from "@/components/ui/countryCodeTile";
import { Skeleton } from "@/components/ui/skeleton";
import { countriesQueryOptions } from "@/features/shared/lookups";
import { usePreferences } from "@/hooks/usePreferences";
import { formatCoordinates } from "@/lib/geo/coordinates";
import { getCountryName } from "@/lib/geo/countryName";

type CoordinatesProps = {
  latitude: number;
  longitude: number;
};

type CoordinatesItemProps = CoordinatesProps & {
  note?: string;
};

type RegionItemProps = {
  countryCode: string;
  regionName: string;
};

export function CoordinatesItem({ latitude, longitude, note }: CoordinatesItemProps) {
  const { t } = useTranslation("common");
  const { preferences } = usePreferences();
  const coordinates = formatCoordinates(latitude, longitude, preferences.gpsFormat);

  return (
    <StationInfoItem icon={<HugeiconsIcon icon={Location01Icon} aria-hidden="true" className="size-4" />} label={t("labels.coordinates")}>
      <span className="font-mono wrap-break-word">{coordinates}</span>
      {preferences.navLinksDisplay === "inline" ? (
        <NavigationLinks latitude={latitude} longitude={longitude} displayMode="inline" className="flex" />
      ) : null}
      <CopyButton text={coordinates} fieldLabel={t("labels.coordinates")} />
      {note === undefined ? null : <span className="basis-full text-xs leading-4 font-normal text-muted-foreground">{note}</span>}
    </StationInfoItem>
  );
}

export function RegionItem({ countryCode, regionName }: RegionItemProps) {
  const { t, i18n } = useTranslation("stationDetails");
  const { data: countries } = useQuery(countriesQueryOptions());
  const hasCountryTile = countries !== undefined && countries.length > 1;

  return (
    <StationInfoItem icon={<HugeiconsIcon icon={Globe02Icon} aria-hidden="true" className="size-4" />} label={t("specs.region")}>
      {hasCountryTile ? <CountryCodeTile code={countryCode} size="xs" label={getCountryName(countryCode, i18n.language)} /> : null}
      <span>{regionName}</span>
    </StationInfoItem>
  );
}

export function ElevationItem({ latitude, longitude }: CoordinatesProps) {
  const { t } = useTranslation("common");
  const { preferences } = usePreferences();
  const { data: elevation, isPending } = useQuery({ ...elevationQueryOptions(latitude, longitude), enabled: preferences.showElevation });

  if (!preferences.showElevation) return null;

  const elevationText = elevation === undefined ? "-" : `${elevation} m`;

  return (
    <StationInfoItem icon={<HugeiconsIcon icon={MountainIcon} aria-hidden="true" className="size-4" />} label={t("labels.elevation")}>
      {isPending ? <Skeleton className="h-4 w-12 rounded" /> : <span>{elevationText}</span>}
    </StationInfoItem>
  );
}
