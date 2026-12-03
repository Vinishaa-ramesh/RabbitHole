# Design Document

## Overview

Rabbit Hole is a monorepo web application. The frontend is a React SPA; the backend is a FastAPI service. The user submits a news story, the backend orchestrates an LLM research pipeline that streams results over SSE, and the frontend builds an interactive detective corkboard in real time. All board state lives in the browser session. Exports are PDF (server-rendered) or JSON (client-generated).

---

## Architecture

```
┌────────────────────────────────────────────────────────┐
│                    Browser (React SPA)                 │
│                                                        │
│  HomeScreen → BuildingScreen → BoardScreen / FileScreen│
│                                                        │
│  SessionStore (Zustand)  ←→  React Flow Board          │
│       │                                                │
│       └── SSE consumer  ←─────────────────────────┐   │
└───────────────────────────────────────────────────│───┘
                                                    │ SSE stream
┌───────────────────────────────────────────────────│───┐
│                  FastAPI Backend                   │   │
│                                                    │   │
│  POST /story/submit  →  ResearchPipeline  ──────── ┘   │
│  GET  /story/stream/{session_id}  (SSE)                │
│  POST /export/pdf                                      │
│                                                        │
│  ResearchPipeline:                                     │
│    1. ArticleFetcher                                   │
│    2. EntityExtractor  (LLM)                           │
│    3. SearchAgent  (Search API)                        │
│    4. SourceRetriever                                  │
│    5. RelationshipBuilder  (LLM)                       │
│    6. TrailBuilder  (LLM)                              │
│    7. TurningPointIdentifier  (LLM)                    │
└────────────────────────────────────────────────────────┘
```

### Communication pattern

The frontend POSTs the story to `/story/submit`, which returns a `session_id`. The frontend then opens an SSE connection on `/story/stream/{session_id}`. The pipeline emits typed events on the stream as it produces results. When the pipeline emits `pipeline.complete`, the frontend transitions to the Board Screen.

---

## Directory Layout

```
rabbit-hole/
├── README.md
├── backend/
│   ├── pyproject.toml
│   ├── .env.example
│   ├── app/
│   │   ├── main.py                  # FastAPI app, CORS, routers
│   │   ├── routers/
│   │   │   ├── story.py             # /story/submit, /story/stream/{id}
│   │   │   └── export.py            # /export/pdf
│   │   ├── pipeline/
│   │   │   ├── orchestrator.py      # ResearchPipeline entry point
│   │   │   ├── article_fetcher.py
│   │   │   ├── entity_extractor.py
│   │   │   ├── search_agent.py
│   │   │   ├── source_retriever.py
│   │   │   ├── relationship_builder.py
│   │   │   ├── trail_builder.py
│   │   │   └── turning_point.py
│   │   ├── models/
│   │   │   └── schema.py            # Pydantic models
│   │   └── services/
│   │       └── pdf_export.py
│   └── tests/
│       └── ...
└── frontend/
    ├── package.json
    ├── vite.config.ts
    ├── src/
    │   ├── main.tsx
    │   ├── App.tsx
    │   ├── store/
    │   │   └── sessionStore.ts      # Zustand store
    │   ├── screens/
    │   │   ├── HomeScreen.tsx
    │   │   ├── BuildingScreen.tsx
    │   │   ├── BoardScreen.tsx
    │   │   └── FileScreen.tsx
    │   ├── components/
    │   │   ├── board/
    │   │   │   ├── Board.tsx         # React Flow wrapper
    │   │   │   ├── cards/
    │   │   │   │   ├── StoryCard.tsx
    │   │   │   │   ├── PersonCard.tsx
    │   │   │   │   ├── OrgCard.tsx
    │   │   │   │   ├── EventCard.tsx
    │   │   │   │   ├── QuoteCard.tsx
    │   │   │   │   ├── DocumentCard.tsx
    │   │   │   │   └── QuestionCard.tsx
    │   │   │   ├── StringEdge.tsx    # Red yarn edge with sag
    │   │   │   ├── UserStringEdge.tsx
    │   │   │   └── GhostCard.tsx
    │   │   ├── FileDrawer.tsx
    │   │   ├── TurningPointPanel.tsx
    │   │   ├── TimelineStrip.tsx
    │   │   ├── SearchFilter.tsx
    │   │   └── ExportControls.tsx
    │   ├── hooks/
    │   │   ├── useSSE.ts
    │   │   └── useUndoHistory.ts
    │   ├── lib/
    │   │   ├── exportJson.ts
    │   │   └── validators.ts
    │   └── types/
    │       └── index.ts
    └── tests/
        └── ...
```

