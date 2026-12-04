/**
 * Sticky note component (task 6.8).
 * Validates: Requirements 8.15-8.19, 10.1
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { NodeProps } from "@xyflow/react";
import StickyNote from "../src/components/board/StickyNote";
import { useSessionStore } from "../src/store/sessionStore";

const props = (data: Record<string, unknown>) => ({ data }) as unknown as NodeProps;

beforeEach(() => {
  useSessionStore.getState().reset();
  useSessionStore.getState().addFreeNote("hello", { x: 0, y: 0 });
});

describe("StickyNote", () => {
  it("shows label, limit, counter; commits on blur; deletes", () => {
    const id = Array.from(useSessionStore.getState().notes.keys())[0];
    render(<StickyNote {...props({ noteId: id, text: "hello" })} />);
    expect(screen.getByText("user-written")).toBeTruthy();
    const ta = screen.getByRole("textbox") as HTMLTextAreaElement;
    expect(ta.maxLength).toBe(2000);
    expect(screen.getByText("1995 characters remaining")).toBeTruthy();
    fireEvent.change(ta, { target: { value: "changed" } });
    fireEvent.blur(ta);
    expect(useSessionStore.getState().notes.get(id)?.text).toBe("changed");
    fireEvent.click(screen.getByRole("button", { name: "Delete note" }));
    expect(useSessionStore.getState().notes.size).toBe(0);
  });

  it("draft: empty blur cancels, non-empty blur commits", () => {
    const onCommit = vi.fn();
    const onCancel = vi.fn();
    render(<StickyNote {...props({ noteId: "d", text: "", draft: true, onDraftCommit: onCommit, onDraftCancel: onCancel })} />);
    const ta = screen.getByRole("textbox");
    fireEvent.blur(ta);
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.change(ta, { target: { value: "x" } });
    fireEvent.blur(ta);
    expect(onCommit).toHaveBeenCalledWith("x");
  });
});
