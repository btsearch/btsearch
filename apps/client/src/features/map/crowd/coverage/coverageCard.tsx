import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { MEASURED_NEAR_STATION_M } from "@openbts/shared/contract";
import type { CellRat } from "@openbts/shared/contract/constants";
import { calculateDistance } from "@openbts/shared/geo";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Reveal } from "../../components/search-overlay/mapFilterMotion";
import { type MapLookups, getOperatorLook, toBrandLook } from "../../data/mapLookups";
import { CARD_NOTE_CLASS, CARD_SECTION_TITLE_CLASS, CollapseButton, SwitchRow } from "../card/cardParts";
import { EdgesLegend, LegendTitle, LevelByRatLegend, SinrLegend } from "../card/crowdLegend";
import { type CrowdTheme, getSectorColor } from "../style/palette";
import {
  type MeasuredCoverage,
  type MeasuredCoverageTarget,
  chooseMeasuredCoverageBand,
  chooseMeasuredCoverageCell,
  colorMeasuredCoverageBySinr,
  getCoverageBandKey,
  getCoverageTargetKey,
  hideMeasuredCoverage,
  switchMeasuredCoverageTarget,
} from "./coverageStore";
import {
  type MeasuredCoverageBand,
  type MeasuredCoverageCell,
  type MeasuredCoverageView,
  type ObservedCoverageCell,
  getNoCellsKey,
} from "./coverageView";
import { BrandMark } from "@/components/cellular/brandMark";
import { Button } from "@/components/ui/button";
import { CloseButton } from "@/components/ui/close-button";
import { InlineError } from "@/components/ui/error-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { CarrierAggregation } from "@/features/station-details/station/measurements/carrierAggregation";
import {
  type CellMeasurementsStatus,
  ObservedCellMeasurementsPopover,
} from "@/features/station-details/station/measurements/cellMeasurementsPopover";
import { getBandCode, getDistinctBandLabel } from "@/features/station-details/station/utils/bands";
import { useHorizontalScroll } from "@/hooks/useHorizontalScroll";
import { useIsMobile } from "@/hooks/useMobile";
import { cn } from "@/lib/utils";

type MeasuredCoverageCardProps = {
  theme: CrowdTheme;
  coverage: MeasuredCoverage;
  view: MeasuredCoverageView | null;
  aggregations: ReadonlyMap<number, CarrierAggregation>;
  lookups: MapLookups | undefined;
  isLoading: boolean;
  isZoomedOut: boolean;
  error: { onRetry: () => void; isRetrying: boolean } | null;
  isCountryPrivate: boolean;
};

type TargetSwitcherProps = {
  coverage: MeasuredCoverage;
  lookups: MapLookups | undefined;
};

type ChoiceLabelProps = {
  choice: MeasuredCoverageTarget;
  lookups: MapLookups | undefined;
  showsTitle: boolean;
};

type BandTabsProps = {
  bands: readonly MeasuredCoverageBand[];
  chosen: MeasuredCoverageBand;
};

type CellRowsProps = {
  band: MeasuredCoverageBand;
  aggregations: ReadonlyMap<number, CarrierAggregation>;
  theme: CrowdTheme;
};

type OneCellViewProps = {
  cell: MeasuredCoverageCell;
  coverage: MeasuredCoverage;
  theme: CrowdTheme;
};

const ROW_BUTTON_CLASS =
  "flex min-h-7 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50";
const CELL_NODE_NAMES: Record<CellRat, string | null> = { lte: "eNBID", nr: "gNBID", umts: null, gsm: null };
const MAX_SEGMENTED_CHOICES = 4;
const LOADED_STATUS: Omit<CellMeasurementsStatus, "aggregations"> = {
  state: "ready",
  isSwitchedOff: false,
  isCountryPrivate: false,
  isRetrying: false,
  retry: () => undefined,
};

function isMeasuredFromStation(target: MeasuredCoverageTarget, cell: ObservedCoverageCell): boolean {
  const origin = cell.record.geometry?.origin ?? null;
  if (origin === null || (target.kind === "estimatedSite" && !target.isAtStation)) return false;
  return calculateDistance(origin.latitude, origin.longitude, target.latitude, target.longitude) <= MEASURED_NEAR_STATION_M;
}

