import type { ObservedCell } from "@openbts/shared/contract";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import { getRuntimeSettings, mergeRuntimeSettings } from "../../../../../src/lib/runtimeSettings.js";
import route from "../../../../../src/routes/v2/(post)/cells/match.js";
import { dbMock, setCountryFeatures } from "../../../../helpers/boundaries.js";
import { observedSiteRow, scriptSiteDetails } from "../../../../helpers/observedFixtures.js";
import { operatorRow, primaryPlmn } from "../../../../helpers/operatorFixtures.js";
import { createRouteHarness } from "../../../../helpers/routeHarness.js";
import { stationRow } from "../../../../helpers/stationFixtures.js";

const plmn = "26001";
const observed: ObservedCell[] = [
  { rat: "gsm", plmn, lac: 1, cid: 2 },
  { rat: "umts", plmn, lac: 1, cid: 2, rnc: 3 },
  { rat: "lte", plmn, enbid: 100, clid: 2 },
  { rat: "nr", plmn, gnbid: 200, clid: 2 },
];

const sharedNetworkPlmn = "26034";

function network(partners: { operatorId: number; ventureId: number }[] = [], { code = plmn, countryCode = "PL", countryTools = ["analyzer"] } = {}) {
  const ventureIds = partners.filter((partner) => partner.operatorId === 1).map((partner) => partner.ventureId);
  dbMock.enqueueFor("select", "countries", []);
  dbMock.enqueueFor("select", "plmns", [{ code, operatorId: 1, countryCode, countryTools }]);
  dbMock.enqueueFor("select", "operator_links", partners);
  dbMock.enqueueFor(
    "select",
    "operators",
    [operatorRow(1, null, countryCode)],
    ventureIds.map((ventureId) => operatorRow(ventureId, null, countryCode)),
  );
  dbMock.enqueueFor(
    "select",
    "plmns",
    [primaryPlmn(1, code)],
    ventureIds.map((ventureId) => primaryPlmn(ventureId, sharedNetworkPlmn)),
  );
  dbMock.enqueueFor(
    "select",
    "operator_links",
    ventureIds.map((ventureId) => ({ operatorId: 1, kind: "jv_member", relatedOperatorId: ventureId })),
  );
}

function stored(rat: string, id = 10, operatorId = 1) {
  return {
    cell: { id, station_id: 20, band_id: 1 },
    operatorId,
    gsm: rat === "gsm" ? { lac: 1, cid: 2, bsic: null } : null,
    umts: rat === "umts" ? { lac: 1, cid: 2, rnc: 3, psc: null, arfcn: null } : null,
    lte: rat === "lte" ? { enbid: 100, clid: 2, tac: null, pci: null, earfcn: null } : null,
    nr: rat === "nr" ? { gnbid: 200, clid: 2, gnbid_length: 24, nci: 819202n, nrtac: null, pci: null, arfcn: null } : null,
  };
}

function nodeCell(rat: string, stationId: number, { areaCode = null, operatorId = 1 }: { areaCode?: number | null; operatorId?: number } = {}) {
  const row = stored(rat, stationId * 10, operatorId);
  return {
    ...row,
    cell: { ...row.cell, station_id: stationId },
    lte: rat === "lte" ? { enbid: 100, clid: stationId, tac: areaCode, pci: null, earfcn: null } : null,
    nr:
      rat === "nr"
        ? { gnbid: 200, clid: stationId, gnbid_length: 24, nci: BigInt(200 * 4096 + stationId), nrtac: areaCode, pci: null, arfcn: null }
        : null,
  };
}

function storedNode(rat: string, rows: unknown[]) {
  if (rat === "lte") dbMock.enqueueFor("select", "cells", []);
  dbMock.enqueueFor("select", "cells", rows);
}