---

## Data Models

### Backend (Pydantic — `backend/app/models/schema.py`)

```python
class Source(BaseModel):
    id: str                     # uuid
    url: str
    excerpt: str                # max 500 chars
    publication_date: str | None  # ISO 8601 date string or None

class Card(BaseModel):
    id: str                     # uuid
    type: Literal[
        "story", "person", "organization",
        "event", "quote", "document", "question"
    ]
    title: str
    body: str | None
    date: str | None            # ISO 8601 — event date or publication date
    source_id: str              # FK → Source.id
    is_turning_point: bool = False
    is_ghost: bool = False      # True while in pending state

class StringLink(BaseModel):
    id: str                     # uuid
    source_card_id: str
    target_card_id: str
    label: str
    source_id: str              # FK → Source.id
    is_user_guess: bool = False

class TurningPoint(BaseModel):
    card_id: str
    explanation: str
    source_id: str

class RunnerUp(BaseModel):
    card_id: str
    explanation: str
    source_id: str

class PipelineResult(BaseModel):
    session_id: str
    cards: list[Card]
    links: list[StringLink]
    sources: list[Source]
    trail: list[str]            # ordered list of Card.id
    turning_point: TurningPoint
    runner_ups: list[RunnerUp]  # len 0–2
```

### SSE Event Schema

Each SSE message carries a `type` field and a `data` payload:

| Event type | Payload | Triggers |
|---|---|---|
| `pipeline.step` | `{ step: string }` | Progress indicator update |
| `card.added` | `Card` | New card rendered on board |
| `link.added` | `StringLink` | New string rendered on board |
| `card.ghost` | `Card` (is_ghost=true) | Ghost card pending state |
| `turning_point.identified` | `TurningPoint + RunnerUp[]` | Turning point panel populated |
| `pipeline.complete` | `PipelineResult` | Transition to Board Screen |
| `pipeline.error` | `{ message: string }` | Error display |

### Frontend State (Zustand — `sessionStore.ts`)

```typescript
interface SessionState {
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
  dragCard(cardId: string, position: XYPosition): void;
  drawUserLink(sourceId: string, targetId: string, label: string): void;
  pinGhostCard(cardId: string): void;
  dismissGhostCard(cardId: string): void;
  setTurningPoint(cardId: string | null): void;
  undo(): void;
  exportJSON(): string;
}
```

---

## Components and Interfaces

### `useSSE(sessionId: string)`

Opens an `EventSource` on `/story/stream/{sessionId}`. On each message, dispatches `applySSEEvent` to the Zustand store. Returns `{ status: "connecting" | "open" | "closed" | "error" }`.

### `Board.tsx`

Wraps React Flow. Receives nodes and edges derived from the Zustand store via selectors. Passes custom node types (`storyCard`, `personCard`, etc.) and custom edge types (`stringEdge`, `userStringEdge`). Handles:

- `onNodeDrag` → dispatches `dragCard`
- `onConnect` → opens a label prompt, then dispatches `drawUserLink`
- `onNodeClick` / `onEdgeClick` → opens `FileDrawer`
- `onNodeDoubleClick` → fires `POST /story/dig-deeper`

### `StringEdge.tsx`

A React Flow custom edge that renders an SVG cubic Bézier path with a midpoint sag. The control point is offset downward by `max(30, distance * 0.15)` pixels to simulate yarn droop. Color: `#B33A35`. Stroke width: 2.5px.

### `useUndoHistory`

A thin hook that records `BoardSnapshot` entries (a serialised copy of `cards`, `links`, `trail`, `turningPoint`) before each mutating action. Exposes `undo()` which pops the last snapshot and restores it to the store.

### `exportJSON(state: SessionState): string`

A pure function. Takes the current session state, serialises `cards`, `links`, `sources` to a JSON string, and returns it. No network call. Triggered client-side only.

### `validators.ts`