function getEdgesCaptionKey(isFromStation: boolean, isShort: boolean): string {
  if (!isFromStation) {
    return isShort ? "crowd.coverage.edgesCaptionEstimatedShort" : "crowd.coverage.edgesCaptionEstimatedCell";
  }
  return isShort ? "crowd.coverage.edgesCaptionShort" : "crowd.coverage.edgesCaptionCell";
}

function formatBearing(bearing: number | null): string | null {
  return bearing === null ? null : `${Math.round(bearing)}°`;
}

function describeCell(cell: MeasuredCoverageCell, t: TFunction<"main">): string | null {
  if (cell.kind === "nsa") return null;
  const notes: string[] = [];
  if (cell.isOutsideDatabase) {
    const node = CELL_NODE_NAMES[cell.record.rat];
    notes.push(node === null ? t("crowd.coverage.outsideDatabase") : t("crowd.coverage.outsideDatabaseByNode", { node }));
  }
  if (cell.record.hasUnconfirmedValues) notes.push(t("crowd.coverage.unconfirmedValues"));
  if (cell.record.geometry === null) notes.push(t("crowd.coverage.noShape"));
  return notes.length > 0 ? notes.join(", ") : null;
}

function listSharedOperatorIds(choices: readonly MeasuredCoverageTarget[]): ReadonlySet<number | null> {
  const seen = new Set<number | null>();
  const shared = new Set<number | null>();
  for (const { operatorId } of choices) {
    if (seen.has(operatorId)) shared.add(operatorId);
    seen.add(operatorId);
  }
  return shared;
}

function ChoiceLabel({ choice, lookups, showsTitle }: ChoiceLabelProps) {
  const { t } = useTranslation("main");
  const look = getOperatorLook(lookups, choice.operatorId);

  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <BrandMark brand={toBrandLook(look)} size={14} />
      <span className="truncate">{look.operator?.name ?? t("unknownOperator")}</span>
      {showsTitle ? <span className="shrink-0 font-mono tabular-nums">{choice.title}</span> : null}
    </span>
  );
}

