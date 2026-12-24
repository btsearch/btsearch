import { bands, cells, locations, neighbourBins, nrCells, stations, trailSquares } from "@openbts/drizzle";
import { destinationPoint } from "@openbts/shared/geo";
import { type SQL, and, asc, between, eq, exists, ne, sql } from "drizzle-orm";

import db from "../../../database/psql.js";
import { unique } from "../../../lib/collections.js";
import { metersBetween } from "../flags/sites/flaggedSite.js";
import { findOperatorCodes } from "../networks.js";
import { type Point, type QuadkeyRange, rangesCovering, squareCenter } from "../tiles/squares.js";
import { NSA_SQUARE_ZOOM } from "../tiles/vectorTiles.js";

type NsaCell = Point & { id: number; stationId: number; operatorId: number; bandId: number; bandValue: number | null; arfcn: number; pci: number };
type Rival = Point & { cellId: number };
type Sums = {
  sampleCount: number;
  weightMilli: bigint;
  levelWsum: bigint;
  contributorBits: bigint;
  firstSeenOn: string;
  lastSeenOn: string;
};
export type NsaSquare = Sums & { cellId: number; bin: number };
type NsaSquareRow = NsaSquare & { isOnTrail: boolean };

const REACH_METERS = 10_000;
const COMPASS_BEARINGS = [0, 90, 180, 270];
const EVERY_SQUARE: QuadkeyRange = [0, 4 ** NSA_SQUARE_ZOOM - 1];

export function addSums<T extends Sums>(total: T, next: Sums): T {
  return {
    ...total,
    sampleCount: total.sampleCount + next.sampleCount,
    weightMilli: total.weightMilli + next.weightMilli,
    levelWsum: total.levelWsum + next.levelWsum,
    contributorBits: total.contributorBits | next.contributorBits,
    firstSeenOn: total.firstSeenOn < next.firstSeenOn ? total.firstSeenOn : next.firstSeenOn,
    lastSeenOn: total.lastSeenOn > next.lastSeenOn ? total.lastSeenOn : next.lastSeenOn,
  };
}

export function countedSquares(rows: readonly NsaSquareRow[], nsaCells: readonly (Point & { id: number })[], rivals: readonly Rival[]): NsaSquare[] {
  const cellsById = new Map(nsaCells.map((cell) => [cell.id, cell]));
  const rivalsByCell = Map.groupBy(rivals, (rival) => rival.cellId);
  const counted = rows.filter(({ cellId, bin, isOnTrail }) => {
    const cell = cellsById.get(cellId);
    if (cell === undefined || !isOnTrail) return false;

    const center = squareCenter(bin, NSA_SQUARE_ZOOM);
    const distance = metersBetween(center, cell);
    return distance <= REACH_METERS && !rivalsByCell.get(cellId)?.some((rival) => metersBetween(center, rival) < distance);
  });
  const merged = new Map<string, NsaSquare>();
  for (const { isOnTrail: _, ...square } of counted) {
    const key = `${square.cellId}:${square.bin}`;
    const total = merged.get(key);
    merged.set(key, total ? addSums(total, square) : square);
  }
  return [...merged.values()];
}

async function loadNsaCells(requested: SQL, shownCells: SQL | undefined): Promise<NsaCell[]> {
  const rows = await db
    .select({
      id: cells.id,
      stationId: cells.station_id,
      operatorId: stations.operator_id,
      bandId: cells.band_id,
      bandValue: bands.value,
      arfcn: nrCells.arfcn,
      pci: nrCells.pci,
      latitude: locations.latitude,
      longitude: locations.longitude,
    })
    .from(cells)
    .innerJoin(nrCells, eq(nrCells.cell_id, cells.id))
    .innerJoin(bands, eq(bands.id, cells.band_id))
    .innerJoin(stations, eq(stations.id, cells.station_id))
    .innerJoin(locations, eq(locations.id, stations.location_id))
    .where(and(requested, eq(nrCells.type, "nsa"), shownCells))
    .orderBy(asc(cells.id));
  return rows.flatMap(({ operatorId, arfcn, pci, ...cell }) =>
    operatorId === null || arfcn === null || pci === null ? [] : [{ ...cell, operatorId, arfcn, pci }],
  );
}

