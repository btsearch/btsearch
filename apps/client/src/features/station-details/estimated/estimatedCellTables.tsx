import type { Band, ObservedCellRecord } from "@openbts/shared/contract";
import { isEGsmBand } from "@openbts/shared/contract/constants";
import { useTranslation } from "react-i18next";

import { DUPLEX_NAMES, EGsmMark, TextMark, UnconfirmedMark } from "../station/components/cells/bandCell";
import { CellTableFrame, CellTableHeaderCell } from "../station/components/cells/cellTableFrame";
import { ChannelValue } from "../station/components/cells/channelValue";
import { IdentifierValue } from "../station/components/cells/identifierValue";
import { SharedValueChip } from "../station/components/cells/sharedValueChip";
import { CellMeasurementsPopover, type CellMeasurementsStatus } from "../station/measurements/cellMeasurementsPopover";
import { formatDayMonth } from "../station/measurements/measurementFormat";
import { getBandCode, getBandDuplexMark, getBandLabel } from "../station/utils/bands";
import { getCellIdentifier, getColumnKey } from "../station/utils/cells";
import { getChannelFrequencyKhz } from "../station/utils/frequencies";
import {
  type EstimatedCellColumn,
  type EstimatedCellTable,
  findObservedCellBand,
  formatReportedBands,
  getObservedCellChannel,
  listEstimatedCellTables,
  listObservedCellFlags,
} from "./estimatedCells";
import type { EstimatedSiteMeasurements } from "./useEstimatedSiteMeasurements";
import { EmptyValue } from "@/components/ui/emptyValue";
import { InlineError } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { type ObservedCoverageCell, getNoCellsKey } from "@/features/map/crowd/coverage/coverageView";
import { describeObservedCellNumber } from "@/features/map/crowd/coverage/observedCells";

const MONO_CELL_CLASS = "px-4 py-2 font-mono";
const CELL_CONTENT_CLASS = "flex items-center gap-1.5 whitespace-nowrap";
const SKELETON_CARDS = [1, 2];

type EstimatedCellTablesProps = {
  measurements: EstimatedSiteMeasurements;
};

type CellTableCardProps = {
  table: EstimatedCellTable;
  bandsById: ReadonlyMap<number, Band>;
  measuredById: ReadonlyMap<number, ObservedCoverageCell>;
  status: CellMeasurementsStatus;
};

type RowCellProps = {
  column: EstimatedCellColumn;
  record: ObservedCellRecord;
  band: Band | undefined;
  measured: ObservedCoverageCell | undefined;
  status: CellMeasurementsStatus;
};

export function EstimatedCellTables({ measurements }: EstimatedCellTablesProps) {
  const { t } = useTranslation(["stationDetails", "main"]);
  const { records, bandsById } = measurements;

  return (
    <section>
      <h3 className="mb-3 text-sm font-semibold tracking-wider text-muted-foreground uppercase">{t("specs.cellDetails")}</h3>
      {measurements.state === "failed" ? (
        <InlineError title={t("measurements.loadError")} onRetry={measurements.retry} isRetrying={measurements.isRetrying} />
      ) : null}
      {measurements.state === "loading" ? (
        <output className="block space-y-4" aria-label={t("measurements.loading")}>
          {SKELETON_CARDS.map((card) => (
            <Skeleton key={card} className="h-32 w-full rounded-xl" />
          ))}
        </output>
      ) : null}
      {measurements.state === "ready" && records?.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t(`main:${getNoCellsKey("estimatedSite", measurements.isCountryPrivate)}`)}</p>
      ) : null}
      {records === undefined || bandsById === undefined ? null : (
        <div className="space-y-4">
          {listEstimatedCellTables(records, bandsById).map((table) => (
            <CellTableCard key={table.rat} table={table} bandsById={bandsById} measuredById={measurements.cellsById} status={measurements} />
          ))}
        </div>
      )}
    </section>
  );
}

function CellTableCard({ table, bandsById, measuredById, status }: CellTableCardProps) {
  return (
    <CellTableFrame
      rat={table.rat}
      cellCount={table.cells.length}
      chips={
        table.sharedValues.length > 0
          ? table.sharedValues.map((shared) => <SharedValueChip key={shared.field} label={shared.label} value={shared.value} />)
          : undefined
      }
      columns={table.columns.map((column) => (
        <ColumnHeader key={getColumnKey(column)} column={column} />
      ))}
    >
      {table.cells.map((record) => (
        <tr key={record.id} className="border-b last:border-b-0 hover:bg-muted/20">
          {table.columns.map((column) => (
            <RowCell
              key={getColumnKey(column)}
              column={column}
              record={record}
              band={findObservedCellBand(record, bandsById)}
              measured={measuredById.get(record.id)}
              status={status}
            />
          ))}
        </tr>
      ))}
    </CellTableFrame>
  );
}

