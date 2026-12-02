import { carrierSets, cellCopies, observedCells } from "@openbts/drizzle";
import type { CarrierSetMember } from "@openbts/drizzle";
import type { ObservedCarrier, ObservedCarrierSet, ObservedCarrierSetListQuery } from "@openbts/shared/contract";
import { type SQL, and, asc, count, desc, eq, inArray, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import db from "../../../database/psql.js";
import { unique } from "../../../lib/collections.js";
import type { BandRow } from "../../bands/serialize.js";
import { DATABASE_RATS } from "../../stations/serialize.js";
import { bandOfChannel, loadBandPlans } from "../bandPlans.js";
import { namedByTwoPeople } from "../cells/confirmation.js";
import { type ObservedCellBand, loadObservedCellBasics, observedCellListConditions, toObservedCellBand } from "../cells/read.js";
import { loadNetworks } from "../networks.js";

type NamedMember = CarrierSetMember & { plmn: string; cellKey: number };
type MemberCell = { id: number; plmn: string };

const namedCell = alias(observedCells, "named_cell");

export function mergedCarrierSets(query: ObservedCarrierSetListQuery, visible: SQL | undefined) {
  const selectPrimaryCells = () =>
    db
      .select({ id: observedCells.id })
      .from(observedCells)
      .where(and(visible, ...observedCellListConditions(query, { operatorCodes: null, bands: null })));
  const copiesOfPrimaryCells = db
    .select({ id: cellCopies.observedCellId })
    .from(cellCopies)
    .where(inArray(cellCopies.primaryCellId, selectPrimaryCells()));
  const primaryCellId = sql<number>`coalesce(${cellCopies.primaryCellId}, ${carrierSets.anchorCellId})`;
  const contributorBits = sql`bit_or(${carrierSets.contributorBits})`;
  return db
    .select({
      primaryCellId: primaryCellId.as("primary_cell_id"),
      membersKey: carrierSets.membersKey,
      memberVariants: sql<CarrierSetMember[][]>`jsonb_agg(${carrierSets.members})`.as("member_variants"),
      sampleCount: sql<number>`sum(${carrierSets.sampleCount})::int`.as("sample_count"),
      personCount: sql<number>`bit_count(${contributorBits}::bit(64))::int`.as("person_count"),
      firstSeenOn: sql<string>`min(${carrierSets.firstSeenOn})`.mapWith(carrierSets.firstSeenOn).as("first_seen_on"),
      lastSeenOn: sql<string>`max(${carrierSets.lastSeenOn})`.mapWith(carrierSets.lastSeenOn).as("last_seen_on"),
    })
    .from(carrierSets)
    .leftJoin(cellCopies, eq(cellCopies.observedCellId, carrierSets.anchorCellId))
    .where(inArray(carrierSets.anchorCellId, selectPrimaryCells().unionAll(copiesOfPrimaryCells)))
    .groupBy(primaryCellId, carrierSets.membersKey)
    .having(and(namedByTwoPeople(contributorBits), sql`bool_or(NOT ${carrierSets.held})`))
    .as("merged_carrier_sets");
}

type MergedCarrierSets = ReturnType<typeof mergedCarrierSets>;

export function selectCarrierSetPage(sets: MergedCarrierSets, limit: number, offset: number) {
  return db
    .select({
      primaryCellId: sets.primaryCellId,
      memberVariants: sets.memberVariants,
      sampleCount: sets.sampleCount,
      personCount: sets.personCount,
      firstSeenOn: sets.firstSeenOn,
      lastSeenOn: sets.lastSeenOn,
      plmn: observedCells.plmn,
    })
    .from(sets)
    .innerJoin(observedCells, eq(observedCells.id, sets.primaryCellId))
    .orderBy(desc(sets.personCount), desc(sets.sampleCount), asc(sets.primaryCellId), asc(sets.membersKey))
    .limit(limit)
    .offset(offset);
}

export async function countCarrierSets(sets: MergedCarrierSets): Promise<number> {
  const [found] = await db.select({ total: count() }).from(sets);
  return found?.total ?? 0;
}

type CarrierSetRow = Awaited<ReturnType<typeof selectCarrierSetPage>>[number];

function isNamed(member: CarrierSetMember): member is NamedMember {
  return member.plmn !== null && member.cellKey !== null;
}

function withSmallerIdentity(kept: CarrierSetMember, other: CarrierSetMember | undefined): CarrierSetMember {
  if (other === undefined || !isNamed(other)) return kept;
  if (!isNamed(kept)) return other;
  if (kept.plmn !== other.plmn) return kept.plmn < other.plmn ? kept : other;
  return kept.cellKey <= other.cellKey ? kept : other;
}

function membersOf({ memberVariants: [first = [], ...others] }: CarrierSetRow): CarrierSetMember[] {
  return first.map((member, index) => others.reduce((kept, variant) => withSmallerIdentity(kept, variant[index]), member));
}

function identityKey({ plmn, rat, cellKey }: { plmn: string; rat: string; cellKey: number }): string {
  return `${plmn}:${rat}:${cellKey}`;
}

function identityOf(member: NamedMember) {
  return { plmn: member.plmn, rat: DATABASE_RATS[member.rat], cellKey: member.cellKey };
}

async function findMemberCells(members: readonly NamedMember[], visible: SQL | undefined): Promise<Map<string, MemberCell>> {
  const identities = [...new Map(members.map((member) => [identityKey(identityOf(member)), identityOf(member)])).values()];
  if (identities.length === 0) return new Map();

  const named = identities.map(({ plmn, rat, cellKey }) => and(eq(namedCell.plmn, plmn), eq(namedCell.rat, rat), eq(namedCell.cellKey, cellKey)));
  const found = await db
    .select({ id: observedCells.id, primaryPlmn: observedCells.plmn, plmn: namedCell.plmn, rat: namedCell.rat, cellKey: namedCell.cellKey })
    .from(namedCell)
    .leftJoin(cellCopies, eq(cellCopies.observedCellId, namedCell.id))
    .innerJoin(observedCells, eq(observedCells.id, sql`coalesce(${cellCopies.primaryCellId}, ${namedCell.id})`))
    .where(and(or(...named), visible));
  return new Map(found.map((cell) => [identityKey(cell), { id: cell.id, plmn: cell.primaryPlmn }]));
}

function toCarrier(member: CarrierSetMember, record: ObservedCellBand | undefined, plan: readonly BandRow[]): ObservedCarrier {
  const carrier = {
    role: member.role,
    bandId: record?.bandId ?? bandOfChannel(DATABASE_RATS[member.rat], member.channel, plan),
    pci: member.pci,
    observedCellId: record?.id ?? null,
    observedSiteId: record?.observedSiteId ?? null,
    bandwidthKhz: record?.bandwidthKhz ?? null,
  };
  return member.rat === "lte" ? { ...carrier, rat: "lte", earfcn: member.channel } : { ...carrier, rat: "nr", arfcn: member.channel };
}

export async function toObservedCarrierSets(rows: readonly CarrierSetRow[], visible: SQL | undefined): Promise<ObservedCarrierSet[]> {
  const sets = rows.map((row) => ({ row, members: membersOf(row) }));
  const [memberCells, plans] = await Promise.all([
    findMemberCells(
      sets.flatMap(({ members }) => members.filter(isNamed)),
      visible,
    ),
    loadBandPlans(),
  ]);
  const cellOf = (member: CarrierSetMember) => (isNamed(member) ? memberCells.get(identityKey(identityOf(member))) : undefined);
  const [networks, cells] = await Promise.all([
    loadNetworks(unique([...rows.map((row) => row.plmn), ...[...memberCells.values()].map((cell) => cell.plmn)])),
    loadObservedCellBasics(unique([...memberCells.values()].map((cell) => cell.id))),
  ]);
  const bandsById = new Map(
    cells.flatMap((cell) => {
      const band = toObservedCellBand(cell, networks.get(cell.cell.plmn), plans);
      return band ? [[band.id, band] as const] : [];
    }),
  );

  return sets.map(({ row, members }) => {
    const network = networks.get(row.plmn);
    const plan = network ? (plans.get(network.countryCode) ?? []) : [];
    return {
      primaryObservedCellId: row.primaryCellId,
      carriers: members.map((member) => {
        const cell = cellOf(member);
        return toCarrier(member, cell === undefined ? undefined : bandsById.get(cell.id), plan);
      }),
      sampleCount: row.sampleCount,
      personCount: row.personCount,
      firstSeenOn: row.firstSeenOn,
      lastSeenOn: row.lastSeenOn,
    };
  });
}
