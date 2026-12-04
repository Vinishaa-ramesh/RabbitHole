/**
 * Render test for edge visual distinction (Property 11).
 * **Validates: Requirements 4.6, 8.3**
 */

import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { StringEdge } from "../src/components/board/StringEdge";
import { UserStringEdge } from "../src/components/board/UserStringEdge";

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

function renderBoth() {
  return render(
    <svg>
      <g data-testid="fact">
        <StringEdge {...props} data={{ link: { category: "location" } }} />
      </g>
      <g data-testid="user">
        <UserStringEdge {...props} label="" />
      </g>
    </svg>
  );
}

describe("Property 11: user strings are visually distinct from fact strings", () => {
  it("fact edge uses #B33A35, solid, with no guess label", () => {
    const { getByTestId } = renderBoth();
    const fact = getByTestId("fact");
    const path = fact.querySelector("path")!;
    expect(path.getAttribute("stroke")).toBe("#B33A35");
    expect(path.getAttribute("stroke-dasharray")).toBeNull();
    expect(fact.textContent).not.toMatch(/guess/i);
  });

  it("user edge is cream and labelled 'guess'", () => {
    const { getByTestId } = renderBoth();
    const user = getByTestId("user");
    const path = user.querySelector("path")!;
    expect(path.getAttribute("stroke")).toBe("#E8E0D0");
    expect(user.textContent).toContain("guess");
  });

  it("user edge keeps the supplied label alongside 'guess'", () => {
    const { getByTestId } = render(
      <svg>
        <g data-testid="user">
          <UserStringEdge {...props} label="knew" />
        </g>
      </svg>
    );
    expect(getByTestId("user").textContent).toBe("knew (guess)");
  });

  it("the two edges differ in rendered style", () => {
    const { getByTestId } = renderBoth();
    const f = getByTestId("fact").querySelector("path")!;
    const u = getByTestId("user").querySelector("path")!;
    expect(f.getAttribute("stroke")).not.toBe(u.getAttribute("stroke"));
    expect(f.getAttribute("stroke-dasharray")).not.toBe(u.getAttribute("stroke-dasharray"));
    expect(getByTestId("fact").innerHTML).not.toBe(getByTestId("user").innerHTML);
  });
});

/**
 * Feature: detective-board-redesign, Property 6: Guess threads are always visually distinct from sourced threads
 * **Validates: Requirements 6.9, 6.10, 6.14, 6.15, 6.21, 11.2**
 */
import * as fc from "fast-check";
import { CATEGORY_COLOURS, NEUTRAL_COLOUR } from "../src/lib/colourLegend";
import { __resetThreadTextureStatus } from "../src/components/board/ThreadTexture";
import type { RelationshipCategory } from "../src/types";

const CATS_P6 = Object.keys(CATEGORY_COLOURS) as RelationshipCategory[];

describe("Property 6: guess threads are always visually distinct from sourced threads", () => {
  it("for any category (or none), sourced and guess threads differ in stroke, dash and label", () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.constantFrom(...CATS_P6), fc.constant(null)),
        fc.string({ maxLength: 20 }),
        (cat, label) => {
          const { container, unmount } = render(
            <svg>
              <g data-testid="s"><StringEdge {...props} data={{ link: { category: cat } }} /></g>
              <g data-testid="g"><UserStringEdge {...props} label={label} /></g>
            </svg>,
          );
          const sb = container.querySelector('[data-testid="s"] [data-testid="thread-base"]')!;
          const gb = container.querySelector('[data-testid="g"] [data-testid="thread-base"]')!;
          expect(sb.getAttribute("stroke")).toBe(cat ? CATEGORY_COLOURS[cat] : NEUTRAL_COLOUR);
          expect(gb.getAttribute("stroke")).not.toBe(sb.getAttribute("stroke"));
          expect(sb.getAttribute("stroke-dasharray")).toBeNull();
          expect(gb.getAttribute("stroke-dasharray")).toBeTruthy();
          expect(container.querySelector('[data-testid="g"]')!.textContent).toContain("guess");
          expect(container.querySelector('[data-testid="s"]')!.textContent).not.toMatch(/guess/i);
          unmount();
        },
      ),
      { numRuns: 100 },
    );
  });

  it("a sourced edge with no link data uses the neutral colour", () => {
    __resetThreadTextureStatus("failed");
    const { container } = render(<svg><StringEdge {...props} data={{}} /></svg>);
    expect(container.querySelector("path")!.getAttribute("stroke")).toBe(NEUTRAL_COLOUR);
  });
});
