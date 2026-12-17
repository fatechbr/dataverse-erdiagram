import test from "node:test";
import assert from "node:assert/strict";
import { clampHandleY } from "../src/lib/handleY.ts";

// contact has ~100 custom columns in a 460px list; the header ends at y=50.
const listTop = 50;
const view = 460;
const tableBottom = listTop + view;

test("row far below the visible list stays on the table edge (was thousands of px below)", () => {
  for (const rowMid of [3000, 2400, 900]) {
    const y = clampHandleY(listTop, rowMid, 0, view);
    assert.ok(y <= tableBottom, `handle y=${y} is below the table (bottom=${tableBottom})`);
  }
});

test("row scrolled above the list stays at the top edge", () => {
  assert.equal(clampHandleY(listTop, 100, 800, view), listTop + 6);
});

test("visible rows keep their real position", () => {
  assert.equal(clampHandleY(listTop, 200, 0, view), 250);
  assert.equal(clampHandleY(listTop, 1200, 1000, view), 250);
});
