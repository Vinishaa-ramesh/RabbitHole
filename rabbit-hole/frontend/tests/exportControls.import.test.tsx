// @vitest-environment jsdom
/**
 * ExportControls: local JSON import (FileReader, no network), inline error,
 * dismissible conversion notice, and notes in the PDF request body.
 * **Validates: Requirements 9.4, 9.9, 9.10**
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { ExportControls } from "../src/components/ExportControls";
import { useSessionStore } from "../src/store/sessionStore";
import type { Note } from "../src/types";

const exportFile = (notes: unknown[]) =>
  JSON.stringify({
    cards: [{ id: "a", type: "person", title: "Ada", body: null, date: null, source_id: "s1", is_turning_point: false, is_ghost: false }],
    links: [],
    sources: [{ id: "s1", url: "https://e.com", excerpt: "e", publication_date: null }],
    notes,
  });

const note = (id: string, card_id: string | null, text = `text ${id}`) => ({
  id, text, position: { x: 1, y: 2 }, created_at: "2024-01-01T00:00:00Z",
  card_id, is_user_written: true, ...(card_id ? { offset: { x: 0, y: 0 } } : {}),
});

function upload(content: string) {
  const input = screen.getByTestId("import-json-input") as HTMLInputElement;
  const file = new File([content], "inv.json", { type: "application/json" });
  fireEvent.change(input, { target: { files: [file] } });
}

describe("ExportControls import", () => {
  let fetchSpy: { mockRestore: () => void; mock: { calls: unknown[][] } };
  beforeEach(() => {
    localStorage.clear();
    useSessionStore.getState().reset();
    fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(new Blob(["%PDF"]), { status: 200 }));
  });
  afterEach(() => {
    cleanup();
    fetchSpy.mockRestore();
  });

  it("imports a valid file without any network request", async () => {
    render(<ExportControls />);
    upload(exportFile([note("n1", "a")]));
    await waitFor(() => expect(useSessionStore.getState().cards.has("a")).toBe(true));
    expect(useSessionStore.getState().notes.get("n1")?.card_id).toBe("a");
    expect(screen.queryByTestId("import-notice")).toBeNull();
    expect(screen.queryByTestId("import-error")).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("lists each converted note in a dismissible notice", async () => {
    render(<ExportControls />);
    upload(exportFile([note("n1", "gone", "first orphan"), note("n2", "missing", "second orphan")]));
    const notice = await screen.findByTestId("import-notice");
    const items = notice.querySelectorAll("li");
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain("first orphan");
    expect(items[1].textContent).toContain("second orphan");
    expect(useSessionStore.getState().notes.get("n1")?.card_id).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss import notice" }));
    expect(screen.queryByTestId("import-notice")).toBeNull();
  });

  it("shows an inline error and leaves the store untouched for malformed JSON", async () => {
    useSessionStore.getState().addFreeNote("keep me", { x: 0, y: 0 });
    const before = useSessionStore.getState().notes;
    render(<ExportControls />);
    upload("{ not json");
    expect(await screen.findByTestId("import-error")).toBeTruthy();
    expect(useSessionStore.getState().notes).toBe(before);
  });

  it("includes notes in the PDF request body", async () => {
    useSessionStore.getState().addFreeNote("pdf note", { x: 0, y: 0 });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:x");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    render(<ExportControls />);
    fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
    const body = JSON.parse((fetchSpy.mock.calls[0][1] as RequestInit).body as string);
    expect((body.notes as Note[]).map((n) => n.text)).toEqual(["pdf note"]);
  });
});
