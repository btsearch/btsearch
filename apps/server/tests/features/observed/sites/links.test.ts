import { describe, expect, it } from "vitest";

import { linkSites, suggestStations } from "../../../../src/features/observed/sites/links.js";
import type { DbTx } from "../../../../src/types/global.js";
import { dbMock } from "../../../helpers/boundaries.js";
import { scriptNetwork, writes, written } from "../../../helpers/observedFixtures.js";

const STATION_A = 20;
const STATION_B = 21;
const REGISTERED_STATION = 31;
const TELEKOM = "26201";

describe("matched site links", () => {
  it("keep an LTE site on the station most of its LTE cells match, whatever the GSM cells attached to it match", async () => {
    dbMock.enqueueFor("select", "cell_matches", [
      { siteId: 5, siteRat: "LTE", cellRat: "LTE", matchedStationId: null, cellStationId: STATION_A, cellCount: 2 },
      { siteId: 5, siteRat: "LTE", cellRat: "LTE", matchedStationId: null, cellStationId: STATION_B, cellCount: 1 },
      { siteId: 5, siteRat: "LTE", cellRat: "GSM", matchedStationId: null, cellStationId: STATION_B, cellCount: 3 },
    ]);
    dbMock.enqueueFor("select", "site_links", [{ observedSiteId: 5, stationId: STATION_A, kind: "matched", linkedById: null }]);

    await linkSites(dbMock as unknown as DbTx, [5]);

    expect(writes()).toEqual([]);
    expect(dbMock.pendingResults()).toBe(0);
  });

  it("link a station's own site by the GSM and UMTS cells on it", async () => {
    dbMock.enqueueFor("select", "cell_matches", [
      { siteId: 6, siteRat: null, cellRat: "GSM", matchedStationId: null, cellStationId: STATION_B, cellCount: 2 },
      { siteId: 6, siteRat: null, cellRat: "UMTS", matchedStationId: null, cellStationId: STATION_B, cellCount: 1 },
    ]);
    dbMock.enqueueFor("select", "site_links", []);
    dbMock.enqueueFor("insert", "site_links", []);

    await linkSites(dbMock as unknown as DbTx, [6]);

    expect(writes()).toEqual([["insert", "site_links", [{ observedSiteId: 6, stationId: STATION_B, kind: "matched" }]]]);
    expect(dbMock.pendingResults()).toBe(0);
  });
});

