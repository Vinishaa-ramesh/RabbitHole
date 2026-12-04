/** Notes persistence (legacy markers ignored). Validates: Requirements 7.11, 8.9, 11.4 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  STORAGE_KEY,
  loadNotes,
  saveNotes,
} from "../src/lib/notesPersistence";
import type { Card, Note } from "../src/types";

const note: Note = {
  id: "n1", text: "my note", position: { x: 1, y: 2 },
  created_at: "2024-01-01T00:00:00Z", card_id: null, is_user_written: true,
};
const legacyMarker = { id: "m1", card_id: "c1", position: { x: 3, y: 4 } };
const card: Card = {
  id: "c1", type: "event", title: "T", body: null, date: null,
  source_id: "s", is_turning_point: false, is_ghost: true,
  position: { x: 100, y: 200 },
};

beforeEach(() => localStorage.clear());
afterEach(() => { vi.restoreAllMocks(); });

describe("save/load", () => {
  it("restores saved notes", () => {
    saveNotes([note]);
    expect(loadNotes()).toEqual({ notes: [note] });
  });

  it("silently discards a legacy markers field without throwing or logging", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ notes: [note], markers: [legacyMarker, null, 5] }));
    let result: ReturnType<typeof loadNotes> = null;
    expect(() => { result = loadNotes(); }).not.toThrow();
    expect(result).toEqual({ notes: [note] });
    expect(result).not.toHaveProperty("markers");
    expect(err).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it("loads notes when only legacy markers exist", () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ markers: [legacyMarker] }));
    expect(loadNotes()).toEqual({ notes: [] });
  });

  it("returns null when storage is empty", () => {
    expect(loadNotes()).toBeNull();
  });

  it.each(["{not json", "null", "42", "[1,2]"])("returns null for corrupt value %s", (raw) => {
    localStorage.setItem(STORAGE_KEY, raw);
    expect(() => loadNotes()).not.toThrow();
    expect(loadNotes()).toBeNull();
  });

  it("drops malformed entries but keeps valid ones", () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ notes: [note, { id: "bad" }, null] })
    );
    expect(loadNotes()).toEqual({ notes: [note] });
  });

  it("returns null when getItem throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("unavailable");
    });
    expect(loadNotes()).toBeNull();
  });

  it("does not throw when setItem fails (quota)", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(() => saveNotes([note])).not.toThrow();
  });
});

describe("store integration", () => {
  beforeEach(() => { vi.resetModules(); });

  it("store actions still work when storage writes fail", async () => {
    const { useSessionStore } = await import("../src/store/sessionStore");
    const st = () => useSessionStore.getState();
    st().reset();
    useSessionStore.setState({ cards: new Map([["c1", card]]) });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(() => st().addFreeNote("hello", { x: 0, y: 0 })).not.toThrow();
    expect(st().notes.size).toBe(1);
  });

  it("persists store mutations and restores them after a simulated refresh", async () => {
    const first = (await import("../src/store/sessionStore")).useSessionStore;
    first.getState().reset();
    first.setState({ cards: new Map([["c1", card]]) });
    first.getState().addFreeNote("persist me", { x: 7, y: 8 });
    const saved = loadNotes();
    expect(saved?.notes.map((n) => n.text)).toEqual(["persist me"]);

    // Simulated refresh: fresh module instance reads from localStorage.
    vi.resetModules();
    const second = (await import("../src/store/sessionStore")).useSessionStore;
    expect(second).not.toBe(first);
    expect(Array.from(second.getState().notes.values())[0]).toMatchObject({ text: "persist me" });
  });

  it("setSessionId restores saved notes and sets the id", async () => {
    saveNotes([note]);
    const { useSessionStore } = await import("../src/store/sessionStore");
    useSessionStore.getState().reset();
    expect(useSessionStore.getState().notes.size).toBe(0);
    useSessionStore.getState().setSessionId("sess-2");
    const s = useSessionStore.getState();
    expect(s.sessionId).toBe("sess-2");
    expect(s.notes.get("n1")).toEqual(note);
  });

  it("setSessionId with corrupt storage sets the id without throwing", async () => {
    localStorage.setItem(STORAGE_KEY, "{corrupt");
    const { useSessionStore } = await import("../src/store/sessionStore");
    expect(() => useSessionStore.getState().setSessionId("s3")).not.toThrow();
    expect(useSessionStore.getState().sessionId).toBe("s3");
  });

  it("reset does not overwrite saved data", async () => {
    saveNotes([note]);
    const { useSessionStore } = await import("../src/store/sessionStore");
    useSessionStore.getState().reset();
    expect(loadNotes()?.notes).toEqual([note]);
  });
});
