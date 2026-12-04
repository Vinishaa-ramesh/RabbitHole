/**
 * StringEdge — sourced thread, coloured by relationship category with a
 * multiply-blended twist texture. Falls back to a solid line if the texture
 * fails to load. Colour indicates relationship type only.
 */
import type { EdgeProps } from "@xyflow/react";
import { threadColour } from "../../lib/colourLegend";
import type { StringLink } from "../../types";
import { sagPath, categoryName } from "./edgePath";
import { THREAD_TEXTURE_ID, ThreadTexture, useThreadTextureStatus } from "./ThreadTexture";

export function StringEdge({
  sourceX, sourceY, targetX, targetY,
  markerEnd, style, data,
}: EdgeProps) {
  const textureStatus = useThreadTextureStatus();
  const link = (data as { link?: StringLink } | undefined)?.link;
  const category = link?.category ?? null;
  const colour = threadColour(category);
  const { d } = sagPath(sourceX, sourceY, targetX, targetY);
  const label = `${categoryName(category)} relationship`;

  return (
    <g role="img" aria-label={label} data-category={categoryName(category)}>
      <title>{label}</title>
      <ThreadTexture />
      <path
        data-testid="thread-base"
        d={d}
        stroke={colour}
        strokeWidth={2.5}
        fill="none"
        markerEnd={markerEnd}
        style={style}
      />
      {textureStatus === "ready" && (
        <path
          data-testid="thread-texture"
          d={d}
          stroke={`url(#${THREAD_TEXTURE_ID})`}
          strokeWidth={2.5}
          fill="none"
          opacity={0.45}
          style={{ mixBlendMode: "multiply", pointerEvents: "none" }}
        />
      )}
    </g>
  );
}
