import { cellConfirmations, cellCopies } from "@openbts/drizzle";
import { type SQL, type SQLWrapper, eq, exists, or, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

import db from "../../../database/psql.js";

const CONTRIBUTOR_BITS = 64;

export const CONFIRMING_PEOPLE = 2;
export const CONFIRMING_TRIPS = 2;

export function countPeople(contributorBits: bigint): number {
  let people = 0;
  for (let bits = BigInt.asUintN(CONTRIBUTOR_BITS, contributorBits); bits > 0n; bits &= bits - 1n) people++;
  return people;
}

export function namedByTwoPeople(contributorBits: SQLWrapper): SQL {
  return sql`bit_count(${contributorBits}::bit(64)) >= ${CONFIRMING_PEOPLE}`;
}

export function isConfirmedCell(observedCellId: AnyPgColumn): SQL<boolean> {
  const primaryCell = db.select({ id: cellCopies.primaryCellId }).from(cellCopies).where(eq(cellCopies.observedCellId, observedCellId));
  const confirmation = db
    .select({ id: cellConfirmations.observedCellId })
    .from(cellConfirmations)
    .where(eq(cellConfirmations.observedCellId, sql`coalesce((${primaryCell}), ${observedCellId})`));
  return exists(confirmation).mapWith(Boolean);
}

export function isConfirmedValue(observedCellId: AnyPgColumn, contributorBits: SQLWrapper): SQL | undefined {
  return or(namedByTwoPeople(contributorBits), isConfirmedCell(observedCellId));
}
