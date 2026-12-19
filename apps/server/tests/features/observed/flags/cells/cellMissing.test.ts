import { knownGnbidLength } from "@openbts/country-packs";
import { cellApplySchema } from "@openbts/shared/contract";
import { describe, expect, it } from "vitest";

import type { BandRow } from "../../../../../src/features/bands/serialize.js";
import type { KnownPlmns } from "../../../../../src/features/cells/networkWrites.js";
import {
  type MissingCellInput,
  type SiteCell,
  findMissingCells,
  raiseMissingCellFlags,
  siteStationKey,
} from "../../../../../src/features/observed/flags/cells/cellMissing.js";
import type { StationCellType } from "../../../../../src/features/observed/flags/cells/newCell.js";

const STATION_ID = 40077;
const SITE_ID = 9205;
const PLUS = "26001";
const PLAY = "26006";
const ORANGE = "26003";
const VODAFONE = "23415";
const O2 = "23410";
const EE = "23430";
const ANIA = 0b01n;
const BOTH = 0b11n;
const B20: BandRow = { id: 20, value: 800, rat: "LTE", name: "LTE800", duplex: "FDD", variant: "commercial", code: "B20" };
const N78: BandRow = { id: 78, value: 3500, rat: "NR", name: "NR3500", duplex: "TDD", variant: "commercial", code: "n78" };
const OWN_SITE = new Set([siteStationKey(SITE_ID, STATION_ID)]);
const SEEN_SINCE = "2026-07-27";

const known: KnownPlmns = new Map([
  [PLUS, { id: 1, code: PLUS, countryCode: "PL" }],
  [PLAY, { id: 6, code: PLAY, countryCode: "PL" }],
  [ORANGE, { id: 3, code: ORANGE, countryCode: "PL" }],
  [VODAFONE, { id: 7, code: VODAFONE, countryCode: "GB" }],
  [O2, { id: 8, code: O2, countryCode: "GB" }],
  [EE, { id: 9, code: EE, countryCode: "GB" }],
]);

function siteCell(overrides: Partial<SiteCell> = {}): SiteCell {
  return {
    id: 50411,
    plmn: PLUS,
    rat: "LTE",
    cellKey: 123456 * 256 + 3,
    observedSiteId: SITE_ID,
    stationId: STATION_ID,
    countryCode: "PL",
    isConfirmed: true,
    isCopy: false,
    isHandLinked: false,
    matchedCellId: null,
    networkMatch: null,
    samples: 64,
    people: 3,
    lastSeenOn: "2026-10-20",
    ...overrides,
  };
}

function listing(plmn: string, contributorBits: bigint) {
  return { observedCellId: 50411, observedSiteId: SITE_ID, plmn, sampleCount: 20, contributorBits, lastSeenOn: "2026-10-20" };
}

function seen(field: "areaCode" | "pci" | "channel", value: number, observedCellId = 50411, contributorBits = BOTH) {
  return { observedCellId, observedSiteId: SITE_ID, field, value, sampleCount: 20, contributorBits, lastSeenOn: "2026-10-20" };
}

type RaiseOptions = {
  ownerCode?: string;
  countryCode?: string;
  planBands?: BandRow[];
  listedNetworks?: MissingCellInput["listedNetworks"];
  cellTypes?: StationCellType[];
};

function raise(
  cells: SiteCell[],
  values: MissingCellInput["values"],
  { ownerCode = PLUS, countryCode = "PL", planBands = [B20], listedNetworks = [], cellTypes = [] }: RaiseOptions = {},
) {
  return raiseMissingCellFlags({
    cells: findMissingCells(cells, OWN_SITE, SEEN_SINCE),
    values,
    listedNetworks,
    stations: new Map([[STATION_ID, { ownerCode, countryCode, planBands, cellTypes }]]),
    context: { known, gnbidLengths: new Map([[PLAY, knownGnbidLength("260", "06") ?? 0]]) },
  });
}

