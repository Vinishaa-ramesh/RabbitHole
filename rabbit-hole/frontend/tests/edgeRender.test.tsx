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
        <StringEdge {...props} />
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
