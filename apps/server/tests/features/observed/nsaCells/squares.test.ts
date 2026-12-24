import { destinationPoint } from "@openbts/shared/geo";
import { describe, expect, it } from "vitest";

import { countedSquares } from "../../../../src/features/observed/nsaCells/squares.js";
import { type Point, quadkeyOf, tileAt } from "../../../../src/features/observed/tiles/squares.js";

const STATION = { latitude: 52.23, longitude: 21.01 };
const EAST = 90;
const CELL = { id: 11, ...STATION };

function east(meters: number): Point {
  const [latitude, longitude] = destinationPoint(STATION.latitude, STATION.longitude, EAST, meters);
  return { latitude, longitude };
}

function measured(meters: number, overrides: Partial<Parameters<typeof countedSquares>[0][number]> = {}) {
  return {
    cellId: CELL.id,
    bin: quadkeyOf(tileAt(east(meters), 18)),
    sampleCount: 4,
    weightMilli: 4000n,
    levelWsum: 4000n * -9000n,
    contributorBits: 1n,
    firstSeenOn: "2026-12-02",
    lastSeenOn: "2026-12-10",
    isOnTrail: true,
    ...overrides,
  };
}

function binsOf(squares: readonly { bin: number }[]): number[] {
  return squares.map((square) => square.bin);
}

describe("countedSquares", () => {
  it("counts a square within 10 km of the station and none farther away", () => {
    const [near, far] = [measured(9_800), measured(10_200)];

    expect(binsOf(countedSquares([near, far], [CELL], []))).toEqual([near.bin]);
  });

  it("leaves a square to a closer station with the same channel and PCI", () => {
    const [own, taken] = [measured(1_500), measured(2_500)];

    expect(binsOf(countedSquares([own, taken], [CELL], [{ cellId: CELL.id, ...east(4_000) }]))).toEqual([own.bin]);
  });

  it("lets a rival of one cell take nothing from another cell", () => {
    const other = { id: 12, ...STATION };
    const [own, others] = [measured(2_500), measured(2_500, { cellId: other.id })];

    const counted = countedSquares([own, others], [CELL, other], [{ cellId: CELL.id, ...east(3_000) }]);

    expect(counted.map((square) => square.cellId)).toEqual([other.id]);
  });

  it("counts a square for both of two stations in one place", () => {
    expect(countedSquares([measured(500)], [CELL], [{ cellId: CELL.id, ...STATION }])).toHaveLength(1);
  });

  it("leaves out a square no trail passes through", () => {
    expect(countedSquares([measured(500, { isOnTrail: false })], [CELL], [])).toEqual([]);
  });

  it("adds a square's held row to its plain one, and counts a square that only has a held row", () => {
    const plain = measured(500);
    const held = measured(500, {
      sampleCount: 2,
      weightMilli: 1000n,
      levelWsum: 1000n * -10_000n,
      contributorBits: 2n,
      firstSeenOn: "2026-11-30",
      lastSeenOn: "2026-12-05",
    });
    const heldAlone = measured(900, { sampleCount: 7 });

    expect(countedSquares([plain, held, heldAlone], [CELL], [])).toEqual([
      {
        cellId: CELL.id,
        bin: plain.bin,
        sampleCount: 6,
        weightMilli: 5000n,
        levelWsum: -46_000_000n,
        contributorBits: 3n,
        firstSeenOn: "2026-11-30",
        lastSeenOn: "2026-12-10",
      },
      expect.objectContaining({ bin: heldAlone.bin, sampleCount: 7 }),
    ]);
  });
});
