// oxlint-disable no-await-in-loop
import {
  bands,
  brands,
  cells,
  countries,
  gsmCells,
  locations,
  lteCells,
  nrCells,
  operators,
  regions,
  stationSectors,
  stations,
  structureOwners,
  umtsCells,
} from "@openbts/drizzle";
import { type CLFDescriptionTemplates, CLF_DESCRIPTION_TEMPLATE_RATS } from "@openbts/shared/clfExportTemplates";
import { CELL_EXPORT_TEMPLATE_PARAMS, CELL_RATS, type CellExportQuery, type CellRat, type IotRat, type NrMode } from "@openbts/shared/contract";
import { type SQL, and, asc, count, eq, exists, gt, gte, inArray, isNotNull, max, or, sql } from "drizzle-orm";

import db from "../../database/psql.js";
import { bandCondition, splitBandFilter } from "../bands/unknown.js";
import { broadcastsFor, operatedBy } from "../operators/sharing.js";
import { stationCountryCode } from "../stations/country.js";
import { guestStationCondition, stationPlacementConditions } from "../stations/read.js";
import { writeCelldexHeader } from "./celldex.js";
import type { ClfFormat, ConvertOptions } from "./converter.js";
import { type ExportSelection, loadExportNetworks } from "./lines.js";
import { loadNativeExportLines } from "./nativeLines.js";

export type CellExport = {
  stationConditions: SQL[];
  operatorIds: readonly number[] | undefined;
  cells: Omit<ExportSelection, "stationConditions">;
  convertOptions: ConvertOptions;
};
export type CellExportVersion = { lastModified: Date | null; cellCount: number; contentSum: string | null };

const STATION_PAGE_SIZE = 2000;
const STATION_BATCH_SIZE = 500;
const LINES_PER_CHUNK = 200;
const DEFAULT_NR_MODES: NrMode[] = ["sa"];

function toConvertOptions(query: CellExportQuery): ConvertOptions {
  const templates: CLFDescriptionTemplates = {};
  for (const rat of CLF_DESCRIPTION_TEMPLATE_RATS) {
    const template = query[CELL_EXPORT_TEMPLATE_PARAMS[rat]];
    if (template !== undefined) templates[rat] = template;
  }
  return { templates, displayNRSeparately: query.format === "ntm" && query.nrModes?.includes("nsa") === true };
}

export function buildCellExport(query: CellExportQuery, hiddenCountryCodes: readonly string[]): CellExport {
  const stationConditions: SQL[] = [
    eq(stations.status, "published"),
    isNotNull(operators.mnc),
    ...stationPlacementConditions({ countryCodes: query.countryCodes, regionIds: query.regionIds }, hiddenCountryCodes),
  ];
  if (query.operatorIds) {
    stationConditions.push(sql`(${operatedBy(stations.operator_id, query.operatorIds)} OR ${guestStationCondition(stations.id, query.operatorIds)})`);
  }

  const cellConditions: SQL[] = [];
  const bandMatch = bandCondition(cells.band_id, splitBandFilter(query.bandIds));
  if (bandMatch) cellConditions.push(bandMatch);
  if (query.updatedAfter) cellConditions.push(gte(cells.updatedAt, new Date(query.updatedAfter)));
  if (query.operatorIds) {
    cellConditions.push(sql`(${operatedBy(stations.operator_id, query.operatorIds)} OR ${broadcastsFor(cells.id, query.operatorIds)})`);
  }

  const exportsEveryCell = query.rats === undefined && query.iotRats === undefined;
  const isWholeRatExported = (rat: CellRat) => exportsEveryCell || query.rats?.includes(rat) === true;
  const areIotCellsExported = (rat: IotRat) => query.iotRats?.includes(rat) === true;
  return {
    stationConditions,
    operatorIds: query.operatorIds,
    cells: {
      cellConditions,
      lteConditions: isWholeRatExported("lte") ? [] : [eq(lteCells.supports_iot, true)],
      nrConditions: [
        inArray(nrCells.type, query.nrModes ?? DEFAULT_NR_MODES),
        ...(isWholeRatExported("nr") ? [] : [eq(nrCells.supports_nr_redcap, true)]),
      ],
      rats: {
        gsm: isWholeRatExported("gsm"),
        umts: isWholeRatExported("umts"),
        lte: isWholeRatExported("lte") || areIotCellsExported("lte"),
        nr: isWholeRatExported("nr") || areIotCellsExported("nr"),
      },
    },
    convertOptions: toConvertOptions(query),
  };
}

