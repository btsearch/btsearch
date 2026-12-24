import { getTableName } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { applyRevertPlan } from "../../../src/features/audit/revert/apply.js";
import { planCellRevert } from "../../../src/features/audit/revert/strategies/cells.js";
import { planStationRevert } from "../../../src/features/audit/revert/strategies/stations.js";
import type { StrategyContext } from "../../../src/features/audit/revert/types.js";
import type { AuditEntry, AuditRecorder } from "../../../src/features/audit/types.js";
import type { DbTx } from "../../../src/types/global.js";
import { type DatabaseCall, dbMock } from "../../helpers/boundaries.js";
import { cellInputs, radioTables, storedCell } from "../../helpers/cellWriteFixtures.js";
import { readDate } from "../../helpers/readFixtures.js";
import { stationRow } from "../../helpers/stationFixtures.js";

function auditEntry(input: Pick<AuditEntry, "id" | "entity" | "op" | "record_id" | "old_values" | "new_values">): AuditEntry {
  return { operation_id: 7, station_id: 1, metadata: null, createdAt: readDate, ...input };
}

function flatCell({ cell, gsm, umts, lte, nr }: ReturnType<typeof storedCell>) {
  return { ...cell, gsm, umts, lte, nr };
}

function emptyState() {
  return {
    affectedStationIds: new Set<number>(),
    cellChanges: new Map(),
    sequenceTables: new Set<never>(),
    sectorIdRemap: new Map<number, number>(),
    touchedLocationIds: new Set<number>(),
    indirectlyRevertedEntryIds: new Set<number>(),
  };
}

function restoresPlacement({ operation, table, values }: DatabaseCall): boolean {
  return (
    operation === "update" &&
    table === "stations" &&
    typeof values === "object" &&
    values !== null &&
    "location_id" in values &&
    values.location_id === 1
  );
}

function readsCountryFeatures({ operation, table, selection }: DatabaseCall): boolean {
  return (
    operation === "select" && table === "stations" && typeof selection === "object" && selection !== null && "psc" in selection && "bsic" in selection
  );
}

