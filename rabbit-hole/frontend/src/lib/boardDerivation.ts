/**
 * Pure derivation of board nodes/edges and rendered string endpoints
 * from store state. Endpoints are computed from current card positions,
 * so dragging a card moves every attached string end.
 */

import type { Card, StringLink } from "../types";
import type { XYPosition } from "../store/sessionStore";

/**
 * Layout footprint of one card. It must cover the rendered card box, or the
 * ring layout's no-overlap guarantees (Requirement 2.4, 2.5) do not hold on
 * screen: CARD_WIDTH equals `maxWidth` in `baseCardStyle`, and CARD_HEIGHT is
 * above the tallest card observed with a picture, title, body and source line.
 */
export const CARD_WIDTH = 220;
export const CARD_HEIGHT = 270;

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

export interface RingLayoutOptions {
  /** Minimum gap between Centre_Card / Inner_Ring bounding boxes (Requirement 2.4). */
  minGap?: number;
  /** Max overlap area as a fraction of the smaller card's area (Requirement 2.6). */
  maxOverlapRatio?: number;
  /** Max number of other cards an Outer_Ring card may overlap (Requirement 2.8). */
  maxOverlapCount?: number;
}

/** Centre point of the layout area, used when there is no Centre_Card (Requirement 2.12). */
export const LAYOUT_CENTRE: Point = { x: 800, y: 600 };
/** Inset of the Readable_Region from each card edge. */
export const READABLE_INSET = 16;

const BASE_RING_RADIUS = 360;
const MAX_RINGS = 400;
const MAX_RADIUS_JITTER = 0.12;
const MAX_ANGLE_JITTER = 0.25;

function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * Deterministic per-card offset derived only from the card id
 * (Requirements 2.2, 2.3). radiusFraction is within +/-12 percent of the ring
 * radius; angleFraction is within +/-25 percent of the slot angular spacing.
 */
export function layoutJitter(cardId: string): { radiusFraction: number; angleFraction: number } {
  const u1 = fnv1a(cardId) / 0x100000000;
  const u2 = fnv1a(`${cardId}\u0001angle`) / 0x100000000;
  return {
    radiusFraction: (u1 * 2 - 1) * MAX_RADIUS_JITTER,
    angleFraction: (u2 * 2 - 1) * MAX_ANGLE_JITTER,
  };
}

type Kind = "centre" | "inner" | "outer";
interface Placed {
  x: number;
  y: number;
  kind: Kind;
}

