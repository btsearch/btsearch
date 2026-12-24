import { cellMatches, cells, countries, locations, observedCells, operators, regions, stations } from "@openbts/drizzle";
import { type SQL, type SQLWrapper, and, eq, exists, inArray, notInArray, or, sql } from "drizzle-orm";
import type { FastifyRequest } from "fastify";

import db from "../../../database/psql.js";
import type { EditorGrant } from "../../access/access.js";
import { hasStaffPermission } from "../../access/staff.js";
import { loadHiddenCountryCodes } from "../../countries/visibility.js";
import { stationCountryCode } from "../../stations/country.js";
import { ownDataUserId, staffAccessOf } from "../access.js";
import { observedSiteIdInArea, observedSiteIsPublic, observedSiteMeasuredBy, selectPublicSiteIds } from "../sites/visibility.js";

const matchedStationId = sql`coalesce(${cellMatches.stationId}, ${cells.station_id})`;
const isPublicCountry = and(eq(countries.isVisible, true), eq(countries.observationsPublic, true));

function stationsWhere(countryCondition: SQL) {
  return db
    .select({ id: stations.id })
    .from(stations)
    .leftJoin(locations, eq(locations.id, stations.location_id))
    .leftJoin(regions, eq(regions.id, locations.region_id))
    .leftJoin(operators, eq(operators.id, stations.operator_id))
    .where(countryCondition);
}

function matchedToPublicStation(): SQL {
  const matched = db
    .select({ id: cellMatches.observedCellId })
    .from(cellMatches)
    .leftJoin(cells, eq(cells.id, cellMatches.cellId))
    .innerJoin(stations, eq(stations.id, matchedStationId))
    .leftJoin(locations, eq(locations.id, stations.location_id))
    .leftJoin(regions, eq(regions.id, locations.region_id))
    .leftJoin(operators, eq(operators.id, stations.operator_id))
    .innerJoin(countries, eq(countries.code, stationCountryCode))
    .where(and(eq(cellMatches.observedCellId, observedCells.id), isPublicCountry));
  return exists(matched);
}

export function isPublicObservedCell({ readsAllSitesOnce = false } = {}): SQL {
  const onPublicSite = readsAllSitesOnce
    ? inArray(observedCells.observedSiteId, selectPublicSiteIds())
    : observedSiteIsPublic(observedCells.observedSiteId);
  return sql`(${matchedToPublicStation()} OR ${onPublicSite})`;
}

export function isCellOfPublicStation(): SQL {
  const publicCountryCodes = db.select({ code: countries.code }).from(countries).where(isPublicCountry);
  return inArray(cells.station_id, stationsWhere(inArray(stationCountryCode, publicCountryCodes)));
}

function isStationShownToStaff(stationId: SQLWrapper, hiddenCountryCodes: readonly string[], grants: readonly EditorGrant[]): SQL | undefined {
  const grantedCountryCodes = grants.map((grant) => grant.countryCode);
  const privateCountryCodes = db
    .select({ code: countries.code })
    .from(countries)
    .where(
      and(eq(countries.observationsPublic, false), grantedCountryCodes.length > 0 ? notInArray(countries.code, grantedCountryCodes) : undefined),
    );
  return and(
    hiddenCountryCodes.length > 0 ? notInArray(stationId, stationsWhere(inArray(stationCountryCode, [...hiddenCountryCodes]))) : undefined,
    notInArray(stationId, stationsWhere(inArray(stationCountryCode, privateCountryCodes))),
  );
}

export function isOwnObservedCell(userId: string): SQL {
  return observedSiteMeasuredBy(userId, observedCells.observedSiteId);
}

export async function findReviewableCellIds(req: FastifyRequest, observedCellIds: readonly number[]): Promise<number[]> {
  if (observedCellIds.length === 0) return [];

  const access = await staffAccessOf(req);
  if (access?.role === "admin") return [...observedCellIds];
  if (access === null || access.grants.length === 0) return [];

  const rows = await db
    .select({ id: observedCells.id })
    .from(observedCells)
    .where(and(inArray(observedCells.id, [...observedCellIds]), observedSiteIdInArea(access.grants, observedCells.observedSiteId)));
  return rows.map((row) => row.id);
}

export async function observedCellsVisibleTo(req: FastifyRequest): Promise<SQL | undefined> {
  if (await hasStaffPermission(req, { observations: ["manage"] })) return undefined;

  const [hiddenCountryCodes, staffAccess] = await Promise.all([loadHiddenCountryCodes(req), staffAccessOf(req)]);
  const userId = ownDataUserId(req);
  const ownSite = userId === null ? undefined : isOwnObservedCell(userId);
  if (staffAccess === null) return or(isPublicObservedCell(), ownSite);

  const matchedToVisibleStation = db
    .select({ id: cellMatches.observedCellId })
    .from(cellMatches)
    .leftJoin(cells, eq(cells.id, cellMatches.cellId))
    .where(and(eq(cellMatches.observedCellId, observedCells.id), isStationShownToStaff(matchedStationId, hiddenCountryCodes, staffAccess.grants)));
  return or(
    exists(matchedToVisibleStation),
    observedSiteIsPublic(observedCells.observedSiteId),
    observedSiteIdInArea(staffAccess.grants, observedCells.observedSiteId),
    ownSite,
  );
}

export async function stationCellsVisibleTo(req: FastifyRequest): Promise<SQL | undefined> {
  if (await hasStaffPermission(req, { observations: ["manage"] })) return undefined;

  const staffAccess = await staffAccessOf(req);
  if (staffAccess === null) return isCellOfPublicStation();
  return isStationShownToStaff(cells.station_id, await loadHiddenCountryCodes(req), staffAccess.grants);
}
