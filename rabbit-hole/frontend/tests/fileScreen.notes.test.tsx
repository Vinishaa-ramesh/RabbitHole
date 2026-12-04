// @vitest-environment jsdom
/**
 * FileScreen "My notes" section: listing, user-written label, attached card
 * title, empty state, and the import notice listing each converted note.
 * (Import mechanics are covered in exportControls.import.test.tsx; here the
 * notice is checked from the File screen as a whole.)
 * **Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.9**
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { FileScreen } from "../src/screens/FileScreen";
import { useSessionStore } from "../src/store/sessionStore";
import type { Card } from "../src/types";
import { goToPageKind } from "./fileScreenPages";
const st = () => useSessionStore.getState();
const card: Card = {
  id: "c1", type: "person", title: "Ada Lovelace", body: null, date: null,
  source_id: "s1", is_turning_point: false, is_ghost: false, position: { x: 0, y: 0 },
};
beforeEach(() => {
  localStorage.clear();
  st().reset();
});
afterEach(cleanup);
describe("FileScreen notes", () => {
  it("shows an empty state when there are no notes", () => {
    render(<FileScreen />);
    goToPageKind("notes");
    expect(screen.getByTestId("file-notes-empty").textContent).toMatch(/no notes/i);
    expect(screen.queryAllByTestId("file-note")).toHaveLength(0);
  });
  it("lists every note with its text, labelled user-written", () => {
    st().addFreeNote("first thought", { x: 0, y: 0 });
    st().addFreeNote("second thought", { x: 5, y: 5 });
    render(<FileScreen />);
    goToPageKind("notes");
    const items = screen.getAllByTestId("file-note");
    expect(items).toHaveLength(2);
    expect(screen.queryByTestId("file-notes-empty")).toBeNull();
    const texts = items.map((i) => i.textContent ?? "");
    expect(texts.some((t) => t.includes("first thought"))).toBe(true);
    expect(texts.some((t) => t.includes("second thought"))).toBe(true);
    for (const i of items) expect(i.textContent).toMatch(/user-written/i);
    expect(screen.getByTestId("file-notes").textContent).toMatch(/not evidence/i);
  });
  it("shows the attached card's title for an attached note and none for a free note", () => {
    useSessionStore.setState({ cards: new Map([["c1", card]]) });
    st().addAttachedNote("about Ada", "c1");
    st().addFreeNote("loose", { x: 1, y: 1 });
    render(<FileScreen />);
    goToPageKind("notes");
    const items = screen.getAllByTestId("file-note");
    const attached = items.find((i) => i.textContent?.includes("about Ada"))!;
    const free = items.find((i) => i.textContent?.includes("loose"))!;
    expect(within(attached).getByTestId("file-note-card").textContent).toBe("Ada Lovelace");
    expect(within(free).queryByTestId("file-note-card")).toBeNull();
  });
  it("import notice on the File screen lists each converted note", async () => {
    const note = (id: string, text: string) => ({
      id, text, position: { x: 1, y: 2 }, created_at: "2024-01-01T00:00:00Z",
      card_id: "gone", is_user_written: true, offset: { x: 0, y: 0 },
    });
    const file = new File(
      [JSON.stringify({
        cards: [{ id: "a", type: "person", title: "Ada", body: null, date: null, source_id: "s1", is_turning_point: false, is_ghost: false }],
        links: [],
        sources: [{ id: "s1", url: "https://e.com", excerpt: "e", publication_date: null }],
        notes: [note("n1", "alpha orphan"), note("n2", "beta orphan")],
      })],
      "inv.json", { type: "application/json" },
    );
    render(<FileScreen />);
    fireEvent.change(screen.getByTestId("import-json-input"), { target: { files: [file] } });
    const notice = await screen.findByTestId("import-notice");
    const items = Array.from(notice.querySelectorAll("li")).map((li) => li.textContent ?? "");
    expect(items).toHaveLength(2);
    expect(items[0]).toContain("alpha orphan");
    expect(items[1]).toContain("beta orphan");
    // Converted notes now appear in the list as free notes.
    goToPageKind("notes");
    const listed = screen.getAllByTestId("file-note");
    expect(listed).toHaveLength(2);
    for (const l of listed) expect(within(l).queryByTestId("file-note-card")).toBeNull();
  });
});
