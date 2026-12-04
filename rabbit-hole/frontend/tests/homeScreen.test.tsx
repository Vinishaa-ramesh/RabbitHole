// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import * as fc from "fast-check";
import { useSessionStore } from "../src/store/sessionStore";
import { HomeScreen, PANEL_BG, PANEL_TEXT, PANEL_MUTED, PANEL_ERROR } from "../src/screens/HomeScreen";
import { contrastRatio } from "../src/lib/flickerPlan";

beforeEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

describe("HomeScreen background and Input_Panel (Req 12.1, 12.2, 12.3)", () => {
  it("uses the bundled image as a covering page background with a solid fallback colour", () => {
    render(<HomeScreen />);
    const root = screen.getByTestId("home-screen");
    expect(root.style.backgroundImage).toMatch(/url\(.*input-background.*\.png/);
    expect(root.style.backgroundSize).toBe("cover");
    expect(root.style.backgroundColor).not.toBe("");
  });

  it("renders the form inside an Input_Panel", () => {
    render(<HomeScreen />);
    const panel = screen.getByTestId("input-panel");
    expect(panel.contains(screen.getByRole("textbox", { name: /story/i }))).toBe(true);
    expect(panel.contains(screen.getByRole("button", { name: /start investigation/i }))).toBe(true);
  });

  it("input is enabled, named and focused from first render", () => {
    render(<HomeScreen />);
    const ta = screen.getByRole("textbox", { name: /story/i }) as HTMLTextAreaElement;
    expect(ta.disabled).toBe(false);
    expect(document.activeElement).toBe(ta);
  });

  it("has no skip control, pointer, desk scene or camera", () => {
    render(<HomeScreen />);
    expect(screen.queryByRole("button", { name: /skip/i })).toBeNull();
    expect(screen.queryByTestId("text-pointer")).toBeNull();
    expect(screen.queryByTestId("desk-scene-art")).toBeNull();
    expect(screen.queryByTestId("desk-camera")).toBeNull();
  });

  it("background is decorative: no image element, no extra focusable or named content", () => {
    const { container } = render(<HomeScreen />);
    expect(container.querySelector("img, picture, video, canvas")).toBeNull();
    const root = screen.getByTestId("home-screen");
    expect(root.getAttribute("role")).toBeNull();
    expect(root.getAttribute("aria-label")).toBeNull();
    expect(root.getAttribute("tabindex")).toBeNull();
  });

  it("never touches sessionStorage", () => {
    const spies = (["getItem", "setItem", "removeItem", "clear"] as const).map((m) =>
      vi.spyOn(Storage.prototype, m)
    );
    try {
      render(<HomeScreen />);
      fireEvent.change(screen.getByRole("textbox"), { target: { value: "hello" } });
      fireEvent.click(screen.getByRole("button", { name: /start investigation/i }));
      for (const s of spies) expect(s).not.toHaveBeenCalled();
    } finally {
      spies.forEach((s) => s.mockRestore());
    }
  });

  it("makes no fetch or XHR request when rendering (background is a bundled asset, Req 12.2)", () => {
    const f = vi.fn();
    const xhr = vi.fn();
    vi.stubGlobal("fetch", f);
    vi.stubGlobal("XMLHttpRequest", function () {
      xhr();
    });
    try {
      render(<HomeScreen />);
      expect(f).not.toHaveBeenCalled();
      expect(xhr).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("Input_Panel contrast (Req 12.3)", () => {
  it.each([
    ["PANEL_TEXT", PANEL_TEXT],
    ["PANEL_MUTED", PANEL_MUTED],
    ["PANEL_ERROR", PANEL_ERROR],
  ])("%s reaches 4.5:1 against the panel colour", (_n, fg) => {
    expect(contrastRatio(fg, PANEL_BG)).toBeGreaterThanOrEqual(4.5);
  });

  it("rendered panel and error message use the contrast-checked colours", () => {
    render(<HomeScreen />);
    const panel = screen.getByTestId("input-panel");
    const probe = document.createElement("div");
    const norm = (c: string) => {
      probe.style.color = c;
      return probe.style.color;
    };
    expect(panel.style.background || panel.style.backgroundColor).toBe(norm(PANEL_BG));
    expect(panel.style.color).toBe(norm(PANEL_TEXT));
    fireEvent.click(screen.getByRole("button", { name: /start investigation/i }));
    expect(screen.getByRole("alert").style.color).toBe(norm(PANEL_ERROR));
  });
});

describe("HomeScreen validation", () => {
  it("keeps validation messages unchanged", () => {
    render(<HomeScreen />);
    fireEvent.click(screen.getByRole("button", { name: /start investigation/i }));
    expect(screen.getByText("Please enter a story or URL")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "short" } });
    fireEvent.click(screen.getByRole("button", { name: /start investigation/i }));
    expect(screen.getByText("Please enter at least 50 characters")).toBeTruthy();
  });
});

describe("HomeScreen paste filter (refinement 2.5)", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it("shows the minimum-length message and makes no fetch when filtered text is under 50 characters", () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    render(<HomeScreen />);
    const raw = "Advertisement\nWe use cookies to improve your experience. Accept all\n\nShort article text here.";
    expect(raw.trim().length).toBeGreaterThanOrEqual(50);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: raw } });
    fireEvent.click(screen.getByRole("button", { name: /start investigation/i }));
    expect(screen.getByText("Please enter at least 50 characters")).toBeTruthy();
    expect(f).not.toHaveBeenCalled();
  });
  it("submits the original, unfiltered input when the filtered text is long enough", async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ session_id: "s2" }) });
    vi.stubGlobal("fetch", f);
    render(<HomeScreen />);
    const raw = "Advertisement\nAlice Smith founded Acme Corp in 2010 and later moved to Paris.";
    fireEvent.change(screen.getByRole("textbox"), { target: { value: raw } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /start investigation/i }));
    });
    expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ story: raw });
    useSessionStore.getState().reset();
  });
});
describe("HomeScreen submit still works (Req 11.15)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    useSessionStore.getState().reset();
  });

  it("posts a valid story and moves to the building screen", async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ session_id: "sess-1" }) });
    vi.stubGlobal("fetch", f);
    render(<HomeScreen />);
    const story = "A".repeat(60);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: story } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /start investigation/i }));
    });
    expect(f).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0][0]).toBe("/story/submit");
    expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ story });
    expect(useSessionStore.getState().sessionId).toBe("sess-1");
    expect(useSessionStore.getState().screen).toBe("building");
  });

  it("shows the server error and a connection error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, json: async () => ({ detail: "Nope" }) }));
    render(<HomeScreen />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "B".repeat(60) } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /start investigation/i }));
    });
    expect(screen.getByRole("alert").textContent).toBe("Nope");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /start investigation/i }));
    });
    expect(screen.getByRole("alert").textContent).toBe("Could not connect to the server.");
  });

  it("Cmd+Enter submits through the keyboard shortcut", async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ session_id: "s2" }) });
    vi.stubGlobal("fetch", f);
    render(<HomeScreen />);
    const ta = screen.getByRole("textbox");
    fireEvent.change(ta, { target: { value: "C".repeat(60) } });
    await act(async () => {
      fireEvent.keyDown(ta, { key: "Enter", metaKey: true });
    });
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe("Feature: detective-board-redesign, Property 29: Typed input is kept on the Home_Screen with no intro state", () => {
  /** Validates: Requirements 12.4, 12.5, 12.6, 12.7, 12.8 */
  it("keeps exactly the typed string, input enabled and focused, no skip control, no sessionStorage access", () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 200 }).filter((t) => !t.includes("\r")),
        fc.constantFrom("keydown", "click-panel", "none"),
        (text, extra) => {
          cleanup();
          const spies = (["getItem", "setItem", "removeItem"] as const).map((m) =>
            vi.spyOn(Storage.prototype, m)
          );
          try {
            render(<HomeScreen />);
            const ta = screen.getByRole("textbox") as HTMLTextAreaElement;
            expect(ta.disabled).toBe(false);
            expect(document.activeElement).toBe(ta);
            fireEvent.change(ta, { target: { value: text } });
            if (extra === "keydown") fireEvent.keyDown(ta, { key: "a" });
            if (extra === "click-panel") fireEvent.click(screen.getByTestId("input-panel"));
            expect(ta.value).toBe(text);
            expect(ta.disabled).toBe(false);
            expect(document.activeElement).toBe(ta);
            expect(screen.queryByRole("button", { name: /skip/i })).toBeNull();
            for (const s of spies) expect(s).not.toHaveBeenCalled();
          } finally {
            spies.forEach((s) => s.mockRestore());
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});