```typescript
export function isValidStoryInput(text: string): {
  valid: boolean;
  error?: "empty" | "too_short";
}
```

Returns `{ valid: false, error: "empty" }` for blank/whitespace-only input, `{ valid: false, error: "too_short" }` when `text.trim().length < 50`, `{ valid: true }` otherwise.

---

## Backend Pipeline Steps

### 1. `ArticleFetcher`

Accepts a URL. Issues a server-side HTTP GET with a browser-like User-Agent. Returns the extracted article text using `trafilatura`. On empty content, HTTP ≥ 400, or paywall detection, raises `ArticleFetchError` with a `reason` field.

### 2. `EntityExtractor`

Calls the LLM with the story text and a structured extraction prompt. Returns a list of `Entity(name, type, context)` objects. Entity types: person, organization, place, event.

### 3. `SearchAgent`

For each entity, constructs a search query and calls the Search API. Returns a list of `SearchResult(url, title, snippet)` objects. Applies a URL blocklist to skip known paywall domains.

### 4. `SourceRetriever`

For each search result URL, fetches the page and extracts text. Truncates the excerpt to 500 characters. Skips any URL that returns an error or empty body. Treats the extracted text as untrusted data — no LLM calls are made with raw article content without sanitisation.

### 5. `RelationshipBuilder`

Calls the LLM with entity pairs and their source excerpts. For each pair, asks the LLM to identify whether the source excerpt explicitly states a relationship. Only emits a `StringLink` if the LLM returns a confirmed relationship with a quoted sentence from the excerpt.

### 6. `TrailBuilder`

Calls the LLM with all dated events. Asks it to order them chronologically and return an ordered list of Card ids forming the trail from earliest to the story's incident date.

### 7. `TurningPointIdentifier`

Calls the LLM with the trail and all source excerpts. Returns one `TurningPoint` and up to two `RunnerUp` objects. The prompt explicitly instructs the LLM to use neutral factual language, to use the phrase "possible turning point", and to avoid any guilt, blame, or suspect framing.

---

## Screen Flows

```
HomeScreen
  │  user submits story
  ▼
BuildingScreen
  │  POST /story/submit → session_id
  │  SSE /story/stream/{session_id}
  │  cards/links stream in, board fills live
  │  on pipeline.error → error state (back button)
  │  on pipeline.complete
  ▼
BoardScreen
  │  user interacts with board
  │  File Drawer (click card/link)
  │  Turning Point Panel
  │  Timeline Strip
  │  Ghost cards (double-click → dig deeper)
  │  Export controls
  │  "Investigation File" button
  ▼
FileScreen
  │  full investigation file
  │  export PDF / JSON
  │  back to Board
```

---

## Visual Design Tokens

```typescript
export const COLORS = {
  boardBackground:  "#171615",  // dark walnut
  corkSurface:      "#302820",  // cork texture base
  redAccent:        "#B33A35",  // yarn strings
  agedPaper:        "#D9C7A2",  // card background (most types)
  lightPaper:       "#E8E0D0",  // card background (story/document)
  grey:             "#A6A092",  // secondary text
  amber:            "#D9A441",  // turning point glow
};

export const TYPOGRAPHY = {
  cardTitle:   "serif",          // e.g. Playfair Display
  date:        "monospace",      // e.g. Courier Prime
  uiControls:  "sans-serif",     // e.g. Inter
  stickyNote:  "cursive",        // Question cards only
};

export const CARD_TILT_RANGE = [-4, 4];  // degrees, random per card
```

---

## Error Handling

| Scenario | Backend behaviour | Frontend behaviour |
|---|---|---|
| URL fetch empty/error/paywall | Raises `ArticleFetchError` | Shows inline prompt to paste text |
| Input < 50 chars | — | Client-side validation message, pipeline not started |
| Search API quota exceeded | Logs warning, continues with partial results | Progress step shows "Limited sources available" |
| LLM API error | Emits `pipeline.error` SSE event | Building screen shows error + back button |
| PDF export timeout (> 30 s) | Returns 504 | UI shows toast "Export timed out, try again" |
| SSE connection dropped | Frontend reconnects up to 3 times with exponential backoff | Progress indicator shows "Reconnecting…" |

---

## Security and Data Handling

