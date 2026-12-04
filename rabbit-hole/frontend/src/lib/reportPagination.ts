/**
 * Pure page model for the Investigation File. Order: Turning Point (when
 * present), Cards, Sources, My Notes. Cards, Sources and Notes each have at
 * least one page so their empty states stay reachable.
 */
import type { Card, Note, Source, TurningPoint } from "../types";

export const CARDS_PER_PAGE = 4;
export const SOURCES_PER_PAGE = 6;
export const NOTES_PER_PAGE = 5;

export type ReportPage =
  | { kind: "turning_point" }
  | { kind: "cards"; cards: Card[]; sectionPage: number; sectionPageCount: number }
  | { kind: "sources"; sources: Source[]; sectionPage: number; sectionPageCount: number }
  | { kind: "notes"; notes: Note[]; sectionPage: number; sectionPageCount: number };

function chunk<T>(items: T[], size: number): T[][] {
  if (items.length === 0) return [[]];
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export function buildReportPages(input: {
  turningPoint: TurningPoint | null;
  cards: Card[];
  sources: Source[];
  notes: Note[];
}): ReportPage[] {
  const pages: ReportPage[] = [];
  if (input.turningPoint) pages.push({ kind: "turning_point" });
  const cardChunks = chunk(input.cards, CARDS_PER_PAGE);
  cardChunks.forEach((cards, i) =>
    pages.push({ kind: "cards", cards, sectionPage: i + 1, sectionPageCount: cardChunks.length }));
  const sourceChunks = chunk(input.sources, SOURCES_PER_PAGE);
  sourceChunks.forEach((sources, i) =>
    pages.push({ kind: "sources", sources, sectionPage: i + 1, sectionPageCount: sourceChunks.length }));
  const noteChunks = chunk(input.notes, NOTES_PER_PAGE);
  noteChunks.forEach((notes, i) =>
    pages.push({ kind: "notes", notes, sectionPage: i + 1, sectionPageCount: noteChunks.length }));
  return pages;
}