describe("applyRevertPlan country features", () => {
  it.each([
    { rat: "gsm", field: "bsic", enabled: true },
    { rat: "umts", field: "psc", enabled: true },
    { rat: "gsm", field: "bsic", enabled: false },
    { rat: "umts", field: "psc", enabled: false },
  ] as const)("uses the restored country's $field policy for deleted and updated $rat cells (enabled: $enabled)", async ({ rat, field, enabled }) => {
    const originalInput = rat === "gsm" ? { ...cellInputs.gsm, bsic: 7 } : { ...cellInputs.umts, psc: 7 };
    const currentInput = rat === "gsm" ? { ...cellInputs.gsm, bsic: 19 } : { ...cellInputs.umts, psc: 19 };
    const deleted = storedCell(originalInput, 11);
    const updatedBefore = storedCell(originalInput, 12);
    const updatedCurrent = storedCell(currentInput, 12);
    const updatedAfter = enabled ? updatedBefore : updatedCurrent;
    const currentStation = stationRow({ id: 1, location_id: 2 });
    const restoredStation = stationRow({ id: 1, location_id: 1 });
    const entries = [
      auditEntry({ id: 101, entity: "stations", op: "update", record_id: "1", old_values: restoredStation, new_values: currentStation }),
      auditEntry({
        id: 102,
        entity: "cells",
        op: "delete",
        record_id: "11",
        old_values: { ...deleted.cell, details: deleted.radio },
        new_values: null,
      }),
      auditEntry({
        id: 103,
        entity: "cells",
        op: "update",
        record_id: "12",
        old_values: { ...updatedBefore.cell, details: updatedBefore.radio },
        new_values: { ...updatedCurrent.cell, details: updatedCurrent.radio },
      }),
    ];
    const tx = dbMock as unknown as DbTx;
    const context: StrategyContext = { tx, pendingInserts: new Map(), selectedEntries: entries, operationEntries: entries };
    const audit: AuditRecorder = {
      operationId: 8,
      tx,
      entryMetadata: null,
      log: vi.fn(async () => undefined),
      logMany: vi.fn(async () => undefined),
      withEntryMetadata: () => audit,
    };
    dbMock.enqueueFor("select", "stations", [currentStation], [{ id: 1 }], [restoredStation]);
    dbMock.query.locations.findFirst.mockResolvedValue({ id: 1 });
    dbMock.query.cells.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([flatCell(updatedCurrent)])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([flatCell(updatedAfter)])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([flatCell(deleted)]);
    dbMock.enqueueFor("select", "bands", [{ id: originalInput.bandId }]);
    dbMock.enqueueFor("insert", "cells", []);
    dbMock.enqueueFor("insert", getTableName(radioTables[rat]), [deleted.radio]);
    dbMock.enqueueFor("update", "cells", []);
    dbMock.enqueueFor("update", getTableName(radioTables[rat]), [updatedAfter.radio]);
    dbMock.enqueueFor("update", "stations", [], []);
    dbMock.enqueueFor("execute", undefined, []);
    dbMock.enqueueFor("select", "cells", [], [], []);
    function finalCountryEnabled(): boolean {
      return dbMock.calls.some(restoresPlacement) ? enabled : !enabled;
    }
    dbMock.enqueueCountryFeatures("stations", [
      {
        stationId: 1,
        structureOwnerProposals: false,
        get psc() {
          return finalCountryEnabled();
        },
        get bsic() {
          return finalCountryEnabled();
        },
      },
    ]);

    const plans = [
      await planStationRevert(context, entries[0]!),
      await planCellRevert(context, entries[1]!),
      await planCellRevert(context, entries[2]!),
    ];
    expect(plans.flatMap(({ conflicts }) => conflicts)).toEqual([]);
    await applyRevertPlan(tx, audit, plans, false);

    const radioTable = getTableName(radioTables[rat]);
    const inserted = dbMock.calls.find(({ operation, table }) => operation === "insert" && table === radioTable);
    const updated = dbMock.calls.find(({ operation, table }) => operation === "update" && table === radioTable);
    expect(inserted?.values).toMatchObject({ [field]: enabled ? 7 : undefined });
    expect(updated?.values).toMatchObject({ [field]: enabled ? 7 : undefined });
    expect(updatedCurrent.radio).toMatchObject({ [field]: 19 });
    expect(dbMock.calls.filter(readsCountryFeatures)).toHaveLength(1);
    const placementIndex = dbMock.calls.findIndex(restoresPlacement);
    const parentIndex = dbMock.calls.findIndex(({ operation, table }) => operation === "insert" && table === "cells");
    expect(parentIndex).toBeLessThan(placementIndex);
    expect(dbMock.calls.findIndex(readsCountryFeatures)).toBeGreaterThan(placementIndex);
  });
});

describe("planCellRevert of a cell's networks", () => {
  const before = storedCell(cellInputs.lte, 12);
  const update = (oldCodes: string[], newCodes: string[]) =>
    auditEntry({
      id: 201,
      entity: "cells",
      op: "update",
      record_id: "12",
      old_values: { ...before.cell, details: before.radio, plmns: oldCodes },
      new_values: { ...before.cell, details: before.radio, plmns: newCodes },
    });
  const contextOf = (entry: AuditEntry): StrategyContext => ({
    tx: dbMock as unknown as DbTx,
    pendingInserts: new Map(),
    selectedEntries: [entry],
    operationEntries: [entry],
  });

  it("writes the earlier extra codes back", async () => {
    const entry = update(["23420"], []);
    dbMock.query.cells.findMany.mockResolvedValueOnce([flatCell(before)]);
    dbMock.enqueueFor("select", "plmns", [{ id: 2, code: "23420", countryCode: "GB" }], [{ id: 2, code: "23420", countryCode: "GB" }]);
    dbMock.enqueueFor("select", "stations", [{ operatorId: 1, countryCode: "GB" }]);
    dbMock.enqueueNetworks([{ ownerCode: "23415" }]);
    dbMock.enqueueFor("delete", "cell_plmns", []);
    dbMock.enqueueFor("insert", "cell_plmns", []);
    dbMock.enqueueFor("update", "cells", []);

    const plan = await planCellRevert(contextOf(entry), entry);
    expect(plan.conflicts).toEqual([]);
    await plan.actions[0]!.run(dbMock as unknown as DbTx, emptyState());

    expect(dbMock.calls.find((call) => call.operation === "insert" && call.table === "cell_plmns")?.values).toEqual([{ cellId: 12, plmnId: 2 }]);
  });

  it("reports a stale cell when its networks changed since", async () => {
    const entry = update([], ["23420"]);
    dbMock.query.cells.findMany.mockResolvedValueOnce([flatCell(before)]);

    const plan = await planCellRevert(contextOf(entry), entry);
    expect(plan.conflicts).toEqual([expect.objectContaining({ kind: "stale", fields: [{ field: "plmns", expected: ["23420"], current: [] }] })]);
  });

  it("reports a code that no longer exists", async () => {
    const entry = update(["23420"], []);
    dbMock.query.cells.findMany.mockResolvedValueOnce([flatCell(before)]);
    dbMock.enqueueFor("select", "plmns", []);

    const plan = await planCellRevert(contextOf(entry), entry);
    expect(plan.conflicts).toEqual([expect.objectContaining({ kind: "fk_missing", message: "The network code 23420 no longer exists" })]);
  });

  it("leaves the networks alone for an entry written before they were recorded", async () => {
    const entry = auditEntry({
      id: 202,
      entity: "cells",
      op: "update",
      record_id: "12",
      old_values: { ...before.cell, notes: "Old", details: before.radio },
      new_values: { ...before.cell, details: before.radio },
    });
    dbMock.query.cells.findMany.mockResolvedValueOnce([flatCell(before)]);

    const plan = await planCellRevert(contextOf(entry), entry);
    expect(plan.conflicts).toEqual([]);
    expect(dbMock.calls.some((call) => call.table === "plmns")).toBe(false);
  });
});

