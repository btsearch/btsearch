import { SECTOR_DIRECTION_MAX_SPREAD_DEGREES, clusterMeasuredBearings } from "@openbts/shared/geo";
import { describe, expect, it } from "vitest";

type Cell = { id: number; bearingDeg: number | null | undefined };

function cellsAt(...bearings: (number | null | undefined)[]): Cell[] {
  return bearings.map((bearingDeg, index) => ({ id: index + 1, bearingDeg }));
}

function directionsOf(cells: readonly Cell[]) {
  return clusterMeasuredBearings(cells, (cell) => cell.bearingDeg).map(({ bearing, members }) => ({
    bearing: Number(bearing.toFixed(6)) % 360,
    ids: members.map((cell) => cell.id).toSorted((a, b) => a - b),
  }));
}

describe("the measured directions", () => {
  it("join cells within 30 degrees at their mean bearing, sorted by bearing, and leave out cells without one", () => {
    expect(directionsOf(cellsAt(250, 100, null, 120, 230, undefined))).toEqual([
      { bearing: 110, ids: [2, 4] },
      { bearing: 240, ids: [1, 5] },
    ]);
  });

  it("join cells across north at their circular mean", () => {
    expect(directionsOf(cellsAt(350, 10, 180))).toEqual([
      { bearing: 0, ids: [1, 2] },
      { bearing: 180, ids: [3] },
    ]);
    expect(directionsOf(cellsAt(-10, 370))).toEqual([{ bearing: 0, ids: [1, 2] }]);
  });

  it("never spread wider than 30 degrees, splitting a chain at its widest gap", () => {
    expect(directionsOf(cellsAt(0, 25, 35))).toEqual([
      { bearing: 0, ids: [1] },
      { bearing: 30, ids: [2, 3] },
    ]);
    expect(directionsOf(cellsAt(0, 30))).toEqual([{ bearing: 15, ids: [1, 2] }]);
  });

  it("come out the same whatever the order of the cells", () => {
    const cells = cellsAt(355, 12, 40, 41, 75, 100, 128, 200, 229, 230, 300, 301, 330);
    const expected = directionsOf(cells);

    expect(directionsOf(cells.toReversed())).toEqual(expected);
    expect(directionsOf([...cells.slice(5), ...cells.slice(0, 5)])).toEqual(expected);
  });

  it("come in the order of their smallest bearing, so a direction across north is first by its bearing past north", () => {
    expect(directionsOf(cellsAt(180, 350, 9))).toEqual([
      { bearing: 359.5, ids: [2, 3] },
      { bearing: 180, ids: [1] },
    ]);
  });

  it("can be kept narrower, as sector azimuths are", () => {
    const groupsOf = (bearings: number[], spread?: number) =>
      clusterMeasuredBearings(bearings, (bearing) => bearing, spread).map(({ members }) => members);

    expect(groupsOf([100, 115, 130, 145])).toEqual([[100], [115, 130, 145]]);
    expect(groupsOf([100, 115, 130, 145], SECTOR_DIRECTION_MAX_SPREAD_DEGREES)).toEqual([[100], [115], [130, 145]]);
    expect(groupsOf([121, 120, 1, 359], SECTOR_DIRECTION_MAX_SPREAD_DEGREES)).toEqual([
      [359, 1],
      [120, 121],
    ]);
  });

  it("are none without a bearing", () => {
    expect(clusterMeasuredBearings(cellsAt(null, undefined), (cell) => cell.bearingDeg)).toEqual([]);
  });
});
