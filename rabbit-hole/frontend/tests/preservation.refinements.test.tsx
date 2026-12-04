/**
 * Preservation tests for the Rabbit Hole refinements bugfix (Property 2).
 *
 * Written against the UNFIXED frontend and expected to PASS before and after the
 * fix. They cover behaviour outside the eight bug conditions: empty-query search,
 * single-click drawer content, edge click, empty-canvas note, drag commit and
 * cancel, undo/redo, ghost Cards, user-guess Strings, notes, timeline, Building
 * Screen status/error/hidden-board behaviour, and JSON/PDF export completeness.
 * Nothing here depends on the flashlight, the loading video, or page layout.
 *
 * **Validates: Requirements 3.1, 3.2, 3.3, 3.8, 3.9, 3.10, 3.11**
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import * as fc from "fast-check";
import type { FlowHarness } from "./flowHarness";

const h = vi.hoisted(() => ({ props: null, mounts: 0 }) as FlowHarness);
vi.mock("@xyflow/react", async (orig) => {
  const { makeFlowMock } = await import("./flowHarness");
  return makeFlowMock(await orig(), h);
});
vi.mock("../src/hooks/useSSE", () => ({ useSSE: () => ({ status: "open" }) }));

import { Board } from "../src/components/board/Board";
import { ExportControls } from "../src/components/ExportControls";
import { BuildingScreen, STEP_LABELS } from "../src/screens/BuildingScreen";
import {
  selectDimmedCardIds,
  selectFilteredCardIds,
  selectTimelineCards,
  useSessionStore,
  type SessionState,
} from "../src/store/sessionStore";
import type { Card, PipelineResult, Source, StringLink } from "../src/types";

const st = () => useSessionStore.getState();

function mkCard(id: string, over: Partial<Card> = {}): Card {
  return {
    id, type: "person", title: `Card ${id}`, body: null, date: null,
    source_id: "s1", is_turning_point: false, is_ghost: false, position: { x: 100, y: 100 },
    ...over,
  };
}

const SOURCE: Source = {
  id: "s1", url: "https://news.example/story", excerpt: "The exact excerpt text.",
  publication_date: "2021-03-04",
} as Source;

function mkLink(id: string, a: string, b: string, over: Partial<StringLink> = {}): StringLink {
  return {
    id, source_card_id: a, target_card_id: b, label: "linked", source_id: "s1",
    is_user_guess: false, evidence_quote: "The exact excerpt text.", ...over,
  } as StringLink;
}

function seed() {
  st().reset();
  useSessionStore.setState({
    cards: new Map([
      ["c1", mkCard("c1", { position: { x: 100, y: 100 } })],
      ["c2", mkCard("c2", { position: { x: 700, y: 100 } })],
    ]),
    links: new Map([["l1", mkLink("l1", "c1", "c2")]]),
    sources: new Map([["s1", SOURCE]]),
  });
}

function stubMatchMedia(reduced: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (q: string) => ({
      matches: reduced && q.includes("prefers-reduced-motion"),
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  });
}

const node = (id: string, x = 0, y = 0) => ({ id, position: { x, y }, data: {} });
const drawerOpen = () => screen.queryByText("✕") !== null;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "Date"] });
  stubMatchMedia(false);
  localStorage.clear();
  h.props = null;
  h.mounts = 0;
  seed();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  st().reset();
});

// ---------------------------------------------------------------------------
// Search (3.1)
// ---------------------------------------------------------------------------

describe("empty query and no type filter", () => {
  const TYPES = ["story", "person", "organization", "event", "quote", "document", "question"] as const;
  const cardsArb = fc.array(
    fc.record({ type: fc.constantFrom(...TYPES), title: fc.string({ maxLength: 10 }), body: fc.option(fc.string({ maxLength: 10 }), { nil: null }) }),
    { maxLength: 15 },
  );

  it("selects every Card and dims none", () => {
    fc.assert(
      fc.property(cardsArb, (rows) => {
        const cards = new Map(rows.map((r, i) => [`c${i}`, mkCard(`c${i}`, r)] as const));
        const state = { cards, links: new Map(), spotlightCardId: null } as unknown as SessionState;
        expect(selectFilteredCardIds(state, "", null)).toEqual(new Set(cards.keys()));
        expect(selectDimmedCardIds(state).size).toBe(0);
      }),
      { numRuns: 100 },
    );
  });

  it("an active type filter still narrows to that type only", () => {
    const state = {
      cards: new Map([["a", mkCard("a", { type: "event" })], ["b", mkCard("b", { type: "person" })]]),
    } as unknown as SessionState;
    expect(selectFilteredCardIds(state, "", "event")).toEqual(new Set(["a"]));
  });

  it("the Board renders with nothing dimmed when no search or spotlight is active", () => {
    render(<Board />);
    expect(h.props.nodes.every((n: any) => (n.style?.opacity ?? 1) === 1)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Click, drag, note gestures (3.2, 3.3)
// ---------------------------------------------------------------------------

describe("single click and tap open the File Drawer with the same Source details", () => {
  it("shows source URL, excerpt and publication date for a Card", () => {
    render(<Board />);
    act(() => h.props.onNodeClick({ detail: 1 } as any, node("c1")));
    act(() => void vi.advanceTimersByTime(1000));
    expect(drawerOpen()).toBe(true);
    expect(screen.getByText("https://news.example/story")).toBeInTheDocument();
    expect(screen.getByText("The exact excerpt text.")).toBeInTheDocument();
    expect(screen.getByText("2021-03-04")).toBeInTheDocument();
  });

  it("a keyboard-generated click (detail 0) also opens the drawer", () => {
    render(<Board />);
    act(() => h.props.onNodeClick({ detail: 0 } as any, node("c2")));
    act(() => void vi.advanceTimersByTime(1000));
    expect(drawerOpen()).toBe(true);
    expect(screen.getByText("https://news.example/story")).toBeInTheDocument();
  });

  it("clicking an edge opens the drawer with the String's Source and a fact-backed label", () => {
    render(<Board />);
    act(() => h.props.onEdgeClick({} as any, { id: "l1" }));
    expect(drawerOpen()).toBe(true);
    expect(screen.getByText("Fact-backed string")).toBeInTheDocument();
    expect(screen.getByText("The exact excerpt text.")).toBeInTheDocument();
    expect(screen.getByText("2021-03-04")).toBeInTheDocument();
  });

  it("clicking a user-guess String labels it as a user guess", () => {
    useSessionStore.setState({ links: new Map([["u1", mkLink("u1", "c1", "c2", { is_user_guess: true, source_id: "" })]]) });
    render(<Board />);
    act(() => h.props.onEdgeClick({} as any, { id: "u1" }));
    expect(screen.getByText("User guess")).toBeInTheDocument();
  });
});

describe("empty-canvas double-click and dragging", () => {
  const typeIntoDraft = (text: string) => {
    const box = screen.getByRole("textbox", { name: /sticky note text/i });
    fireEvent.change(box, { target: { value: text } });
    fireEvent.blur(box);
  };

  it("double-click on empty canvas creates a free Sticky Note at that position", () => {
    render(<Board />);
    fireEvent.doubleClick(screen.getByTestId("flow-pane"), { clientX: 320, clientY: 240 });
    typeIntoDraft("check the invoice");
    const notes = Array.from(st().notes.values());
    expect(notes).toHaveLength(1);
    expect(notes[0].card_id ?? null).toBeNull();
    expect(notes[0].position).toEqual({ x: 320, y: 240 });
  });

  it("a Card drag commits once on drop and Strings stay attached by id", () => {
    render(<Board />);
    let updates = 0;
    const unsub = useSessionStore.subscribe(() => { updates += 1; });
    act(() => h.props.onNodeDragStart({}, node("c1", 100, 100)));
    act(() => h.props.onNodeDrag?.({}, node("c1", 150, 160)));
    expect(updates).toBe(0);
    act(() => h.props.onNodeDragStop({}, node("c1", 180, 190)));
    expect(updates).toBe(1);
    expect(st().cards.get("c1")!.position).toEqual({ x: 180, y: 190 });
    expect(st().links.get("l1")!.source_card_id).toBe("c1");
    unsub();
  });

  it("Escape cancels an in-progress drag and restores the committed position", () => {
    render(<Board />);
    const mounts = h.mounts;
    act(() => h.props.onNodeDragStart({}, node("c1", 100, 100)));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(h.mounts).toBe(mounts + 1);
    act(() => h.props.onNodeDragStop({}, node("c1", 400, 400)));
    expect(st().cards.get("c1")!.position).toEqual({ x: 100, y: 100 });
    expect(st().history).toHaveLength(0);
  });

  it("a double-click on a Card (no S key) still toggles Spotlight and creates no note", () => {
    render(<Board />);
    fireEvent.doubleClick(screen.getByTestId("node-c1"));
    expect(st().spotlightCardId).toBe("c1");
    expect(st().notes.size).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Store behaviour: undo/redo, ghost, user guess, notes, timeline (3.3)
// ---------------------------------------------------------------------------

describe("undo, redo, ghost Cards, user Strings, notes and timeline", () => {
  it("undo and redo restore Card positions", () => {
    st().dragCard("c1", { x: 5, y: 6 });
    expect(st().cards.get("c1")!.position).toEqual({ x: 5, y: 6 });
    st().undo();
    expect(st().cards.get("c1")!.position).toEqual({ x: 100, y: 100 });
    st().redo();
    expect(st().cards.get("c1")!.position).toEqual({ x: 5, y: 6 });
  });

  it("pinning a ghost Card clears is_ghost; dismissing removes it; both are undoable", () => {
    useSessionStore.setState({
      cards: new Map([...st().cards, ["g1", mkCard("g1", { is_ghost: true })], ["g2", mkCard("g2", { is_ghost: true })]]),
    });
    st().pinGhostCard("g1");
    expect(st().cards.get("g1")!.is_ghost).toBe(false);
    st().dismissGhostCard("g2");
    expect(st().cards.has("g2")).toBe(false);
    st().undo();
    expect(st().cards.get("g2")!.is_ghost).toBe(true);
    st().undo();
    expect(st().cards.get("g1")!.is_ghost).toBe(true);
  });

  it("a user-drawn String is a labelled guess with no source", () => {
    st().drawUserLink("c1", "c2", "maybe linked");
    const guess = Array.from(st().links.values()).find((l) => l.is_user_guess)!;
    expect(guess).toMatchObject({ source_card_id: "c1", target_card_id: "c2", label: "maybe linked", source_id: "" });
    st().undo();
    expect(Array.from(st().links.values()).some((l) => l.is_user_guess)).toBe(false);
  });

  it("notes can be added, edited, moved and deleted", () => {
    st().addAttachedNote("about c1", "c1");
    const id = Array.from(st().notes.keys())[0];
    st().updateNoteText(id, "edited");
    expect(st().notes.get(id)!.text).toBe("edited");
    st().moveNote(id, { x: 150, y: 90 });
    expect(st().notes.get(id)!.offset).toEqual({ x: 50, y: -10 });
    st().deleteNote(id);
    expect(st().notes.size).toBe(0);
  });

  it("the timeline lists dated event Cards in ascending date order", () => {
    useSessionStore.setState({
      cards: new Map([
        ["e2", mkCard("e2", { type: "event", date: "2020-05-01" })],
        ["e1", mkCard("e1", { type: "event", date: "2019-01-01" })],
        ["p", mkCard("p", { type: "person", date: "2018-01-01" })],
        ["e3", mkCard("e3", { type: "event", date: null })],
      ]),
    });
    expect(selectTimelineCards(st()).map((c) => c.id)).toEqual(["e1", "e2"]);
  });
});

// ---------------------------------------------------------------------------
// Building Screen (3.8, 3.9)
// ---------------------------------------------------------------------------

function Host() {
  const name = useSessionStore((s) => s.screen);
  return name === "building" || name === "board" ? <BuildingScreen /> : <div data-testid="other-screen" />;
}

describe("Building Screen status, errors and hidden board", () => {
  beforeEach(() => {
    st().reset();
    useSessionStore.setState({ screen: "building", sessionId: "sess" });
  });

  it("shows the honest step label and the found-card count, with no Board content", () => {
    render(<Host />);
    act(() => {
      st().applySSEEvent({ type: "pipeline.step", data: { step: "EntityExtractor" } });
      st().applySSEEvent({ type: "card.added", data: mkCard("a") } as any);
      st().applySSEEvent({ type: "card.added", data: mkCard("b") } as any);
    });
    expect(screen.getByText(STEP_LABELS.EntityExtractor)).toBeVisible();
    expect(screen.getByText(/2 cards found/)).toBeVisible();
    for (const id of ["board", "board-cork", "flow-pane"]) expect(screen.queryByTestId(id)).toBeNull();
    expect(screen.queryByText("Card a")).toBeNull();
  });

  it("shows pipeline messages with the failed-or-empty count", () => {
    render(<Host />);
    act(() => st().applySSEEvent({
      type: "pipeline.message", data: { message: "No further sources were retrieved.", failed_or_empty_count: 3 },
    } as any));
    expect(screen.getByTestId("pipeline-message")).toHaveTextContent("No further sources were retrieved.");
    expect(screen.getByTestId("pipeline-message")).toHaveTextContent("3 failed or empty");
  });

  it("an error stays on the dark screen with the message and a working Back button", () => {
    render(<Host />);
    act(() => st().applySSEEvent({ type: "pipeline.error", data: { message: "Could not fetch article" } }));
    expect(screen.getByRole("alert")).toHaveTextContent("Could not fetch article");
    expect(screen.queryByTestId("board")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /back/i }));
    expect(st().screen).toBe("home");
  });

  it("the Board appears only after pipeline.complete", () => {
    render(<Host />);
    expect(screen.queryByTestId("board")).toBeNull();
    const result: PipelineResult = {
      session_id: "sess", cards: [mkCard("a", { title: "Alice" })], links: [], sources: [SOURCE], trail: ["a"],
      turning_point: { card_id: "a", explanation: "e", source_id: "s1" }, runner_ups: [],
    };
    act(() => st().applySSEEvent({ type: "pipeline.complete", data: result }));
    expect(st().screen).toBe("board");
    expect(screen.getByTestId("board")).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Export and import (3.10, 3.11)
// ---------------------------------------------------------------------------

describe("JSON and PDF export completeness", () => {
  beforeEach(() => {
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  });

  const fullState = () => {
    st().addFreeNote("my free note", { x: 1, y: 2 });
    st().addAttachedNote("my attached note", "c1");
    st().drawUserLink("c1", "c2", "a guess");
    useSessionStore.setState({ spotlightCardId: "c1" });
  };

  it("JSON export holds all Cards, Strings, Sources and user-written notes, with no UI-only state", () => {
    fullState();
    const out = JSON.parse(st().exportJSON());
    expect(out.cards.map((c: Card) => c.id).sort()).toEqual(["c1", "c2"]);
    expect(out.links).toHaveLength(2);
    expect(out.links.some((l: StringLink) => l.is_user_guess)).toBe(true);
    expect(out.sources.map((s: Source) => s.id)).toEqual(["s1"]);
    expect(out.notes).toHaveLength(2);
    for (const n of out.notes) expect(n.is_user_written).toBe(true);
    expect(Object.keys(out).sort()).toEqual(["cards", "links", "notes", "sources"]);
    const text = JSON.stringify(out);
    for (const k of ["spotlight", "soloHighlight", "drawer", "page"]) expect(text.toLowerCase()).not.toContain(k.toLowerCase());
  });

  it("JSON import restores exactly what was exported", () => {
    fullState();
    const json = st().exportJSON();
    const before = JSON.parse(json);
    st().reset();
    const { noteConversions } = st().importSession(json);
    expect(noteConversions).toEqual([]);
    const after = JSON.parse(st().exportJSON());
    expect(after).toEqual(before);
    expect(st().spotlightCardId).toBeNull();
  });

  it("the PDF request carries every Card, String, Source and note", async () => {
    vi.useRealTimers();
    fullState();
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, blob: async () => new Blob(["x"]) });
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => {} }));
    render(<ExportControls />);
    fireEvent.click(screen.getByText("Export PDF"));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][0]).toBe("/export/pdf");
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.cards).toHaveLength(2);
    expect(body.links).toHaveLength(2);
    expect(body.sources).toHaveLength(1);
    expect(body.notes.map((n: any) => n.text).sort()).toEqual(["my attached note", "my free note"]);
    expect(JSON.stringify(body).toLowerCase()).not.toContain("spotlight");
  });
});
