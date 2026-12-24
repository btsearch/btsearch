import { InformationCircleIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ObservedCellRecord } from "@openbts/shared/contract";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import type { CellRat } from "../types";
import { getBandCode, getBandLabel } from "../utils/bands";
import { formatPciMod3 } from "../utils/cells";
import type { CarrierAggregation } from "./carrierAggregation";
import { type StationPoint, doesBearingDiffer, waitsForSecondPerson } from "./measuredCells";
import { formatBandwidth, formatDecibels } from "./measurementFormat";
import { type DistanceRing, SignalDistanceChart } from "./signalDistanceChart";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { LEVEL_CUTS_DBM_BY_RAT, SINR_CUTS_DB } from "@/features/map/crowd/style/palette";
import { formatDistance } from "@/lib/format";
import { cn } from "@/lib/utils";

type DetailItem = {
  key: string;
  label: string;
  value: string;
  sub?: string;
  hint?: string;
  note?: string;
};

type RecordItemsSource = {
  record: ObservedCellRecord;
  rowPci: number | null;
  sectorAzimuth: number | null;
  stationLocation: StationPoint | null;
};

type RecordDetailsProps = RecordItemsSource & { isOutsideDatabase: boolean; aggregation: CarrierAggregation | undefined };

type DistanceChartsProps = {
  rat: CellRat;
  rings: NonNullable<ObservedCellRecord["geometry"]>["levelByDistance"];
  language: string;
};

type EdgeKind = NonNullable<ObservedCellRecord["edges"]>[number]["kind"];

const MIN_AGGREGATED_BANDS = 2;
const NOTE_CLASS = "flex items-start gap-1.5 text-xs leading-4 text-muted-foreground";
const EDGE_ORDER: readonly EdgeKind[] = ["handedOver", "faded", "otherLayer", "unmeasured"];
const EDGE_DASHES: Record<Exclude<EdgeKind, "unmeasured">, { dash?: string; cap: "butt" | "round" }> = {
  handedOver: { cap: "butt" },
  faded: { dash: "5 3", cap: "butt" },
  otherLayer: { dash: "0.5 3.5", cap: "round" },
};
const UNMEASURED_SQUARE_OPACITIES = [0.6, 0.35, 0.15];

export function MeasurementNote({ text }: { text: string }) {
  return (
    <p className={cn(NOTE_CLASS, "shrink-0")}>
      <HugeiconsIcon icon={InformationCircleIcon} className="mt-px size-3.5 shrink-0" aria-hidden="true" />
      <span>{text}</span>
    </p>
  );
}

