import { describe, expect, it } from "vitest";

import getBand from "../../../src/routes/v1/(get)/bands/[id].js";
import getStationHistory from "../../../src/routes/v1/(get)/stations/[station_id]/history.js";
import getStations from "../../../src/routes/v1/(get)/stations/index.js";
import patchCell from "../../../src/routes/v1/(patch)/cells/[id].js";
import patchStationCell from "../../../src/routes/v1/(patch)/stations/[station_id]/cells/[cell_id].js";
import patchStationCells from "../../../src/routes/v1/(patch)/stations/[station_id]/cells/index.js";
import postCell from "../../../src/routes/v1/(post)/cells/index.js";
import searchStations from "../../../src/routes/v1/(post)/search.js";
import postStationCells from "../../../src/routes/v1/(post)/stations/[station_id]/cells/index.js";
import postStation from "../../../src/routes/v1/(post)/stations/index.js";
import { dbMock, userSession } from "../../helpers/boundaries.js";
import { storedCell } from "../../helpers/cellWriteFixtures.js";
import { auditCalls, expectError, injectMutation, scriptAudit } from "../../helpers/mutationAssertions.js";
import { readDate, readLocation, readStation } from "../../helpers/readFixtures.js";
import { createRouteHarness, createRouteHarnessWithErrors } from "../../helpers/routeHarness.js";

const bandRow = { rat: "GSM", value: 900, duplex: null, variant: "commercial" };
const pGsm = { ...bandRow, id: 1, code: "P-GSM900", name: "GSM 900" };
const eGsm = { ...bandRow, id: 9, code: "E-GSM900", name: "E-GSM 900" };
const station = { ...readStation, extra_address: null };
const options = { session: userSession("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "admin") };
const operator = {
  id: 1,
  countryCode: "PL",
  name: "Play",
  full_name: "P4",
  mnc: 26006,
  parent_id: null,
  brandId: null,
  shortCode: null,
  sortPriority: null,
};

function preparedAs(row: unknown): never {
  return { prepare: () => ({ execute: async () => row }) } as never;
}

function cellOn(band: typeof pGsm, id = 11) {
  const { cell, gsm, umts, lte, nr } = storedCell({ rat: "gsm", bandId: band.id, lac: 1, cid: id }, id);
  return { ...cell, gsm, umts, lte, nr };
}

describe("v1 reads of E-GSM 900 cells", () => {
  it("answers a cell as GSM 900 with e_gsm", async () => {
    dbMock.query.cells.findFirst.mockReturnValue(preparedAs({ ...cellOn(eGsm), band: eGsm, station }));
    const { default: getCell } = await import("../../../src/routes/v1/(get)/cells/[id].js");
    dbMock.enqueueFor("select", "bands", [pGsm, eGsm]);
    const app = await createRouteHarness(getCell);

    const response = await app.inject({ method: "GET", url: "/cells/11" });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().data).toMatchObject({ band: pGsm, details: { lac: 1, cid: 11, e_gsm: true } });
  });

  it("answers the cells of a station list on one GSM 900 band", async () => {
    const location = { id: 1, city: null, address: null, longitude: 21, latitude: 52, createdAt: readDate, updatedAt: readDate };
    const region = { id: 1, countryCode: "PL", code: "MAZ", name: "Mazowieckie", isoCode: null };
    dbMock.enqueueFor("select", "stations", [{ count: 1 }]);
    dbMock.enqueueFor("select", "bands", [pGsm, eGsm]);
    dbMock.query.stations.findMany.mockResolvedValue([
      {
        ...station,
        location: { ...location, region },
        operator,
        extra_identificators: null,
        cells: [
          { ...cellOn(pGsm, 11), band: pGsm },
          { ...cellOn(eGsm, 12), band: eGsm },
        ],
      },
    ]);
    const app = await createRouteHarness(getStations);

    const response = await app.inject({ method: "GET", url: "/stations" });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().data[0].cells.map((cell: { band: unknown }) => cell.band)).toEqual([pGsm, pGsm]);
  });

  it("answers a search with the band, its id and the flag", async () => {
    dbMock.enqueueFor("select", "stations", [{ id: 1 }]);
    dbMock.query.stations.findMany.mockResolvedValue([
      { ...station, location: null, operator: null, extra_identificators: null, uplink: null, cells: [{ ...cellOn(eGsm), band: eGsm }] },
    ]);
    dbMock.enqueueFor("select", "bands", [pGsm, eGsm]);
    const app = await createRouteHarness(searchStations);

    const response = await app.inject({ method: "POST", url: "/search", payload: { query: "SITE" } });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().data[0].cells).toMatchObject([{ band_id: 1, band: pGsm, details: { e_gsm: true } }]);
  });

  it("leaves the band out of the list of bands and answers its id with 404", async () => {
    dbMock.query.bands.findMany.mockReturnValue(preparedAs([pGsm, eGsm]));
    const { default: getBands } = await import("../../../src/routes/v1/(get)/bands/index.js");
    dbMock.query.bands.findFirst.mockResolvedValue(eGsm);
    const list = await createRouteHarness(getBands);
    const single = await createRouteHarness(getBand);

    expect((await list.inject({ method: "GET", url: "/bands" })).json()).toEqual({ data: [pGsm] });
    expectError(await single.inject({ method: "GET", url: "/bands/9" }), 404, "NOT_FOUND");
  });
});

