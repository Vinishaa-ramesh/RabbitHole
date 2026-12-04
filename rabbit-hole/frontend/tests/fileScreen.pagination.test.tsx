/**
 * Bug-condition exploration (refinement 1.8): the Investigation File is a
 * paginated paper report. Expected to FAIL on unfixed code: one continuous dark
 * scroll with no page controls.
 * **Validates: Requirements 2.8, 3.10**
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FileScreen } from "../src/screens/FileScreen";
import { useSessionStore } from "../src/store/sessionStore";
import type { Card, Source } from "../src/types";

const st = () => useSessionStore.getState();

const N_CARDS = 10;
const N_SOURCES = 8;
const N_NOTES = 7;

function mkCard(i: number): Card {
  return {
    id: `c${i}`, type: "person", title: `Cardtitle${i}x`, body: `Body text ${i}`, date: null,
    source_id: `s${i % N_SOURCES}`, is_turning_point: false, is_ghost: false, position: { x: 0, y: 0 },
  };
}
function mkSource(i: number): Source {
  return { id: `s${i}`, url: `https://example.com/src${i}x`, excerpt: `Excerpt ${i}`, publication_date: null } as Source;
}

function seed() {
  st().reset();
  const cards = Array.from({ length: N_CARDS }, (_, i) => mkCard(i));
  const sources = Array.from({ length: N_SOURCES }, (_, i) => mkSource(i));
  useSessionStore.setState({
    cards: new Map(cards.map((c) => [c.id, c])),
    sources: new Map(sources.map((s) => [s.id, s])),
    turningPoint: { card_id: "c0", explanation: "Possible turning point explanation", source_id: "s0" },
  });
  for (let i = 0; i < N_NOTES; i++) st().addFreeNote(`Notetext${i}x`, { x: i, y: i });
}

function luminance(rgb: string): number {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(rgb);
  if (!m) return 0;
  return (0.2126 * +m[1] + 0.7152 * +m[2] + 0.0722 * +m[3]) / 255;
}

beforeEach(() => {
  localStorage.clear();
  seed();
});
afterEach(cleanup);

const next = () => screen.getByTestId("file-next");

describe("paginated paper report", () => {
  it("renders one paper page with Previous/Next and a 'Page x of y' indicator", () => {
    render(<FileScreen />);
    const page = screen.getByTestId("file-page");
    expect(luminance(page.style.backgroundColor)).toBeGreaterThan(0.6); // light paper, not dark
    expect(screen.getByTestId("file-prev")).toBeDisabled();
    expect(screen.getByTestId("file-page-indicator").textContent).toMatch(/^Page 1 of \d+$/);
  });

  it("does not render every card on the first page (not a continuous scroll)", () => {
    render(<FileScreen />);
    expect(screen.queryAllByTestId("file-card").length).toBeLessThan(N_CARDS);
  });

  it("every Turning Point, card, source and note is reachable across pages", () => {
    render(<FileScreen />);
    const text = new Set<string>();
    const kinds = new Set<string>();
    let guard = 0;
    for (;;) {
      const page = screen.getByTestId("file-page");
      kinds.add(page.getAttribute("data-page-kind") ?? "");
      text.add(page.textContent ?? "");
      if ((next() as HTMLButtonElement).disabled || guard++ > 50) break;
      fireEvent.click(next());
    }
    const all = Array.from(text).join("\n");
    expect(kinds).toEqual(new Set(["turning_point", "cards", "sources", "notes"]));
    expect(all).toContain("Possible turning point explanation");
    for (let i = 0; i < N_CARDS; i++) expect(all).toContain(`Cardtitle${i}x`);
    for (let i = 0; i < N_SOURCES; i++) expect(all).toContain(`https://example.com/src${i}x`);
    for (let i = 0; i < N_NOTES; i++) expect(all).toContain(`Notetext${i}x`);
    expect(all).toMatch(/not evidence/i);
    const last = screen.getByTestId("file-page-indicator").textContent!;
    const [, cur, total] = /Page (\d+) of (\d+)/.exec(last)!;
    expect(cur).toBe(total);
  });

  it("Previous returns to the earlier page", () => {
    render(<FileScreen />);
    fireEvent.click(next());
    expect(screen.getByTestId("file-page-indicator").textContent).toMatch(/^Page 2 of/);
    fireEvent.click(screen.getByTestId("file-prev"));
    expect(screen.getByTestId("file-page-indicator").textContent).toMatch(/^Page 1 of/);
  });

  it("PDF export from a non-final page sends every card, source and note", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, blob: async () => new Blob(["x"]) });
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => {} }));
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    try {
      render(<FileScreen />);
      expect(screen.getByTestId("file-page-indicator").textContent).toMatch(/^Page 1 of/);
      fireEvent.click(screen.getByText("Export PDF"));
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
      expect(fetchMock.mock.calls[0][0]).toBe("/export/pdf");
      const body = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(body.cards).toHaveLength(N_CARDS);
      expect(body.sources).toHaveLength(N_SOURCES);
      expect(body.notes).toHaveLength(N_NOTES);
      expect(JSON.stringify(body).toLowerCase()).not.toMatch(/pageindex|file-page|"page"/);
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });

  it("JSON export from page 1 still contains every card, source and note", () => {
    render(<FileScreen />);
    const json = JSON.parse(st().exportJSON());
    expect(json.cards).toHaveLength(N_CARDS);
    expect(json.sources).toHaveLength(N_SOURCES);
    expect(json.notes).toHaveLength(N_NOTES);
  });
});