describe("cellMissing", () => {
  const lteValues = [seen("areaCode", 52010), seen("pci", 214), seen("channel", 6300)];

  it("opens for a confirmed LTE cell on a matched eNB, with a create item POST /cells/apply takes as it is", () => {
    const [flag, ...others] = raise([siteCell()], lteValues);

    expect(others).toEqual([]);
    expect(flag).toEqual({
      kind: "cellMissing",
      subjectKey: `observedCell:${PLUS}:LTE:${123456 * 256 + 3}`,
      refs: { observedCellId: 50411, observedSiteId: SITE_ID, stationId: STATION_ID },
      evidence: { samples: 64, people: 3, lastSeenOn: "2026-10-20" },
      suggestion: {
        cells: [
          {
            action: "create",
            rat: "lte",
            bandId: B20.id,
            tac: 52010,
            enbid: 123456,
            clid: 3,
            pci: 214,
            earfcn: 6300,
            plmns: [PLUS],
            cellType: "macro",
          },
        ],
      },
      measure: { people: 3 },
    });
    expect(cellApplySchema.safeParse({ stationId: STATION_ID, cells: flag?.suggestion.cells, observationFlagIds: [4101] }).success).toBe(true);
  });

  it("cuts a Play NR cell with its 28-bit gNB ID", () => {
    const nci = 1234567 * 2 ** 8 + 5;
    const values = [seen("pci", 400, 50420), seen("channel", 640000, 50420)];
    const [flag] = raise([siteCell({ id: 50420, plmn: PLAY, rat: "NR", cellKey: nci })], values, { ownerCode: PLAY, planBands: [N78] });

    expect(flag?.suggestion.cells).toEqual([
      {
        action: "create",
        rat: "nr",
        bandId: N78.id,
        mode: "sa",
        tac: null,
        gnbid: 1234567,
        gnbidLength: 28,
        clid: 5,
        pci: 400,
        arfcn: 640000,
        plmns: [PLAY],
        cellType: "macro",
      },
    ]);
    expect(cellApplySchema.safeParse({ stationId: STATION_ID, cells: flag?.suggestion.cells, observationFlagIds: [4101] }).success).toBe(true);
  });

  it("lists the owner's main code first, then the known networks read in the confirmed cell's list, by one person too", () => {
    const listedNetworks = [listing(O2, BOTH), listing(EE, ANIA), listing(ORANGE, BOTH), listing("23499", BOTH)];
    const [flag] = raise([siteCell({ plmn: VODAFONE, countryCode: "GB" })], lteValues, { ownerCode: VODAFONE, countryCode: "GB", listedNetworks });

    expect(flag?.suggestion.cells).toMatchObject([{ plmns: [VODAFONE, O2, EE] }]);
  });

  it("lists only the owner's main code in a country whose pack switches cell networks off", () => {
    const [flag] = raise([siteCell()], lteValues, { listedNetworks: [listing(PLAY, BOTH)] });

    expect(flag?.suggestion.cells).toMatchObject([{ plmns: [PLUS] }]);
  });

  it("opens nothing for a copy, an unconfirmed cell, a partner's cell, a cell of ours, or a site matched only through a partner", () => {
    const left = [
      siteCell({ isCopy: true }),
      siteCell({ isConfirmed: false }),
      siteCell({ networkMatch: "partner" }),
      siteCell({ matchedCellId: 880345, networkMatch: "own" }),
    ];
    expect(raise(left, lteValues)).toEqual([]);
    expect(findMissingCells([siteCell()], new Set(), SEEN_SINCE)).toEqual([]);
  });

  it("opens for a confirmed cell on a site an editor linked to a station with no cells yet, but not for a partner's cell there", () => {
    const linked = [siteCell({ isHandLinked: true }), siteCell({ id: 50412, isHandLinked: true, networkMatch: "partner" })];

    expect(findMissingCells(linked, new Set(), SEEN_SINCE)).toMatchObject([{ id: 50411, stationId: STATION_ID }]);
  });

  it("opens through an editor's link only for a cell of the station owner's own network, not for a partner's network sharing the site", () => {
    const linkedSite = { observedSiteId: SITE_ID + 1, isHandLinked: true };
    const linked = [siteCell(linkedSite), siteCell({ ...linkedSite, id: 50412, plmn: ORANGE })];
    const values = [...lteValues, seen("areaCode", 52011, 50412), seen("pci", 215, 50412), seen("channel", 6300, 50412)];

    expect(raise(linked, values)).toMatchObject([{ refs: { observedCellId: 50411, stationId: STATION_ID } }]);
  });

  it("fills in a confirmed cell from values only one person read", () => {
    const values = [seen("areaCode", 52010, 50411, ANIA), seen("pci", 214, 50411, ANIA), seen("channel", 6300, 50411, ANIA)];
    const [flag] = raise([siteCell({ people: 1 })], values);

    expect(flag?.suggestion.cells).toEqual([
      { action: "create", rat: "lte", bandId: B20.id, tac: 52010, enbid: 123456, clid: 3, pci: 214, earfcn: 6300, plmns: [PLUS], cellType: "macro" },
    ]);
  });

  it("gives the new cell the type the station's cells of its technology share", () => {
    const cellTypes: StationCellType[] = [
      { rat: "LTE", cellType: "micro" },
      { rat: "NR", cellType: "macro" },
    ];
    const [flag] = raise([siteCell()], lteValues, { cellTypes });

    expect(flag?.suggestion.cells).toMatchObject([{ rat: "lte", cellType: "micro" }]);
    expect(cellApplySchema.safeParse({ stationId: STATION_ID, cells: flag?.suggestion.cells, observationFlagIds: [4101] }).success).toBe(true);
  });

  it("gives it the type all the station's cells share when the station has no cells of its technology", () => {
    const cellTypes: StationCellType[] = [
      { rat: "GSM", cellType: "macro" },
      { rat: "UMTS", cellType: "macro" },
    ];
    const [flag] = raise([siteCell()], lteValues, { cellTypes });

    expect(flag?.suggestion.cells).toMatchObject([{ cellType: "macro" }]);
  });

  it("makes it a macro cell when the station has no cells", () => {
    const [flag] = raise([siteCell()], lteValues, { cellTypes: [] });

    expect(flag?.suggestion.cells).toMatchObject([{ cellType: "macro" }]);
  });

  it.each<{ name: string; cellTypes: StationCellType[] }>([
    {
      name: "mixed types",
      cellTypes: [
        { rat: "LTE", cellType: "macro" },
        { rat: "LTE", cellType: "pico" },
        { rat: "GSM", cellType: "macro" },
      ],
    },
    {
      name: "untyped cell",
      cellTypes: [
        { rat: "LTE", cellType: null },
        { rat: "NR", cellType: "macro" },
      ],
    },
  ])("leaves the type out when the station's cells of its technology differ or have none: $name", ({ cellTypes }) => {
    const [flag] = raise([siteCell()], lteValues, { cellTypes });

    expect(flag?.suggestion.cells[0]).not.toHaveProperty("cellType");
  });

  it("opens nothing for a cell phones last saw more than 90 days ago, so its open flag resolves", () => {
    expect(raise([siteCell({ lastSeenOn: "2026-07-26" })], lteValues)).toEqual([]);
  });

  it("waits while the channel fits no band of the country's plan", () => {
    expect(raise([siteCell()], lteValues, { planBands: [N78] })).toEqual([]);
  });
});
