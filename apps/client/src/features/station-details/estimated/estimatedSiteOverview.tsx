import { AntennaIcon, DatabaseIcon, Tag01Icon, UserMultipleIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ObservedSite } from "@openbts/shared/contract";
import { useTranslation } from "react-i18next";

import { CopyButton } from "../components/copyButton";
import { StationInfoItem } from "../components/stationInfoItem";
import { CoordinatesItem, RegionItem } from "../station/components/overview/locationItems";
import { OverviewLinks } from "../station/components/overview/stationOverviewCard";
import { BrandMark } from "@/components/cellular/brandMark";
import { findLinkedStation, isShownAtStation, readHighestPeople } from "@/features/map/crowd/sites/estimatedSites";
import { LinkedStation } from "@/features/map/crowd/sites/linkedStation";
import type { MapLookups } from "@/features/map/data/mapLookups";
import { getObservedSiteMapHash } from "@/features/map/mapLinks";
import { listNetworkMarks } from "@/features/shared/operatorMarks";
import { formatShortDate } from "@/lib/format";

const CARD_CLASS = "space-y-4 rounded-xl border p-3 @lg:p-4";
const GRID_CLASS = "grid grid-cols-1 gap-4 @md:grid-cols-2 @lg:gap-x-6 @3xl:grid-cols-3";
const ITEM_ICON_CLASS = "size-4";

type EstimatedSiteOverviewProps = {
  sites: readonly ObservedSite[];
  primary: ObservedSite;
  latitude: number;
  longitude: number;
  lookups: MapLookups | undefined;
  onOpenStation: (stationId: number) => void;
  onClose: () => void;
};

type NodeIds = { label: string; values: number[] };

function listNodeIds(sites: readonly ObservedSite[]): NodeIds[] {
  const nodeIds: NodeIds[] = [
    { label: "eNBID", values: sites.flatMap((site) => (site.node === "enb" ? [site.enbid] : [])) },
    { label: "gNBID", values: sites.flatMap((site) => (site.node === "gnb" ? [site.gnbid] : [])) },
    { label: "RNC", values: sites.flatMap((site) => (site.node === "umtsCell" ? [site.rnc] : [])) },
    { label: "LAC", values: sites.flatMap((site) => (site.node === "gsmCell" ? [site.lac] : [])) },
  ];
  return nodeIds
    .map((entry) => ({ label: entry.label, values: [...new Set(entry.values)].sort((left, right) => left - right) }))
    .filter((entry) => entry.values.length > 0);
}

export function EstimatedSiteOverview({ sites, primary, latitude, longitude, lookups, onOpenStation, onClose }: EstimatedSiteOverviewProps) {
  const { t, i18n } = useTranslation(["stationDetails", "common", "main", "stations"]);
  const regionName = primary.regionId === null ? undefined : lookups?.regionsById.get(primary.regionId)?.name;
  const networkCodes = [...new Set(sites.flatMap((site) => site.plmns))];
  const { evidence, ignore } = primary;
  const people = readHighestPeople(sites);
  const linked = findLinkedStation(sites);

  let status = <span>{t("measurements.notInDatabase")}</span>;
  if (linked !== null) {
    status = (
      <LinkedStation
        site={linked.site}
        stationId={linked.stationId}
        isMatched={linked.isMatched}
        lookups={lookups}
        onOpenStation={onOpenStation}
        className="w-full"
      />
    );
  } else if (ignore !== null && ignore !== undefined) {
    const ignoredOn = formatShortDate(ignore.ignoredAt, i18n.language);
    status = <span>{t("main:crowd.popup.ignored", { reason: ignore.reason, date: ignoredOn })}</span>;
  }

  return (
    <section className="@container">
      <div className={CARD_CLASS}>
        <div className={GRID_CLASS}>
          <CoordinatesItem latitude={latitude} longitude={longitude} note={isShownAtStation(primary) ? undefined : t("estimated.position")} />
          {primary.countryCode === null || regionName === undefined ? null : <RegionItem countryCode={primary.countryCode} regionName={regionName} />}
          {listNodeIds(sites).map((nodeIds) => {
            const text = nodeIds.values.join(", ");
            return (
              <StationInfoItem
                key={nodeIds.label}
                icon={<HugeiconsIcon icon={Tag01Icon} aria-hidden="true" className={ITEM_ICON_CLASS} />}
                label={nodeIds.label}
              >
                <span className="font-mono">{text}</span>
                <CopyButton text={text} fieldLabel={nodeIds.label} />
              </StationInfoItem>
            );
          })}
          {networkCodes.length === 0 ? null : (
            <StationInfoItem
              icon={<HugeiconsIcon icon={AntennaIcon} aria-hidden="true" className={ITEM_ICON_CLASS} />}
              label={t("stations:edit.cells.columns.networks")}
            >
              {listNetworkMarks(networkCodes, lookups?.operators, lookups?.brands).map((mark) => (
                <span key={mark.key} title={mark.name} className="inline-flex items-center gap-1.5">
                  <BrandMark brand={mark.brand} size={16} />
                  <span className="font-mono">{mark.key}</span>
                </span>
              ))}
            </StationInfoItem>
          )}
          {evidence === null || people === null ? null : (
            <StationInfoItem
              icon={<HugeiconsIcon icon={UserMultipleIcon} aria-hidden="true" className={ITEM_ICON_CLASS} />}
              label={t("measurements.popover.measurements")}
            >
              <span>{t("measurements.people", { count: people })}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {t("estimated.squares", { count: evidence.squares })}, {t("estimated.days", { count: evidence.distinctDays })}
              </span>
            </StationInfoItem>
          )}
          <StationInfoItem
            icon={<HugeiconsIcon icon={DatabaseIcon} aria-hidden="true" className={ITEM_ICON_CLASS} />}
            label={t("common:labels.status")}
          >
            {status}
          </StationInfoItem>
        </div>
        <OverviewLinks
          latitude={latitude}
          longitude={longitude}
          mapHash={getObservedSiteMapHash(primary.id, { latitude, longitude })}
          onClose={onClose}
        />
      </div>
    </section>
  );
}
