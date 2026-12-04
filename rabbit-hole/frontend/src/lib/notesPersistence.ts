/**
 * localStorage persistence for user-written notes only.
 * Cards, links and sources are intentionally not persisted.
 */

import type { Note } from "../types";

export const STORAGE_KEY = "rabbit-hole.notes-and-markers.v1";
const NOTE_MAX_LENGTH = 2000;

function getStorage(): Storage | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage;
  } catch {
    return null; // access can throw (e.g. blocked storage)
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function parseXY(v: unknown): { x: number; y: number } | null {
  if (!isRecord(v)) return null;
  const { x, y } = v;
  if (typeof x !== "number" || typeof y !== "number") return null;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}

function parseNote(v: unknown): Note | null {
  if (!isRecord(v)) return null;
  if (typeof v.id !== "string" || v.id === "") return null;
  if (typeof v.text !== "string" || v.text.trim() === "") return null;
  if (typeof v.created_at !== "string") return null;
  const position = parseXY(v.position);
  if (!position) return null;
  const cardId = v.card_id ?? null;
  if (cardId !== null && typeof cardId !== "string") return null;
  const note: Note = {
    id: v.id,
    text: v.text.slice(0, NOTE_MAX_LENGTH),
    position,
    created_at: v.created_at,
    card_id: cardId,
    is_user_written: true,
  };
  if (v.offset !== undefined && v.offset !== null) {
    const offset = parseXY(v.offset);
    if (!offset) return null;
    note.offset = offset;
  }
  return note;
}

export function saveNotes(notes: Note[]): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, notes }));
  } catch {
    // Quota exceeded or storage unavailable: persistence is best-effort.
  }
}

export function loadNotes(): { notes: Note[] } | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data)) return null;
    const rawNotes = Array.isArray(data.notes) ? data.notes : [];
    // A legacy `markers` field, if present, is intentionally ignored and dropped.
    const notes = rawNotes.map(parseNote).filter((n): n is Note => n !== null);
    return { notes };
  } catch {
    return null; // corrupt JSON or unavailable storage
  }
}
