import { carrierSets, cellCopies } from "@openbts/drizzle";
import type { CarrierSetMember } from "@openbts/drizzle";
import { expect, it, vi } from "vitest";

import getObservedCarrierSets from "../../../../../../src/routes/v2/(get)/observed/carrier-sets/index.js";
import type { DbTx } from "../../../../../../src/types/global.js";
import { userSession } from "../../../../../helpers/boundaries.js";
import { describeOnCrowdDatabase, rolledBack } from "../../../../../helpers/crowdDatabase.js";
import {
  type Place,
  addCountry,
  addLteBand,
  addLteCell,
  addObservedCell,
  addObservedSite,
  addOperator,
  addRegion,
  addStation,
  addUser,
  matchObservedCell,
} from "../../../../../helpers/crowdWorld.js";
import { injectMutation } from "../../../../../helpers/mutationAssertions.js";
import { LTE_800, addPlannedBand } from "../../../../../helpers/trailWorld.js";

vi.mock("../../../../../../src/database/psql.js", async () => (await import("../../../../../helpers/crowdDatabase.js")).databaseOfOpenTransaction());

const COUNTRY = "QY";
const PLMN = "99962";
const INSIDE_REGION: Place = [-43.0, 37.0];
const ENBID = 1_040_500;
const B20_CHANNEL = 6300;
const OTHER_B20_CHANNEL = 6200;
const ANIA = 1n;
const BARTEK = 2n;
const SEEN: [string, string] = ["2099-01-10", "2099-01-12"];

type Session = ReturnType<typeof userSession>;
type CarrierSet = {
  anchorCellId: number;
  members: CarrierSetMember[];
  held?: boolean;
  sampleCount: number;
  contributorBits: bigint;
  seen?: [string, string];
};

async function addWorld(tx: DbTx) {
  await addCountry(tx, COUNTRY);
  const operatorId = await addOperator(tx, COUNTRY, Number(PLMN));
  const regionId = await addRegion(tx, COUNTRY, [-43.1, 36.9, -42.9, 37.1]);
  const b20 = await addPlannedBand(tx, COUNTRY, LTE_800);
  const station = await addStation(tx, { operatorId, regionId, at: INSIDE_REGION });
  const site = await addObservedSite(tx, PLMN, ENBID);
  const otherSite = await addObservedSite(tx, PLMN, ENBID + 1);
  const primary = await addObservedCell(tx, { plmn: PLMN, cellKey: ENBID * 256 + 1, observedSiteId: site });
  const copyKey = ENBID * 256 + 9;
  const copy = await addObservedCell(tx, { plmn: PLMN, cellKey: copyKey, observedSiteId: site });
  const hiddenKey = (ENBID + 1) * 256 + 1;
  const hidden = await addObservedCell(tx, { plmn: PLMN, cellKey: hiddenKey, observedSiteId: otherSite });
  const matchedBand = await addLteBand(tx);
  await matchObservedCell(tx, primary, await addLteCell(tx, { stationId: station, bandId: matchedBand, enbid: ENBID, clid: 1 }));
  await tx.insert(cellCopies).values({ observedCellId: copy, primaryCellId: primary, basis: "broadcastList" });
  return { b20, matchedBand, station, site, otherSite, primary, copy, copyKey, hidden, hiddenKey };
}

function carrier(pci: number, identity: { channel?: number; cellKey?: number } = {}): CarrierSetMember {
  const { channel = B20_CHANNEL, cellKey } = identity;
  return { role: "aggregated", rat: "lte", channel, pci, plmn: cellKey === undefined ? null : PLMN, cellKey: cellKey ?? null };
}

function unknownCarrier(bandId: number, pci: number, earfcn = B20_CHANNEL) {
  return { role: "aggregated", rat: "lte", bandId, earfcn, pci, observedCellId: null, observedSiteId: null, bandwidthKhz: null };
}

async function addCarrierSet(
  tx: DbTx,
  { anchorCellId, members, held = false, sampleCount, contributorBits, seen = SEEN }: CarrierSet,
): Promise<void> {
  const membersKey = members.map((member) => `${member.role}:${member.rat}:${member.channel}:${member.pci}`).join(",");
  await tx
    .insert(carrierSets)
    .values({ anchorCellId, membersKey, members, held, sampleCount, contributorBits, firstSeenOn: seen[0], lastSeenOn: seen[1] });
}

