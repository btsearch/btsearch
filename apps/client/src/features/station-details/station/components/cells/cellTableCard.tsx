import { SmartPhone01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useTranslation } from "react-i18next";

import type { StationMeasurements } from "../../measurements/useStationMeasurements";
import { type CellColumn, type CellNetworks, type CellTable, getCellTypeNameKey, getColumnKey } from "../../utils/cells";
import { type SectorIndex, findCellSector } from "../../utils/sectors";
import { CellTableFrame, CellTableHeaderCell } from "./cellTableFrame";
import { CellTableRow } from "./cellTableRow";
import { SharedMarkChip, SharedNetworksChip, SharedValueChip } from "./sharedValueChip";
import { listNetworkMarks } from "@/features/shared/operatorMarks";

type CellTableCardProps = {
  table: CellTable;
  sectorsById: SectorIndex;
  networks: CellNetworks;
  measurements: StationMeasurements;
};

type ColumnHeaderProps = {
  column: CellColumn;
};

export function CellTableCard({ table, sectorsById, networks, measurements }: CellTableCardProps) {
  const { t } = useTranslation(["common", "stations", "stationDetails"]);
  const seenCellCount = table.cells.filter((cell) => cell.sightings !== null && cell.sightings !== undefined).length;
  const hasChips = table.sharedValues.length > 0 || table.sharedCellType !== null || table.sharedExtraPlmns.length > 0;

  return (
    <CellTableFrame
      rat={table.rat}
      cellCount={table.cells.length}
      chips={
        hasChips ? (
          <>
            {table.sharedValues.map((shared) => (
              <SharedValueChip key={shared.field} label={shared.label} value={shared.value} />
            ))}
            {table.sharedCellType !== null ? (
              <SharedMarkChip label={t("labels.cellType")} mark={table.sharedCellType} name={t(getCellTypeNameKey(table.sharedCellType))} />
            ) : null}
            {table.sharedExtraPlmns.length > 0 ? (
              <SharedNetworksChip
                label={t("stations:edit.cells.networks.alsoFor")}
                rat={table.rat}
                marks={listNetworkMarks(table.sharedExtraPlmns, networks.operators, networks.brands)}
              />
            ) : null}
          </>
        ) : undefined
      }
      columns={table.columns.map((column) => (
        <ColumnHeader key={getColumnKey(column)} column={column} />
      ))}
      footer={
        seenCellCount > 0 && seenCellCount < table.cells.length ? (
          <p className="flex items-center gap-1.5 border-t px-4 py-2 text-xs text-muted-foreground">
            <HugeiconsIcon icon={SmartPhone01Icon} className="size-3 shrink-0" aria-hidden="true" />
            <span>{t("stationDetails:measurements.unseenCellsNote")}</span>
          </p>
        ) : null
      }
    >
      {table.cells.map((cell) => (
        <CellTableRow
          key={cell.id}
          cell={cell}
          columns={table.columns}
          sector={findCellSector(cell, sectorsById)}
          networks={networks}
          measurements={measurements}
          showsCellType={table.sharedCellType === null}
        />
      ))}
    </CellTableFrame>
  );
}

function ColumnHeader({ column }: ColumnHeaderProps) {
  const { t } = useTranslation("common");

  if (column.kind === "band") return <CellTableHeaderCell label={t("labels.band")} isBand />;
  if (column.kind === "networks") return <CellTableHeaderCell label={t("stations:edit.cells.columns.networks")} />;
  if (column.kind === "sector") return <CellTableHeaderCell label={t("labels.azimuth")} />;
  if (column.kind === "notes") return <CellTableHeaderCell label={t("labels.notes")} />;
  return <CellTableHeaderCell label={column.label} tooltip={column.tooltip} />;
}
