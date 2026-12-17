import test from "node:test";
import assert from "node:assert/strict";
import { clampHandleY, spreadHandleYs } from "../src/lib/handleY.ts";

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
test("parallel off-screen lookups get distinct Y values inside the table", () => {
  const rows = Array.from({ length: 7 }, (_, i) => ({ name: `lk${i}`, rowMid: 900 + i * 40 }));
  const ys = Object.values(spreadHandleYs(listTop, rows, 0, view));
  assert.equal(new Set(ys).size, 7);
  for (const y of ys) assert.ok(y >= listTop && y <= tableBottom, `y=${y} outside table`);
});
test("rows above and below the list are spread separately and visible rows are untouched", () => {
  const ys = spreadHandleYs(listTop, [{ name: "a", rowMid: 100 }, { name: "b", rowMid: 900 }, { name: "c", rowMid: 1000 }, { name: "d", rowMid: 1200 }], 800, view);
  assert.equal(ys.a, listTop + 6);
  assert.equal(ys.d, listTop + 400);
  assert.equal(new Set(Object.values(ys)).size, 4);
});