describe("planCellRevert edit time", () => {
  const before = storedCell(cellInputs.lte, 12);
  const snapshot = { ...before.cell, details: before.radio };

  async function revertedCellWrite(entry: AuditEntry, operation: "insert" | "update"): Promise<unknown> {
    const tx = dbMock as unknown as DbTx;
    const plan = await planCellRevert({ tx, pendingInserts: new Map(), selectedEntries: [entry], operationEntries: [entry] }, entry);
    expect(plan.conflicts).toEqual([]);
    await plan.actions[0]!.run(tx, emptyState());
    return dbMock.calls.find((call) => call.operation === operation && call.table === "cells")?.values;
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2099-01-12T10:00:00.000Z") });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("marks a restored cell as edited now", async () => {
    dbMock.query.cells.findMany.mockResolvedValueOnce([]);
    dbMock.enqueueFor("select", "bands", [{ id: before.cell.band_id }]);
    dbMock.enqueueFor("select", "stations", [{ id: 1 }]);
    dbMock.enqueueFor("insert", "cells", []);
    const entry = auditEntry({ id: 211, entity: "cells", op: "delete", record_id: "12", old_values: snapshot, new_values: null });

    expect(await revertedCellWrite(entry, "insert")).toMatchObject({ id: 12, updatedAt: new Date() });
  });

  it("marks a cell as edited now when only its details go back", async () => {
    dbMock.query.cells.findMany.mockResolvedValueOnce([flatCell(before)]);
    dbMock.enqueueFor("update", "cells", []);
    dbMock.enqueueCountryFeatures("stations", [{ stationId: 1, structureOwnerProposals: false, psc: false, bsic: false }]);
    dbMock.enqueueFor("update", "lte_cells", [before.radio]);
    const old_values = { ...snapshot, details: { ...before.radio, clid: 18 } };
    const entry = auditEntry({ id: 212, entity: "cells", op: "update", record_id: "12", old_values, new_values: snapshot });

    expect(await revertedCellWrite(entry, "update")).toEqual({ updatedAt: new Date() });
  });
});