export function DetailGrid({ items }: { items: readonly DetailItem[] }) {
  return (
    <div className="grid shrink-0 grid-cols-2 gap-x-4 gap-y-3">
      {items.map((item) => (
        <div key={item.key} className="min-w-0">
          {item.hint === undefined ? (
            <span className="block text-xs leading-4 text-muted-foreground">{item.label}</span>
          ) : (
            <Tooltip>
              <TooltipTrigger className="block cursor-help text-left text-xs leading-4 text-muted-foreground">{item.label}</TooltipTrigger>
              <TooltipContent className="max-w-65">{item.hint}</TooltipContent>
            </Tooltip>
          )}
          <div className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 text-sm leading-5 font-medium tabular-nums">
            <span>{item.value}</span>
            {item.sub === undefined ? null : <span className="text-xs leading-4 font-normal text-muted-foreground">{item.sub}</span>}
          </div>
          {item.note === undefined ? null : (
            <p className={cn(NOTE_CLASS, "mt-0.5 gap-1")}>
              <HugeiconsIcon icon={InformationCircleIcon} className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
              <span>{item.note}</span>
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

function listRecordItems({ record, rowPci, sectorAzimuth, stationLocation }: RecordItemsSource, language: string, t: TFunction): DetailItem[] {
  const items: DetailItem[] = [
    {
      key: "people",
      label: t("measurements.popover.measurements"),
      value: t("measurements.people", { count: record.personCount }),
      sub: t("measurements.popover.squares", { count: record.squareCount }),
    },
  ];
  const isSignalled = record.rat === "lte" || record.rat === "nr";
  if (isSignalled && record.bandwidthKhz !== null) {
    items.push({ key: "bandwidth", label: t("measurements.popover.bandwidth"), value: formatBandwidth(record.bandwidthKhz, language) });
  }
  if (record.rat === "lte" && record.supportsEndc === true) {
    items.push({
      key: "endc",
      label: "EN-DC",
      value: t("measurements.popover.endcSupported"),
      hint: t("measurements.popover.endcHint"),
    });
  }
  if (isSignalled && record.pci !== null && record.pci !== rowPci) {
    items.push({
      key: "pci",
      label: "PCI",
      value: String(record.pci),
      sub: formatPciMod3(record.pci),
      note: rowPci === null ? undefined : t("measurements.popover.pciDiffers", { pci: rowPci }),
    });
  }

  const { geometry } = record;
  if (geometry === null) return items;

  const spread = t("measurements.spread", { degrees: Math.round(geometry.spreadDegrees) });
  items.push({
    key: "bearing",
    label: t("measurements.popover.bearing"),
    value: `${Math.round(geometry.bearingDegrees)}°`,
    sub: sectorAzimuth === null ? spread : `${spread} · ${t("measurements.popover.azimuth", { degrees: sectorAzimuth })}`,
    note: doesBearingDiffer(geometry, sectorAzimuth, stationLocation) ? t("measurements.bearingDiffers") : undefined,
  });
  items.push({
    key: "reach",
    label: t("measurements.popover.reach"),
    value: formatDistance(geometry.reachMeters, language),
    hint: t("measurements.popover.reachHint"),
  });
  if (geometry.reachByTimingAdvanceMeters !== null) {
    items.push({
      key: "reachByTa",
      label: t("measurements.popover.reachByTa"),
      value: formatDistance(geometry.reachByTimingAdvanceMeters, language),
      hint: t("measurements.popover.reachByTaHint"),
    });
  }
  const isNr = record.rat === "nr";
  if (geometry.meanRsrqDb !== null) {
    items.push({
      key: "rsrq",
      label: t("measurements.popover.meanRsrq", { metric: isNr ? "SS-RSRQ" : "RSRQ" }),
      value: formatDecibels(geometry.meanRsrqDb, language),
    });
  }
  if (geometry.meanSinrDb !== null) {
    items.push({
      key: "sinr",
      label: t("measurements.popover.meanSinr", { metric: isNr ? "SS-SINR" : "SINR" }),
      value: formatDecibels(geometry.meanSinrDb, language),
    });
  }
  return items;
}

export function RecordDetails({ isOutsideDatabase, aggregation, ...source }: RecordDetailsProps) {
  const { t, i18n } = useTranslation("stationDetails");
  const language = i18n.language;
  const { record } = source;
  const { geometry } = record;
  const nodeName = record.rat === "lte" ? "eNBID" : "gNBID";
  let nodeId: number | null = null;
  if (record.rat === "lte") nodeId = record.enbid;
  else if (record.rat === "nr") nodeId = record.gnbid;

  return (
    <>
      {waitsForSecondPerson(record) ? <MeasurementNote text={t("measurements.popover.onePerson")} /> : null}
      {record.hasUnconfirmedValues ? <MeasurementNote text={t("measurements.unconfirmedValues")} /> : null}
      {geometry === null ? <MeasurementNote text={t("measurements.popover.noShape")} /> : null}
      {isOutsideDatabase ? (
        <MeasurementNote
          text={
            nodeId === null
              ? t("measurements.popover.outsideDatabase")
              : t("measurements.popover.outsideDatabaseByNode", { node: nodeName, id: nodeId })
          }
        />
      ) : null}
      <DetailGrid items={listRecordItems(source, language, t)} />
      {aggregation === undefined ? null : <AggregatedBands aggregation={aggregation} />}
      {geometry === null || geometry.levelByDistance.length === 0 ? null : (
        <DistanceCharts rat={record.rat} rings={geometry.levelByDistance} language={language} />
      )}
      {geometry === null ? null : <EdgeLengths record={record} />}
    </>
  );
}

function AggregatedBands({ aggregation }: { aggregation: CarrierAggregation }) {
  const { t, i18n } = useTranslation(["stationDetails", "stations"]);

  return (
    <div className="shrink-0 border-t border-border/60 pt-2.5">
      <p className="mb-0.5 flex gap-2 text-xs leading-4 font-medium text-muted-foreground">
        <span className="min-w-0 flex-1">{t("measurements.aggregation.title")}</span>
        {aggregation.bandCount < MIN_AGGREGATED_BANDS ? null : (
          <span className="shrink-0 font-normal">{t("measurements.aggregation.bandsAtOnce", { count: aggregation.bandCount })}</span>
        )}
      </p>
      {aggregation.rows.map(({ key, band, ownPcis, otherStationPcis }) => {
        const code = getBandCode(band);
        return (
          <div key={key} className="mt-1 flex min-w-0 items-baseline gap-2 text-xs leading-4">
            <span className="shrink-0 font-mono">
              {getBandLabel(band, i18n.language) ?? t("stations:cells.unknownBand")}
              {code === null ? null : <span className="text-muted-foreground"> {code}</span>}
            </span>
            <span className="min-w-0 flex-1 text-right text-muted-foreground">
              {ownPcis.length === 0 ? null : <span className="block font-mono">PCI {ownPcis.join(", ")}</span>}
              {otherStationPcis.length === 0 ? null : (
                <span className="block">
                  {t("measurements.aggregation.fromOtherStations")} <span className="font-mono">PCI {otherStationPcis.join(", ")}</span>
                </span>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function DistanceCharts({ rat, rings, language }: DistanceChartsProps) {
  const { t } = useTranslation("stationDetails");
  const sinrMetric = rat === "nr" ? "SS-SINR" : "SINR";
  const levelRings: DistanceRing[] = rings.map((ring) => ({ fromMeters: ring.fromMeters, toMeters: ring.toMeters, value: ring.meanDbm }));
  const sinrRings: DistanceRing[] = rings.flatMap((ring) =>
    ring.meanSinrDb === null ? [] : [{ fromMeters: ring.fromMeters, toMeters: ring.toMeters, value: ring.meanSinrDb }],
  );
  const formatLevel = (value: number) => `${Math.round(value)} dBm`;
  const formatSinr = (value: number) => formatDecibels(value, language);
  const first = levelRings[0];
  const last = levelRings[levelRings.length - 1];
  const maxMeters = Math.max(...levelRings.map((ring) => ring.toMeters));

  return (
    <div className="flex shrink-0 flex-col gap-3">
      <SignalDistanceChart
        caption={t("measurements.chart.level")}
        summary={t("measurements.chart.levelSummary", {
          from: formatLevel(first.value),
          to: formatLevel(last.value),
          distance: formatDistance(last.toMeters, language),
        })}
        rings={levelRings}
        maxMeters={maxMeters}
        cuts={LEVEL_CUTS_DBM_BY_RAT[rat]}
        formatValue={formatLevel}
        language={language}
      />
      {sinrRings.length === 0 ? null : (
        <SignalDistanceChart
          caption={t("measurements.chart.sinr", { metric: sinrMetric })}
          summary={t("measurements.chart.sinrSummary", {
            metric: sinrMetric,
            from: formatSinr(sinrRings[0].value),
            to: formatSinr(sinrRings[sinrRings.length - 1].value),
            distance: formatDistance(sinrRings[sinrRings.length - 1].toMeters, language),
          })}
          rings={sinrRings}
          maxMeters={maxMeters}
          cuts={SINR_CUTS_DB}
          formatValue={formatSinr}
          language={language}
        />
      )}
    </div>
  );
}

function EdgeSwatch({ kind }: { kind: EdgeKind }) {
  return (
    <svg width="24" height="8" viewBox="0 0 24 8" aria-hidden="true" className="block shrink-0">
      {kind === "unmeasured" ? (
        UNMEASURED_SQUARE_OPACITIES.map((opacity, index) => (
          <rect key={opacity} x={1 + index * 6} y="2" width="4" height="4" opacity={opacity} style={{ fill: "var(--sector-color)" }} />
        ))
      ) : (
        <line
          x1="2"
          y1="4"
          x2="22"
          y2="4"
          strokeWidth="2"
          strokeLinecap={EDGE_DASHES[kind].cap}
          strokeDasharray={EDGE_DASHES[kind].dash}
          style={{ stroke: "var(--sector-color)" }}
        />
      )}
    </svg>
  );
}

function EdgeLengths({ record }: { record: ObservedCellRecord }) {
  const { t, i18n } = useTranslation("stationDetails");
  const edges = EDGE_ORDER.flatMap((kind) => {
    const length = (record.edges ?? []).filter((edge) => edge.kind === kind).reduce((sum, edge) => sum + edge.lengthMeters, 0);
    return length > 0 ? [{ kind, length }] : [];
  });
  if (edges.length === 0) return null;

  return (
    <div className="shrink-0 border-t border-border/60 pt-2.5">
      <p className="mb-0.5 text-xs leading-4 font-medium text-muted-foreground">{t("measurements.edges.title")}</p>
      {edges.map((edge) => (
        <div key={edge.kind} className="mt-1 flex min-w-0 items-center gap-2 text-xs leading-4">
          <EdgeSwatch kind={edge.kind} />
          <span className="min-w-0 flex-1">{t(`measurements.edges.${edge.kind}`)}</span>
          <span className="shrink-0 font-mono text-muted-foreground">{formatDistance(edge.length, i18n.language)}</span>
        </div>
      ))}
    </div>
  );
}
