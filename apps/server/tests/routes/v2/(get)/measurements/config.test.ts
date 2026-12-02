import { describe, expect, it, vi } from "vitest";

import route from "../../../../../src/routes/v2/(get)/measurements/config.js";
import { dbMock, userSession } from "../../../../helpers/boundaries.js";
import { crowdSettingsRow, setMeasurementUploads } from "../../../../helpers/measurementFixtures.js";
import { createRouteHarness } from "../../../../helpers/routeHarness.js";

describe("GET /measurements/config", () => {
  it("tells the app the minimum version, the terms version and whether uploads are on", async () => {
    setMeasurementUploads(true);
    dbMock.enqueueFor("select", "crowd_settings", [{ ...crowdSettingsRow, minAppVersionCode: 140, termsVersion: 3 }]);
    const app = await createRouteHarness(route, { session: userSession() });
    const response = await app.inject({ method: "GET", url: "/measurements/config" });
    expect(response.statusCode).toBe(200);
    expect(response.json().data).toMatchObject({ uploadsEnabled: true, minAppVersionCode: 140, termsVersion: 3 });
  });

  it("lists the app clients that may ask for the upload scope", async () => {
    vi.stubEnv("APP_OAUTH_CLIENT_IDS", "btsearch-app, my-server-app");
    dbMock.enqueueFor("select", "crowd_settings", [crowdSettingsRow]);
    const app = await createRouteHarness(route);
    const response = await app.inject({ method: "GET", url: "/measurements/config" });
    expect(response.statusCode).toBe(200);
    expect(response.json().data.appClientIds).toEqual(["btsearch-app", "my-server-app"]);
  });
});
