import type { RelationshipCategory } from "../../types";

/** Quadratic path with a natural downward sag; returns the path and its midpoint. */
export function sagPath(sx: number, sy: number, tx: number, ty: number) {
  const distance = Math.hypot(tx - sx, ty - sy);
  const sag = Math.max(30, distance * 0.15);
  const midX = (sx + tx) / 2;
  const midY = (sy + ty) / 2 + sag;
  return { d: `M ${sx},${sy} Q ${midX},${midY} ${tx},${ty}`, midX, midY };
}

export function categoryName(category: RelationshipCategory | null | undefined): string {
  return category ?? "uncategorised";
}
