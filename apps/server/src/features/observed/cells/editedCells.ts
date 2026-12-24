import {
  cellMatches,
  cells,
  gsmCells,
  lteCells,
  matchQueue,
  nrCells,
  observedCells,
  operators,
  siteLinks,
  stations,
  umtsCells,
} from "@openbts/drizzle";
import { CID_RANGE } from "@openbts/shared/contract";
import { and, asc, eq, gte, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import db from "../../../database/psql.js";
import { selectReportedCodes } from "../networks.js";

const EDIT_MARGIN_MS = 60 * 1000;

const owners = alias(operators, "owners");
const storedCellKey = sql`COALESCE(${lteCells.ecid}, ${nrCells.nci}, ${umtsCells.cid_long}, ${gsmCells.lac}::bigint * ${CID_RANGE} + ${gsmCells.cid})`;

let editedSince = new Date();

export async function queueObservedCellsOfEditedCells(): Promise<void> {
  const startedAt = Date.now();
  const isEdited = gte(cells.updatedAt, editedSince);
  const reported = selectReportedCodes();
  const onSitesOfTheirStations = db
    .select({ observedCellId: observedCells.id })
    .from(cells)
    .innerJoin(siteLinks, and(eq(siteLinks.stationId, cells.station_id), eq(siteLinks.kind, "matched")))
    .innerJoin(observedCells, eq(observedCells.observedSiteId, siteLinks.observedSiteId))
    .where(isEdited);
  const matchedToThem = db
    .select({ observedCellId: cellMatches.observedCellId })
    .from(cells)
    .innerJoin(cellMatches, eq(cellMatches.cellId, cells.id))
    .where(isEdited);
  const withTheirIdentity = db
    .select({ observedCellId: observedCells.id })
    .from(cells)
    .innerJoin(stations, eq(stations.id, cells.station_id))
    .innerJoin(owners, eq(owners.id, stations.operator_id))
    .innerJoin(operators, eq(operators.countryCode, owners.countryCode))
    .innerJoin(reported, eq(reported.operatorId, operators.id))
    .leftJoin(gsmCells, eq(gsmCells.cell_id, cells.id))
    .leftJoin(umtsCells, eq(umtsCells.cell_id, cells.id))
    .leftJoin(lteCells, eq(lteCells.cell_id, cells.id))
    .leftJoin(nrCells, eq(nrCells.cell_id, cells.id))
    .innerJoin(
      observedCells,
      and(eq(observedCells.plmn, reported.reportedCode), eq(observedCells.rat, cells.rat), eq(observedCells.cellKey, storedCellKey)),
    )
    .where(isEdited);

  await db
    .insert(matchQueue)
    .select(onSitesOfTheirStations.union(matchedToThem).union(withTheirIdentity).orderBy(asc(observedCells.id)))
    .onConflictDoNothing();
  editedSince = new Date(startedAt - EDIT_MARGIN_MS);
}
