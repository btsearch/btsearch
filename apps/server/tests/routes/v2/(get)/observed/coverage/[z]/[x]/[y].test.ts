import { describe, expect, it } from "vitest";

import { quadkeyOf } from "../../../../../../../../src/features/observed/tiles/squares.js";
import { getRuntimeSettings, mergeRuntimeSettings } from "../../../../../../../../src/lib/runtimeSettings.js";
import getCoverageTile from "../../../../../../../../src/routes/v2/(get)/observed/coverage/[z]/[x]/[y].js";
import { dbMock, queryOf } from "../../../../../../../helpers/boundaries.js";
import { expectError, injectMutation } from "../../../../../../../helpers/mutationAssertions.js";
import { signInAs } from "../../../../../../../helpers/officialFixtures.js";

function requestTile(path: string, options: Parameters<typeof injectMutation>[2] = { runAuth: true }) {
  return injectMutation(getCoverageTile, { method: "GET", url: `/observed/coverage/${path}` }, options);
}

describe("GET /observed/coverage/:z/:x/:y", () => {
  it("answers an empty tile below zoom 12, cached for an hour for everyone", async () => {
    const response = await requestTile("11/1143/674?observedCellIds=50411");

    expect(response.statusCode, response.body).toBe(200);
    expect(response.rawPayload).toHaveLength(0);
    expect(response.headers["cache-control"]).toBe("public, max-age=3600, stale-while-revalidate=86400");
    expect(response.headers.etag).toMatch(/^W\/"/);
  });

  it("gives each square of the NSA cells to the cell with the most samples there, with its mean level", async () => {
    const [first, second] = [0, 1].map((column) => quadkeyOf({ zoom: 18, x: 2287 * 64 + column, y: 1348 * 64 }));
    const nsaCell = { stationId: 47120, operatorId: 4, bandId: 78, bandValue: 3500, arfcn: 643_334, latitude: 52.26, longitude: 21.01 };
    const square = { contributorBits: 1n, firstSeenOn: "2026-12-02", lastSeenOn: "2026-12-10", isOnTrail: true };
    dbMock.enqueueFor("select", "cells", [
      { ...nsaCell, id: 11, pci: 502 },
      { ...nsaCell, id: 12, pci: 503 },
    ]);
    dbMock.enqueueFor("select", "nr_cells", []);
    dbMock.enqueueFor("select", "plmns", [{ code: "26006" }]);
    dbMock.enqueueFor("select", "neighbour_bins", [
      { ...square, cellId: 11, bin: first, sampleCount: 3, weightMilli: 2000n, levelWsum: 2000n * -8000n },
      { ...square, cellId: 12, bin: first, sampleCount: 140, weightMilli: 9000n, levelWsum: 9000n * -9550n, lastSeenOn: "2026-12-11" },
      { ...square, cellId: 12, bin: second, sampleCount: 4, weightMilli: 0n, levelWsum: 0n },
      { ...square, cellId: 11, bin: second, sampleCount: 4, weightMilli: 1000n, levelWsum: 1000n * -7000n },
    ]);
    dbMock.enqueueFor("execute", undefined, [{ tile: Buffer.from("tile") }]);

    const response = await requestTile("12/2287/1348?nsaCellIds=11,12");

    expect(response.statusCode, response.body).toBe(200);
    expect(response.body).toBe("tile");
    expect(queryOf(dbMock.calls.at(-1)?.clauses.statement?.[0]).params).toContainEqual([
      { cell_id: 12, bin: first, level_db: -95.5, samples: 100, cell_count: 2, last_seen_on: "2026-12-11" },
      { cell_id: 11, bin: second, level_db: -70, samples: 4, cell_count: 2, last_seen_on: "2026-12-10" },
    ]);
  });

  it("answers an empty tile without reading squares when the tile is out of the NSA cells' reach", async () => {
    dbMock.enqueueFor("select", "cells", [
      { id: 11, stationId: 47120, operatorId: 4, bandId: 78, bandValue: 3500, arfcn: 643_334, pci: 502, latitude: 50.06, longitude: 19.94 },
    ]);

    const response = await requestTile("12/2287/1348?nsaCellIds=11");

    expect(response.statusCode, response.body).toBe(200);
    expect(response.rawPayload).toHaveLength(0);
    expect(dbMock.calls).toHaveLength(1);
  });

  it.each(["", "?observedCellIds=50411&nsaCellIds=11"])("refuses %j, which does not name one kind of cell", async (query) => {
    expectError(await requestTile(`14/9148/5393${query}`), 400, "VALIDATION_ERROR");
  });

  it("refuses everyone while observations are off, administrators too", async () => {
    Object.assign(getRuntimeSettings(), mergeRuntimeSettings(getRuntimeSettings(), { observationsEnabled: false }));

    expectError(await requestTile("14/9148/5393?observedCellIds=50411"), 403, "FEATURE_DISABLED");
    expectError(await requestTile("14/9148/5393?observedCellIds=50411", signInAs("admin")), 403, "FEATURE_DISABLED");
  });
});
