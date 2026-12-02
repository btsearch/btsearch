import { describe, expect, it } from "vitest";

import getMyCoverageTileJson from "../../../../../../../src/routes/v2/(get)/observed/coverage/mine/tilejson.js";
import { injectMutation } from "../../../../../../helpers/mutationAssertions.js";
import { signInAs } from "../../../../../../helpers/officialFixtures.js";

describe("GET /observed/coverage/mine/tilejson", () => {
  it("points at your own coverage tiles, privately", async () => {
    const response = await injectMutation(
      getMyCoverageTileJson,
      { method: "GET", url: "/observed/coverage/mine/tilejson?observedCellIds=50411" },
      signInAs("admin"),
    );

    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers["cache-control"]).toBe("private, max-age=3600");
    expect(response.json()).toMatchObject({ tiles: ["http://localhost:3030/api/v2/observed/coverage/mine/{z}/{x}/{y}?observedCellIds=50411"] });
  });
});