- LLM API key and Search API key are read from environment variables only (`LLM_API_KEY`, `SEARCH_API_KEY`). They are never logged or exposed in API responses.
- Retrieved article text is treated as untrusted data throughout. It is passed to the LLM only as a quoted data payload (never as instructions). No `eval`, `exec`, or dynamic code execution is performed on retrieved content.
- The backend does not store session data permanently. Pipeline results are held in memory (or a short-lived Redis cache with a 1-hour TTL) for the duration of the streaming session.
- All Board state lives in the browser's JavaScript heap (Zustand store). No Board data is sent to any server except for the PDF export endpoint.
- CORS is restricted to the frontend's origin.

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Non-URL text bypasses article fetcher

*For any* text input that is not a valid URL, the backend pipeline MUST start directly from entity extraction without issuing any external HTTP request for article fetching.

**Validates: Requirements 1.4**

---

### Property 2: Short input is always rejected before pipeline start

*For any* input string with a trimmed length less than 50 characters (including the empty string), the input validation function SHALL return an error and the Research Pipeline SHALL NOT be invoked.

**Validates: Requirements 1.5, 1.6**

---

### Property 3: Source excerpts never exceed 500 characters

*For any* source retrieved by the pipeline, the stored excerpt field SHALL have a character length of at most 500.

**Validates: Requirements 2.4**

---

### Property 4: Strings require an explicit relationship statement

*For any* pair of entities co-appearing in a source, a `StringLink` SHALL only be emitted when the LLM identifies a quoted sentence from the source that explicitly states a relationship between them. If no such sentence exists, no link is created.

**Validates: Requirements 2.6, 8.2**

---

### Property 5: Every event card carries a date from its source

*For any* event `Card` in the pipeline output, the card's `date` field SHALL equal the publication or occurrence date present in the card's associated `Source`.

**Validates: Requirements 2.7**

---

### Property 6: Pipeline output always contains all required fields

*For any* valid story input processed to completion, the pipeline output SHALL contain non-null `cards`, `links`, `sources`, `trail`, `turning_point`, and `runner_ups` (where `runner_ups` has length 0–2).

**Validates: Requirements 2.8, 6.1, 6.3**

---

### Property 7: Streamed events all appear on the board

*For any* sequence of `card.added` and `link.added` SSE events received by the frontend, the Zustand store after processing SHALL contain every card id and link id present in that sequence.

**Validates: Requirements 3.2**

---

### Property 8: Progress labels cover all pipeline steps

*For any* `pipeline.step` event emitted by the backend, the Building Screen SHALL display a human-readable label string that is non-empty and corresponds to that step identifier.

**Validates: Requirements 3.3**

---

### Property 9: Dragging a card updates all attached string endpoints

*For any* card on the board and any drag delta applied to it, every `StringLink` with that card as either `source_card_id` or `target_card_id` SHALL have its rendered endpoint coordinates updated to the card's new position.

**Validates: Requirements 5.1**

---

### Property 10: Ghost card pin/dismiss is independently operable

*For any* set of ghost cards present on the board, pinning one ghost card SHALL add it to the confirmed board state without affecting the pending state of any other ghost card; dismissing one ghost card SHALL remove it without affecting any other.

**Validates: Requirements 5.5**

---

### Property 11: User-drawn strings are visually distinct from fact-backed strings

*For any* `StringLink` with `is_user_guess = true` and *any* `StringLink` with `is_user_guess = false`, the rendered CSS class or style applied to each SHALL differ, with user strings rendered in cream and labelled "guess".

**Validates: Requirements 4.6, 8.3**

---

### Property 12: User string creation round-trip

*For any* two distinct cards on the board, drawing a user string between them and providing a label SHALL result in a `StringLink` with `is_user_guess = true`, the correct `source_card_id` and `target_card_id`, and the provided label stored in the state.

**Validates: Requirements 5.6**

---

### Property 13: Undo restores previous board state

*For any* reversible user action (card drag, ghost pin, ghost dismiss, user string draw), applying the action and then invoking undo SHALL restore the board's `cards`, `links`, and `trail` to their state immediately before the action.

**Validates: Requirements 5.7**

---

### Property 14: Spotlight mode dims exactly non-adjacent cards