describe("POST /cells/match", () => {
  it("returns one operatorUnknown result per observation in the original order", async () => {
    dbMock.enqueueFor("select", "countries", []);
    dbMock.enqueueFor("select", "plmns", []);
    const app = await createRouteHarness(route);
    const response = await app.inject({ method: "POST", url: "/cells/match?include=stations,cells,officialSites", payload: { cells: observed } });

    expect(response.statusCode).toBe(200);
    expect(response.json().data).toEqual({
      results: observed.map(() => ({
        operatorId: null,
        match: "none",
        reason: "operatorUnknown",
        stationId: null,
        stationIds: [],
        cellId: null,
        isShared: false,
        networkMatch: null,
        differences: [],
        nrIdentity: null,
        officialSiteIds: [],
      })),
      stations: [],
      cells: [],
      officialSites: [],
    });
    expect(dbMock.calls.some((call) => call.table === "cells")).toBe(false);
    expect(dbMock.calls.filter((call) => call.operation === "insert" && call.table !== "analyzer_usage")).toEqual([]);
    expect(dbMock.update).not.toHaveBeenCalled();
    expect(dbMock.delete).not.toHaveBeenCalled();
  });

  it.each(observed.map((cell) => [cell.rat, cell] as const))("matches an exact %s cell on an active station", async (_rat, cell) => {
    network();
    dbMock.enqueueFor("select", "cells", [stored(cell.rat)]);
    const app = await createRouteHarness(route);
    const response = await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [cell] } });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().data).toEqual({
      results: [
        {
          operatorId: 1,
          match: "cell",
          reason: null,
          stationId: 20,
          stationIds: [20],
          cellId: 10,
          isShared: false,
          networkMatch: "own",
          differences: [],
          nrIdentity: cell.rat === "nr" ? { gnbid: 200, clid: 2, gnbidLength: 24 } : null,
        },
      ],
    });
    const query = dbMock.calls.find((call) => call.table === "cells")?.clauses.where?.[0];
    const sql = new PgDialect().sqlToQuery(query as Parameters<PgDialect["sqlToQuery"]>[0]);
    expect(sql.params).toEqual(expect.arrayContaining(["published", "pending"]));
    expect(dbMock.pendingResults()).toBe(0);
  });

  it("treats a network in a hidden country as unknown", async () => {
    dbMock.enqueueFor("select", "countries", [{ code: "DE" }]);
    dbMock.enqueueFor("select", "plmns", [{ code: plmn, operatorId: 1, countryCode: "DE", countryTools: ["analyzer"] }]);
    const app = await createRouteHarness(route);
    const response = await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [observed[0]] } });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.results[0]).toMatchObject({ operatorId: null, reason: "operatorUnknown" });
    expect(dbMock.calls.some((call) => call.table === "cells")).toBe(false);
  });

  it("answers the cells of a country with the analyzer off as analyzerDisabled", async () => {
    network([], { countryTools: ["measurements"] });
    const app = await createRouteHarness(route);
    const response = await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [observed[2]] } });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.results[0]).toMatchObject({ operatorId: null, match: "none", reason: "analyzerDisabled", stationId: null });
  });

  it.each([undefined, null, 0, 4])("falls back to a UMTS cell's LAC and CID when RNC %s has no exact match", async (rnc) => {
    network();
    if (rnc === 4) dbMock.enqueueFor("select", "cells", []);
    dbMock.enqueueFor("select", "cells", [stored("umts")]);
    const app = await createRouteHarness(route);
    const response = await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [{ rat: "umts", plmn, lac: 1, cid: 2, rnc }] } });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.results[0]).toMatchObject({
      match: "cellByLac",
      cellId: 10,
      differences: rnc === 4 ? [{ field: "rnc", observed: 4, stored: 3 }] : [],
    });
  });

  it.each(["lte", "nr"])("returns a known %s station when the observed cell is not stored", async (rat) => {
    network();
    if (rat === "lte") dbMock.enqueueFor("select", "cells", []);
    const row = stored(rat);
    dbMock.enqueueFor("select", "cells", [rat === "lte" ? { ...row, lte: { ...row.lte, clid: 8 } } : { ...row, nr: { ...row.nr, clid: 8 } }]);
    const cell = observed.find((item) => item.rat === rat);
    const app = await createRouteHarness(route);
    const response = await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [cell] } });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.results[0]).toMatchObject({ match: "station", stationId: 20, stationIds: [20], cellId: null, reason: null });
  });

  it.each(["lte", "nr"])("answers severalStations for a %s cell whose base station is on two stations", async (rat) => {
    network();
    storedNode(rat, [nodeCell(rat, 21), nodeCell(rat, 20)]);
    dbMock.enqueueFor("select", "stations", [stationRow({ id: 20 }), stationRow({ id: 21 })]);
    dbMock.enqueueFor("select", "extra_identificators", []);
    const app = await createRouteHarness(route);
    const response = await app.inject({
      method: "POST",
      url: "/cells/match?include=stations",
      payload: { cells: [observed.find((item) => item.rat === rat)] },
    });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().data.results[0]).toMatchObject({
      operatorId: 1,
      match: "none",
      reason: "severalStations",
      stationId: null,
      stationIds: [20, 21],
      cellId: null,
      networkMatch: null,
    });
    expect(response.json().data.stations.map((station: { id: number }) => station.id)).toEqual([20, 21]);
    expect(dbMock.pendingResults()).toBe(0);
  });

  it.each(["lte", "nr"])("chooses the station whose %s cells have the observed area code", async (rat) => {
    network();
    storedNode(rat, [nodeCell(rat, 20, { areaCode: 5 }), nodeCell(rat, 21, { areaCode: 6 })]);
    const cell = observed.find((item) => item.rat === rat);
    const app = await createRouteHarness(route);
    const response = await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [{ ...cell, tac: 6 }] } });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().data.results[0]).toMatchObject({ match: "station", reason: null, stationId: 21, stationIds: [20, 21], cellId: null });
  });

  it("chooses the network's own station over a partner's station of the same eNB", async () => {
    network([
      { operatorId: 1, ventureId: 99 },
      { operatorId: 2, ventureId: 99 },
    ]);
    storedNode("lte", [nodeCell("lte", 20, { operatorId: 2 }), nodeCell("lte", 21)]);
    const app = await createRouteHarness(route);
    const response = await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [observed[2]] } });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().data.results[0]).toMatchObject({ match: "station", stationId: 21, stationIds: [20, 21], networkMatch: "own" });
    expect(dbMock.calls.some((call) => call.table === "stations")).toBe(false);
  });

  it.each([
    { name: "a member of the shared network", code: "26002", countryCode: "PL", partners: [{ operatorId: 1, ventureId: 5 }], isFound: true },
    { name: "an operator outside the shared network", code: "26001", countryCode: "PL", partners: [], isFound: false },
    { name: "a member in a country without the rule", code: "26201", countryCode: "DE", partners: [{ operatorId: 1, ventureId: 5 }], isFound: false },
  ])("applies the country's first-digit rule to an LTE station's eNB id: $name", async ({ code, countryCode, partners, isFound }) => {
    network(partners, { code, countryCode });
    const row = stored("lte");
    dbMock.enqueueFor("select", "cells", [], [{ ...row, lte: { ...row.lte, enbid: 145678, clid: 8 } }]);
    const app = await createRouteHarness(route);
    const response = await app.inject({
      method: "POST",
      url: "/cells/match",
      payload: { cells: [{ rat: "lte", plmn: code, enbid: 345678, clid: 2 }] },
    });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().data.results[0]).toMatchObject(
      isFound ? { match: "station", stationId: 20, cellId: null, reason: null } : { match: "none", stationId: null, reason: "cellUnknown" },
    );
    const lookup = dbMock.calls.filter((call) => call.table === "cells")[1]?.clauses.where?.[0];
    const { params } = new PgDialect().sqlToQuery(lookup as Parameters<PgDialect["sqlToQuery"]>[0]);
    const enbids = [145678, 245678, 345678, 445678, 545678, 645678, 745678, 845678, 945678];
    expect(params.filter((param) => enbids.includes(param as number))).toEqual(isFound ? enbids : [345678]);
    expect(dbMock.pendingResults()).toBe(0);
  });

  it.each([
    { rat: "lte", plmn, enbid: 0, clid: 0 },
    { rat: "nr", plmn },
    { rat: "nr", plmn, nci: 0 },
    { rat: "nr", plmn, gnbid: 0, clid: 0 },
    { rat: "nr", plmn, pci: 7, anchor: { enbid: 100, clid: 2 } },
    { rat: "umts", plmn, cid: 2 },
  ])("reports missing identifiers for %j", async (cell) => {
    network();
    if ("nci" in cell) dbMock.enqueueFor("select", "cells", []);
    const app = await createRouteHarness(route);
    const response = await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [cell] } });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.results[0]).toMatchObject({ match: "none", reason: "noIdentifiers", operatorId: 1, nrIdentity: null });
  });

  it.each([
    { name: "a stored one with its PCI and ARFCN", pci: 7, cellId: 11 },
    { name: "none with its PCI", pci: 8, cellId: null },
  ])("looks for a non-standalone cell among the anchor station's non-standalone cells: $name", async ({ pci, cellId }) => {
    network();
    const nonStandalone = { ...stored("nr", 11), nr: { gnbid: null, clid: null, gnbid_length: 24, nci: null, nrtac: null, pci: 7, arfcn: 636666 } };
    dbMock.enqueueFor("select", "cells", [stored("lte")], [nonStandalone]);
    const app = await createRouteHarness(route);
    const cell = { rat: "nr", plmn, pci, arfcn: 636666, anchor: { enbid: 100, clid: 2, tac: 5 } };
    const response = await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [cell] } });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().data.results[0]).toEqual({
      operatorId: 1,
      match: cellId === null ? "station" : "cell",
      reason: null,
      stationId: 20,
      stationIds: [20],
      cellId,
      isShared: false,
      networkMatch: "own",
      differences: [],
      nrIdentity: null,
    });
    expect(dbMock.pendingResults()).toBe(0);
  });

  it("finds a UMTS cell without a LAC by its RNC and CID", async () => {
    network();
    dbMock.enqueueFor("select", "cells", [stored("umts")]);
    const app = await createRouteHarness(route);
    const response = await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [{ rat: "umts", plmn, cid: 2, rnc: 3 }] } });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().data.results[0]).toMatchObject({ match: "cell", cellId: 10, differences: [] });
    expect(dbMock.pendingResults()).toBe(0);
  });

  it("lists every station with the anchor's eNBID when a non-standalone cell is new on the station its anchor was found on", async () => {
    network();
    storedNode("lte", [nodeCell("lte", 20, { areaCode: 5 }), nodeCell("lte", 21, { areaCode: 6 })]);
    dbMock.enqueueFor("select", "cells", []);
    const app = await createRouteHarness(route);
    const cell = { rat: "nr", plmn, pci: 7, arfcn: 636666, anchor: { enbid: 100, clid: 9, tac: 6 } };
    const response = await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [cell] } });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().data.results[0]).toMatchObject({ match: "station", stationId: 21, stationIds: [20, 21], cellId: null, nrIdentity: null });
    expect(dbMock.pendingResults()).toBe(0);
  });

  it("answers a non-standalone cell with its anchor's reason when the anchor is not found", async () => {
    network();
    dbMock.enqueueFor("select", "cells", [], []);
    const app = await createRouteHarness(route);
    const cell = { rat: "nr", plmn, pci: 7, arfcn: 636666, anchor: { enbid: 100, clid: 2 } };
    const response = await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [cell] } });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().data.results[0]).toMatchObject({ match: "none", reason: "cellUnknown", operatorId: 1, stationId: null, nrIdentity: null });
    expect(dbMock.calls.filter((call) => call.table === "cells")).toHaveLength(2);
  });

  it("uses the stored NR split when an NCI has a non-default gNBID length", async () => {
    network();
    dbMock.enqueueFor(
      "select",
      "cells",
      [],
      [{ ...stored("nr"), nr: { gnbid: 400, clid: 2, gnbid_length: 25, nci: 819202n, nrtac: null, pci: null, arfcn: null } }],
    );
    const app = await createRouteHarness(route);
    const response = await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [{ rat: "nr", plmn, nci: 819202 }] } });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.results[0]).toMatchObject({
      match: "cell",
      cellId: 10,
      differences: [],
      nrIdentity: { gnbid: 400, clid: 2, gnbidLength: 25 },
    });
  });

  it.each([true, false])("reports a BSIC difference only when the feature is enabled (%s)", async (enabled) => {
    setCountryFeatures({ bsic: enabled });
    network();
    dbMock.enqueueFor("select", "cells", [stored("gsm")]);
    const app = await createRouteHarness(route);
    const response = await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [{ ...observed[0], bsic: 12 }] } });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.results[0].differences).toEqual(enabled ? [{ field: "bsic", observed: 12, stored: null }] : []);
  });

  it("reports LTE observed values that differ from stored values while ignoring omitted fields", async () => {
    network();
    dbMock.enqueueFor("select", "cells", [{ ...stored("lte"), lte: { enbid: 100, clid: 2, tac: 5, pci: 7, earfcn: 9 } }]);
    const app = await createRouteHarness(route);
    const response = await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [{ ...observed[2], tac: 6, pci: null }] } });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.results[0].differences).toEqual([{ field: "tac", observed: 6, stored: 5 }]);
  });

  it.each([true, false])("prefers an operator's own LTE cell over a shared partner's cell when own=%s", async (own) => {
    network([
      { operatorId: 1, ventureId: 99 },
      { operatorId: 2, ventureId: 99 },
    ]);
    dbMock.enqueueFor("select", "cells", [stored("lte", 5, 2), ...(own ? [stored("lte", 20, 1)] : [])]);
    if (!own) dbMock.enqueueFor("select", "cells", [stored("lte", 5, 2)]);
    const app = await createRouteHarness(route);
    const response = await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [observed[2]] } });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.results[0]).toMatchObject({ cellId: own ? 20 : 5, isShared: !own, networkMatch: own ? "own" : "partner" });
  });

  function sharedLocation(rat: string, { ownIsHost }: { ownIsHost: boolean }) {
    network([
      { operatorId: 1, ventureId: 99 },
      { operatorId: 2, ventureId: 99 },
    ]);
    const partnerCell = { ...stored(rat, 5, 2), locationId: 7, ranHostStationId: null };
    const ownCell = { ...nodeCell(rat, 21), locationId: 7, ranHostStationId: null };
    if (rat === "lte") dbMock.enqueueFor("select", "cells", [partnerCell], [partnerCell, ownCell]);
    else dbMock.enqueueFor("select", "cells", [partnerCell, ownCell]);
    dbMock.enqueueFor("select", "stations", [
      { id: 20, locationId: 7, countryCode: "PL", operatorId: 2, sharedNetworkId: 99, hasOfficialSite: !ownIsHost },
      { id: 21, locationId: 7, countryCode: "PL", operatorId: 1, sharedNetworkId: 99, hasOfficialSite: ownIsHost },
    ]);
  }

  it.each(["lte", "nr"])("chooses the network's own virtual station over its host's exact %s cell", async (rat) => {
    sharedLocation(rat, { ownIsHost: false });
    const app = await createRouteHarness(route);
    const response = await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [observed.find((item) => item.rat === rat)] } });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().data.results[0]).toMatchObject({
      match: "station",
      stationId: 21,
      stationIds: [20, 21],
      cellId: null,
      isShared: false,
      networkMatch: "own",
    });
    expect(dbMock.pendingResults()).toBe(0);
  });

  it.each(["lte", "nr"])("keeps a partner's exact %s cell on a virtual station hosted by the network's own station", async (rat) => {
    sharedLocation(rat, { ownIsHost: true });
    const app = await createRouteHarness(route);
    const response = await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [observed.find((item) => item.rat === rat)] } });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().data.results[0]).toMatchObject({ match: "cell", stationId: 20, cellId: 5, isShared: true, networkMatch: "partner" });
    expect(dbMock.pendingResults()).toBe(0);
  });

  it("chooses the network's own station hosted on a partner's station with the exact LTE cell in a country without official sites", async () => {
    network(
      [
        { operatorId: 1, ventureId: 99 },
        { operatorId: 2, ventureId: 99 },
      ],
      { code: "26201", countryCode: "DE" },
    );
    const partnerCell = { ...stored("lte", 5, 2), locationId: 7, ranHostStationId: null };
    const ownCell = { ...nodeCell("lte", 21), locationId: 7, ranHostStationId: 20 };
    dbMock.enqueueFor("select", "cells", [partnerCell], [partnerCell, ownCell]);
    dbMock.enqueueFor("select", "stations", [
      { id: 20, locationId: 7, countryCode: "DE", operatorId: 2, sharedNetworkId: 99, hasOfficialSite: false },
      { id: 21, locationId: 7, countryCode: "DE", operatorId: 1, sharedNetworkId: 99, hasOfficialSite: false },
    ]);
    const app = await createRouteHarness(route);
    const response = await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [{ ...observed[2], plmn: "26201" }] } });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().data.results[0]).toMatchObject({ match: "station", stationId: 21, cellId: null, isShared: false, networkMatch: "own" });
    expect(dbMock.pendingResults()).toBe(0);
  });

  it("finds a cell of another operator that broadcasts the code, without its TAC", async () => {
    network();
    dbMock.enqueueFor("select", "cells", []);
    dbMock.enqueueNetworks([{ code: plmn }], [{ ...stored("lte", 30, 2), lte: { enbid: 100, clid: 2, tac: 5, pci: 7, earfcn: 9 } }]);
    const app = await createRouteHarness(route);
    const response = await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [{ ...observed[2], tac: 6, pci: 8 }] } });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().data.results[0]).toMatchObject({
      match: "cell",
      cellId: 30,
      isShared: false,
      networkMatch: "extraCode",
      differences: [{ field: "pci", observed: 8, stored: 7 }],
    });
    const guestLookup = dbMock.calls.filter((call) => call.table === "cell_plmns")[1]?.clauses.where?.[0];
    const { params } = new PgDialect().sqlToQuery(guestLookup as Parameters<PgDialect["sqlToQuery"]>[0]);
    expect(params).toEqual(expect.arrayContaining([plmn, 100, 2, "published", "pending"]));
  });

  it("prefers the operator's own cell over one that broadcasts its code", async () => {
    network();
    dbMock.enqueueFor("select", "cells", [stored("lte", 20, 1)]);
    dbMock.enqueueNetworks([{ code: plmn }], [stored("lte", 5, 2)]);
    const app = await createRouteHarness(route);
    const response = await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [observed[2]] } });

    expect(response.json().data.results[0]).toMatchObject({ cellId: 20, networkMatch: "own" });
  });

  it.each([
    { name: "the same PCI and channel", pci: 7, isFound: true },
    { name: "another PCI", pci: 8, isFound: false },
  ])("suggests a missing network on another operator's cell with $name", async ({ pci, isFound }) => {
    const vodafone = "23415";
    network([], { code: vodafone, countryCode: "GB" });
    const row = { ...stored("lte", 40, 2), lte: { enbid: 100, clid: 2, tac: 5, pci: 7, earfcn: 9 } };
    dbMock.enqueueFor("select", "cells", [], [], isFound ? [row] : []);
    const app = await createRouteHarness(route);
    const response = await app.inject({
      method: "POST",
      url: "/cells/match",
      payload: { cells: [{ ...observed[2], plmn: vodafone, pci, earfcn: 9 }] },
    });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().data.results[0]).toMatchObject(
      isFound
        ? {
            match: "cell",
            cellId: 40,
            isShared: false,
            networkMatch: "missingCode",
            differences: [{ field: "network", observed: vodafone, stored: null }],
          }
        : { match: "none", reason: "cellUnknown", networkMatch: null },
    );
    const countryLookup = dbMock.calls.filter((call) => call.table === "cells")[2]?.clauses.where?.[0];
    const { params } = new PgDialect().sqlToQuery(countryLookup as Parameters<PgDialect["sqlToQuery"]>[0]);
    expect(params).toEqual(expect.arrayContaining([100, 2, pci, 9, "GB"]));
    expect(dbMock.pendingResults()).toBe(0);
  });

  it("does not look for a missing network in a country whose pack switches cell networks off", async () => {
    network();
    dbMock.enqueueFor("select", "cells", [], []);
    const app = await createRouteHarness(route);
    const response = await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [{ ...observed[2], pci: 7, earfcn: 9 }] } });

    expect(response.json().data.results[0]).toMatchObject({ match: "none", reason: "cellUnknown" });
    expect(dbMock.calls.filter((call) => call.table === "cells")).toHaveLength(2);
  });

  it("does not look for a missing network without a PCI and channel", async () => {
    network();
    dbMock.enqueueFor("select", "cells", [], []);
    const app = await createRouteHarness(route);
    const response = await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [observed[2]] } });

    expect(response.json().data.results[0]).toMatchObject({ match: "none", reason: "cellUnknown" });
    expect(dbMock.calls.filter((call) => call.table === "cells")).toHaveLength(2);
  });

  it("chooses the lowest cell id when duplicate stored identifiers have the same operator", async () => {
    network();
    dbMock.enqueueFor("select", "cells", [stored("gsm", 20), stored("gsm", 5)]);
    const app = await createRouteHarness(route);

    const response = await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [observed[0]] } });
    expect(response.statusCode).toBe(200);
    expect(response.json().data.results[0].cellId).toBe(5);
  });

  it.each([
    ["empty observations", { cells: [] }],
    ["too many observations", { cells: Array.from({ length: 5001 }, () => observed[0]) }],
    ["unknown top-level field", { cells: [observed[0]], extra: true }],
    ["invalid PLMN", { cells: [{ ...observed[0], plmn: "260A1" }] }],
    ["unpaired gNBID", { cells: [{ rat: "nr", plmn, gnbid: 1 }] }],
    ["unpaired CLID", { cells: [{ rat: "nr", plmn, clid: 1 }] }],
    ["unsupported technology", { cells: [{ rat: "wifi", plmn }] }],
    ["out-of-range GSM LAC", { cells: [{ ...observed[0], lac: 65536 }] }],
    ["out-of-range UMTS PSC", { cells: [{ ...observed[1], psc: 512 }] }],
    ["out-of-range LTE PCI", { cells: [{ ...observed[2], pci: 504 }] }],
    ["out-of-range NR NCI", { cells: [{ rat: "nr", plmn, nci: 68719476736 }] }],
    ["out-of-range NR ARFCN", { cells: [{ ...observed[3], arfcn: 3279166 }] }],
    ["negative identifier", { cells: [{ ...observed[0], cid: -1 }] }],
    ["fractional identifier", { cells: [{ ...observed[2], enbid: 1.5 }] }],
    ["unknown technology field", { cells: [{ ...observed[0], nci: 1 }] }],
  ])("rejects %s before database lookup", async (_name, payload) => {
    const app = await createRouteHarness(route);

    expect((await app.inject({ method: "POST", url: "/cells/match", payload })).statusCode).toBe(400);
    expect(dbMock.calls).toEqual([]);
  });

  it("does not return successful matches when the network lookup fails", async () => {
    dbMock.enqueueFor("select", "countries", []);
    dbMock.enqueueFor("select", "plmns", new Error("database unavailable"));
    const app = await createRouteHarness(route);

    expect((await app.inject({ method: "POST", url: "/cells/match", payload: { cells: [observed[0]] } })).statusCode).toBe(500);
  });
});