describe("v1 writes of GSM 900 cells", () => {
  function scriptCellWrite() {
    dbMock.query.stations.findFirst.mockResolvedValue({ ...station, operator_id: null });
    dbMock.enqueueFor("select", "bands", [pGsm, eGsm], [pGsm, eGsm]);
    dbMock.enqueueFor("select", "stations", []);
    dbMock.enqueueFor("select", "country_bands", [{ bandId: 1 }, { bandId: 9 }]);
    dbMock.enqueueFor("select", "cells", []);
    dbMock.enqueueFor("update", "stations", []);
    scriptAudit();
  }

  it("creates a cell with e_gsm on E-GSM 900 and answers it as GSM 900", async () => {
    const saved = cellOn(eGsm);
    scriptCellWrite();
    dbMock.query.cells.findMany.mockResolvedValue([saved]);
    dbMock.enqueueFor("insert", "cells", [saved]);
    dbMock.enqueueFor("insert", "gsm_cells", [saved.gsm]);

    const payload = { station_id: 1, band_id: 1, rat: "GSM", details: { lac: 1, cid: 11, e_gsm: true } };
    const response = await injectMutation(postCell, { method: "POST", url: "/cells", payload }, options);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().data).toMatchObject({ band_id: 1, details: { lac: 1, cid: 11, e_gsm: true } });
    expect(dbMock.calls.find((call) => call.operation === "insert" && call.table === "cells")?.values).toMatchObject({ band_id: 9 });
    expect(dbMock.calls.find((call) => call.operation === "insert" && call.table === "gsm_cells")?.values).not.toHaveProperty("e_gsm");
    expect(auditCalls().entries).toMatchObject([{ new_values: { band_id: 9 } }]);
  });

  it("creates a station whose cell with e_gsm lands on E-GSM 900", async () => {
    const saved = cellOn(eGsm);
    scriptCellWrite();
    dbMock.enqueueFor("insert", "stations", [{ ...station, operator_id: null }]);
    dbMock.enqueueFor("insert", "cells", [saved]);
    dbMock.enqueueFor("insert", "gsm_cells", [saved.gsm]);
    dbMock.query.stations.findFirst.mockResolvedValue({
      ...station,
      operator_id: null,
      cells: [{ ...saved, band: eGsm }],
      location: readLocation.location,
      operator,
    });
    dbMock.query.cells.findMany.mockResolvedValue([saved]);

    const payload = {
      station_id: "SITE",
      location_id: 1,
      cells: [{ station_id: 1, band_id: 1, rat: "GSM", details: { lac: 1, cid: 11, e_gsm: true } }],
    };
    const response = await injectMutation(postStation, { method: "POST", url: "/stations", payload }, options);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().data.cells).toMatchObject([{ band: pGsm, details: { lac: 1, cid: 11, e_gsm: true } }]);
    expect(dbMock.calls.find((call) => call.operation === "insert" && call.table === "cells")?.values).toMatchObject([{ band_id: 9 }]);
    expect(auditCalls().entries).toMatchObject([{ entity: "stations" }, { new_values: { band_id: 9 } }]);
  });

  it("adds a cell with e_gsm to a station on E-GSM 900", async () => {
    const saved = cellOn(eGsm);
    scriptCellWrite();
    dbMock.query.cells.findMany.mockResolvedValue([saved]);
    dbMock.enqueueFor("insert", "cells", [saved]);
    dbMock.enqueueFor("insert", "gsm_cells", [saved.gsm]);

    const payload = { cells: [{ station_id: 1, band_id: 1, rat: "GSM", details: { lac: 1, cid: 11, e_gsm: true } }] };
    const response = await injectMutation(postStationCells, { method: "POST", url: "/stations/1/cells", payload }, options);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().data).toMatchObject([{ band_id: 1, details: { lac: 1, cid: 11, e_gsm: true } }]);
    expect(dbMock.calls.find((call) => call.operation === "insert" && call.table === "cells")?.values).toMatchObject([{ band_id: 9 }]);
    expect(auditCalls().entries).toMatchObject([{ new_values: { band_id: 9 } }]);
  });

  it.each([
    ["leaves an E-GSM cell on its band when only GSM 900 is sent", { band_id: 1 }, 9, eGsm, true],
    ["moves an E-GSM cell to GSM 900 with e_gsm false", { details: { e_gsm: false } }, 1, pGsm, false],
  ])("%s", async (_, payload, storedBandId, savedBand, e_gsm) => {
    const before = cellOn(eGsm);
    const after = cellOn(savedBand);
    scriptCellWrite();
    dbMock.query.cells.findFirst.mockResolvedValue(before);
    dbMock.query.cells.findMany.mockResolvedValueOnce([before]).mockResolvedValue([after]);
    dbMock.enqueueFor("update", "cells", [after]);
    dbMock.enqueueFor("update", "gsm_cells", [after.gsm]);

    const response = await injectMutation(patchCell, { method: "PATCH", url: "/cells/11", payload }, options);

    expect(response.statusCode, response.body).toBe(200);
    expect(dbMock.calls.find((call) => call.operation === "update" && call.table === "cells")?.values).toMatchObject({ band_id: storedBandId });
    expect(response.json().data).toMatchObject({ band_id: 1, details: { e_gsm } });
  });

  it.each([
    ["alone", patchStationCell, "/stations/1/cells/11", { details: { e_gsm: true } }, 1],
    ["in a list", patchStationCells, "/stations/1/cells", { cells: [{ cell_id: 11, details: { e_gsm: true } }] }, 2],
  ])("moves a cell to E-GSM 900 through its station, %s", async (_, route, url, payload, reads) => {
    const before = cellOn(pGsm);
    const after = cellOn(eGsm);
    scriptCellWrite();
    dbMock.query.cells.findFirst.mockResolvedValue(before);
    dbMock.query.cells.findMany.mockResolvedValue([after]);
    for (let read = 0; read < reads; read++) dbMock.query.cells.findMany.mockResolvedValueOnce([before]);
    dbMock.enqueueFor("update", "cells", [after]);
    dbMock.enqueueFor("update", "gsm_cells", [after.gsm]);

    const response = await injectMutation(route, { method: "PATCH", url, payload }, options);

    expect(response.statusCode, response.body).toBe(200);
    expect([response.json().data].flat()).toMatchObject([{ band_id: 1, details: { e_gsm: true } }]);
    expect(dbMock.calls.find((call) => call.operation === "update" && call.table === "cells")?.values).toMatchObject({ band_id: 9 });
  });

  it("still refuses an e_gsm that is not a boolean", async () => {
    const payload = { station_id: 1, band_id: 1, rat: "GSM", details: { lac: 1, cid: 11, e_gsm: "yes" } };
    const response = await injectMutation(postCell, { method: "POST", url: "/cells", payload }, options);

    expect(response.statusCode).toBe(400);
    expect(response.json().errors[0].details).toMatchObject([{ field: "details/e_gsm" }]);
  });
});