function TargetSwitcher({ coverage, lookups }: TargetSwitcherProps) {
  const { t } = useTranslation("common");
  const { choices } = coverage;
  const sharedOperatorIds = listSharedOperatorIds(choices);
  const value = getCoverageTargetKey(coverage.target);
  const chooseTarget = (key: string | null) => {
    const choice = choices.find((entry) => getCoverageTargetKey(entry) === key);
    if (choice !== undefined) switchMeasuredCoverageTarget(choice);
  };
  const label = t(coverage.target.kind === "station" ? "labels.station" : "labels.operator");
  const renderLabel = (choice: MeasuredCoverageTarget) => (
    <ChoiceLabel choice={choice} lookups={lookups} showsTitle={sharedOperatorIds.has(choice.operatorId)} />
  );

  if (choices.length > MAX_SEGMENTED_CHOICES) {
    return (
      <Select value={value} onValueChange={chooseTarget}>
        <SelectTrigger size="sm" aria-label={label} className="mt-2.5 w-full cursor-pointer text-xs">
          <SelectValue>{renderLabel(coverage.target)}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {choices.map((choice) => (
            <SelectItem key={getCoverageTargetKey(choice)} value={getCoverageTargetKey(choice)} className="text-xs">
              {renderLabel(choice)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }

  return (
    <Tabs value={value} onValueChange={chooseTarget} className="mt-2.5">
      <TabsList aria-label={label} className="w-full">
        {choices.map((choice) => (
          <TabsTrigger
            key={getCoverageTargetKey(choice)}
            value={getCoverageTargetKey(choice)}
            onMouseDown={(event) => event.preventDefault()}
            className="min-w-0 cursor-pointer text-xs"
          >
            {renderLabel(choice)}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

function BandTabs({ bands, chosen }: BandTabsProps) {
  const { t, i18n } = useTranslation("main");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const attachWheel = useHorizontalScroll<HTMLDivElement>();

  return (
    <Tabs
      value={getCoverageBandKey(chosen)}
      onValueChange={(value) => {
        const band = bands.find((entry) => getCoverageBandKey(entry) === value);
        if (band !== undefined) chooseMeasuredCoverageBand(band);
      }}
      className="mt-2.5"
    >
      <TabsList
        ref={attachWheel}
        aria-label={t("crowd.coverage.band")}
        className="no-scrollbar w-full justify-start overflow-x-auto overflow-y-hidden"
      >
        {bands.map((band) => {
          const code = getBandCode(band.band);
          return (
            <TabsTrigger
              key={getCoverageBandKey(band)}
              value={getCoverageBandKey(band)}
              onMouseDown={(event) => event.preventDefault()}
              className="cursor-pointer text-xs tabular-nums"
            >
              <span>{getDistinctBandLabel(band.band, language) ?? t("crowd.unknownBand")}</span>
              {code === null ? null : <span className="text-[11px] font-medium text-muted-foreground">{code}</span>}
              {band.kind === "nsa" ? <span className="text-[10px] font-medium text-muted-foreground">NSA</span> : null}
            </TabsTrigger>
          );
        })}
      </TabsList>
    </Tabs>
  );
}

function CellRows({ band, aggregations, theme }: CellRowsProps) {
  const { t } = useTranslation("main");
  const status = { ...LOADED_STATUS, aggregations };

  return (
    <ul className="-mx-1.5">
      {band.cells.map((cell) => {
        const note = describeCell(cell, t);
        const bearing = formatBearing(cell.bearingDegrees);
        return (
          <li key={cell.id} className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => chooseMeasuredCoverageCell(cell)}
              aria-label={t("crowd.coverage.showCell", { cell: cell.label })}
              className={ROW_BUTTON_CLASS}
            >
              <span aria-hidden="true" className="size-3 shrink-0 rounded-[3px]" style={{ background: getSectorColor(cell.colorIndex, theme) }} />
              <span className="min-w-0 flex-1">
                <span className="block text-xs leading-4 font-medium">{cell.label}</span>
                {note === null ? null : <span className="block text-[11px] leading-3.5 text-muted-foreground">{note}</span>}
              </span>
              {bearing === null ? null : (
                <span className="shrink-0 font-mono text-[11px] leading-4 text-muted-foreground tabular-nums">{bearing}</span>
              )}
              <HugeiconsIcon icon={ArrowRight01Icon} className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
            {cell.kind === "observed" && cell.isOutsideDatabase ? (
              <ObservedCellMeasurementsPopover cell={cell} band={band.band} status={status} className="w-5 justify-center px-0" />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function OneCellView({ cell, coverage, theme }: OneCellViewProps) {
  const { t } = useTranslation(["main", "stationDetails"]);
  const isMobile = useIsMobile();
  const bearing = formatBearing(cell.bearingDegrees);
  const isObserved = cell.kind === "observed";
  const showsSinr = isObserved && coverage.colorBySinr;

  return (
    <div className="mt-2.5">
      <div className="flex items-center gap-2">
        <Button type="button" variant="ghost" size="xs" onClick={() => chooseMeasuredCoverageCell(null)} className="-ml-1.5 cursor-pointer">
          <HugeiconsIcon icon={ArrowLeft01Icon} data-icon="inline-start" aria-hidden="true" />
          {t("crowd.coverage.allCells")}
        </Button>
        <span className="flex-1" />
        <span className="text-xs leading-4 font-semibold">{cell.label}</span>
        {bearing === null || isMobile ? null : <span className="font-mono text-[11px] leading-4 text-muted-foreground tabular-nums">{bearing}</span>}
      </div>
      {isObserved && cell.record.hasUnconfirmedValues ? (
        <p className="mt-1 text-[11px] leading-4 text-muted-foreground">{t("stationDetails:measurements.unconfirmedValues")}</p>
      ) : null}
      <div className="mt-2.5 flex items-center gap-2">
        <p className="flex-1 text-xs leading-4 font-medium">
          {showsSinr ? <LegendTitle title="SINR" unit="dB" /> : <LegendTitle title={t("crowd.legend.signal")} unit="dBm" />}
        </p>
        {isObserved ? (
          <SwitchRow
            label={t("crowd.coverage.colorBySinr")}
            checked={coverage.colorBySinr}
            onCheckedChange={colorMeasuredCoverageBySinr}
            className="-mr-1.5 h-6 px-1.5"
          />
        ) : null}
      </div>
      <div className="mt-1.5">
        {showsSinr ? (
          <SinrLegend theme={theme} />
        ) : (
          <LevelByRatLegend
            theme={theme}
            rats={[isObserved ? cell.record.rat : "nr"]}
            caption={t(isObserved ? "crowd.coverage.oneCellCaption" : "crowd.coverage.oneNsaCellCaption")}
          />
        )}
      </div>
    </div>
  );
}

export function MeasuredCoverageCard({
  theme,
  coverage,
  view,
  aggregations,
  lookups,
  isLoading,
  isZoomedOut,
  error,
  isCountryPrivate,
}: MeasuredCoverageCardProps) {
  const { t } = useTranslation("main");
  const isMobile = useIsMobile();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [lastCellId, setLastCellId] = useState(coverage.cellId);
  const { target } = coverage;
  const look = getOperatorLook(lookups, target.operatorId);
  const [lastLoaded, setLastLoaded] = useState({ view, isZoomedOut });
  if (view !== null && (view !== lastLoaded.view || isZoomedOut !== lastLoaded.isZoomedOut)) setLastLoaded({ view, isZoomedOut });
  const isWaitingForView = view === null && error === null && lastLoaded.view !== null;
  const shown = isWaitingForView ? lastLoaded : { view, isZoomedOut };
  const band = shown.view?.band ?? null;
  const chosenCell = shown.view?.chosenCell ?? null;
  const isCellOpen = coverage.cellId !== null && (view === null ? error === null : view.chosenCell !== null);

  if (lastCellId !== coverage.cellId) {
    setLastCellId(coverage.cellId);
    if (coverage.cellId !== null) setIsCollapsed(false);
  }

  return (
    <>
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-1.5 text-sm leading-5 font-medium">
            {t("crowd.coverage.title")}
            {isLoading ? <Spinner className="size-3" /> : null}
          </h3>
          <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
            <BrandMark brand={toBrandLook(look)} size={14} />
            <span className="truncate text-xs leading-4 font-medium">{look.operator?.name ?? t("unknownOperator")}</span>
            <span className="shrink-0 font-mono text-xs leading-4 text-foreground/70 tabular-nums">{target.title}</span>
            {target.kind === "estimatedSite" ? (
              <span className="shrink-0 text-[11px] leading-4 font-semibold text-muted-foreground">{t("crowd.estimated")}</span>
            ) : null}
          </div>
        </div>
        <CollapseButton isCollapsed={isCollapsed} onToggle={() => setIsCollapsed((collapsed) => !collapsed)} />
        <CloseButton size="xs" label={t("crowd.coverage.turnOff")} onClick={hideMeasuredCoverage} />
      </div>

      {!isCellOpen && coverage.choices.length > 1 ? <TargetSwitcher coverage={coverage} lookups={lookups} /> : null}
      <div className={cn(isWaitingForView && "invisible")}>
        {shown.view !== null && band !== null && error === null ? <BandTabs bands={shown.view.bands} chosen={band} /> : null}

        <Reveal shown={!isCollapsed}>
          {error === null ? null : (
            <InlineError size="sm" title={t("crowd.coverage.loadError")} onRetry={error.onRetry} isRetrying={error.isRetrying} className="mt-2.5" />
          )}
          {shown.view !== null && band === null && error === null ? (
            <p className={CARD_NOTE_CLASS}>{t(getNoCellsKey(target.kind, isCountryPrivate))}</p>
          ) : null}
          {shown.isZoomedOut && band !== null && error === null ? <p className={CARD_NOTE_CLASS}>{t("crowd.coverage.zoomIn")}</p> : null}
          {band !== null && chosenCell === null && error === null ? (
            <div className="mt-3">
              {isMobile ? null : <h4 className={cn(CARD_SECTION_TITLE_CLASS, "mb-1")}>{t("crowd.coverage.cells")}</h4>}
              <CellRows band={band} aggregations={aggregations} theme={theme} />
              <p className="mt-1 text-[11px] leading-4 text-muted-foreground">
                {t(band.kind === "nsa" ? "crowd.coverage.nsaCellsCaption" : "crowd.coverage.cellsCaption")}
              </p>
            </div>
          ) : null}
          {chosenCell !== null && error === null ? (
            <>
              <OneCellView cell={chosenCell} coverage={coverage} theme={theme} />
              {chosenCell.kind === "observed" ? (
                <div className="mt-3">
                  <EdgesLegend
                    theme={theme}
                    caption={t(getEdgesCaptionKey(isMeasuredFromStation(target, chosenCell), isMobile))}
                    showsTitle={!isMobile}
                  />
                </div>
              ) : null}
            </>
          ) : null}
        </Reveal>
      </div>
    </>
  );
}