describe("POST /cells/match?include=observedSites", () => {
  const url = "/cells/match?include=observedSites";
  const lteCell: ObservedCell = { rat: "lte", plmn, enbid: 100, clid: 2 };
  const nonStandaloneCell: ObservedCell = { rat: "nr", plmn, pci: 10, arfcn: 640_000, anchor: { enbid: 100, clid: 2 } };
  const cellIdBeyondItsGnb: ObservedCell = { rat: "nr", plmn, gnbid: 200, clid: 5_000 };
  const measuring = ["analyzer", "measurements"];

  function scriptStoredLteCell(countryTools = measuring) {
    network([], { countryTools });
    dbMock.enqueueFor("select", "cells", [stored("lte")]);
  }

  function observedCell(overrides: Record<string, unknown> = {}) {
    return { plmn, rat: "LTE", cellKey: 100 * 256 + 2, id: 501, observedSiteId: 8124, primaryCellId: null, primarySiteId: null, ...overrides };
  }

  async function matchObserved(cells: ObservedCell[]) {
    const app = await createRouteHarness(route);
    const response = await app.inject({ method: "POST", url, payload: { cells } });
    expect(response.statusCode, response.body).toBe(200);
    const { results, observedSites } = response.json().data;
    return {
      placed: results.map(({ observedCellId, observedSiteId }: Record<string, unknown>) => ({ observedCellId, observedSiteId })),
      observedSites,
    };
  }

  it("answers the site uploads place each cell on, listing each site once", async () => {
    scriptStoredLteCell();
    dbMock.enqueueFor("select", "observed_cells", [observedCell()]);
    dbMock.enqueueFor("select", "observed_sites", [observedSiteRow({ id: 8124, primarySiteId: 8124 })]);
    scriptSiteDetails([8124]);
    const { placed, observedSites } = await matchObserved([lteCell, lteCell]);

    expect(placed).toEqual([
      { observedCellId: 501, observedSiteId: 8124 },
      { observedCellId: 501, observedSiteId: 8124 },
    ]);
    expect(observedSites).toEqual([expect.objectContaining({ id: 8124, enbid: 31415, isPublic: true })]);
    expect(observedSites[0]).not.toHaveProperty("cells");
  });

  it.each([
    ["a GSM cell", { rat: "gsm", plmn, lac: 1, cid: 2 }, "GSM", 65_538, [[stored("gsm")]]],
    ["a UMTS cell", { rat: "umts", plmn, lac: 1, cid: 2, rnc: 3 }, "UMTS", 196_610, [[stored("umts")]]],
    ["an NR cell sent split", { rat: "nr", plmn, gnbid: 200, clid: 2 }, "NR", 819_202, [[stored("nr")]]],
    ["an NR cell sent by its NCI", { rat: "nr", plmn, nci: 819_202 }, "NR", 819_202, [[stored("nr")], [stored("nr")]]],
  ] as const)("looks up %s by the key uploads store it under", async (_cell, cell, storedRat, cellKey, storedCells) => {
    network([], { countryTools: measuring });
    dbMock.enqueueFor("select", "cells", ...storedCells);
    dbMock.enqueueFor("select", "observed_cells", [observedCell({ rat: storedRat, cellKey })]);
    dbMock.enqueueFor("select", "observed_sites", [observedSiteRow({ id: 8124, primarySiteId: 8124 })]);
    scriptSiteDetails([8124]);

    expect((await matchObserved([cell])).placed).toEqual([{ observedCellId: 501, observedSiteId: 8124 }]);
  });

  it("answers the official and the observed sites together", async () => {
    scriptStoredLteCell();
    dbMock.enqueueFor("select", "observed_cells", [observedCell()]);
    dbMock.enqueueFor("select", "observed_sites", [observedSiteRow({ id: 8124, primarySiteId: 8124 })]);
    scriptSiteDetails([8124]);
    const app = await createRouteHarness(route);
    const response = await app.inject({ method: "POST", url: "/cells/match?include=officialSites,observedSites", payload: { cells: [lteCell] } });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().data.results[0]).toMatchObject({ officialSiteIds: [], observedCellId: 501, observedSiteId: 8124 });
  });

  it("answers a copy of a shared cell with the cell it copies and that cell's site", async () => {
    scriptStoredLteCell();
    dbMock.enqueueFor("select", "observed_cells", [observedCell({ id: 502, observedSiteId: 9000, primaryCellId: 501, primarySiteId: 8124 })]);
    dbMock.enqueueFor("select", "observed_sites", [observedSiteRow({ id: 8124, primarySiteId: 8124 })]);
    scriptSiteDetails([8124]);

    expect((await matchObserved([lteCell])).placed).toEqual([{ observedCellId: 501, observedSiteId: 8124 }]);
  });

  it("answers no site you may not see", async () => {
    scriptStoredLteCell();
    dbMock.enqueueFor("select", "observed_cells", [observedCell()]);
    dbMock.enqueueFor("select", "observed_sites", [observedSiteRow({ id: 8124, primarySiteId: 8124, notPublicReasons: ["unconfirmed"] })]);
    scriptSiteDetails([8124]);

    expect(await matchObserved([lteCell])).toEqual({ placed: [{ observedCellId: null, observedSiteId: null }], observedSites: [] });
  });

  it.each([
    ["the network's country lacks the measurements tool", () => scriptStoredLteCell(["analyzer"]), lteCell],
    [
      "an NR cell id does not fit the network's gNBID length",
      () => {
        network([], { countryTools: measuring });
        dbMock.enqueueFor("select", "cells", []);
      },
      cellIdBeyondItsGnb,
    ],
    [
      "the cell is found by its anchor",
      () => {
        network([], { countryTools: measuring });
        dbMock.enqueueFor("select", "cells", [stored("lte")], []);
      },
      nonStandaloneCell,
    ],
    [
      "observed data is switched off",
      () => {
        Object.assign(getRuntimeSettings(), mergeRuntimeSettings(getRuntimeSettings(), { observationsEnabled: false }));
        scriptStoredLteCell();
      },
      lteCell,
    ],
  ])("looks nothing up when %s", async (_case, script, cell) => {
    script();

    expect(await matchObserved([cell])).toEqual({ placed: [{ observedCellId: null, observedSiteId: null }], observedSites: [] });
    expect(dbMock.calls.some((call) => call.table === "observed_cells" || call.table === "observed_sites")).toBe(false);
  });
});
