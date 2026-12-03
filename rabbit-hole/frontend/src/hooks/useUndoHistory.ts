/**
 * useUndoHistory — thin wrapper exposing undo to components.
 *
 * The Zustand store owns all history management (BoardSnapshot recording,
 * 50-entry cap, state restoration). This hook simply exposes the store's
 * undo action and current stack size to React components.
 *
 * Requirements: 5.7
 */

import { useCallback } from "react";
import type { BoardSnapshot } from "../types";
import { useSessionStore } from "../store/sessionStore";

// BoardSnapshot is imported for type documentation purposes; the store
// manages snapshot creation and restoration internally.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
type _BoardSnapshotRef = BoardSnapshot;

export function useUndoHistory() {
  const undo = useSessionStore((s) => s.undo);
  const historyLength = useSessionStore((s) => s.history.length);

  const handleUndo = useCallback(() => {
    undo();
  }, [undo]);

  return {
    undo: handleUndo,
    historyLength,
    canUndo: historyLength > 0,
  };
}
