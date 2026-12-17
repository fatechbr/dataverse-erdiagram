/**
 * Y position (relative to the node box) for a column's relationship handle.
 * The columns live in a scrollable list, so a row scrolled out of view would put its handle (and the line that
 * ends there) far below or above the table. The position is clamped to the visible part of the list.
 */
export function clampHandleY(listTop: number, rowMid: number, scrollTop: number, viewHeight: number, pad = 6): number {
  const visible = rowMid - scrollTop;
  return listTop + Math.min(Math.max(visible, pad), Math.max(viewHeight - pad, pad));
}
