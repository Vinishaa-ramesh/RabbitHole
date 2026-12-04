/**
 * SoloHighlight store behaviour (refinement 2.2).
 * **Validates: Requirements 2.2, 3.2, 3.3**
 */
import { describe, it, expect, beforeEach } from "vitest";
import * as fc from "fast-check";
import { selectDimmedCardIds, useSessionStore } from "../src/store/sessionStore";
import type { Card } from "../src/types";

const st = () => useSessionStore.getState();

const mk = (id: string): Card => ({
  id, type: "person", title: id, body: null, date: null, source_id: "s1",
  is_turning_point: false, is_ghost: false, position: { x: 0, y: 0 },
});

beforeEach(() => {
  localStorage.clear();
  st().reset();
  useSessionStore.setState({ cards: new Map(["a", "b", "c"].map((id) => [id, mk(id)])) });
});

describe("soloHighlightCardId", () => {
  it("toggles on and off for the same card", () => {
    st().toggleSoloHighlight("a");
    expect(st().soloHighlightCardId).toBe("a");
    st().toggleSoloHighlight("a");
    expect(st().soloHighlightCardId).toBeNull();
  });

  it("highlighting another card moves the highlight to it", () => {
    st().toggleSoloHighlight("a");
    st().toggleSoloHighlight("b");
    expect(st().soloHighlightCardId).toBe("b");
  });

  it("is mutually exclusive with Spotlight in both directions", () => {
    st().toggleSpotlight("a");
    st().toggleSoloHighlight("b");
    expect(st().spotlightCardId).toBeNull();
    expect(st().soloHighlightCardId).toBe("b");
    st().toggleSpotlight("c");
    expect(st().soloHighlightCardId).toBeNull();
    expect(st().spotlightCardId).toBe("c");
    st().toggleSoloHighlight("a");
    st().setSpotlight("b");
    expect(st().soloHighlightCardId).toBeNull();
    expect(st().spotlightCardId).toBe("b");
  });

  it("never dims any card while only SoloHighlight is active", () => {
    st().toggleSoloHighlight("a");
    expect(selectDimmedCardIds(st()).size).toBe(0);
  });

  it("reset and importSession clear it", () => {
    st().toggleSoloHighlight("a");
    st().reset();
    expect(st().soloHighlightCardId).toBeNull();
    st().toggleSoloHighlight("a");
    st().importSession(JSON.stringify({ cards: [], links: [], sources: [], notes: [] }));
    expect(st().soloHighlightCardId).toBeNull();
  });

  it("is not part of undo history or the JSON export", () => {
    st().toggleSoloHighlight("a");
    expect(st().history).toHaveLength(0);
    expect(st().exportJSON().toLowerCase()).not.toContain("solo");
    expect(JSON.stringify(st().history)).not.toContain("solo");
  });

  it("property: any toggle sequence leaves at most one mode active and never dims others in solo mode", () => {
    const op = fc.record({ kind: fc.constantFrom("solo", "spot"), id: fc.constantFrom("a", "b", "c") });
    fc.assert(
      fc.property(fc.array(op, { maxLength: 20 }), (ops) => {
        st().reset();
        useSessionStore.setState({ cards: new Map(["a", "b", "c"].map((id) => [id, mk(id)])) });
        for (const o of ops) o.kind === "solo" ? st().toggleSoloHighlight(o.id) : st().toggleSpotlight(o.id);
        const s = st();
        expect(s.soloHighlightCardId !== null && s.spotlightCardId !== null).toBe(false);
        if (s.soloHighlightCardId !== null) expect(selectDimmedCardIds(s).size).toBe(0);
      }),
      { numRuns: 60 }
    );
  });
});
