/**
 * Y position (relative to the node box) for a column's relationship handle.
 * The columns live in a scrollable list, so a row scrolled out of view would put its handle (and the line that
 * ends there) far below or above the table. The position is clamped to the visible part of the list.
 */
export function clampHandleY(listTop: number, rowMid: number, scrollTop: number, viewHeight: number, pad = 6): number {
  const visible = rowMid - scrollTop;
  return listTop + Math.min(Math.max(visible, pad), Math.max(viewHeight - pad, pad));
}

/**
 * Handle Y for every row at once. Rows that fall outside the visible list are clamped to its edge, and rows clamped to the
 * same edge are stacked `step` px apart (in row order, kept inside the list) so parallel relationships stay distinguishable.
 */
export function spreadHandleYs(
  listTop: number, rows: { name: string; rowMid: number }[], scrollTop: number, viewHeight: number, pad = 6, step = 7,
): Record<string, number> {
  const out: Record<string, number> = {};
  const lo = pad;
  const hi = Math.max(viewHeight - pad, pad);
  let above = 0;
  let below = 0;
  for (const { name, rowMid } of rows) {
    const visible = rowMid - scrollTop;
    let y = visible;
    if (visible < lo) y = Math.min(lo + step * above++, hi);
    else if (visible > hi) y = Math.max(hi - step * below++, lo);
    out[name] = listTop + y;
  }
  return out;
}
