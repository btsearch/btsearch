import { Trans, useTranslation } from "react-i18next";

import { MocnLink } from "../../../components/sharingLinks";
import type { StationMeasurements } from "../../measurements/useStationMeasurements";
import type { StationCell } from "../../types";
import { getCellChannel } from "../../utils/bands";
import { type CellColumn, type CellFreshness, type CellNetworks, getCellFreshness, getColumnKey, getExtraPlmns } from "../../utils/cells";
import { getChannelFrequencyKhz } from "../../utils/frequencies";
import { type SectorInfo, formatSectorAzimuth } from "../../utils/sectors";
import { BandCell } from "./bandCell";
import { ChannelValue } from "./channelValue";
import { IdentifierValue } from "./identifierValue";
import { NotesCell } from "./notesCell";
import { EmptyValue } from "@/components/ui/emptyValue";
import { OperatorMarks, listNetworkMarks } from "@/features/shared/operatorMarks";
import { cn } from "@/lib/utils";

const MONO_CELL_CLASS = "px-4 py-2 font-mono";
const CELL_CONTENT_CLASS = "flex items-center gap-1.5 whitespace-nowrap";

type CellTableRowProps = {
  cell: StationCell;
  columns: readonly CellColumn[];
  sector: SectorInfo | null;
  networks: CellNetworks;
  measurements: StationMeasurements;
  showsCellType: boolean;
};

type RowCellProps = {
  column: CellColumn;
  cell: StationCell;
  sector: SectorInfo | null;
  freshness: CellFreshness | null;
  networks: CellNetworks;
  measurements: StationMeasurements;
  showsCellType: boolean;
};

type NetworksCellProps = {
  cell: StationCell;
  networks: CellNetworks;
};

type SectorCellProps = {
  sector: SectorInfo | null;
};

type ChannelCellProps = {
  cell: StationCell;
};

export function CellTableRow({ cell, columns, sector, networks, measurements, showsCellType }: CellTableRowProps) {
  const freshness = getCellFreshness(cell);

  return (
    <tr
      className={cn(
        "border-b last:border-b-0 hover:bg-muted/20",
        freshness === "new" && "border-l-2 border-l-green-500",
        freshness === "updated" && "border-l-2 border-l-amber-500",
      )}
    >
      {columns.map((column) => (
        <RowCell
          key={getColumnKey(column)}
          column={column}
          cell={cell}
          sector={sector}
          freshness={freshness}
          networks={networks}
          measurements={measurements}
          showsCellType={showsCellType}
        />
      ))}
    </tr>
  );
}

function RowCell({ column, cell, sector, freshness, networks, measurements, showsCellType }: RowCellProps) {
  if (column.kind === "band") return <BandCell cell={cell} sector={sector} measurements={measurements} showsCellType={showsCellType} />;
  if (column.kind === "networks") return <NetworksCell cell={cell} networks={networks} />;
  if (column.kind === "sector") return <SectorCell sector={sector} />;
  if (column.kind === "channel") return <ChannelCell cell={cell} />;
  if (column.kind === "notes") return <NotesCell cell={cell} freshness={freshness} />;
  return (
    <td className={MONO_CELL_CLASS}>
      <IdentifierValue cell={cell} field={column.field} />
    </td>
  );
}

function NetworksCell({ cell, networks }: NetworksCellProps) {
  const { t } = useTranslation("common");
  const marks = listNetworkMarks(getExtraPlmns(cell, networks.ownerPlmn), networks.operators, networks.brands);

  return (
    <td className="px-4 py-2">
      {marks.length === 0 ? (
        <EmptyValue />
      ) : (
        <OperatorMarks
          marks={marks}
          title={t("sharedNetworks.cellTitle")}
          description={<Trans t={t} i18nKey="sharedNetworks.cellHint" components={{ mocnLink: <MocnLink /> }} />}
          size={14}
          className="align-middle"
        />
      )}
    </td>
  );
}

function SectorCell({ sector }: SectorCellProps) {
  const { t } = useTranslation("stationDetails");

  return (
    <td className={MONO_CELL_CLASS}>
      {sector === null ? (
        <EmptyValue />
      ) : (
        <div className={CELL_CONTENT_CLASS}>
          <span className="text-[11px] font-semibold leading-5 text-foreground/80 tabular-nums">{sector.label}</span>
          <span className={sector.azimuth === null ? "font-sans" : undefined}>{formatSectorAzimuth(sector.azimuth, t)}</span>
        </div>
      )}
    </td>
  );
}

function ChannelCell({ cell }: ChannelCellProps) {
  const channel = getCellChannel(cell);
  const frequencyKhz = getChannelFrequencyKhz(cell.rat, cell.band, channel);

  return <td className={MONO_CELL_CLASS}>{channel === null ? <EmptyValue /> : <ChannelValue channel={channel} frequencyKhz={frequencyKhz} />}</td>;
}