describe("planCellRevert of an entry that recorded the E-GSM flag", () => {
  const bandRow = { value: 900, rat: "GSM", duplex: null, variant: "commercial" };
  const gsmBands = [
    { ...bandRow, id: 1, name: "GSM 900", code: "P-GSM900" },
    { ...bandRow, id: 9, name: "E-GSM 900", code: "E-GSM900" },
  ];
  const plain = storedCell(cellInputs.gsm, 12);
  const extended = storedCell({ ...cellInputs.gsm, bandId: 9 }, 12);
  const recorded = (e_gsm: boolean, lac = 1) => ({ ...plain.cell, details: { ...plain.radio, lac, e_gsm }, plmns: [] });
  const contextOf = (entry: AuditEntry): StrategyContext => ({
    tx: dbMock as unknown as DbTx,
    pendingInserts: new Map(),
    selectedEntries: [entry],
    operationEntries: [entry],
  });

  it("restores a deleted E-GSM cell onto E-GSM 900", async () => {
    const entry = auditEntry({ id: 301, entity: "cells", op: "delete", record_id: "12", old_values: recorded(true), new_values: null });
    dbMock.query.cells.findMany.mockResolvedValueOnce([]);
    dbMock.enqueueFor("select", "bands", gsmBands, [{ id: 9 }]);
    dbMock.enqueueFor("select", "stations", [{ id: 1 }]);
    dbMock.enqueueFor("insert", "cells", []);

    const plan = await planCellRevert(contextOf(entry), entry);
    expect(plan.conflicts).toEqual([]);
    await plan.actions[0]!.run(dbMock as unknown as DbTx, emptyState());

    expect(dbMock.calls.find((call) => call.operation === "insert" && call.table === "cells")?.values).toMatchObject({ id: 12, band_id: 9 });
  });

  it.each([
    ["off", false, true, extended, 1],
    ["onto", true, false, plain, 9],
  ])("reverts an edit of only the flag by moving the cell %s E-GSM 900", async (_, before, after, current, bandId) => {
    const entry = auditEntry({
      id: 302,
      entity: "cells",
      op: "update",
      record_id: "12",
      old_values: recorded(before),
      new_values: recorded(after),
    });
    dbMock.query.cells.findMany.mockResolvedValueOnce([flatCell(current)]);
    dbMock.enqueueFor("select", "bands", gsmBands, [{ id: bandId }]);
    dbMock.enqueueFor("update", "cells", []);

    const plan = await planCellRevert(contextOf(entry), entry);
    expect(plan.conflicts).toEqual([]);
    await plan.actions[0]!.run(dbMock as unknown as DbTx, emptyState());

    expect(dbMock.calls.find((call) => call.operation === "update" && call.table === "cells")?.values).toMatchObject({ band_id: bandId });
    expect(dbMock.calls.some((call) => call.operation === "update" && call.table === "gsm_cells")).toBe(false);
  });

  it("finds no stale band in an edit recorded on GSM 900 with the flag, now on E-GSM 900", async () => {
    const entry = auditEntry({
      id: 303,
      entity: "cells",
      op: "update",
      record_id: "12",
      old_values: recorded(true, 5),
      new_values: recorded(true),
    });
    dbMock.query.cells.findMany.mockResolvedValueOnce([flatCell(extended)]);
    dbMock.enqueueFor("select", "bands", gsmBands);

    expect((await planCellRevert(contextOf(entry), entry)).conflicts).toEqual([]);
  });

  it("finds no change since a create recorded on GSM 900 with the flag, now on E-GSM 900", async () => {
    const { cell_id: _cellId, ...radio } = plain.radio;
    const created = { ...plain.cell, details: { ...radio, e_gsm: true }, plmns: [] };
    const entry = auditEntry({ id: 304, entity: "cells", op: "create", record_id: "12", old_values: null, new_values: created });
    dbMock.query.cells.findMany.mockResolvedValueOnce([flatCell(extended)]);
    dbMock.enqueueFor("select", "bands", gsmBands);
    dbMock.enqueueFor("select", "proposed_cells", [{ value: 0 }]);

    expect((await planCellRevert(contextOf(entry), entry)).conflicts).toEqual([]);
  });
});

describe("planStationRevert of a deactivation", () => {
  const active = stationRow({ id: 1, status: "published" });
  const deactivated = stationRow({ id: 1, status: "inactive" });
  const entry = auditEntry({ id: 301, entity: "stations", op: "update", record_id: "1", old_values: active, new_values: deactivated });
  const tx = dbMock as unknown as DbTx;
  const audit: AuditRecorder = {
    operationId: 8,
    tx,
    entryMetadata: null,
    log: vi.fn(async () => undefined),
    logMany: vi.fn(async () => undefined),
    withEntryMetadata: () => audit,
  };
  const storedLte = {
    id: 12,
    rat: "LTE",
    gsm: null,
    umts: null,
    lte: { enbid: 100, clid: 1 },
    nr: null,
    plmns: [],
    station: { operator_id: 7, status: "published", operator: { id: 7, plmns: [{ code: "26002" }] } },
  };

  it("reports a cell identity an active station took meanwhile as a revert conflict", async () => {
    dbMock.enqueueFor("select", "stations", [deactivated], [{ ...deactivated, status: "published" }]);
    const plan = await planStationRevert({ tx, pendingInserts: new Map(), selectedEntries: [entry], operationEntries: [entry] }, entry);
    expect(plan.conflicts).toEqual([]);
    dbMock.query.cells.findMany.mockResolvedValueOnce([storedLte]);
    dbMock.enqueueFor("execute", undefined, []);
    dbMock.enqueueFor("select", "lte_cells", [{ enbid: 100, clid: 1 }]);

    await expect(plan.finalize(tx, audit, emptyState())).rejects.toMatchObject({
      code: "CONFLICT",
      details: [
        {
          entry_id: 301,
          kind: "unique_violation",
          message: "An LTE cell with eNBID 100 and CLID 1 already exists on one of the cell's networks",
        },
      ],
    });
    expect(dbMock.query.cells.findMany.mock.calls[0]?.[0]).toMatchObject({ where: { OR: [{ id: { in: [] } }, { station_id: 1 }] } });
  });
});

