// Task 14.4: additional sources, competing accounts, pipeline.message.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import * as fc from "fast-check";
import { useSessionStore } from "../src/store/sessionStore";
import { CardSources } from "../src/components/CardSources";
import { exportJSON, importJSON } from "../src/lib/exportJson";
import { FileScreen } from "../src/screens/FileScreen";
import { BuildingScreen } from "../src/screens/BuildingScreen";
import type { Card, Source } from "../src/types";
import { goToPageKind } from "./fileScreenPages";

vi.mock("../src/hooks/useSSE", () => ({ useSSE: () => ({ status: "open" }) }));
beforeEach(() => { vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {}); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const src = (id: string, excerpt: string): Source => ({
  id, url: `https://example.com/${id}`, excerpt, publication_date: null,
});
const sources = new Map([["s1", src("s1", "Alpha says A")], ["s2", src("s2", "Beta says B")]]);
const card: Card = {
  id: "c1", type: "person", title: "X", body: null, date: null, source_id: "s1",
  is_turning_point: false, is_ghost: false,
  additional_source_ids: ["s2", "missing"],
  claim_classification: "disputed",
  competing_accounts: [
    { source_id: "s1", quote: "Alpha says A" },
    { source_id: "s2", quote: "Beta says B" },
  ],
};

describe("pipeline.message", () => {
  beforeEach(() => useSessionStore.getState().reset());
  it("stores the message and count without setting an error", () => {
    useSessionStore.getState().applySSEEvent({
      type: "pipeline.message",
      data: { message: "No further sources were retrieved.", failed_or_empty_count: 3 },
    });
    const s = useSessionStore.getState();
    expect(s.pipelineMessage).toEqual({ message: "No further sources were retrieved.", failedOrEmptyCount: 3 });
    expect(s.error).toBeNull();
  });
});

describe("CardSources", () => {
  it("lists every resolvable source and both disputed accounts, skipping unknown ids", () => {
    render(<CardSources card={card} sources={sources} />);
    expect(screen.getAllByTestId("card-source")).toHaveLength(2);
    expect(screen.getAllByTestId("competing-account")).toHaveLength(2);
    expect(screen.getByTestId("disputed-accounts").textContent).toMatch(/Disputed/);
  });
  it("shows no disputed block for an undisputed card", () => {
    render(<CardSources card={{ ...card, claim_classification: "fact", competing_accounts: [] }} sources={sources} />);
    expect(screen.queryByTestId("disputed-accounts")).toBeNull();
  });
});

describe("export/import of source fields", () => {
  it("round-trips additional_source_ids, classification and competing accounts", () => {
    const json = exportJSON({ cards: new Map([[card.id, card]]), links: new Map(), sources });
    const back = importJSON(json).payload.cards[0];
    expect(back.additional_source_ids).toEqual(["s2", "missing"]);
    expect(back.claim_classification).toBe("disputed");
    expect(back.competing_accounts).toEqual(card.competing_accounts);
  });
  it("drops malformed values and still imports old files", () => {
    const json = JSON.stringify({
      cards: [{ id: "a", type: "person", title: "T", additional_source_ids: "x", claim_classification: "bogus", competing_accounts: [1] }],
      links: [], sources: [],
    });
    const c = importJSON(json).payload.cards[0];
    expect(c.additional_source_ids).toBeUndefined();
    expect(c.claim_classification).toBeUndefined();
    expect(c.competing_accounts).toEqual([]); // malformed entries filtered out
  });
});

describe("pipeline.message in the status area (Req 14.7)", () => {
  beforeEach(() => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true, writable: true,
      value: (q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} }),
    });
    useSessionStore.getState().reset();
    useSessionStore.setState({ screen: "building", sessionId: "sess" });
  });
  it("shows the message and the failed-or-empty count while building", () => {
    useSessionStore.getState().applySSEEvent({
      type: "pipeline.message",
      data: { message: "No further sources were retrieved.", failed_or_empty_count: 3 },
    });
    render(<BuildingScreen />);
    const el = screen.getByTestId("pipeline-message");
    expect(el.textContent).toContain("No further sources were retrieved.");
    expect(el.textContent).toContain("3 failed or empty");
  });
  it("omits the count when zero or absent, and shows nothing without a message", () => {
    render(<BuildingScreen />);
    expect(screen.queryByTestId("pipeline-message")).toBeNull();
    cleanup();
    useSessionStore.getState().applySSEEvent({ type: "pipeline.message", data: { message: "Note" } });
    expect(useSessionStore.getState().pipelineMessage).toEqual({ message: "Note", failedOrEmptyCount: 0 });
    render(<BuildingScreen />);
    expect(screen.getByTestId("pipeline-message").textContent).not.toMatch(/failed or empty/);
  });
});

describe("File screen sources for multi-source and disputed cards (Req 14.4, 14.8)", () => {
  beforeEach(() => {
    useSessionStore.getState().reset();
    useSessionStore.setState({
      cards: new Map([[card.id, card]]),
      sources: new Map([...sources, ["s3", src("s3", "Unrelated")]]),
    });
  });
  it("lists every source of the card inside that card and both competing accounts", () => {
    render(<FileScreen />);
    goToPageKind("cards");
    const fc1 = screen.getByTestId("file-card");
    const ids = within(fc1).getAllByTestId("card-source").map((e) => e.getAttribute("data-source-id"));
    expect(ids).toEqual(["s1", "s2"]); // "missing" skipped, s3 not cited by this card
    const accounts = within(fc1).getAllByTestId("competing-account");
    expect(accounts.map((e) => e.getAttribute("data-source-id"))).toEqual(["s1", "s2"]);
    expect(accounts[0].textContent).toContain("Alpha says A");
    expect(accounts[1].textContent).toContain("Beta says B");
    goToPageKind("sources");
    expect(screen.getAllByTestId("file-source")).toHaveLength(3);
  });
});

describe("CardSources edge cases", () => {
  it("never renders a non-http(s) source URL as a link", () => {
    const bad = new Map([["s1", { ...src("s1", "x"), url: "javascript:alert(1)" }]]);
    render(<CardSources card={{ ...card, additional_source_ids: [], claim_classification: "fact" }} sources={bad} />);
    expect(document.querySelector("a")).toBeNull();
  });
  it("shows a disputed card without resolvable accounts as such, not as agreement", () => {
    render(<CardSources card={{ ...card, competing_accounts: [{ source_id: "gone", quote: "q" }] }} sources={sources} />);
    expect(screen.queryAllByTestId("competing-account")).toHaveLength(0);
    expect(screen.getByTestId("disputed-accounts").textContent).toMatch(/No competing accounts/);
  });
  it("property: each distinct resolvable id appears exactly once, in order", () => {
    const pool = ["s1", "s2", "zz"];
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...pool), { maxLength: 6 }), (extra) => {
        const { unmount } = render(
          <CardSources card={{ ...card, additional_source_ids: extra, claim_classification: "fact", competing_accounts: [] }} sources={sources} />,
        );
        const shown = screen.queryAllByTestId("card-source").map((e) => e.getAttribute("data-source-id"));
        const expected = Array.from(new Set(["s1", ...extra])).filter((i) => sources.has(i));
        unmount();
        expect(shown).toEqual(expected);
      }),
      { numRuns: 40 },
    );
  });
});
