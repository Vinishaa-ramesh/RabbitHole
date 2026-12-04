// Shared TypeScript interfaces mirroring the backend Pydantic models.

export type CardType =
  | "story"
  | "person"
  | "organization"
  | "event"
  | "quote"
  | "document"
  | "question";

export interface Source {
  id: string;
  url: string;
  excerpt: string; // max 500 chars
  publication_date: string | null;
}

export interface CardImage {
  image_id: string;
  kind: "photo" | "logo";
  entity_name: string;
  credit: string;
  licence?: string | null;
  source_page_url: string;
  origin_url: string;
  retrieved_at: string;
}

export type ClaimClassification = "fact" | "allegation" | "hypothesis" | "unknown" | "disputed";
// One source's account of a disputed claim; `quote` is verbatim from that source.
export interface CompetingAccount {
  source_id: string;
  quote: string;
}
export type PaperStyle = "clipping" | "written_note" | "printed_text";

export interface Card {
  id: string;
  type: CardType;
  title: string;
  body: string | null;
  date: string | null; // ISO 8601
  source_id: string;
  is_turning_point: boolean;
  is_ghost: boolean;
  image?: CardImage | null;
  // Further sources (beyond source_id) naming the same entity.
  additional_source_ids?: string[];
  claim_classification?: ClaimClassification | null;
  // Kept separate, never merged, when claim_classification is "disputed".
  competing_accounts?: CompetingAccount[];
  // Board position (maintained client-side only)
  position?: { x: number; y: number };
}

export type RelationshipCategory =
  | "organisational"
  | "financial"
  | "communication"
  | "location"
  | "family"
  | "other";

export interface StringLink {
  id: string;
  source_card_id: string;
  target_card_id: string;
  label: string;
  source_id: string;
  is_user_guess: boolean;
  category?: RelationshipCategory | null;
}

// A user-written sticky note. Free notes use `position`; attached notes
// (card_id set) use `offset` relative to the card position.
export interface Note {
  id: string;
  text: string; // plain text, max 2000 chars
  position: { x: number; y: number };
  offset?: { x: number; y: number };
  created_at: string; // ISO 8601
  card_id: string | null;
  is_user_written: true;
}

export interface TurningPoint {
  card_id: string;
  explanation: string;
  source_id: string;
}

export interface RunnerUp {
  card_id: string;
  explanation: string;
  source_id: string;
}

export interface PipelineResult {
  session_id: string;
  cards: Card[];
  links: StringLink[];
  sources: Source[];
  trail: string[]; // ordered Card ids
  turning_point: TurningPoint;
  runner_ups: RunnerUp[];
}

// SSE event union
export type SSEEvent =
  | { type: "pipeline.step"; data: { step: string } }
  | { type: "card.added"; data: Card }
  | { type: "link.added"; data: StringLink }
  | { type: "card.ghost"; data: Card }
  | { type: "card.image"; data: { card_id: string; image: CardImage } }
  | { type: "turning_point.identified"; data: { turning_point: TurningPoint; runner_ups: RunnerUp[] } }
  | { type: "pipeline.complete"; data: PipelineResult }
  | { type: "pipeline.message"; data: { message: string; failed_or_empty_count?: number } }
  | { type: "pipeline.error"; data: { message: string } };

// A lightweight snapshot of board state used by the undo stack.
export interface BoardSnapshot {
  cards: Map<string, Card>;
  links: Map<string, StringLink>;
  trail: string[];
  turningPoint: TurningPoint | null;
  notes: Map<string, Note>;
}

// Zustand session store shape (see store/sessionStore.ts for implementation).
export interface SessionState {
  sessionId: string | null;
  cards: Map<string, Card>;
  links: Map<string, StringLink>;
  sources: Map<string, Source>;
  trail: string[];              // ordered Card ids
  turningPoint: TurningPoint | null;
  runnerUps: RunnerUp[];
  history: BoardSnapshot[];     // undo stack — max 50 entries
  screen: "home" | "building" | "board" | "file";
  pipelineStep: string | null;

  // actions
  applySSEEvent(event: SSEEvent): void;
  dragCard(cardId: string, position: { x: number; y: number }): void;
  drawUserLink(sourceCardId: string, targetCardId: string, label: string, category?: RelationshipCategory | null): void;
  pinGhostCard(cardId: string): void;
  dismissGhostCard(cardId: string): void;
  setTurningPoint(cardId: string | null): void;
  undo(): void;
  exportJSON(): string;
}
