import { BaseEdge, getSmoothStepPath, type Edge, type EdgeProps } from "@xyflow/react";

export type SelfLoopData = { loopIndex: number; loopCount: number };

/** Gap between the table border and the first loop, and between neighbouring loops. */
export const LOOP_BASE = 36;
export const LOOP_STEP = 30;
const LABEL_STEP = 24;

/**
 * Relationship from a table to itself (a lookup column pointing at its own table).
 * Each loop of the same table goes out to the right at its own distance, so parallel self-relationships are drawn
 * apart and stay easy to tell apart and click. The labels are staggered vertically for the same reason.
 */
export function SelfLoopEdge(props: EdgeProps<Edge<SelfLoopData>>) {
  const { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, markerEnd, markerStart, style, label, labelStyle, labelShowBg, labelBgStyle, labelBgPadding, labelBgBorderRadius, interactionWidth } = props;
  const index = data?.loopIndex ?? 0;
  const count = data?.loopCount ?? 1;
  const offset = LOOP_BASE + index * LOOP_STEP;
  const [path] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 10, offset });
  const labelX = Math.max(sourceX, targetX) + offset;
  const labelY = (sourceY + targetY) / 2 + (index - (count - 1) / 2) * LABEL_STEP;
  return (
    <BaseEdge
      path={path}
      markerEnd={markerEnd}
      markerStart={markerStart}
      style={style}
      label={label}
      labelX={labelX}
      labelY={labelY}
      labelStyle={labelStyle}
      labelShowBg={labelShowBg}
      labelBgStyle={labelBgStyle}
      labelBgPadding={labelBgPadding}
      labelBgBorderRadius={labelBgBorderRadius}
      interactionWidth={interactionWidth}
    />
  );
}