describe("suggested sites", () => {
  it("suggests the nearest station of the site's network inside the estimate's radius", async () => {
    const cell = { id: 1, plmn: TELEKOM, rat: "LTE" as const, cellKey: 123_456 * 256 + 1, observedSiteId: 5 };
    dbMock.enqueueFor("select", "site_links", []);
    scriptNetwork(TELEKOM, { countryCode: "DE", countryTools: [] });
    dbMock.enqueueFor("select", "site_estimates", [
      { siteId: 5, stationId: 21, operatorId: 9, distanceM: 50 },
      { siteId: 5, stationId: 20, operatorId: 1, distanceM: 120 },
    ]);
    dbMock.enqueueFor("select", "site_official_links", []);
    dbMock.enqueueFor("insert", "site_links", []);

    await suggestStations(dbMock as unknown as DbTx, [cell]);

    expect(written("insert", "site_links")).toEqual([[{ observedSiteId: 5, stationId: 20, kind: "suggested" }]]);
    expect(dbMock.pendingResults()).toBe(0);
  });

  it("suggests the network's own station over another operator's at the same place", async () => {
    const cell = { id: 1, plmn: TELEKOM, rat: "LTE" as const, cellKey: 123_456 * 256 + 1, observedSiteId: 5 };
    dbMock.enqueueFor("select", "site_links", []);
    scriptNetwork(TELEKOM, { countryCode: "DE", countryTools: [] });
    dbMock.enqueueFor("select", "site_estimates", [
      { siteId: 5, stationId: 20, operatorId: 9, distanceM: 120 },
      { siteId: 5, stationId: 21, operatorId: 1, distanceM: 120 },
    ]);
    dbMock.enqueueFor("select", "site_official_links", []);
    dbMock.enqueueNetworks([], [{ stationId: 20, code: TELEKOM }]);
    dbMock.enqueueFor("select", "observed_cells", []);
    dbMock.enqueueFor("select", "lte_cells", []);
    dbMock.enqueueFor("insert", "site_links", []);

    await suggestStations(dbMock as unknown as DbTx, [cell]);

    expect(written("insert", "site_links")).toEqual([[{ observedSiteId: 5, stationId: 21, kind: "suggested" }]]);
    expect(dbMock.pendingResults()).toBe(0);
  });

  describe("when a station farther away uses the site's PCIs", () => {
    const cell = { id: 1, plmn: TELEKOM, rat: "LTE" as const, cellKey: 16_655 * 256 + 34, observedSiteId: 5 };

    async function suggestedStationFor(measured: { pci: number; channel: number | null }[]): Promise<unknown> {
      dbMock.enqueueFor("select", "site_links", []);
      scriptNetwork(TELEKOM, { countryCode: "DE", countryTools: [] });
      dbMock.enqueueFor("select", "site_estimates", [
        { siteId: 5, stationId: STATION_A, operatorId: 1, distanceM: 270 },
        { siteId: 5, stationId: STATION_B, operatorId: 1, distanceM: 860 },
      ]);
      dbMock.enqueueFor("select", "site_official_links", []);
      dbMock.enqueueFor(
        "select",
        "observed_cells",
        measured.map((_, index) => ({ id: index + 1, siteId: 5, rat: "LTE" })),
      );
      dbMock.enqueueFor(
        "select",
        "observed_cell_values",
        measured.flatMap(({ pci, channel }, index) => [
          { observedCellId: index + 1, field: "pci", value: pci },
          ...(channel === null ? [] : [{ observedCellId: index + 1, field: "channel", value: channel }]),
        ]),
      );
      dbMock.enqueueFor("select", "lte_cells", [
        { stationId: STATION_A, pci: 92, earfcn: 1875 },
        { stationId: STATION_B, pci: 168, earfcn: 1875 },
        { stationId: STATION_B, pci: 169, earfcn: 1875 },
      ]);
      dbMock.enqueueFor("insert", "site_links", []);

      await suggestStations(dbMock as unknown as DbTx, [cell]);
      expect(dbMock.pendingResults()).toBe(0);
      return written("insert", "site_links");
    }

    it("suggests that station for a new band", async () => {
      expect(await suggestedStationFor([{ pci: 168, channel: 3476 }])).toEqual([[{ observedSiteId: 5, stationId: STATION_B, kind: "suggested" }]]);
    });

    it.each([
      ["that station already has the channel", [{ pci: 168, channel: 1875 }]],
      [
        "that station lacks one of the PCIs",
        [
          { pci: 168, channel: 3476 },
          { pci: 28, channel: 3476 },
        ],
      ],
      ["the measured channel is unknown", [{ pci: 168, channel: null }]],
    ])("suggests the nearest one when %s", async (_, measured) => {
      expect(await suggestedStationFor(measured)).toEqual([[{ observedSiteId: 5, stationId: STATION_A, kind: "suggested" }]]);
    });
  });

  describe("when the site is linked to a register site", () => {
    const cell = { id: 1, plmn: TELEKOM, rat: "LTE" as const, cellKey: 140_914 * 256 + 3, observedSiteId: 5 };
    const registerLink = { observedSiteId: 5, officialSiteId: 28757, operatorId: 1, siteId: "40914", latitude: 54.3006, longitude: 16.5017 };

    function scriptSiteNearStationA(stationId: number | null, links: unknown[] = []) {
      dbMock.enqueueFor("select", "site_links", links);
      scriptNetwork(TELEKOM, { countryCode: "DE", countryTools: [] });
      dbMock.enqueueFor("select", "site_estimates", [{ siteId: 5, stationId: STATION_A, operatorId: 1, distanceM: 120 }]);
      dbMock.enqueueFor("select", "site_official_links", [{ ...registerLink, stationId }]);
    }

    it("suggests the register's station even when another station is nearer", async () => {
      scriptSiteNearStationA(REGISTERED_STATION);
      dbMock.enqueueFor("insert", "site_links", []);

      await suggestStations(dbMock as unknown as DbTx, [cell]);

      expect(written("insert", "site_links")).toEqual([[{ observedSiteId: 5, stationId: REGISTERED_STATION, kind: "suggested" }]]);
      expect(dbMock.pendingResults()).toBe(0);
    });

    it("suggests no station while none has the register's number yet", async () => {
      scriptSiteNearStationA(null);

      await suggestStations(dbMock as unknown as DbTx, [cell]);

      expect(writes()).toEqual([]);
      expect(dbMock.pendingResults()).toBe(0);
    });

    it("withdraws the nearest station it suggested before, once the register's number has no station", async () => {
      scriptSiteNearStationA(null, [{ observedSiteId: 5, stationId: STATION_A, kind: "suggested", linkedById: null }]);
      dbMock.enqueueFor("delete", "site_links", []);

      await suggestStations(dbMock as unknown as DbTx, [cell]);

      expect(written("delete", "site_links")).toHaveLength(1);
      expect(writes()).toHaveLength(1);
      expect(dbMock.pendingResults()).toBe(0);
    });
  });
});
