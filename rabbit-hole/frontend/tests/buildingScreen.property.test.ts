/**
 * Property 8: Progress labels cover all pipeline steps
 * **Validates: Requirements 3.3**
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import * as fc from "fast-check";
// @ts-expect-error - Vite raw import of the backend source (no type declaration)
import orchestratorSrc from "../../backend/app/pipeline/orchestrator.py?raw";
import { createElement } from "react";
import { render, screen, cleanup } from "@testing-library/react";

// Board (React Flow) and SSE transport are external to this property.
vi.mock("../src/components/board/Board", () => ({ Board: () => null }));
vi.mock("../src/hooks/useSSE", () => ({ useSSE: () => ({ status: "open" }) }));

import { BuildingScreen, STEP_LABELS } from "../src/screens/BuildingScreen";
import { useSessionStore } from "../src/store/sessionStore";

/** Step identifiers actually emitted by the backend orchestrator. */
function backendSteps(): string[] {
  const src = orchestratorSrc as string;
  const steps = new Set<string>();
  for (const m of src.matchAll(/_encode_sse\("pipeline\.step",\s*\{"step":\s*"([^"]+)"\}\)/g)) {
    steps.add(m[1]);
  }
  return [...steps];
}

describe("Property 8: Progress labels cover all pipeline steps", () => {
  beforeEach(() => {
    cleanup();
    useSessionStore.setState({ sessionId: "s1", error: null, pipelineStep: null });
  });

  it("backend emits at least the seven pipeline steps", () => {
    expect(backendSteps().length).toBeGreaterThanOrEqual(7);
  });

  it("every backend step renders a non-empty, human-readable label", () => {
    const steps = backendSteps();
    fc.assert(
      fc.property(fc.constantFrom(...steps), (step) => {
        cleanup();
        useSessionStore.setState({ pipelineStep: step, error: null });
        render(createElement(BuildingScreen));

        const label = STEP_LABELS[step];
        expect(label).toBeTruthy();
        expect(label.trim().length).toBeGreaterThan(0);
        expect(label).not.toBe(step); // not the raw identifier
        expect(screen.getByText(label)).toBeInTheDocument();
      }),
      { numRuns: Math.max(steps.length * 3, 20) }
    );
  });
});