describe("GET /stations/:station_id/history", () => {
  it("shows a move to E-GSM 900 as the flag it was before", async () => {
    const entry = (id: number, operation_id: number, from: number, to: number) => ({
      id,
      operation_id,
      entity: "cells",
      op: "update",
      record_id: "11",
      station_id: 1,
      old_values: { id: 11, rat: "GSM", band_id: from, details: { lac: 1, cid: 11 }, plmns: [] },
      new_values: { id: 11, rat: "GSM", band_id: to, details: { lac: 1, cid: 11 }, plmns: [] },
      metadata: null,
      createdAt: readDate,
    });
    const operation = {
      id: 7,
      kind: "cells.update",
      source: "api",
      actor_id: null,
      country_code: "PL",
      reverted_by_operation_id: null,
      createdAt: readDate,
    };
    dbMock.query.stations.findFirst.mockResolvedValue(station);
    dbMock.query.stationSectors.findMany.mockResolvedValue([]);
    dbMock.query.operators.findMany.mockResolvedValue([]);
    dbMock.query.bands.findMany.mockResolvedValue([{ id: 1, name: "GSM 900" }]);
    dbMock.query.regions.findMany.mockResolvedValue([]);
    dbMock.query.locations.findMany.mockResolvedValue([]);
    dbMock.enqueueFor("select", "bands", [pGsm, eGsm]);
    dbMock.enqueueFor("select", "audit_logs", [{ id: 7 }], [entry(5, 7, 1, 9)], [], []);
    dbMock.enqueueFor("select", "audit_operations", [], [operation]);
    const { app, errors } = await createRouteHarnessWithErrors(getStationHistory, options);

    const response = await app.inject({ method: "GET", url: "/stations/1/history" });

    expect(response.statusCode, errors.join("\n")).toBe(200);
    expect(response.json().data).toMatchObject([
      { kind: "cells", changes: [{ field: "e_gsm", from: false, to: true, label: "GSM 900 · CID 11", rat: "GSM" }] },
    ]);
    expect(response.json().data[0].changes).toHaveLength(1);
  });
});
