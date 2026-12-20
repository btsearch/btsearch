import { describe, expect, it } from "vitest";

import type { BandRow } from "../../../src/features/bands/serialize.js";
import { fromLegacyCell, loadLegacyGsmBands, toLegacyCell } from "../../../src/features/cells/legacyGsm.js";
import { dbMock } from "../../helpers/boundaries.js";

const P_GSM900: BandRow = { id: 1, value: 900, rat: "GSM", name: "GSM 900", duplex: null, variant: "commercial", code: "P-GSM900" };
const E_GSM900: BandRow = { ...P_GSM900, id: 9, name: "E-GSM 900", code: "E-GSM900" };
const DCS1800: BandRow = { ...P_GSM900, id: 5, value: 1800, name: "GSM 1800", code: "DCS1800" };
const gsmBands = { pGsm: P_GSM900, eGsm: E_GSM900 };
const identity = { lac: 1, cid: 2 };

describe("toLegacyCell", () => {
  it("answers an E-GSM cell as GSM 900 with the flag, by its band or by its band id", () => {
    expect(toLegacyCell({ rat: "GSM", band: E_GSM900, gsm: identity }, gsmBands)).toEqual({
      rat: "GSM",
      band: P_GSM900,
      gsm: { ...identity, e_gsm: true },
    });
    expect(toLegacyCell({ rat: "GSM", band_id: 9, details: identity }, gsmBands)).toEqual({
      rat: "GSM",
      band_id: 1,
      details: { ...identity, e_gsm: true },
    });
  });

  it("answers any other GSM cell without the flag and on its own band", () => {
    expect(toLegacyCell({ rat: "GSM", band: DCS1800, gsm: identity }, gsmBands)).toEqual({
      rat: "GSM",
      band: DCS1800,
      gsm: { ...identity, e_gsm: false },
    });
  });

  it("keeps the flag an old audit snapshot recorded", () => {
    const recorded = { rat: "GSM", band_id: 1, details: { ...identity, e_gsm: true } };
    expect(toLegacyCell(recorded, gsmBands)).toEqual(recorded);
  });

  it("leaves the other technologies alone", () => {
    const lte = { rat: "LTE", band_id: 3, details: { enbid: 1, clid: 1 } };
    expect(toLegacyCell(lte, gsmBands)).toBe(lte);
  });
});

describe("fromLegacyCell", () => {
  it.each([
    ["true", 1, true, 9],
    ["false", 9, false, 1],
    ["null", 1, null, 1],
    ["left out", 1, undefined, 1],
    ["true on GSM 1800", 5, true, 5],
  ])("picks the band of a new cell with e_gsm %s", (_, band_id, e_gsm, expected) => {
    expect(fromLegacyCell({ rat: "GSM", band_id, details: { ...identity, e_gsm } }, gsmBands)).toEqual({
      rat: "GSM",
      band_id: expected,
      details: identity,
    });
  });

  it.each([
    ["the flag alone moves a cell to E-GSM", 1, { details: { e_gsm: true } }, { band_id: 9, details: {} }],
    ["the flag alone moves a cell off E-GSM", 9, { details: { e_gsm: false } }, { band_id: 1, details: {} }],
    ["GSM 900 alone leaves an E-GSM cell where it is", 9, { band_id: 1 }, { band_id: 9 }],
    ["GSM 900 alone means plain GSM 900 for a cell of another band", 5, { band_id: 1 }, { band_id: 1 }],
    ["another band wins over the stored E-GSM", 9, { band_id: 5 }, { band_id: 5 }],
    ["the flag does nothing on GSM 1800", 5, { details: { e_gsm: true } }, { details: {} }],
    ["a change of neither leaves the band out", 9, { details: { lac: 7 } }, { details: { lac: 7 } }],
  ])("%s", (_, storedBandId, change, expected) => {
    expect(fromLegacyCell(change, gsmBands, { rat: "GSM", band_id: storedBandId })).toEqual(expected);
  });

  it("leaves a flag of the wrong type for the validation to refuse", () => {
    const change = { details: { e_gsm: "yes" } };
    expect(fromLegacyCell(change, gsmBands, { rat: "GSM", band_id: 1 })).toBe(change);
  });

  it("leaves a cell of another technology alone", () => {
    const change = { band_id: 1, details: { e_gsm: true } };
    expect(fromLegacyCell(change, gsmBands, { rat: "LTE", band_id: 3 })).toBe(change);
  });
});

describe("loadLegacyGsmBands", () => {
  it("looks the two bands up once for cells that may need them", async () => {
    dbMock.enqueueFor("select", "bands", [E_GSM900, P_GSM900]);
    expect(
      await loadLegacyGsmBands([
        { rat: "GSM", band_id: 1 },
        { rat: "GSM", band: E_GSM900 },
      ]),
    ).toEqual(gsmBands);
    expect(dbMock.calls.filter((call) => call.table === "bands")).toHaveLength(1);
  });

  it("looks nothing up for cells known to be on other bands", async () => {
    expect(
      await loadLegacyGsmBands([
        { rat: "GSM", band: P_GSM900 },
        { rat: "LTE", band_id: 3 },
      ]),
    ).toEqual({});
    expect(dbMock.calls).toEqual([]);
  });
});
