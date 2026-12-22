import { MapsLocation01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { useEffect, useEffectEvent, useState } from "react";
import { useTranslation } from "react-i18next";

import { locationRecordQueryOptions } from "../api";
import type { StationRecord } from "../types";
import { CoverageCellList } from "./coverageCellList";
import { listStationChoices } from "./measuredCells";
import { formatDayMonth } from "./measurementFormat";
import type { MeasuredCellsStatus } from "./useMeasuredCells";
import { useStationMeasurements } from "./useStationMeasurements";
import { CollapsibleSection } from "@/components/content/collapsibleSection";
import { entityPageChipClassName } from "@/components/content/entityPage";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import { Switch } from "@/components/ui/switch";
import {
  type MeasuredCoverageBandId,
  type MeasuredCoverageTarget,
  chooseMeasuredCoverageBand,
  chooseMeasuredCoverageCell,
  getCoverageTargetKey,
  hideMeasuredCoverage,
  offerMeasuredCoverageChoices,
  showMeasuredCoverage,
  showRequestedCoverage,
  useCanShowMeasuredCoverage,
  useIsMeasuredCoverageShownFor,
  useMeasuredCoverage,
} from "@/features/map/crowd/coverage/coverageStore";
import { findBusiestBand, getNoCellsKey, readCoverageView } from "@/features/map/crowd/coverage/coverageView";
import type { SeenDays } from "@/features/map/crowd/sites/estimatedSites";
import { getSiteCoverageMapHash, getStationCoverageMapHash } from "@/features/map/mapLinks";
import { useIsMobile } from "@/hooks/useMobile";
import { formatShortUtcDate } from "@/lib/format";

type MeasuredCoveragePanelProps = {
  station: StationRecord;
  sectionTitle?: string;
  onClose?: () => void;
};

type MeasuredCoverageSectionProps = {
  target: MeasuredCoverageTarget;
  choices: readonly MeasuredCoverageTarget[];
  measurements: MeasuredCellsStatus;
  seenDays: SeenDays | null;
  onClose?: () => void;
};

const COLLAPSIBLE_CLASS =
  "h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-150 ease-out [&[hidden]:not([hidden='until-found'])]:hidden data-ending-style:h-0 data-starting-style:h-0 motion-reduce:transition-none";

function describeSeenDays(seenDays: SeenDays, language: string, t: TFunction): string {
  const last = formatShortUtcDate(seenDays.lastSeenOn, language);
  if (seenDays.firstSeenOn === seenDays.lastSeenOn) return t("measurements.coverage.seenOnce", { date: last });
  const isSameYear = seenDays.firstSeenOn.slice(0, 4) === seenDays.lastSeenOn.slice(0, 4);
  const first = isSameYear ? formatDayMonth(seenDays.firstSeenOn, language) : formatShortUtcDate(seenDays.firstSeenOn, language);
  return t("measurements.coverage.seenRange", { first, last });
}

function getTargetMapHash(target: MeasuredCoverageTarget, bandId: MeasuredCoverageBandId | undefined, observedCellId: number | null): string {
  if (target.kind === "station") return getStationCoverageMapHash({ stationId: target.stationId, bandId, observedCellId }, target);
  return getSiteCoverageMapHash({ observedSiteId: target.observedSiteIds[0], bandId, observedCellId }, target);
}

export function MeasuredCoveragePanel({ station, sectionTitle, onClose }: MeasuredCoveragePanelProps) {
  const measurements = useStationMeasurements(station);
  const { data: location } = useQuery(locationRecordQueryOptions(station.locationId));
  const { target } = measurements;

  if (measurements.state === "unavailable" || target === null) return null;
  const panel = (
    <MeasuredCoverageSection
      target={target}
      choices={listStationChoices(location, target)}
      measurements={measurements}
      seenDays={station.sightings ?? null}
      onClose={onClose}
    />
  );
  return sectionTitle === undefined ? panel : <CollapsibleSection title={sectionTitle}>{panel}</CollapsibleSection>;
}

export function MeasuredCoverageSection(props: MeasuredCoverageSectionProps) {
  const canShowOnMap = useCanShowMeasuredCoverage();

  return canShowOnMap ? <SwitchedCoverage {...props} /> : <LinkedCoverage {...props} />;
}

function SwitchedCoverage({ target, choices, measurements, seenDays, onClose }: MeasuredCoverageSectionProps) {
  const { t, i18n } = useTranslation(["stationDetails", "main", "common"]);
  const coverage = useMeasuredCoverage();
  const isOn = useIsMeasuredCoverageShownFor(target);
  const isMobile = useIsMobile();
  const targetKey = getCoverageTargetKey(target);
  const choiceKeys = choices.map(getCoverageTargetKey).join("|");

  const showRequested = useEffectEvent(() => {
    if (showRequestedCoverage(target, choices) && isMobile) onClose?.();
  });

  useEffect(() => {
    showRequested();
  }, [targetKey]);

  const offerChoices = useEffectEvent(() => {
    offerMeasuredCoverageChoices(choices);
  });

  useEffect(() => {
    offerChoices();
  }, [choiceKeys]);

  const view = isOn && coverage !== null ? readCoverageView(measurements.bands, coverage) : null;
  const changeCoverage = (checked: boolean) => {
    if (checked) showMeasuredCoverage(target, choices);
    else hideMeasuredCoverage();
  };

  return (
    <section aria-label={t("main:crowd.coverage.title")} className="@container overflow-hidden rounded-xl border">
      <label className="flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{t("main:crowd.coverage.title")}</span>
          {seenDays === null ? null : <span className="block text-xs text-muted-foreground">{describeSeenDays(seenDays, i18n.language, t)}</span>}
        </span>
        <Switch checked={isOn} onCheckedChange={changeCoverage} />
      </label>
      <Collapsible open={isOn}>
        <CollapsibleContent className={COLLAPSIBLE_CLASS}>
          <CoverageCellList
            measurements={measurements}
            band={view?.band ?? findBusiestBand(measurements.bands) ?? null}
            chosenCellId={view?.chosenCell?.record.id ?? null}
            mode={{ kind: "switch", onChoose: chooseMeasuredCoverageCell }}
            emptyText={t(`main:${getNoCellsKey(target.kind, measurements.isCountryPrivate)}`)}
            onChooseBand={(band) => chooseMeasuredCoverageBand(band.bandId)}
            action={
              isMobile && onClose !== undefined ? (
                <div className="px-4 pb-3">
                  <Button type="button" variant="outline" size="sm" onClick={onClose} className="cursor-pointer">
                    <HugeiconsIcon icon={MapsLocation01Icon} data-icon="inline-start" aria-hidden="true" />
                    {t("common:actions.showOnMap")}
                  </Button>
                </div>
              ) : null
            }
          />
        </CollapsibleContent>
      </Collapsible>
    </section>
  );
}

function LinkedCoverage({ target, measurements, seenDays, onClose }: MeasuredCoverageSectionProps) {
  const { t, i18n } = useTranslation(["stationDetails", "main"]);
  const [chosenBandId, setChosenBandId] = useState<MeasuredCoverageBandId | undefined>(undefined);
  const { bands } = measurements;
  const band = bands.find((entry) => entry.bandId === chosenBandId) ?? findBusiestBand(bands) ?? null;
  const getHash = (observedCellId: number | null) => getTargetMapHash(target, band?.bandId, observedCellId);

  return (
    <section aria-label={t("main:crowd.coverage.title")} className="@container overflow-hidden rounded-xl border">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3">
        {seenDays === null ? null : <span className="text-xs text-muted-foreground">{describeSeenDays(seenDays, i18n.language, t)}</span>}
        <Link to="/" hash={getHash(null)} onClick={onClose} className={entityPageChipClassName}>
          <HugeiconsIcon icon={MapsLocation01Icon} className="size-3.5" aria-hidden="true" />
          {t("measurements.coverage.showOnMap")}
        </Link>
      </div>
      <CoverageCellList
        measurements={measurements}
        band={band}
        chosenCellId={null}
        mode={{ kind: "page", getHash, onOpen: onClose }}
        emptyText={t(`main:${getNoCellsKey(target.kind, measurements.isCountryPrivate)}`)}
        onChooseBand={(chosen) => setChosenBandId(chosen.bandId)}
      />
    </section>
  );
}
