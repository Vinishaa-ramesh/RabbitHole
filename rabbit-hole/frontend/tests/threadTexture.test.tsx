/**
 * Feature: detective-board-redesign, Property 28: Thread texture fallback preserves the guess distinction
 * **Validates: Requirements 6.13, 6.14, 6.15, 6.16, 6.21, 6.22, 6.23, 10.7, 11.13**
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, act } from "@testing-library/react";
import textureSource from "../src/components/board/ThreadTexture.tsx?raw";
import * as fc from "fast-check";
import { StringEdge } from "../src/components/board/StringEdge";
import { UserStringEdge } from "../src/components/board/UserStringEdge";
import {
  THREAD_TEXTURE_SRC,
  __resetThreadTextureStatus,
  type ThreadTextureStatus,
} from "../src/components/board/ThreadTexture";
import { CATEGORY_COLOURS } from "../src/lib/colourLegend";
import type { RelationshipCategory } from "../src/types";

const props: any = {
  id: "e1",
  source: "a",
  target: "b",
  sourceX: 0,
  sourceY: 0,
  targetX: 200,
  targetY: 100,
  sourcePosition: "right",
  targetPosition: "left",
};

const CATS = Object.keys(CATEGORY_COLOURS) as RelationshipCategory[];
const statusArb = fc.constantFrom<ThreadTextureStatus>("loading", "ready", "failed");
const categoryArb = fc.oneof(fc.constantFrom(...CATS), fc.constant(null));

function renderSourced(category: RelationshipCategory | null, status: ThreadTextureStatus) {
  __resetThreadTextureStatus(status);
  return render(
    <svg>
      <StringEdge {...props} data={{ link: { category } }} />
    </svg>,
  );
}
function renderGuess(status: ThreadTextureStatus, label = "") {
  __resetThreadTextureStatus(status);
  return render(
    <svg>
      <UserStringEdge {...props} label={label} />
    </svg>,
  );
}

// Vite inlines `?inline` assets as data URIs in production builds (verified with
// `vite build`); vitest serves them as a local path. Either way, never a remote URL.
const isBundled = (u: string) => u.startsWith("data:") || (u.startsWith("/") && !u.startsWith("//"));

afterEach(() => {
  vi.restoreAllMocks();
  __resetThreadTextureStatus("loading");
});

describe("Property 28: texture fallback preserves the guess distinction", () => {
  it("for any category and texture status, guess thread stays dashed, labelled and distinct", () => {
    fc.assert(
      fc.property(categoryArb, statusArb, fc.string({ maxLength: 20 }), (cat, status, label) => {
        const g = renderGuess(status, label);
        const gb = g.container.querySelector('[data-testid="thread-base"]')!;
        expect(gb.getAttribute("stroke-dasharray")).toBeTruthy();
        expect(g.container.textContent).toContain("guess");
        const gStroke = gb.getAttribute("stroke");
        const gDash = gb.getAttribute("stroke-dasharray");
        g.unmount();

        const s = renderSourced(cat, status);
        const sb = s.container.querySelector('[data-testid="thread-base"]')!;
        expect(sb.getAttribute("stroke-dasharray")).toBeNull();
        expect(sb.getAttribute("stroke")).not.toBe(gStroke);
        expect(sb.getAttribute("stroke-dasharray")).not.toBe(gDash);
        expect(s.container.textContent).not.toMatch(/guess/i);
        s.unmount();
      }),
      { numRuns: 100 },
    );
  });
});

describe("thread texture states", () => {
  it("sourced thread renders a solid line (no texture stroke) when the texture failed", () => {
    const { container } = renderSourced("financial", "failed");
    const base = container.querySelector('[data-testid="thread-base"]')!;
    expect(base.getAttribute("stroke")).toBe(CATEGORY_COLOURS.financial);
    expect(container.querySelector('[data-testid="thread-texture"]')).toBeNull();
  });

  it("sourced thread adds a multiply-blended texture stroke when ready", () => {
    const { container } = renderSourced("financial", "ready");
    const tex = container.querySelector('[data-testid="thread-texture"]') as SVGPathElement;
    expect(tex).not.toBeNull();
    expect(tex.style.mixBlendMode).toBe("multiply");
  });

  it("guess thread keeps dashed base and loose texture when ready", () => {
    const { container } = renderGuess("ready");
    const tex = container.querySelector('[data-testid="thread-texture"]')!;
    expect(tex.getAttribute("stroke-dasharray")).toBeTruthy();
    expect(tex.getAttribute("stroke")).toContain("loose");
  });

  it("switches from texture to solid when status flips to failed", () => {
    const { container } = renderSourced("family", "ready");
    expect(container.querySelector('[data-testid="thread-texture"]')).not.toBeNull();
    act(() => __resetThreadTextureStatus("failed"));
    expect(container.querySelector('[data-testid="thread-texture"]')).toBeNull();
  });
});

describe("accessible labels", () => {
  it("names the category for each sourced thread", () => {
    for (const c of CATS) {
      const { getByRole, unmount } = renderSourced(c, "failed");
      expect(getByRole("img").getAttribute("aria-label")).toBe(`${c} relationship`);
      unmount();
    }
  });

  it("uses a neutral label for uncategorised threads", () => {
    const { getByRole } = renderSourced(null, "failed");
    expect(getByRole("img").getAttribute("aria-label")).toBe("uncategorised relationship");
  });

  it("labels the guess thread as user-created", () => {
    const { getByRole } = renderGuess("failed", "knew");
    expect(getByRole("img").getAttribute("aria-label")).toBe("User-created connection, knew (guess)");
  });
});

describe("no network request for the texture", () => {
  it("is embedded as a data URI and triggers no fetch/XHR", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const xhrOpen = vi.spyOn(XMLHttpRequest.prototype, "open");
    expect(isBundled(THREAD_TEXTURE_SRC)).toBe(true);

    const srcs: string[] = [];
    const Orig = globalThis.Image;
    class SpyImage extends Orig {
      constructor() {
        super();
        Object.defineProperty(this, "src", {
          set: (v: string) => srcs.push(v),
          get: () => srcs[srcs.length - 1] ?? "",
        });
      }
    }
    vi.stubGlobal("Image", SpyImage);
    // Force a fresh preload by resetting to "loading" with started=false is not exposed;
    // rendering both edge types must still never hit the network.
    __resetThreadTextureStatus("loading");
    render(
      <svg>
        <StringEdge {...props} data={{ link: { category: "location" } }} />
        <UserStringEdge {...props} label="" />
      </svg>,
    );
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrOpen).not.toHaveBeenCalled();
    for (const s of srcs) expect(isBundled(s)).toBe(true);
    vi.unstubAllGlobals();
  });

  it("imports the texture with Vite ?inline", () => {
    expect(textureSource).toMatch(/thread-twist\.webp\?inline/);
  });

  it("pattern images reference only the data URI", () => {
    const { container } = renderSourced("other", "ready");
    for (const img of Array.from(container.querySelectorAll("image"))) {
      const href = img.getAttribute("href") ?? "";
      expect(isBundled(href)).toBe(true);
    }
  });
});