describe("planStationRevert of a host link", () => {
  const hosted = stationRow({ id: 1, location_id: 2, ran_host_station_id: 4 });
  const cleared = stationRow({ id: 1, location_id: 2, ran_host_station_id: null });
  const entry = auditEntry({ id: 401, entity: "stations", op: "update", record_id: "1", old_values: hosted, new_values: cleared });
  const tx = dbMock as unknown as DbTx;
  const context: StrategyContext = { tx, pendingInserts: new Map(), selectedEntries: [entry], operationEntries: [entry] };

  it("restores the host while it still exists", async () => {
    dbMock.enqueueFor("select", "stations", [cleared]);
    dbMock.query.stations.findFirst.mockResolvedValueOnce({ id: 4 });
    dbMock.enqueueFor("update", "stations", []);

    const plan = await planStationRevert(context, entry);
    expect(plan.conflicts).toEqual([]);
    await plan.actions[0]!.run(tx, emptyState());

    expect(dbMock.calls.find((call) => call.operation === "update" && call.table === "stations")?.values).toMatchObject({ ran_host_station_id: 4 });
  });

  it("clears a restored host link that no longer fits, after logging the reverted station", async () => {
    const audit: AuditRecorder = {
      operationId: 8,
      tx,
      entryMetadata: null,
      log: vi.fn(async () => undefined),
      logMany: vi.fn(async () => undefined),
      withEntryMetadata: () => audit,
    };
    dbMock.enqueueFor("select", "stations", [cleared]);
    dbMock.query.stations.findFirst.mockResolvedValueOnce({ id: 4 });
    dbMock.enqueueFor("update", "stations", [], [], [cleared]);
    dbMock.enqueueFor("select", "stations", [hosted], [hosted]);
    dbMock.enqueueHostLinks([
      { id: 1, locationId: 2, operatorId: 10, hostStationId: 4, countryCode: "GB", longitude: 21, latitude: 52 },
      { id: 4, locationId: 3, operatorId: 40, hostStationId: null, countryCode: "GB", longitude: 21.1, latitude: 52.1 },
    ]);

    await applyRevertPlan(tx, audit, [await planStationRevert(context, entry)], false);

    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ recordId: 1, new: expect.objectContaining({ ran_host_station_id: 4 }) }));
    expect(audit.logMany).toHaveBeenCalledWith([
      expect.objectContaining({
        recordId: 1,
        old: expect.objectContaining({ ran_host_station_id: 4 }),
        new: expect.objectContaining({ ran_host_station_id: null }),
      }),
    ]);
    expect(vi.mocked(audit.log).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(audit.logMany).mock.invocationCallOrder[0]!);
  });

  it("offers to drop a host that no longer exists and then leaves the station without one", async () => {
    dbMock.enqueueFor("select", "stations", [cleared]);
    dbMock.query.stations.findFirst.mockResolvedValueOnce(undefined);
    dbMock.enqueueFor("update", "stations", []);

    const plan = await planStationRevert(context, entry);
    expect(plan.conflicts).toEqual([
      expect.objectContaining({
        kind: "fk_missing",
        message: "The original host station no longer exists",
        forceResolution: "drop_field",
        nullableField: "ran_host_station_id",
      }),
    ]);
    plan.droppedFields.add("ran_host_station_id");
    await plan.actions[0]!.run(tx, emptyState());

    expect(dbMock.calls.find((call) => call.operation === "update" && call.table === "stations")?.values).toMatchObject({
      ran_host_station_id: null,
    });
  });
});
