/**
 * UserStringEdge — user-drawn guess thread. Always dashed, always labelled
 * "(guess)", with a looser texture. Any category the user picked is kept on
 * the link but never changes how the thread looks, so it cannot be mistaken
 * for a sourced thread.
 */
import type { EdgeProps } from "@xyflow/react";
import { sagPath } from "./edgePath";
import { USER_THREAD_TEXTURE_ID, ThreadTexture, useThreadTextureStatus } from "./ThreadTexture";

export const GUESS_STROKE = "#E8E0D0";

export function UserStringEdge({
  sourceX, sourceY, targetX, targetY,
  markerEnd, style, label,
}: EdgeProps) {
  const textureStatus = useThreadTextureStatus();
  const { d, midX, midY } = sagPath(sourceX, sourceY, targetX, targetY);
  const text = label ? `${label} (guess)` : "guess";

  return (
    <g role="img" aria-label={`User-created connection, ${text}`} data-user-created="true">
      <ThreadTexture />
      <path
        data-testid="thread-base"
        d={d}
        stroke={GUESS_STROKE}
        strokeWidth={2.5}
        strokeDasharray="6 3"
        fill="none"
        markerEnd={markerEnd}
        style={style}
      />
      {textureStatus === "ready" && (
        <path
          data-testid="thread-texture"
          d={d}
          stroke={`url(#${USER_THREAD_TEXTURE_ID})`}
          strokeWidth={2.5}
          strokeDasharray="6 3"
          fill="none"
          opacity={0.3}
          style={{ mixBlendMode: "multiply", pointerEvents: "none" }}
        />
      )}
      <text
        x={midX}
        y={midY - 8}
        textAnchor="middle"
        fontSize={10}
        fill={GUESS_STROKE}
        fontFamily="sans-serif"
      >
        {text}
      </text>
    </g>
  );
}