function overlapArea(a: Point, b: Point): number {
  const w = Math.min(a.x + CARD_WIDTH, b.x + CARD_WIDTH) - Math.max(a.x, b.x);
  const h = Math.min(a.y + CARD_HEIGHT, b.y + CARD_HEIGHT) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** True when the rectangle `region` (inset of `owner`) intersects `other`'s box. */
function readableHit(owner: Point, other: Point): boolean {
  const r = {
    x: owner.x + READABLE_INSET,
    y: owner.y + READABLE_INSET,
  };
  const w = Math.min(r.x + CARD_WIDTH - 2 * READABLE_INSET, other.x + CARD_WIDTH) - Math.max(r.x, other.x);
  const h = Math.min(r.y + CARD_HEIGHT - 2 * READABLE_INSET, other.y + CARD_HEIGHT) - Math.max(r.y, other.y);
  return w > 0 && h > 0;
}

function tooClose(a: Point, b: Point, gap: number): boolean {
  return Math.abs(a.x - b.x) < CARD_WIDTH + gap && Math.abs(a.y - b.y) < CARD_HEIGHT + gap;
}

/** Slot visiting order that spreads successive cards around the ring. */
function slotOrder(n: number): number[] {
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  let step = Math.max(1, Math.round(n * 0.382));
  while (gcd(step, n) !== 1) step++;
  return Array.from({ length: n }, (_, j) => (j * step) % n);
}

/**
 * Deterministic ring layout. Cards with a stored position keep it unchanged and
 * are placed first as obstacles. Remaining cards are placed once, in input
 * order, and never revisited: the first story card at the centre, person and
 * organization cards on the Inner_Ring (further concentric rings when full),
 * every other card on the Outer_Ring. Placement is layout only; no links are
 * created. Returns a position for every input card.
 */
export function autoLayout(cards: Card[], options: RingLayoutOptions = {}): Map<string, XYPosition> {
  const minGap = options.minGap ?? 24;
  const maxRatio = options.maxOverlapRatio ?? 0.15;
  const maxCount = options.maxOverlapCount ?? 2;
  const out = new Map<string, XYPosition>();
  const placed: Placed[] = [];

  const centreCard = cards.find((c) => c.type === "story");
  const kindOf = (c: Card): Kind =>
    c === centreCard ? "centre" : c.type === "person" || c.type === "organization" ? "inner" : "outer";

  for (const c of cards) {
    if (!c.position) continue;
    out.set(c.id, c.position);
    placed.push({ x: c.position.x, y: c.position.y, kind: kindOf(c) });
  }

  let centre: Point = LAYOUT_CENTRE;
  if (centreCard) {
    centre = centreCard.position
      ? { x: centreCard.position.x + CARD_WIDTH / 2, y: centreCard.position.y + CARD_HEIGHT / 2 }
      : LAYOUT_CENTRE;
  }

  // Reserve the centre slot, so cards placed before the Centre_Card arrives
  // (input order) still keep the Requirement 2.4 gap and 2.5 clearance from it.
  if (!centreCard?.position) {
    placed.push({ x: Math.round(centre.x - CARD_WIDTH / 2), y: Math.round(centre.y - CARD_HEIGHT / 2), kind: "centre" });
  }
  const innerFits = (p: Point): boolean =>
    placed.every((q) => (q.kind === "outer" ? overlapArea(p, q) === 0 : !tooClose(p, q, minGap)));

  const outerFits = (p: Point): boolean => {
    const smaller = CARD_WIDTH * CARD_HEIGHT;
    let partners = 0;
    for (const q of placed) {
      const area = overlapArea(p, q);
      if (area === 0) continue;
      if (q.kind !== "outer") return false;
      if (area > maxRatio * smaller) return false;
      if (readableHit(p, q) || readableHit(q, p)) return false;
      partners++;
      let theirs = 1;
      for (const r of placed) if (r !== q && overlapArea(q, r) > 0) theirs++;
      if (theirs > maxCount) return false;
    }
    return partners <= maxCount;
  };

  const ringStep = Math.hypot(CARD_WIDTH, CARD_HEIGHT) + minGap;

  const placeOnRings = (card: Card, firstRadius: number, fits: (p: Point) => boolean): Point => {
    const jit = layoutJitter(card.id);
    for (let k = 0; k < MAX_RINGS; k++) {
      const radius = firstRadius + k * ringStep;
      const n = Math.max(3, Math.floor((2 * Math.PI * radius) / (CARD_WIDTH + minGap)));
      const spacing = (2 * Math.PI) / n;
      for (const slot of slotOrder(n)) {
        const r = radius * (1 + jit.radiusFraction);
        const a = slot * spacing + jit.angleFraction * spacing - Math.PI / 2;
        const pos = {
          x: Math.round(centre.x + r * Math.cos(a) - CARD_WIDTH / 2),
          y: Math.round(centre.y + r * Math.sin(a) - CARD_HEIGHT / 2),
        };
        if (fits(pos)) return pos;
      }
    }
    // Unreachable in practice: far rings are always free.
    return { x: Math.round(centre.x + MAX_RINGS * ringStep), y: Math.round(centre.y) };
  };

  const innerBase = Math.hypot(CARD_WIDTH + minGap, CARD_HEIGHT + minGap) * 1.04 + 0;
  const baseInner = Math.max(BASE_RING_RADIUS, innerBase);

  for (const c of cards) {
    if (c.position) continue;
    const kind = kindOf(c);
    let pos: Point;
    if (kind === "centre") {
      pos = { x: Math.round(centre.x - CARD_WIDTH / 2), y: Math.round(centre.y - CARD_HEIGHT / 2) };
    } else if (kind === "inner") {
      pos = placeOnRings(c, baseInner, innerFits);
    } else {
      let extent = baseInner;
      for (const q of placed) {
        if (q.kind === "outer") continue;
        const d = Math.hypot(q.x + CARD_WIDTH / 2 - centre.x, q.y + CARD_HEIGHT / 2 - centre.y);
        extent = Math.max(extent, d);
      }
      pos = placeOnRings(c, extent + ringStep, outerFits);
    }
    out.set(c.id, pos);
    placed.push({ x: pos.x, y: pos.y, kind });
  }
  return out;
}