async function listed(query: string, options: { session?: Session } = {}) {
  const response = await injectMutation(getObservedCarrierSets, { method: "GET", url: `/observed/carrier-sets?${query}` }, options);
  expect(response.statusCode, response.body).toBe(200);
  return response.json().data;
}

async function asAdmin(tx: DbTx): Promise<{ session: Session }> {
  return { session: userSession(await addUser(tx, "admin"), "admin") };
}

describeOnCrowdDatabase("GET /observed/carrier-sets", () => {
  it("lists a set as one item across its held rows, one that a single person measured too, and leaves out a set only held rows have", () =>
    rolledBack(async (tx) => {
      const world = await addWorld(tx);
      await addCarrierSet(tx, {
        anchorCellId: world.primary,
        members: [carrier(101)],
        sampleCount: 30,
        contributorBits: ANIA,
        seen: ["2099-01-10", "2099-01-11"],
      });
      await addCarrierSet(tx, {
        anchorCellId: world.primary,
        members: [carrier(101)],
        held: true,
        sampleCount: 10,
        contributorBits: BARTEK,
        seen: ["2099-01-09", "2099-01-12"],
      });
      await addCarrierSet(tx, { anchorCellId: world.primary, members: [carrier(102)], sampleCount: 90, contributorBits: ANIA });
      await addCarrierSet(tx, { anchorCellId: world.primary, members: [carrier(110)], held: true, sampleCount: 70, contributorBits: ANIA | BARTEK });

      expect(await listed(`observedSiteIds=${world.site}`, await asAdmin(tx))).toEqual([
        {
          primaryObservedCellId: world.primary,
          carriers: [unknownCarrier(world.b20, 101)],
          sampleCount: 40,
          personCount: 2,
          firstSeenOn: "2099-01-09",
          lastSeenOn: "2099-01-12",
        },
        {
          primaryObservedCellId: world.primary,
          carriers: [unknownCarrier(world.b20, 102)],
          sampleCount: 90,
          personCount: 1,
          firstSeenOn: SEEN[0],
          lastSeenOn: SEEN[1],
        },
      ]);
    }));

  it("finds a carrier's cell by the identity phones named, with its ids only when you may see that cell", () =>
    rolledBack(async (tx) => {
      const world = await addWorld(tx);
      const members = [carrier(104, { channel: OTHER_B20_CHANNEL, cellKey: 999 }), carrier(103, { cellKey: world.hiddenKey })];
      await addCarrierSet(tx, { anchorCellId: world.primary, members, sampleCount: 20, contributorBits: ANIA | BARTEK });

      const [seenByGuest] = await listed(`observedSiteIds=${world.site}`);
      const [seenByAdmin] = await listed(`observedSiteIds=${world.site}`, await asAdmin(tx));

      expect(seenByGuest.carriers).toEqual([unknownCarrier(world.b20, 104, OTHER_B20_CHANNEL), unknownCarrier(world.b20, 103)]);
      expect(seenByAdmin.carriers).toEqual([
        unknownCarrier(world.b20, 104, OTHER_B20_CHANNEL),
        { ...unknownCarrier(world.b20, 103), observedCellId: world.hidden, observedSiteId: world.otherSite },
      ]);
    }));

  it("lists the sets of a primary cell a guest may not see to an administrator only", () =>
    rolledBack(async (tx) => {
      const world = await addWorld(tx);
      await addCarrierSet(tx, { anchorCellId: world.hidden, members: [carrier(105)], sampleCount: 20, contributorBits: ANIA | BARTEK });

      expect(await listed(`observedSiteIds=${world.otherSite}`)).toEqual([]);
      expect(
        (await listed(`observedSiteIds=${world.otherSite}`, await asAdmin(tx))).map(
          (set: { primaryObservedCellId: number }) => set.primaryObservedCellId,
        ),
      ).toEqual([world.hidden]);
    }));

  it("finds the sets of a station's matched cells, and lists a copy's sets under the cell it copies", () =>
    rolledBack(async (tx) => {
      const world = await addWorld(tx);
      await addCarrierSet(tx, { anchorCellId: world.primary, members: [carrier(106)], sampleCount: 25, contributorBits: ANIA });
      await addCarrierSet(tx, { anchorCellId: world.copy, members: [carrier(106)], sampleCount: 5, contributorBits: BARTEK });

      expect(await listed(`matchedStationIds=${world.station}`)).toEqual([
        {
          primaryObservedCellId: world.primary,
          carriers: [unknownCarrier(world.b20, 106)],
          sampleCount: 30,
          personCount: 2,
          firstSeenOn: SEEN[0],
          lastSeenOn: SEEN[1],
        },
      ]);
    }));

  it("gives a carrier that names a copy the cell it copies, when you may see that cell", () =>
    rolledBack(async (tx) => {
      const world = await addWorld(tx);
      await addCarrierSet(tx, {
        anchorCellId: world.primary,
        members: [carrier(109, { cellKey: world.copyKey })],
        sampleCount: 20,
        contributorBits: ANIA | BARTEK,
      });

      const [set] = await listed(`observedSiteIds=${world.site}`);

      expect(set.carriers).toEqual([{ ...unknownCarrier(world.matchedBand, 109), observedCellId: world.primary, observedSiteId: world.site }]);
    }));

  it("lists a copy's sets only under its primary cell's site, and only to callers who may see that cell", () =>
    rolledBack(async (tx) => {
      const world = await addWorld(tx);
      const copyOfPrimary = await addObservedCell(tx, { plmn: PLMN, cellKey: (ENBID + 1) * 256 + 7, observedSiteId: world.otherSite });
      const copyOfHidden = await addObservedCell(tx, { plmn: PLMN, cellKey: ENBID * 256 + 8, observedSiteId: world.site });
      await tx.insert(cellCopies).values([
        { observedCellId: copyOfPrimary, primaryCellId: world.primary, basis: "broadcastList" },
        { observedCellId: copyOfHidden, primaryCellId: world.hidden, basis: "broadcastList" },
      ]);
      await addCarrierSet(tx, { anchorCellId: copyOfPrimary, members: [carrier(107)], sampleCount: 20, contributorBits: ANIA | BARTEK });
      await addCarrierSet(tx, { anchorCellId: copyOfHidden, members: [carrier(108)], sampleCount: 20, contributorBits: ANIA | BARTEK });
      const admin = await asAdmin(tx);
      const primaryIds = async (query: string, options?: { session: Session }) =>
        (await listed(query, options)).map((set: { primaryObservedCellId: number }) => set.primaryObservedCellId);

      expect(await primaryIds(`observedSiteIds=${world.site}`)).toEqual([world.primary]);
      expect(await primaryIds(`observedSiteIds=${world.otherSite}`)).toEqual([]);
      expect(await primaryIds(`observedSiteIds=${world.site}`, admin)).toEqual([world.primary]);
      expect(await primaryIds(`observedSiteIds=${world.otherSite}`, admin)).toEqual([world.hidden]);
    }));
  it("checks a carrier's visibility on the cell its copy copies, so a visible copy of a hidden cell comes without ids", () =>
    rolledBack(async (tx) => {
      const world = await addWorld(tx);
      const visibleCopyKey = ENBID * 256 + 10;
      const visibleCopy = await addObservedCell(tx, { plmn: PLMN, cellKey: visibleCopyKey, observedSiteId: world.site });
      await matchObservedCell(tx, visibleCopy, await addLteCell(tx, { stationId: world.station, bandId: world.matchedBand, enbid: ENBID, clid: 10 }));
      await tx.insert(cellCopies).values({ observedCellId: visibleCopy, primaryCellId: world.hidden, basis: "broadcastList" });
      await addCarrierSet(tx, {
        anchorCellId: world.primary,
        members: [carrier(111, { cellKey: visibleCopyKey })],
        sampleCount: 20,
        contributorBits: ANIA | BARTEK,
      });

      const [set] = await listed(`observedSiteIds=${world.site}`);

      expect(set.carriers).toEqual([unknownCarrier(world.b20, 111)]);
    }));
});
