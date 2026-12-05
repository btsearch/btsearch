import { Building06Icon, MapsLocation01Icon, Radar01Icon, Tag01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link, useLocation } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { CoordinatesItem, ElevationItem, RegionItem } from "../station/components/overview/locationItems";
import type { EmfSite } from "../station/emf/types";
import { CopyButton } from "./copyButton";
import { ExtraIdentificatorsDisplay, hasExtraIdentificators } from "./extraIdentificators";
import { NavigationLinks } from "./navLinks";
import { SI2PEMReportsMenu } from "./si2pemReportsMenu";
import { StationInfoItem } from "./stationInfoItem";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { getLocationMapHash } from "@/features/map/mapLinks";
import { usePreferences } from "@/hooks/usePreferences";
import type { ExtraIdentificator, Region, StationSource } from "@/types/station";

const stationInfoGridClassName =
  "grid grid-flow-row-dense grid-cols-1 gap-4 @md:grid-cols-2 @lg:gap-x-6 @3xl:has-[>*>:nth-child(3)]:grid-cols-3 @3xl:has-[>*>:only-child]:grid-cols-3";

const stationInfoGroupClassName = "grid grid-cols-subgrid gap-y-4 @md:has-[>:nth-child(2)]:col-span-2 @3xl:has-[>:nth-child(3)]:col-span-3";

const stationInfoCardClassName = "space-y-4 rounded-xl border p-3 @lg:p-4";

const stationInfoLinksClassName = "flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-3";

type StationInfoGridProps = {
  stationCode: string;
  operator: { name: string; mnc?: number | null };
  location?: {
    id: number;
    latitude: number;
    longitude: number;
    countryCode: string;
    precisionMeters?: number | null;
    city?: string | null;
    address?: string | null;
    region?: Region | null;
  } | null;
  registerObjectId?: string | null;
  emfSite?: EmfSite;
  extraIdentificators?: ExtraIdentificator;
};

export function StationInfoGrid({ stationCode, operator, location, registerObjectId, emfSite, extraIdentificators }: StationInfoGridProps) {
  const { t } = useTranslation(["stationDetails", "common"]);
  const reportedEmfSite = !!stationCode && !!location && typeof operator.mnc === "number" ? emfSite : undefined;

  return (
    <div className={stationInfoGridClassName}>
      {location ? (
        <div className={stationInfoGroupClassName}>
          <CoordinatesItem
            latitude={location.latitude}
            longitude={location.longitude}
            note={typeof location.precisionMeters === "number" ? t("specs.positionPrecision", { meters: location.precisionMeters }) : undefined}
          />
          <RegionItem countryCode={location.countryCode} regionName={location.region?.name || "-"} />
          <ElevationItem latitude={location.latitude} longitude={location.longitude} />
        </div>
      ) : null}
      <div className={stationInfoGroupClassName}>
        <StationInfoItem icon={<HugeiconsIcon icon={Tag01Icon} className="size-4" />} label={t("common:labels.stationId")}>
          <span className="font-mono">{stationCode}</span>
          <CopyButton text={stationCode} fieldLabel={t("common:labels.stationId")} />
        </StationInfoItem>
        {registerObjectId ? (
          <StationInfoItem icon={<HugeiconsIcon icon={Building06Icon} className="size-4" />} label={t("specs.objectId")}>
            <span className="font-mono">{registerObjectId}</span>
            <CopyButton text={registerObjectId} fieldLabel={t("specs.objectId")} />
          </StationInfoItem>
        ) : null}
        {reportedEmfSite !== undefined ? (
          <StationInfoItem icon={<HugeiconsIcon icon={Radar01Icon} className="size-4" />} label={t("specs.pemReports")}>
            <SI2PEMReportsMenu
              site={reportedEmfSite}
              siteId={stationCode}
              operatorName={operator.name}
              operatorMnc={operator.mnc}
              place={{ city: location?.city ?? null, address: location?.address ?? null }}
            />
          </StationInfoItem>
        ) : null}
      </div>
      {hasExtraIdentificators(extraIdentificators) ? (
        <div className={stationInfoGroupClassName}>
          <ExtraIdentificatorsDisplay data={extraIdentificators} operatorMnc={operator.mnc} />
        </div>
      ) : null}
    </div>
  );
}

function useStationInfoLinks() {
  const { preferences } = usePreferences();
  const isOnMap = useLocation({ select: ({ pathname }) => pathname === "/" || pathname.startsWith("/lists/") });

  return {
    showMapLink: !isOnMap,
    navigationApps: preferences.navLinksDisplay === "buttons" ? preferences.navigationApps : [],
  };
}

type StationInfoCardProps = StationInfoGridProps & {
  source: StationSource;
  onClose: () => void;
};

export function StationInfoCard({ source, onClose, ...gridProps }: StationInfoCardProps) {
  const { t } = useTranslation("stationDetails");
  const { showMapLink, navigationApps } = useStationInfoLinks();
  const { location } = gridProps;

  return (
    <section className="@container">
      <div className={stationInfoCardClassName}>
        <StationInfoGrid {...gridProps} />
        {location && (showMapLink || navigationApps.length > 0) ? (
          <div className={stationInfoLinksClassName}>
            {showMapLink && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Link
                      to="/"
                      hash={getLocationMapHash(location, source)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border bg-background text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                      onClick={onClose}
                    />
                  }
                >
                  <HugeiconsIcon icon={MapsLocation01Icon} className="size-3.5" />
                  {t("common:actions.showOnMap")}
                </TooltipTrigger>
                <TooltipContent>{t("common:actions.showOnMap")}</TooltipContent>
              </Tooltip>
            )}
            {navigationApps.length > 0 && <NavigationLinks latitude={location.latitude} longitude={location.longitude} displayMode="buttons" />}
          </div>
        ) : null}
      </div>
    </section>
  );
}
