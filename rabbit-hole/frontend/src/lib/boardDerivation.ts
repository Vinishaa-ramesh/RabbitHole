/**
 * Pure derivation of board nodes/edges and rendered string endpoints
 * from store state. Endpoints are computed from current card positions,
 * so dragging a card moves every attached string end.
 */

import type { Card, StringLink } from "../types";

export const CARD_WIDTH = 200;
export const CARD_HEIGHT = 120;

export interface Point {
  x: number;
  y: number;
}

export interface EdgeEndpoints {
  linkId: string;
  source: Point;
  target: Point;
}

/** Card connection anchor: centre of the card's bounding box. */
export function cardAnchor(card: Card): Point {
  const p = card.position ?? { x: 0, y: 0 };
  return { x: p.x + CARD_WIDTH / 2, y: p.y + CARD_HEIGHT / 2 };
}

/**
 * Rendered endpoints for every link whose source and target cards exist.
 * Links referencing a missing card are omitted.
 */
export function deriveEdgeEndpoints(
  cards: Map<string, Card>,
  links: Map<string, StringLink>
): Map<string, EdgeEndpoints> {
  const out = new Map<string, EdgeEndpoints>();
  for (const link of links.values()) {
    const s = cards.get(link.source_card_id);
    const t = cards.get(link.target_card_id);
    if (!s || !t) continue;
    out.set(link.id, {
      linkId: link.id,
      source: cardAnchor(s),
      target: cardAnchor(t),
    });
  }
  return out;
}
