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

export interface Card {
  id: string;
  type: CardType;
  title: string;
  body: string | null;
  date: string | null; // ISO 8601
  source_id: string;
  is_turning_point: boolean;
  is_ghost: boolean;
  // Board position (maintained client-side only)
  position?: { x: number; y: number };
}

export interface StringLink {
  id: string;
  source_card_id: string;
  target_card_id: string;
  label: string;
  source_id: string;
  is_user_guess: boolean;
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
  | { type: "turning_point.identified"; data: { turning_point: TurningPoint; runner_ups: RunnerUp[] } }
  | { type: "pipeline.complete"; data: PipelineResult }
  | { type: "pipeline.error"; data: { message: string } };

// A lightweight snapshot of board state used by the undo stack.
export interface BoardSnapshot {
  cards: Map<string, Card>;
  links: Map<string, StringLink>;
  trail: string[];
  turningPoint: TurningPoint | null;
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
  drawUserLink(sourceCardId: string, targetCardId: string, label: string): void;
  pinGhostCard(cardId: string): void;
  dismissGhostCard(cardId: string): void;
  setTurningPoint(cardId: string | null): void;
  undo(): void;
  exportJSON(): string;
}