function inExportedRat({ lteConditions, nrConditions, rats }: CellExport["cells"]): SQL | undefined {
  return or(
    rats.gsm ? eq(cells.rat, "GSM") : undefined,
    rats.umts ? eq(cells.rat, "UMTS") : undefined,
    rats.lte ? and(eq(cells.rat, "LTE"), ...lteConditions) : undefined,
    rats.nr ? and(eq(cells.rat, "NR"), ...nrConditions) : undefined,
  );
}

function exportsNoRat({ rats }: CellExport["cells"]): boolean {
  return !CELL_RATS.some((rat) => rats[rat]);
}

export async function loadCellExportVersion({ stationConditions, cells: selection }: CellExport): Promise<CellExportVersion> {
  if (exportsNoRat(selection)) return { lastModified: null, cellCount: 0, contentSum: null };

  const rowMarks = sql.join(
    [
      cells.id,
      cells.updatedAt,
      gsmCells.updatedAt,
      umtsCells.updatedAt,
      lteCells.updatedAt,
      nrCells.updatedAt,
      stations.updatedAt,
      locations.updatedAt,
      structureOwners.updatedAt,
      operators.name,
      brands.color,
      stationSectors.azimuth,
      countries.psc,
      countries.bsic,
    ],
    sql`, `,
  );
  const [row] = await db
    .select({
      cellsChanged: max(cells.updatedAt),
      stationsChanged: max(stations.updatedAt),
      locationsChanged: max(locations.updatedAt),
      ownersChanged: max(structureOwners.updatedAt),
      brandsChanged: max(brands.updatedAt),
      cellCount: count(),
      contentSum: sql<string | null>`sum(hashtext(concat_ws(':', ${rowMarks})))`,
    })
    .from(cells)
    .innerJoin(stations, eq(cells.station_id, stations.id))
    .innerJoin(bands, and(eq(cells.band_id, bands.id), eq(bands.variant, "commercial")))
    .leftJoin(operators, eq(stations.operator_id, operators.id))
    .leftJoin(brands, eq(operators.brandId, brands.id))
    .leftJoin(locations, eq(stations.location_id, locations.id))
    .leftJoin(regions, eq(locations.region_id, regions.id))
    .leftJoin(structureOwners, eq(locations.structure_owner_id, structureOwners.id))
    .leftJoin(stationSectors, eq(stationSectors.id, cells.sector_id))
    .leftJoin(countries, eq(countries.code, stationCountryCode))
    .leftJoin(gsmCells, eq(gsmCells.cell_id, cells.id))
    .leftJoin(umtsCells, eq(umtsCells.cell_id, cells.id))
    .leftJoin(lteCells, eq(lteCells.cell_id, cells.id))
    .leftJoin(nrCells, eq(nrCells.cell_id, cells.id))
    .where(and(...stationConditions, ...selection.cellConditions, inExportedRat(selection)));
  const changes = [row?.cellsChanged, row?.stationsChanged, row?.locationsChanged, row?.ownersChanged, row?.brandsChanged].flatMap((changedAt) =>
    changedAt ? [new Date(changedAt).getTime()] : [],
  );
  return {
    lastModified: changes.length > 0 ? new Date(Math.max(...changes)) : null,
    cellCount: row?.cellCount ?? 0,
    contentSum: row?.contentSum ?? null,
  };
}

