// @vitest-environment jsdom
/**
 * Absence and legacy-data tests for the removed map / location-marker feature.
 *
 * Property 12: No location marker state, action, or export field exists
 * Property 13: Legacy location-marker data is discarded without error on load or import
 *
 * **Validates: Requirements 7.1 to 7.11, 11.20**
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as fc from "fast-check";
import { cleanup, render, screen } from "@testing-library/react";
import type { FlowHarness } from "./flowHarness";

const h = vi.hoisted(() => ({ props: null, mounts: 0 }) as FlowHarness);
vi.mock("@xyflow/react", async (orig) => {
  const { makeFlowMock } = await import("./flowHarness");
  return makeFlowMock(await orig(), h);
});

import { Board } from "../src/components/board/Board";
import { FileScreen } from "../src/screens/FileScreen";
import { exportJSON, importJSON } from "../src/lib/exportJson";
import { STORAGE_KEY, loadNotes } from "../src/lib/notesPersistence";
import { useSessionStore } from "../src/store/sessionStore";
import type { Card } from "../src/types";

const st = () => useSessionStore.getState();
const RUNS = { numRuns: 50 };

const mk = (id: string, x: number, ghost = false): Card => ({
  id, type: "person", title: `Card ${id}`, body: null, date: null,
  source_id: "s1", is_turning_point: false, is_ghost: ghost, position: { x, y: 100 },
});

const baseExport = () =>
  exportJSON({
    cards: new Map([["a", mk("a", 0)]]),
    links: new Map(),
    sources: new Map([["s1", { id: "s1", url: "https://e.com", excerpt: "e", publication_date: null }]]),
    notes: new Map(),
  });

const legacyMarkerArb = fc.array(
  fc.oneof(
    fc.record({
      id: fc.string({ maxLength: 8 }),
      card_id: fc.string({ maxLength: 8 }),
      position: fc.record({ x: fc.integer(), y: fc.integer() }),
    }),
    fc.constant(null),
    fc.integer(),
    fc.string({ maxLength: 5 }),
  ),
  { maxLength: 6 },
);

beforeEach(() => {
  localStorage.clear();
  st().reset();
  (URL as any).createObjectURL = vi.fn(() => "blob:mock");
  (URL as any).revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Property 12: no location marker state, action, or export field exists", () => {
  it("the store has no marker state or actions", () => {
    const keys = Object.keys(st());
    expect(keys.filter((k) => /marker/i.test(k))).toEqual([]);
    expect(st()).not.toHaveProperty("locationMarkers");
    expect(st()).not.toHaveProperty("placeLocationMarker");
    expect(st()).not.toHaveProperty("moveLocationMarker");
    expect(st()).not.toHaveProperty("removeLocationMarker");
  });

  it("undo/redo snapshots carry no marker field", () => {
    useSessionStore.setState({ cards: new Map([["a", mk("a", 0)]]) });
    st().dragCard("a", { x: 5, y: 5 });
    for (const snap of [...st().history, ...st().future]) {
      expect(snap).not.toHaveProperty("locationMarkers");
    }
  });

  it("JSON export never contains a marker field", () => {
    st().addFreeNote("n", { x: 1, y: 1 });
    useSessionStore.setState({ cards: new Map([["a", mk("a", 0)]]) });
    const json = st().exportJSON();
    expect(JSON.parse(json)).not.toHaveProperty("location_markers");
    expect(json).not.toMatch(/marker/i);
  });
});

describe("Property 13: legacy marker data is discarded without error", () => {
  it("import ignores any location_markers value, imports the rest, and does not throw", () => {
    fc.assert(
      fc.property(fc.oneof(legacyMarkerArb, fc.constant(null), fc.string(), fc.integer()), (legacy) => {
        const parsed = JSON.parse(baseExport());
        parsed.location_markers = legacy;
        const json = JSON.stringify(parsed);
        const { payload, noteConversions } = importJSON(json);
        expect(noteConversions).toEqual([]);
        expect(payload).not.toHaveProperty("location_markers");
        expect(payload.cards.map((c) => c.id)).toEqual(["a"]);

        expect(() => st().importSession(json)).not.toThrow();
        expect(Array.from(st().cards.keys())).toEqual(["a"]);
        expect(st()).not.toHaveProperty("locationMarkers");
        expect(JSON.parse(st().exportJSON())).not.toHaveProperty("location_markers");
      }),
      RUNS,
    );
  });

  it("loadNotes drops a legacy markers field, keeps notes, and neither throws nor logs", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const note = {
      id: "n1", text: "kept", position: { x: 1, y: 2 },
      created_at: "2024-01-01T00:00:00Z", card_id: null, is_user_written: true,
    };
    fc.assert(
      fc.property(fc.oneof(legacyMarkerArb, fc.constant(null), fc.string()), (legacy) => {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ notes: [note], markers: legacy }));
        let loaded: ReturnType<typeof loadNotes> = null;
        expect(() => { loaded = loadNotes(); }).not.toThrow();
        expect(loaded).toEqual({ notes: [note] });
      }),
      RUNS,
    );
    expect(err).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it("session initialisation with legacy markers in storage restores notes only", () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        notes: [{ id: "n1", text: "kept", position: { x: 1, y: 2 }, created_at: "t", card_id: null, is_user_written: true }],
        markers: [{ id: "m1", card_id: "a", position: { x: 3, y: 4 } }],
      }),
    );
    expect(() => st().setSessionId("sess")).not.toThrow();
    expect(st().sessionId).toBe("sess");
    expect(Array.from(st().notes.keys())).toEqual(["n1"]);
    expect(st()).not.toHaveProperty("locationMarkers");
  });
});

describe("removed map UI is absent", () => {
  const edgeCase = () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ notes: [], markers: [{ id: "m1", card_id: "a", position: { x: 3, y: 4 } }] }),
    );
    useSessionStore.setState({ cards: new Map([["a", mk("a", 0, true)], ["b", mk("b", 600)]]) });
  };

  it("Board shows no 'Place on map' control, map backdrop, caption or marker node, and requests no map data", () => {
    edgeCase();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network disabled"));
    const xhrSpy = vi.spyOn(XMLHttpRequest.prototype, "open");
    const { container } = render(<Board />);
    expect(screen.queryByText(/place on map/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /place on map|map/i })).toBeNull();
    expect(screen.queryByTestId("map-backdrop")).toBeNull();
    expect(screen.queryByText(/marker positions do not represent real geography/i)).toBeNull();
    expect(container.querySelector('[data-testid^="node-marker:"]')).toBeNull();
    expect(container.querySelector('img[src*="map"]')).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
  });

  it("File screen has no marker section", () => {
    edgeCase();
    const { container } = render(<FileScreen />);
    expect(container.textContent ?? "").not.toMatch(/marker|place on map|map backdrop/i);
  });

  it("ghost card pinning still works and is one undoable history entry", () => {
    edgeCase();
    const before = st().history.length;
    st().pinGhostCard("a");
    expect(st().cards.get("a")!.is_ghost).toBe(false);
    expect(st().history).toHaveLength(before + 1);
    st().undo();
    expect(st().cards.get("a")!.is_ghost).toBe(true);
    expect(st().history).toHaveLength(before);
    st().redo();
    expect(st().cards.get("a")!.is_ghost).toBe(false);
  });
});