async function loadRivals(nsaCells: readonly NsaCell[]): Promise<Rival[]> {
  const lookups = nsaCells.map(({ id, stationId, operatorId, arfcn, pci, latitude, longitude }) => ({
    cell_id: id,
    station_id: stationId,
    operator_id: operatorId,
    arfcn,
    pci,
    latitude,
    longitude,
  }));
  const lookup = sql`jsonb_to_recordset(${sql.param(lookups)}::jsonb) AS lookup (
    cell_id integer, station_id integer, operator_id integer, arfcn integer, pci integer, latitude float8, longitude float8
  )`;
  const place = sql`ST_SetSRID(ST_MakePoint(lookup.longitude, lookup.latitude), 4326)::geography`;
  return db
    .select({ cellId: sql<number>`lookup.cell_id`, latitude: locations.latitude, longitude: locations.longitude })
    .from(nrCells)
    .innerJoin(lookup, and(eq(nrCells.arfcn, sql`lookup.arfcn`), eq(nrCells.pci, sql`lookup.pci`)))
    .innerJoin(cells, eq(cells.id, nrCells.cell_id))
    .innerJoin(
      stations,
      and(eq(stations.id, cells.station_id), eq(stations.operator_id, sql`lookup.operator_id`), ne(stations.id, sql`lookup.station_id`)),
    )
    .innerJoin(locations, eq(locations.id, stations.location_id))
    .where(sql`ST_DWithin(${locations.point}::geography, ${place}, ${2 * REACH_METERS}, false)`);
}

async function loadCodesByOperator(operatorIds: readonly number[]): Promise<Map<number, string[]>> {
  return new Map(await Promise.all(operatorIds.map(async (operatorId) => [operatorId, await findOperatorCodes([operatorId])] as const)));
}

function rangesAround({ latitude, longitude }: Point, [first, last]: QuadkeyRange): QuadkeyRange[] {
  const edges = COMPASS_BEARINGS.map((bearing) => {
    const [edgeLatitude, edgeLongitude] = destinationPoint(latitude, longitude, bearing, REACH_METERS);
    return [edgeLongitude, edgeLatitude] as const;
  });
  return rangesCovering([[edges]], NSA_SQUARE_ZOOM)
    .map(([firstNear, lastNear]): QuadkeyRange => [Math.max(first, firstNear), Math.min(last, lastNear)])
    .filter(([firstShared, lastShared]) => firstShared <= lastShared);
}

async function loadSquareRows(
  reaches: readonly { cell: NsaCell; range: QuadkeyRange }[],
  codesByOperator: ReadonlyMap<number, readonly string[]>,
): Promise<NsaSquareRow[]> {
  const lookups = reaches.flatMap(({ cell, range: [firstBin, lastBin] }) =>
    (codesByOperator.get(cell.operatorId) ?? []).map((plmn) => ({
      cell_id: cell.id,
      plmn,
      channel: cell.arfcn,
      pci: cell.pci,
      first_bin: firstBin,
      last_bin: lastBin,
    })),
  );
  if (lookups.length === 0) return [];

  const lookup = sql`jsonb_to_recordset(${sql.param(lookups)}::jsonb) AS lookup (
    cell_id integer, plmn varchar(6), channel integer, pci smallint, first_bin bigint, last_bin bigint
  )`;
  const trailSquare = db
    .select({ bin: trailSquares.bin })
    .from(trailSquares)
    .where(and(eq(trailSquares.plmn, neighbourBins.plmn), eq(trailSquares.zoom, NSA_SQUARE_ZOOM), eq(trailSquares.bin, neighbourBins.bin)));
  return db
    .select({
      cellId: sql<number>`lookup.cell_id`,
      bin: neighbourBins.bin,
      sampleCount: neighbourBins.sampleCount,
      weightMilli: neighbourBins.weightMilli,
      levelWsum: neighbourBins.levelWsum,
      contributorBits: neighbourBins.contributorBits,
      firstSeenOn: neighbourBins.firstSeenOn,
      lastSeenOn: neighbourBins.lastSeenOn,
      isOnTrail: exists(trailSquare).mapWith(Boolean),
    })
    .from(neighbourBins)
    .innerJoin(
      lookup,
      and(
        eq(neighbourBins.plmn, sql`lookup.plmn`),
        eq(neighbourBins.rat, "NR"),
        eq(neighbourBins.channel, sql`lookup.channel`),
        eq(neighbourBins.pci, sql`lookup.pci`),
        between(neighbourBins.bin, sql`lookup.first_bin`, sql`lookup.last_bin`),
      ),
    );
}

export async function loadNsaSquares(
  requested: SQL,
  shownCells: SQL | undefined,
  within = EVERY_SQUARE,
): Promise<{ nsaCells: NsaCell[]; squares: NsaSquare[] }> {
  const nsaCells = await loadNsaCells(requested, shownCells);
  const reaches = nsaCells.flatMap((cell) => rangesAround(cell, within).map((range) => ({ cell, range })));
  if (reaches.length === 0) return { nsaCells, squares: [] };

  const [rivals, codesByOperator] = await Promise.all([loadRivals(nsaCells), loadCodesByOperator(unique(nsaCells.map((cell) => cell.operatorId)))]);
  return { nsaCells, squares: countedSquares(await loadSquareRows(reaches, codesByOperator), nsaCells, rivals) };
}