async function loadCelldexHeader({ stationConditions, cells: selection }: CellExport, stationFilter: SQL | undefined): Promise<string> {
  const exportsOperatorStation = exists(
    db
      .select({ id: stations.id })
      .from(stations)
      .leftJoin(locations, eq(stations.location_id, locations.id))
      .leftJoin(regions, eq(locations.region_id, regions.id))
      .where(and(eq(stations.operator_id, operators.id), stationFilter)),
  );
  const [labels, nrNetworks] = await Promise.all([
    exportsNoRat(selection)
      ? []
      : db
          .select({ mnc: operators.mnc, name: operators.name, color: brands.color })
          .from(operators)
          .leftJoin(brands, eq(operators.brandId, brands.id))
          .where(exportsOperatorStation),
    selection.rats.nr
      ? db
          .selectDistinct({ mnc: operators.mnc, countryCode: stationCountryCode })
          .from(cells)
          .innerJoin(nrCells, eq(nrCells.cell_id, cells.id))
          .innerJoin(stations, eq(cells.station_id, stations.id))
          .innerJoin(bands, and(eq(cells.band_id, bands.id), eq(bands.variant, "commercial")))
          .leftJoin(operators, eq(stations.operator_id, operators.id))
          .leftJoin(locations, eq(stations.location_id, locations.id))
          .leftJoin(regions, eq(locations.region_id, regions.id))
          .where(and(...stationConditions, ...selection.cellConditions, ...selection.nrConditions, isNotNull(nrCells.nci)))
      : [],
  ]);
  return writeCelldexHeader(labels, nrNetworks);
}

function hasExportedCells(selection: CellExport["cells"]): SQL {
  return sql`EXISTS (
    SELECT 1 FROM ${cells}
    JOIN ${bands} ON ${and(eq(bands.id, cells.band_id), eq(bands.variant, "commercial"))}
    LEFT JOIN ${lteCells} ON ${lteCells.cell_id} = ${cells.id}
    LEFT JOIN ${nrCells} ON ${nrCells.cell_id} = ${cells.id}
    WHERE ${and(eq(cells.station_id, stations.id), ...selection.cellConditions, inExportedRat(selection))}
  )`;
}

async function nextStationIds(stationFilter: SQL | undefined, afterId: number): Promise<number[]> {
  const rows = await db
    .select({ id: stations.id })
    .from(stations)
    .leftJoin(operators, eq(stations.operator_id, operators.id))
    .leftJoin(locations, eq(stations.location_id, locations.id))
    .leftJoin(regions, eq(locations.region_id, regions.id))
    .where(and(stationFilter, gt(stations.id, afterId)))
    .orderBy(asc(stations.id))
    .limit(STATION_PAGE_SIZE);
  return rows.map((row) => row.id);
}

export async function* readCellExportChunks(cellExport: CellExport, format: ClfFormat, stopped: AbortSignal): AsyncGenerator<string> {
  if (stopped.aborted) return;
  const isCelldex = format === "celldex";
  const stationFilter = and(...cellExport.stationConditions, hasExportedCells(cellExport.cells));
  const [header, firstStationIds] = await Promise.all([
    isCelldex ? loadCelldexHeader(cellExport, stationFilter) : null,
    exportsNoRat(cellExport.cells) ? [] : nextStationIds(stationFilter, 0),
  ]);
  if (header !== null) yield header;

  let lastStationId = 0;
  let stationIds = firstStationIds;

  while (stationIds.length > 0 && !stopped.aborted) {
    for (let stationStart = 0; stationStart < stationIds.length; stationStart += STATION_BATCH_SIZE) {
      if (stopped.aborted) return;
      const batchIds = stationIds.slice(stationStart, stationStart + STATION_BATCH_SIZE);
      const networks = await loadExportNetworks(batchIds, isCelldex ? undefined : cellExport.operatorIds);
      const selection = { ...cellExport.cells, stationConditions: [inArray(stations.id, batchIds)], networks };
      const lines = await loadNativeExportLines(selection, batchIds, format, cellExport.convertOptions);
      if (!isCelldex) lines.sort();
      for (let start = 0; start < lines.length; start += LINES_PER_CHUNK) {
        if (stopped.aborted) return;
        yield `${lines.slice(start, start + LINES_PER_CHUNK).join("\n")}\n`;
      }
    }

    if (stopped.aborted) return;
    lastStationId = stationIds.at(-1) ?? lastStationId;
    stationIds = await nextStationIds(stationFilter, lastStationId);
  }
}

export async function* stopWhenUnread(chunks: AsyncGenerator<string>, reader: AbortController, timeoutMs: number): AsyncGenerator<string> {
  for await (const chunk of chunks) {
    const unread = setTimeout(() => reader.abort(), timeoutMs);
    try {
      yield chunk;
    } finally {
      clearTimeout(unread);
    }
  }
}