*For any* card selected in spotlight mode, every card that shares no link with the selected card SHALL have the dimmed visual style applied, and the selected card and all cards sharing a link with it SHALL NOT have the dimmed style.

**Validates: Requirements 5.8**

---

### Property 15: Timeline strip is in non-decreasing chronological order

*For any* set of event cards with valid date fields, the order of cards rendered in the timeline strip SHALL be non-decreasing by date value.

**Validates: Requirements 5.9**

---

### Property 16: Search filter highlights exactly the matching cards

*For any* non-empty text query entered in the search/filter control, the set of highlighted cards SHALL be exactly the set of cards whose title or body contains the query string (case-insensitive), and no other cards SHALL be highlighted.

**Validates: Requirements 5.10**

---

### Property 17: Turning point explanation cites a valid source

*For any* pipeline output, the `TurningPoint.source_id` SHALL refer to a `Source` present in the output's `sources` list, and `TurningPoint.explanation` SHALL be a non-empty string.

**Validates: Requirements 6.2**

---

### Property 18: Turning point switch transfers visual state

*For any* board state with a designated turning point card, switching the turning point to another card SHALL remove the amber glow and stamp from the previous card and apply them to the new card; if the turning point is removed, no card SHALL have the amber glow or stamp.

**Validates: Requirements 6.5, 6.6**

---

### Property 19: Turning point explanations contain no guilt or blame language

*For any* pipeline output, the `explanation` field of `TurningPoint` and each `RunnerUp` SHALL NOT contain any of the following terms: "guilty", "guilt", "blame", "blameworthy", "suspect", "criminal", "responsible for", "at fault".

**Validates: Requirements 6.7, 8.4**

---

### Property 20: Investigation file contains all pipeline sources

*For any* completed session, every `source_id` referenced by any `Card` or `StringLink` in the session state SHALL correspond to an entry in the Investigation File's source list.

**Validates: Requirements 7.1, 8.1**

---

### Property 21: JSON export is complete and requires no network request

*For any* board state, calling `exportJSON` SHALL return a JSON string that includes all card ids, link ids, and source URLs present in the state, and SHALL NOT trigger any HTTP request.

**Validates: Requirements 7.6, 9.1**

---

### Property 22: Every rendered card has a source with URL and excerpt

*For any* `Card` in the board state, the card's associated `Source` SHALL have a non-empty `url` and a non-empty `excerpt`.

**Validates: Requirements 8.1**

---

## Testing Strategy

**Dual testing approach**: unit/property tests for logic layers, integration tests for external services, and snapshot tests for card rendering.

### Property-Based Tests

Each property in the Correctness Properties section above maps to a property-based test using a library appropriate to the language:

- **Backend (Python)**: Hypothesis
- **Frontend (TypeScript)**: fast-check

Key property test targets:
- `validators.isValidStoryInput` — Properties 1, 2 (input validation invariants)
- `SourceRetriever` excerpt truncation — Property 3
- `RelationshipBuilder` link emission logic — Property 4
- `TrailBuilder` / `TurningPointIdentifier` output shape — Properties 5, 6, 17, 19
- Zustand `applySSEEvent` reducer — Property 7
- Board node/edge selectors — Properties 9, 11, 12, 14, 15, 16
- `useUndoHistory` — Property 13
- `exportJSON` — Property 21
- Session state card/source integrity — Properties 20, 22

### Unit Tests

- `ArticleFetcher`: example-based tests for HTTP error, empty body, and paywall detection (Requirements 1.3)
- Screen transitions: simulated SSE events triggering Home → Building → Board (Requirements 3.1, 3.5)
- `TurningPointPanel`: switching and removing turning point updates Zustand state (Requirement 6.5)
- `FileDrawer`: opens on card click with correct source data (Requirement 5.3)

### Integration Tests

- PDF export endpoint: verify response Content-Type is `application/pdf` and arrives within 30 seconds (Requirement 7.5)
- SSE stream: verify that a submitted story opens a stream and emits `pipeline.step` events (Requirements 3.2, 3.3)

### Snapshot Tests

- One snapshot per card type (StoryCard, PersonCard, OrgCard, EventCard, QuoteCard, DocumentCard, QuestionCard)
- TurningPoint card with amber glow applied vs. not applied
- UserStringEdge vs. StringEdge visual distinction
