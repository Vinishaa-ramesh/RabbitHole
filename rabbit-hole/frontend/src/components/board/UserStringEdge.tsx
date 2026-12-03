/**
 * UserStringEdge — cream-coloured user guess string with "guess" label.
 */

import type { EdgeProps } from "@xyflow/react";

export function UserStringEdge({
  sourceX, sourceY, targetX, targetY,
  markerEnd, style, label,
}: EdgeProps) {
  const dx = targetX - sourceX;
  const dy = targetY - sourceY;
  const distance = Math.sqrt(dx * dx + dy * dy);
  const sag = Math.max(30, distance * 0.15);

  const midX = (sourceX + targetX) / 2;
  const midY = (sourceY + targetY) / 2 + sag;

  const path = `M ${sourceX},${sourceY} Q ${midX},${midY} ${targetX},${targetY}`;

  return (
    <g>
      <path
        d={path}
        stroke="#E8E0D0"
        strokeWidth={2.5}
        strokeDasharray="6 3"
        fill="none"
        markerEnd={markerEnd}
        style={style}
      />
      {/* "guess" badge */}
      <text
        x={midX}
        y={midY - 8}
        textAnchor="middle"
        fontSize={10}
        fill="#E8E0D0"
        fontFamily="sans-serif"
      >
        {label ? `${label} (guess)` : "guess"}
      </text>
    </g>
  );
}