function ColumnHeader({ column }: { column: EstimatedCellColumn }) {
  const { t } = useTranslation(["common", "stationDetails"]);

  if (column.kind === "band") return <CellTableHeaderCell label={t("labels.band")} isBand />;
  if (column.kind === "notes") return <CellTableHeaderCell label={t("stationDetails:estimated.remarks")} />;
  if (column.kind === "direction")
    return <CellTableHeaderCell label={t("stationDetails:measurements.popover.bearing")} tooltip={t("stationDetails:estimated.directionHint")} />;
  return <CellTableHeaderCell label={column.label} tooltip={column.tooltip} />;
}

function RowCell({ column, record, band, measured, status }: RowCellProps) {
  if (column.kind === "band") return <ObservedBandCell record={record} band={band} measured={measured} status={status} />;
  if (column.kind === "direction") return <DirectionCell record={record} measured={measured} />;
  if (column.kind === "channel") return <ChannelCell record={record} band={band} />;
  if (column.kind === "notes") return <NotesCell record={record} />;
  return (
    <td className={MONO_CELL_CLASS}>
      <IdentifierValue cell={record} field={column.field} />
    </td>
  );
}

function ObservedBandCell({ record, band, measured, status }: Omit<RowCellProps, "column">) {
  const { t, i18n } = useTranslation(["stationDetails", "stations"]);
  const code = getBandCode(band);
  const duplex = getBandDuplexMark(band);
  const reportedBands = band === undefined ? formatReportedBands(record) : null;
  const hint = [
    t("measurements.popover.label"),
    t("measurements.people", { count: record.personCount }),
    t("measurements.lastSeen", { date: formatDayMonth(record.lastSeenOn, i18n.language) }),
  ].join(" · ");

  return (
    <td className={MONO_CELL_CLASS}>
      <div className={CELL_CONTENT_CLASS}>
        <span>{getBandLabel(band, i18n.language) ?? t("stations:cells.unknownBand")}</span>
        {code !== null ? <span className="text-[11px] leading-5 text-muted-foreground">{code}</span> : null}
        {reportedBands === null ? null : (
          <span className="font-sans text-[11px] leading-5 text-muted-foreground">{t("estimated.reportedBands", { bands: reportedBands })}</span>
        )}
        {duplex !== null ? <TextMark label={duplex} name={DUPLEX_NAMES[duplex]} /> : null}
        {isEGsmBand(band) ? <EGsmMark /> : null}
        {record.hasUnconfirmedValues ? <UnconfirmedMark label={t("measurements.unconfirmedValues")} /> : null}
        <span aria-hidden="true" className="h-3 w-px shrink-0 bg-border" />
        <CellMeasurementsPopover
          subject={{
            rat: record.rat,
            band,
            place: describeObservedCellNumber(record),
            rowPci: getCellIdentifier(record, "pci"),
            sectorAzimuth: null,
            stationLocation: null,
            sightings: { firstSeenOn: record.firstSeenOn, lastSeenOn: record.lastSeenOn, bandwidthKhz: record.bandwidthKhz },
            measured,
          }}
          status={status}
          showsBandwidth
          hint={hint}
          className="-mx-1"
        />
      </div>
    </td>
  );
}

function DirectionCell({ record, measured }: Pick<RowCellProps, "record" | "measured">) {
  const { geometry } = record;
  const label = measured?.sectorLabel ?? null;

  return (
    <td className={MONO_CELL_CLASS}>
      {geometry === null ? (
        <EmptyValue />
      ) : (
        <div className={CELL_CONTENT_CLASS}>
          {label === null ? null : <span className="text-[11px] leading-5 font-semibold text-foreground/80 tabular-nums">{label}</span>}
          <span>{Math.round(geometry.bearingDegrees)}°</span>
        </div>
      )}
    </td>
  );
}

function ChannelCell({ record, band }: Pick<RowCellProps, "record" | "band">) {
  const channel = getObservedCellChannel(record);
  const frequencyKhz = getChannelFrequencyKhz(record.rat, band, channel);

  return <td className={MONO_CELL_CLASS}>{channel === null ? <EmptyValue /> : <ChannelValue channel={channel} frequencyKhz={frequencyKhz} />}</td>;
}

function NotesCell({ record }: Pick<RowCellProps, "record">) {
  const { t } = useTranslation("stationDetails");
  const flags = listObservedCellFlags(record);

  return (
    <td className="px-4 py-2">
      {flags.length === 0 ? (
        <EmptyValue />
      ) : (
        <span className="whitespace-nowrap text-muted-foreground">{flags.map((flag) => t(`estimated.cellFlags.${flag}`)).join(" · ")}</span>
      )}
    </td>
  );
}
