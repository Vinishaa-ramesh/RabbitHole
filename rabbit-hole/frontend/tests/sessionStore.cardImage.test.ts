/** card.image SSE event handling. Validates: Requirements 3.1, 3.13 */
import { describe, it, expect, beforeEach } from "vitest";
import { useSessionStore } from "../src/store/sessionStore";
import type { Card, CardImage } from "../src/types";

const card: Card = {
  id: "c1", type: "person", title: "T", body: null, date: null,
  source_id: "s", is_turning_point: false, is_ghost: false,
  position: { x: 10, y: 20 },
};
const image: CardImage = {
  image_id: "img1", kind: "photo", entity_name: "T", credit: "Someone",
  licence: "CC BY", source_page_url: "https://example.org/p",
  origin_url: "https://example.org/i.jpg", retrieved_at: "2024-01-01T00:00:00Z",
};
const st = () => useSessionStore.getState();

describe("card.image event", () => {
  beforeEach(() => {
    localStorage.clear();
    st().reset();
    useSessionStore.setState({ cards: new Map([["c1", card]]) });
  });

  it("sets the card's image", () => {
    st().applySSEEvent({ type: "card.image", data: { card_id: "c1", image } });
    expect(st().cards.get("c1")?.image).toEqual(image);
  });

  it("ignores an unknown card", () => {
    st().applySSEEvent({ type: "card.image", data: { card_id: "nope", image } });
    expect(st().cards.size).toBe(1);
    expect(st().cards.has("nope")).toBe(false);
    expect(st().cards.get("c1")?.image).toBeUndefined();
  });

  it("duplicate event leaves state unchanged and adds no history", () => {
    st().applySSEEvent({ type: "card.image", data: { card_id: "c1", image } });
    const cards = st().cards;
    const hist = st().history.length;
    st().applySSEEvent({ type: "card.image", data: { card_id: "c1", image: { ...image } } });
    expect(st().cards).toBe(cards);
    expect(st().history.length).toBe(hist);
    expect(hist).toBe(0);
  });

  it("image survives drag and undo", () => {
    st().applySSEEvent({ type: "card.image", data: { card_id: "c1", image } });
    st().dragCard("c1", { x: 300, y: 400 });
    expect(st().cards.get("c1")?.image).toEqual(image);
    expect(st().cards.get("c1")?.position).toEqual({ x: 300, y: 400 });
    st().undo();
    expect(st().cards.get("c1")?.image).toEqual(image);
    expect(st().cards.get("c1")?.position).toEqual({ x: 10, y: 20 });
  });
});
