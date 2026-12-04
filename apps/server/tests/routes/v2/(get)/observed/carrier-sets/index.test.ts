import { describe, expect, it } from "vitest";

import getObservedCarrierSets from "../../../../../../src/routes/v2/(get)/observed/carrier-sets/index.js";
import { dbMock } from "../../../../../helpers/boundaries.js";
import { injectMutation } from "../../../../../helpers/mutationAssertions.js";
import { signInAs } from "../../../../../helpers/officialFixtures.js";

const NETWORK = { code: "26006", operatorId: 4, countryCode: "PL" };
const B3 = { id: 3, value: 1800, rat: "LTE", name: "LTE 1800", duplex: "FDD", variant: "commercial", code: "B3" };
const B20 = { id: 20, value: 800, rat: "LTE", name: "LTE 800", duplex: "FDD", variant: "commercial", code: "B20" };
const N78 = { id: 78, value: 3500, rat: "NR", name: "NR 3500", duplex: "TDD", variant: "commercial", code: "n78" };
const PLAN = [B3, B20, N78];

const B20_CARRIER = { role: "aggregated", rat: "lte", channel: 6300, pci: 101, plmn: "26006", cellKey: 31_604_748 };
const N78_CARRIER = { role: "nrSecondary", rat: "nr", channel: 643_334, pci: 502, plmn: null, cellKey: null };

function setRow(overrides: Record<string, unknown> = {}) {
  return {
    primaryCellId: 50411,
    memberVariants: [[B20_CARRIER, N78_CARRIER]],
    sampleCount: 120,
    personCount: 3,
    firstSeenOn: "2026-11-02",
    lastSeenOn: "2026-11-30",
    plmn: "26006",
    ...overrides,
  };
}

function scriptPlan() {
  dbMock.enqueueFor("select", "plmns", [NETWORK]);
  dbMock.enqueueFor(
    "select",
    "country_bands",
    PLAN.map((band) => ({ countryCode: "PL", band })),
  );
}

function scriptMemberRecord() {
  dbMock.enqueueFor("select", "observed_cells", [
    {
      cell: { id: 50412, plmn: "26006", rat: "LTE", cellKey: 31_604_748, observedSiteId: 9206 },
      site: { rat: "LTE", nodeId: 123_457 },
      match: null,
      matchedCell: null,
      matchedBandValue: null,
      summary: { samples: 80, people: 2, squares: 30, firstSeenOn: "2026-10-22", lastSeenOn: "2026-11-30" },
      copyOfObservedCellId: null,
    },
  ]);
  dbMock.enqueueFor("select", "observed_cell_values", [
    { observedCellId: 50412, field: "channel", value: 6300, sampleCount: 10, lastSeenOn: "2026-11-30" },
    { observedCellId: 50412, field: "bandwidth", value: 10_000, sampleCount: 10, lastSeenOn: "2026-11-30" },
  ]);
}

describe("GET /observed/carrier-sets", () => {
  it("lists a set with each carrier's band, from the cell its smallest identity names when you may see it, else from the channel", async () => {
    const namedLater = { ...B20_CARRIER, cellKey: 31_604_749 };
    dbMock.enqueueFor("select", "carrier_sets", [
      setRow({
        memberVariants: [
          [namedLater, N78_CARRIER],
          [B20_CARRIER, N78_CARRIER],
        ],
      }),
    ]);
    dbMock.enqueueFor("select", "named_cell", [{ id: 50412, primaryPlmn: "26006", plmn: "26006", rat: "LTE", cellKey: 31_604_748 }]);
    scriptMemberRecord();
    scriptPlan();

    const response = await injectMutation(
      getObservedCarrierSets,
      { method: "GET", url: "/observed/carrier-sets?observedSiteIds=9205" },
      signInAs("admin"),
    );

    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers["cache-control"]).toBe("private, no-store");
    expect(response.json()).toEqual({
      data: [
        {
          primaryObservedCellId: 50411,
          carriers: [
            { role: "aggregated", rat: "lte", bandId: 20, earfcn: 6300, pci: 101, observedCellId: 50412, observedSiteId: 9206, bandwidthKhz: 10_000 },
            { role: "nrSecondary", rat: "nr", bandId: 78, arfcn: 643_334, pci: 502, observedCellId: null, observedSiteId: null, bandwidthKhz: null },
          ],
          sampleCount: 120,
          personCount: 3,
          firstSeenOn: "2026-11-02",
          lastSeenOn: "2026-11-30",
        },
      ],
      paging: { limit: 50, nextCursor: null },
    });
    expect(dbMock.calls.map((call) => call.table ?? "").toSorted((a, b) => a.localeCompare(b))).toEqual([
      "carrier_sets",
      "country_bands",
      "named_cell",
      "observed_cell_values",
      "observed_cells",
      "plmns",
    ]);
  });

  it("pages by offset", async () => {
    dbMock.enqueueFor("select", "carrier_sets", [
      setRow({ memberVariants: [[N78_CARRIER]] }),
      setRow({ primaryCellId: 50413, memberVariants: [[N78_CARRIER]] }),
    ]);
    scriptPlan();
    const first = await injectMutation(
      getObservedCarrierSets,
      { method: "GET", url: "/observed/carrier-sets?observedSiteIds=9205&limit=1" },
      signInAs("admin"),
    );

    expect(first.statusCode, first.body).toBe(200);
    expect(first.json().data.map((set: { primaryObservedCellId: number }) => set.primaryObservedCellId)).toEqual([50411]);

    dbMock.enqueueFor("select", "carrier_sets", [setRow({ primaryCellId: 50413, memberVariants: [[N78_CARRIER]] })]);
    scriptPlan();
    const second = await injectMutation(
      getObservedCarrierSets,
      { method: "GET", url: `/observed/carrier-sets?observedSiteIds=9205&limit=1&cursor=${first.json().paging.nextCursor}` },
      signInAs("admin"),
    );

    expect(second.statusCode, second.body).toBe(200);
    expect(second.json().paging.nextCursor).toBeNull();
    expect(dbMock.calls.filter((call) => call.table === "carrier_sets").map((call) => call.clauses.offset)).toEqual([[0], [1]]);
  });

  it("refuses a request that names no site and no station", async () => {
    const response = await injectMutation(getObservedCarrierSets, { method: "GET", url: "/observed/carrier-sets" }, signInAs("admin"));

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      errors: [
        {
          code: "VALIDATION_ERROR",
          message: "Validation error",
          details: [{ field: "observedSiteIds", validationMessage: "Send `observedSiteIds`, `matchedStationIds` or both" }],
        },
      ],
    });
  });
});
