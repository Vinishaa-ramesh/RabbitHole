/**
 * StringEdge — red yarn line with a natural midpoint sag.
 */

import { getBezierPath, type EdgeProps } from "@xyflow/react";

export function StringEdge({
  sourceX, sourceY, targetX, targetY,
  sourcePosition, targetPosition,
  markerEnd, style,
}: EdgeProps) {
  const dx = targetX - sourceX;
  const dy = targetY - sourceY;
  const distance = Math.sqrt(dx * dx + dy * dy);
  const sag = Math.max(30, distance * 0.15);

  // Mid-point with downward sag.
  const midX = (sourceX + targetX) / 2;
  const midY = (sourceY + targetY) / 2 + sag;

  const path = `M ${sourceX},${sourceY} Q ${midX},${midY} ${targetX},${targetY}`;

  return (
    <path
      d={path}
      stroke="#B33A35"
      strokeWidth={2.5}
      fill="none"
      markerEnd={markerEnd}
      style={style}
    />
  );
}
