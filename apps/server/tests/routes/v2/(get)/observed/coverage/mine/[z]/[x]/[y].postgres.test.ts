import { cellContributors, siteConfirmations } from "@openbts/drizzle";
import { expect, it, vi } from "vitest";

import { quadkeyOf } from "../../../../../../../../../src/features/observed/tiles/squares.js";
import getMyCoverageTile from "../../../../../../../../../src/routes/v2/(get)/observed/coverage/mine/[z]/[x]/[y].js";
import type { DbTx } from "../../../../../../../../../src/types/global.js";
import { userSession } from "../../../../../../../../helpers/boundaries.js";
import { describeOnCrowdDatabase, rolledBack } from "../../../../../../../../helpers/crowdDatabase.js";
import {
  addCountry,
  addObservedCell,
  addObservedSite,
  addOperator,
  addRegion,
  addUser,
  estimateSite,
} from "../../../../../../../../helpers/crowdWorld.js";
import { insertDevice } from "../../../../../../../../helpers/measurementFixtures.js";
import { injectMutation } from "../../../../../../../../helpers/mutationAssertions.js";
import { addCellBin } from "../../../../../../../../helpers/trailWorld.js";
import { decodeTile } from "../../../../../../../../helpers/vectorTiles.js";

vi.mock("../../../../../../../../../src/database/psql.js", async () =>
  (await import("../../../../../../../../helpers/crowdDatabase.js")).databaseOfOpenTransaction(),
);

const COUNTRY = "QV";
const PLMN = "99971";
const TILE = { z: 14, x: 9148, y: 5393 };

async function addMeasuredCell(tx: DbTx, enbid: number, userId: string): Promise<{ site: number; cell: number }> {
  const site = await addObservedSite(tx, PLMN, enbid);
  await estimateSite(tx, site, [21.01, 52.23]);
  const cell = await addObservedCell(tx, { plmn: PLMN, cellKey: enbid * 256 + 1, observedSiteId: site });
  await addCellBin(tx, { observedCellId: cell, bin: quadkeyOf({ zoom: 20, x: TILE.x * 64 + 1, y: TILE.y * 64 + 1 }), samples: 6, levelDbm: -80 });
  const { deviceId } = await insertDevice(tx, { userId });
  await tx
    .insert(cellContributors)
    .values({ observedCellId: cell, deviceId, sampleCount: 5, tripCount: 1, firstSeenOn: "2099-01-10", lastSeenOn: "2099-01-10" });
  return { site, cell };
}

describeOnCrowdDatabase("GET /observed/coverage/mine/:z/:x/:y", () => {
  it("gives you the squares of a site you measured that is not public, and never those of someone else's", () =>
    rolledBack(async (tx) => {
      await addCountry(tx, COUNTRY);
      await addOperator(tx, COUNTRY, Number(PLMN));
      const [ania, bartek] = [await addUser(tx), await addUser(tx)];
      const { cell: aniaCell } = await addMeasuredCell(tx, 1_040_410, ania);
      const { cell: bartekCell } = await addMeasuredCell(tx, 1_040_411, bartek);

      const response = await injectMutation(
        getMyCoverageTile,
        { method: "GET", url: `/observed/coverage/mine/${TILE.z}/${TILE.x}/${TILE.y}?observedCellIds=${aniaCell},${bartekCell}` },
        { session: userSession(ania, "user") },
      );

      expect(response.statusCode, response.body).toBe(200);
      expect((decodeTile(response.rawPayload, TILE).coverage?.features ?? []).map((feature) => feature.id)).toEqual([aniaCell]);
    }));

  it("gives you the squares of a public site someone else measured too", () =>
    rolledBack(async (tx) => {
      await addCountry(tx, COUNTRY);
      await addRegion(tx, COUNTRY, [20.9, 52.1, 21.2, 52.4]);
      await addOperator(tx, COUNTRY, Number(PLMN));
      const [ania, bartek] = [await addUser(tx), await addUser(tx)];
      const { site, cell: publicCell } = await addMeasuredCell(tx, 1_040_412, bartek);
      await tx.insert(siteConfirmations).values({ observedSiteId: site, basis: "twoPeople" });

      const response = await injectMutation(
        getMyCoverageTile,
        { method: "GET", url: `/observed/coverage/mine/${TILE.z}/${TILE.x}/${TILE.y}?observedCellIds=${publicCell}` },
        { session: userSession(ania, "user") },
      );

      expect(response.statusCode, response.body).toBe(200);
      expect((decodeTile(response.rawPayload, TILE).coverage?.features ?? []).map((feature) => feature.id)).toEqual([publicCell]);
    }));
});
