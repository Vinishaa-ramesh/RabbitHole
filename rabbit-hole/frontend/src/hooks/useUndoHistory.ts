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
import { useSessionStore } from "../store/sessionStore";


export function useUndoHistory() {
  const undo = useSessionStore((s) => s.undo);
  const redo = useSessionStore((s) => s.redo);
  const historyLength = useSessionStore((s) => s.history.length);
  const futureLength = useSessionStore((s) => s.future.length);

  const handleUndo = useCallback(() => {
    undo();
  }, [undo]);

  const handleRedo = useCallback(() => {
    redo();
  }, [redo]);

  return {
    undo: handleUndo,
    redo: handleRedo,
    historyLength,
    canUndo: historyLength > 0,
    canRedo: futureLength > 0,
  };
}
