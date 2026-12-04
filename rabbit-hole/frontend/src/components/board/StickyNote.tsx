import { useEffect, useId, useRef, useState } from "react";
import type { NodeProps } from "@xyflow/react";
import { useSessionStore } from "../../store/sessionStore";
import { TYPOGRAPHY } from "../../lib/designTokens";

export const NOTE_MAX_LENGTH = 2000;

export interface StickyNoteData extends Record<string, unknown> {
  noteId: string;
  text: string;
  /**
   * Draft notes are not in the store yet (the store rejects empty text).
   * On blur with non-empty text, `onDraftCommit` is called so the owner can
   * create the note; with empty text, `onDraftCancel` discards the draft.
   */
  draft?: boolean;
  onDraftCommit?: (text: string) => void;
  onDraftCancel?: () => void;
}

/**
 * User-written sticky note (stickyNoteNode). Plain text only, rendered in a
 * textarea; never as HTML. Visually distinct from evidence cards: yellow,
 * dashed border, handwriting font, and an explicit "user-written" label.
 */
export function StickyNote({ data }: NodeProps) {
  const { noteId, text, draft, onDraftCommit, onDraftCancel } = data as StickyNoteData;
  const updateNoteText = useSessionStore((s) => s.updateNoteText);
  const deleteNote = useSessionStore((s) => s.deleteNote);
  const [value, setValue] = useState(text);
  const ref = useRef<HTMLTextAreaElement>(null);
  const counterId = useId();

  // Keep in sync with external changes (undo/redo) when not a draft.
  useEffect(() => {
    setValue(text);
  }, [text]);

  useEffect(() => {
    if (draft) ref.current?.focus();
  }, [draft]);

  const commit = () => {
    if (draft) {
      if (value.trim() === "") onDraftCancel?.();
      else onDraftCommit?.(value);
      return;
    }
    if (value === text) return;
    if (value.trim() === "") {
      // Store rejects empty text: restore the last saved text.
      setValue(text);
      return;
    }
    updateNoteText(noteId, value);
  };

  const remaining = NOTE_MAX_LENGTH - value.length;

  return (
    <div
      data-testid="sticky-note"
      style={{
        width: 200,
        padding: 8,
        background: "#F3E27A",
        border: "2px dashed #8a7a1f",
        borderRadius: 2,
        boxShadow: "3px 4px 8px rgba(0,0,0,0.45)",
        fontFamily: TYPOGRAPHY.stickyNote,
        color: "#2b2410",
        display: "flex",
        flexDirection: "column",
        gap: 4,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 10, fontFamily: TYPOGRAPHY.uiControls, textTransform: "uppercase" }}>
          user-written
        </span>
        <button
          type="button"
          className="nodrag"
          aria-label="Delete note"
          onClick={() => (draft ? onDraftCancel?.() : deleteNote(noteId))}
          style={{ fontSize: 11, cursor: "pointer" }}
        >
          Delete
        </button>
      </div>
      <textarea
        ref={ref}
        className="nodrag nowheel"
        aria-label="Sticky note text (user-written)"
        aria-describedby={counterId}
        maxLength={NOTE_MAX_LENGTH}
        value={value}
        rows={5}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        style={{
          resize: "vertical",
          background: "transparent",
          border: "none",
          fontFamily: "inherit",
          fontSize: 14,
          color: "inherit",
        }}
      />
      <span id={counterId} style={{ fontSize: 10, fontFamily: TYPOGRAPHY.uiControls, textAlign: "right" }}>
        {remaining} characters remaining
      </span>
    </div>
  );
}

export default StickyNote;
