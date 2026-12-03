# Implementation Plan: Rabbit Hole

## Overview

Build the Rabbit Hole monorepo app incrementally: start with shared data models and project scaffolding, then implement the FastAPI backend pipeline, then the React frontend screens and board, then wire everything together with SSE streaming and exports. Property-based tests validate the most critical invariants as each layer is added.

---

## Tasks

- [x] 1. Scaffold monorepo structure and shared data models
  - Verify/create the `rabbit-hole/` root with `README.md`, `backend/`, and `frontend/` directories matching the design layout
  - In `backend/app/models/schema.py`, define all Pydantic models: `Source`, `Card`, `StringLink`, `TurningPoint`, `RunnerUp`, `PipelineResult` exactly as specified in the design
  - Create `frontend/src/types/index.ts` with matching TypeScript interfaces for `Card`, `StringLink`, `Source`, `TurningPoint`, `RunnerUp`, `SSEEvent`, and `SessionState`
  - Confirm `backend/pyproject.toml` lists `fastapi`, `uvicorn`, `pydantic`, `trafilatura`, `httpx`, `weasyprint` (or equivalent PDF library) as dependencies
  - Confirm `frontend/package.json` lists `react`, `react-flow-renderer` (or `@xyflow/react`), `zustand`, `framer-motion`, and `vite` as dependencies
  - _Requirements: 10.1, 10.3, 10.4_

- [x] 2. Backend input validation and article fetching
  - In `backend/app/pipeline/article_fetcher.py`, implement `ArticleFetcher.fetch(url: str) -> str` using `trafilatura`; raise `ArticleFetchError` with `reason` on empty content, HTTP ≥ 400, or paywall detection
  - In `frontend/src/lib/validators.ts`, implement `isValidStoryInput(text: string): { valid: boolean; error?: "empty" | "too_short" }` — return `empty` for blank/whitespace-only, `too_short` for trimmed length < 50, otherwise `valid: true`
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6_

  - [x] 2.1 Write property tests for `isValidStoryInput`
    - **Property 1: Non-URL text bypasses article fetcher** — generate arbitrary non-URL strings and assert the validator returns `valid: true` or `too_short` but never triggers HTTP requests
    - **Property 2: Short input is always rejected** — generate all strings with trimmed length < 50 and assert the function returns `{ valid: false, error: "too_short" }` or `empty`
    - Use fast-check in `frontend/tests/validators.property.test.ts`
    - **Validates: Requirements 1.4, 1.5, 1.6**

  - [x] 2.2 Write unit tests for `ArticleFetcher`
    - Test HTTP error response (mocked), empty body, and paywall detection returning `ArticleFetchError` with correct `reason`
    - Test successful fetch returns non-empty article text
    - _Requirements: 1.3_

- [x] 3. Backend pipeline — entity extraction and search
  - In `backend/app/pipeline/entity_extractor.py`, implement `EntityExtractor.extract(story_text: str) -> list[Entity]`; call the LLM with a structured extraction prompt; return `Entity(name, type, context)` objects for person, organization, place, and event types
  - In `backend/app/pipeline/search_agent.py`, implement `SearchAgent.search(entities: list[Entity]) -> list[SearchResult]`; for each entity, construct a query and call the Search API; apply URL blocklist to skip known paywall domains; read `SEARCH_API_KEY` from environment
  - _Requirements: 2.1, 2.2, 2.3, 10.5_

- [x] 4. Backend pipeline — source retrieval
  - In `backend/app/pipeline/source_retriever.py`, implement `SourceRetriever.retrieve(results: list[SearchResult]) -> list[Source]`; fetch each URL server-side; extract text with `trafilatura`; skip URLs returning errors or empty bodies; truncate excerpt to 500 characters; treat content as untrusted data
  - _Requirements: 2.3, 2.4, 2.5_

  - [x] 4.1 Write property test for excerpt truncation
    - **Property 3: Source excerpts never exceed 500 characters** — generate arbitrary retrieved article texts and assert every `Source.excerpt` produced has `len(excerpt) <= 500`
    - Use Hypothesis in `backend/tests/test_source_retriever.py`
    - **Validates: Requirements 2.4**

- [x] 5. Backend pipeline — relationship builder
  - In `backend/app/pipeline/relationship_builder.py`, implement `RelationshipBuilder.build(entities, sources) -> list[StringLink]`; for each entity pair call the LLM with the source excerpt; only emit a `StringLink` when the LLM returns a confirmed relationship with a quoted sentence from the excerpt; never create a link from co-appearance alone
  - _Requirements: 2.6, 8.2_

  - [x] 5.1 Write property test for relationship link emission
    - **Property 4: Strings require an explicit relationship statement** — generate entity pairs with source excerpts that do not contain an explicit relationship statement and assert no `StringLink` is emitted
    - Use Hypothesis in `backend/tests/test_relationship_builder.py`
    - **Validates: Requirements 2.6, 8.2**

- [x] 6. Backend pipeline — trail builder and turning point identifier
  - In `backend/app/pipeline/trail_builder.py`, implement `TrailBuilder.build(cards, sources) -> list[str]`; call the LLM to chronologically order dated events; return an ordered list of `Card.id` from earliest to the story's incident date; ensure every event card's `date` matches its source's `publication_date`
  - In `backend/app/pipeline/turning_point.py`, implement `TurningPointIdentifier.identify(trail, sources) -> tuple[TurningPoint, list[RunnerUp]]`; call the LLM with the trail and excerpts; instruct it explicitly to use neutral language, the phrase "possible turning point", and no guilt/blame/suspect framing; return one `TurningPoint` and 0–2 `RunnerUp` objects
  - _Requirements: 2.7, 2.8, 6.1, 6.2, 6.3, 6.7, 8.4_

  - [x] 6.1 Write property tests for trail and turning point output shape
    - **Property 5: Every event card carries a date from its source** — for generated pipeline outputs, assert each event card's `date` equals `source.publication_date`
    - **Property 6: Pipeline output always contains all required fields** — assert `PipelineResult` has non-null `cards`, `links`, `sources`, `trail`, `turning_point`, and `runner_ups` with length 0–2
    - **Property 17: Turning point explanation cites a valid source** — assert `turning_point.source_id` exists in `sources` and `explanation` is non-empty
    - **Property 19: Turning point explanations contain no guilt or blame language** — assert no explanation contains "guilty", "guilt", "blame", "blameworthy", "suspect", "criminal", "responsible for", "at fault"
    - Use Hypothesis in `backend/tests/test_turning_point.py`
    - **Validates: Requirements 2.7, 2.8, 6.2, 6.3, 6.7, 8.4**

- [x] 7. Backend orchestrator and SSE endpoints
  - In `backend/app/pipeline/orchestrator.py`, wire all pipeline steps (`ArticleFetcher` → `EntityExtractor` → `SearchAgent` → `SourceRetriever` → `RelationshipBuilder` → `TrailBuilder` → `TurningPointIdentifier`) into `ResearchPipeline.run(story_input)`; emit SSE events (`pipeline.step`, `card.added`, `link.added`, `card.ghost`, `turning_point.identified`, `pipeline.complete`, `pipeline.error`) as each step completes
  - In `backend/app/routers/story.py`, implement `POST /story/submit` (accepts story URL or text, starts pipeline, returns `session_id`) and `GET /story/stream/{session_id}` (SSE endpoint streaming pipeline events)
  - In `backend/app/main.py`, register both routers, configure CORS restricted to the frontend origin, and load `LLM_API_KEY` and `SEARCH_API_KEY` from environment variables
  - _Requirements: 2.1–2.8, 3.1–3.5, 10.2, 10.4, 10.5_

- [x] 8. Backend PDF export
  - In `backend/app/services/pdf_export.py`, implement `render_pdf(investigation_file: dict) -> bytes`; render the investigation file as a PDF within 30 seconds; return 504 on timeout
  - In `backend/app/routers/export.py`, implement `POST /export/pdf` that calls `render_pdf` and returns a `application/pdf` response
  - _Requirements: 7.5_

- [x] 9. Checkpoint — backend tests pass
  - Ensure all backend unit and property tests pass, ask the user if questions arise.

- [x] 10. Frontend project setup and design tokens
  - Set up the Vite + React + TypeScript project in `frontend/` if not already initialised; configure `vite.config.ts` with the backend proxy
  - Create `frontend/src/lib/designTokens.ts` exporting `COLORS`, `TYPOGRAPHY`, and `CARD_TILT_RANGE` constants as specified in the design
  - Create the global CSS or Tailwind config applying the board background (`#171615`) and cork surface (`#302820`) colours
  - _Requirements: 4.1, 10.3_

- [x] 11. Zustand session store
  - In `frontend/src/store/sessionStore.ts`, implement the full `SessionState` interface: `sessionId`, `cards`, `links`, `sources`, `trail`, `turningPoint`, `runnerUps`, `history`, `screen`, `pipelineStep`
  - Implement all actions: `applySSEEvent`, `dragCard`, `drawUserLink`, `pinGhostCard`, `dismissGhostCard`, `setTurningPoint`, `undo`, `exportJSON`
  - `applySSEEvent` MUST handle all seven SSE event types and update state atomically
  - `undo` pops the last `BoardSnapshot` (max stack depth 50) and restores `cards`, `links`, `trail`, `turningPoint`
  - _Requirements: 3.2, 5.1, 5.5, 5.6, 5.7, 9.1_

  - [x] 11.1 Write property tests for `applySSEEvent`
    - **Property 7: Streamed events all appear on the board** — generate arbitrary sequences of `card.added` and `link.added` events; assert the store after processing contains every card id and link id in that sequence
    - Use fast-check in `frontend/tests/sessionStore.property.test.ts`
    - **Validates: Requirements 3.2**

  - [x] 11.2 Write property tests for `drawUserLink` and `undo`
    - **Property 12: User string creation round-trip** — for any two distinct card ids and a label, assert `drawUserLink` produces a `StringLink` with `is_user_guess = true`, correct ids, and the given label
    - **Property 13: Undo restores previous board state** — for any reversible action followed by `undo`, assert `cards`, `links`, and `trail` match their state before the action
    - Use fast-check in `frontend/tests/sessionStore.property.test.ts`
    - **Validates: Requirements 5.6, 5.7**

  - [x] 11.3 Write property tests for ghost card independence
    - **Property 10: Ghost card pin/dismiss is independently operable** — for any set of ghost cards, assert pinning or dismissing one does not alter the `is_ghost` state of any other
    - Use fast-check in `frontend/tests/sessionStore.property.test.ts`
    - **Validates: Requirements 5.5**

  - [x] 11.4 Write property test for `exportJSON`
    - **Property 21: JSON export is complete and requires no network request** — for arbitrary board state, assert `exportJSON` returns a JSON string containing all card ids, link ids, and source URLs without making any HTTP call
    - Use fast-check in `frontend/tests/sessionStore.property.test.ts`
    - **Validates: Requirements 7.6, 9.1**

- [x] 12. `useSSE` hook and SSE consumer
  - In `frontend/src/hooks/useSSE.ts`, implement `useSSE(sessionId: string)`: open an `EventSource` on `/story/stream/{sessionId}`; on each message call `applySSEEvent` on the store; reconnect up to 3 times with exponential backoff on drop; return `{ status: "connecting" | "open" | "closed" | "error" }`
  - _Requirements: 3.2, 3.3, 3.4_

- [x] 13. `useUndoHistory` hook
  - In `frontend/src/hooks/useUndoHistory.ts`, implement the hook that records a `BoardSnapshot` (serialised `cards`, `links`, `trail`, `turningPoint`) before each mutating store action; expose `undo()` that pops and restores the last snapshot; cap the stack at 50 entries
  - _Requirements: 5.7_

- [x] 14. `validators.ts` and `exportJson.ts` utilities
  - Ensure `frontend/src/lib/validators.ts` exports `isValidStoryInput` (implemented in task 2)
  - In `frontend/src/lib/exportJson.ts`, implement `exportJSON(state: SessionState): string` as a pure function that serialises `cards`, `links`, `sources` to a JSON string with no network call
  - _Requirements: 1.5, 1.6, 7.6_

  - [x] 14.1 Write property test for `exportJSON` (frontend utility)
    - **Property 21: JSON export is complete and requires no network request** — verify the utility function directly against arbitrary state
    - Use fast-check in `frontend/tests/exportJson.property.test.ts`
    - **Validates: Requirements 7.6**

- [x] 15. Home screen
  - In `frontend/src/screens/HomeScreen.tsx`, render a single text input that accepts URL or pasted text; call `isValidStoryInput` on submit; show inline validation messages for empty and too-short input; on valid submit, call `POST /story/submit`, store the returned `session_id`, and transition `screen` to `"building"`; if an existing session is in state, offer "Resume" or "New" options
  - _Requirements: 1.1, 1.3, 1.4, 1.5, 1.6, 9.3_

- [x] 16. Building screen with live progress
  - In `frontend/src/screens/BuildingScreen.tsx`, activate `useSSE` with the current `session_id`; display the `pipelineStep` label from the store as a human-readable progress indicator; render the Board component with any cards/links already received; on `pipeline.error` show the error message and a back-to-home button; on `pipeline.complete` transition `screen` to `"board"`
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_

  - [x] 16.1 Write property test for progress label coverage
    - **Property 8: Progress labels cover all pipeline steps** — for every `pipeline.step` value emitted by the backend, assert the Building Screen renders a non-empty label string
    - Use fast-check in `frontend/tests/buildingScreen.property.test.ts`
    - **Validates: Requirements 3.3**

- [x] 17. Card components
  - In `frontend/src/components/board/cards/`, create all seven card components: `StoryCard.tsx`, `PersonCard.tsx`, `OrgCard.tsx`, `EventCard.tsx`, `QuoteCard.tsx`, `DocumentCard.tsx`, `QuestionCard.tsx`
  - Each card MUST apply a random tilt from `CARD_TILT_RANGE`, a drop shadow, and the correct background colour from `COLORS`; use serif for titles, monospace for dates, and cursive only for `QuestionCard`
  - `EventCard` MUST display its `date` field
  - Turning Point cards MUST apply amber glow (`#D9A441`), a "TURNING POINT" stamp label, and a cut-mark indicator on the following Trail string
  - Ghost cards (`is_ghost = true`) MUST render in a visually distinct pending state with pin and dismiss controls
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.7, 4.8, 5.5_

  - [x] 17.1 Write snapshot tests for all card types
    - One snapshot per card type including turning point card with and without amber glow
    - `frontend/tests/cards.snapshot.test.tsx`
    - _Requirements: 4.3, 4.4_

- [x] 18. String edge components
  - In `frontend/src/components/board/StringEdge.tsx`, implement a React Flow custom edge rendering an SVG cubic Bézier path with midpoint sag; sag offset = `max(30, distance * 0.15)` pixels; color `#B33A35`; stroke width 2.5px
  - In `frontend/src/components/board/UserStringEdge.tsx`, extend with cream colour and a "guess" label
  - _Requirements: 4.5, 4.6, 8.3_

  - [x] 18.1 Write snapshot test for edge visual distinction
    - Render `StringEdge` and `UserStringEdge` side by side; assert they have different CSS classes/styles
    - **Property 11: User-drawn strings are visually distinct from fact-backed strings**
    - **Validates: Requirements 4.6, 8.3**

- [x] 19. Board component and interactions
  - In `frontend/src/components/board/Board.tsx`, wrap React Flow with custom node types (all seven card types) and custom edge types (`stringEdge`, `userStringEdge`); derive nodes and edges from the Zustand store via selectors
  - Wire `onNodeDrag` → `dragCard`; `onConnect` → open label prompt then `drawUserLink`; `onNodeClick` / `onEdgeClick` → open `FileDrawer`; `onNodeDoubleClick` → `POST /story/dig-deeper`
  - Ensure all string endpoints update when a card is dragged
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.6_

  - [x] 19.1 Write property test for drag updating string endpoints
    - **Property 9: Dragging a card updates all attached string endpoints** — for any card id and drag delta in the store, assert all links with that card as source or target have updated rendered coordinates
    - Use fast-check in `frontend/tests/board.property.test.ts`
    - **Validates: Requirements 5.1**

- [x] 20. File drawer, turning point panel, and spotlight mode
  - In `frontend/src/components/FileDrawer.tsx`, render source URL, excerpt, and publication date for the clicked card or link
  - In `frontend/src/components/TurningPointPanel.tsx`, display the turning point card, explanation, source citation, and runner-ups; wire accept, switch, and remove actions to `setTurningPoint` in the store; on switch/remove update the board amber glow and stamp immediately
  - Implement spotlight mode in `Board.tsx`: when a card is selected for spotlight, apply the dimmed style to all cards sharing no link with the selected card, and leave the selected card and its neighbours undimmed
  - _Requirements: 5.3, 6.4, 6.5, 6.6_

  - [x] 20.1 Write property test for spotlight mode
    - **Property 14: Spotlight mode dims exactly non-adjacent cards** — for any card selection, assert dimmed set = all cards with no shared link, and the selected card and its neighbours are not dimmed
    - Use fast-check in `frontend/tests/spotlight.property.test.ts`
    - **Validates: Requirements 5.8**

  - [x] 20.2 Write property test for turning point visual state transfer
    - **Property 18: Turning point switch transfers visual state** — assert previous card loses amber glow/stamp and new card gains them; assert no card has glow when turning point is removed
    - Use fast-check in `frontend/tests/turningPoint.property.test.ts`
    - **Validates: Requirements 6.5, 6.6**

- [x] 21. Timeline strip and search/filter control
  - In `frontend/src/components/TimelineStrip.tsx`, render all event cards with valid dates in non-decreasing chronological order along a horizontal strip at the bottom of the Board Screen; clicking an event centres the board on that card
  - In `frontend/src/components/SearchFilter.tsx`, implement the text input that highlights cards whose `title` or `body` contains the query (case-insensitive) and a card-type filter that hides non-matching types
  - _Requirements: 5.9, 5.10_

  - [x] 21.1 Write property test for timeline ordering
    - **Property 15: Timeline strip is in non-decreasing chronological order** — generate event cards with arbitrary valid dates and assert the rendered strip order is non-decreasing
    - Use fast-check in `frontend/tests/timelineStrip.property.test.ts`
    - **Validates: Requirements 5.9**

  - [x] 21.2 Write property test for search filter highlight accuracy
    - **Property 16: Search filter highlights exactly the matching cards** — for any non-empty query, assert highlighted cards = exactly those whose title or body contains the query (case-insensitive)
    - Use fast-check in `frontend/tests/searchFilter.property.test.ts`
    - **Validates: Requirements 5.10**

- [x] 22. Board screen and file screen
  - In `frontend/src/screens/BoardScreen.tsx`, compose `Board`, `TurningPointPanel`, `TimelineStrip`, `SearchFilter`, and `ExportControls`; add the persistent "Investigation File" button that sets `screen` to `"file"`
  - In `frontend/src/screens/FileScreen.tsx`, render the full `Investigation File` (all sources, excerpts, image credits, links); include `ExportControls` for PDF and JSON; add a back-to-board button
  - In `frontend/src/components/ExportControls.tsx`, wire the PDF button to `POST /export/pdf` and the JSON button to `exportJSON`
  - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 9.5_

  - [x] 22.1 Write property test for investigation file source coverage
    - **Property 20: Investigation file contains all pipeline sources** — for any session state, assert every `source_id` referenced by any card or link appears in the investigation file source list
    - **Property 22: Every rendered card has a source with URL and excerpt** — assert no card in the board state has an associated source with an empty `url` or `excerpt`
    - Use fast-check in `frontend/tests/investigationFile.property.test.ts`
    - **Validates: Requirements 7.1, 8.1**

- [x] 23. App routing and screen transitions
  - In `frontend/src/App.tsx`, implement routing that renders `HomeScreen`, `BuildingScreen`, `BoardScreen`, or `FileScreen` based on the `screen` value in the Zustand store; apply Framer Motion transitions between screens
  - _Requirements: 3.1, 3.5, 9.3_

- [x] 24. Checkpoint — full integration test
  - Ensure all frontend and backend unit and property tests pass, ask the user if questions arise.

- [x] 25. Integration and end-to-end wiring
  - [x] 25.1 Verify SSE stream integration
    - Submit a story to `POST /story/submit` in a test; open the SSE stream; assert `pipeline.step` events arrive and the store processes them correctly
    - _Requirements: 3.2, 3.3_

  - [x] 25.2 Write integration test for PDF export endpoint
    - POST to `/export/pdf` with a sample investigation file payload; assert response `Content-Type` is `application/pdf` and arrives within 30 seconds
    - _Requirements: 7.5_

  - [x] 25.3 Verify source data integrity end-to-end
    - Write an integration test asserting that every `Card` in a completed `PipelineResult` references a `Source` with a non-empty `url` and `excerpt`
    - _Requirements: 8.1_

- [x] 26. Final checkpoint — all tests pass
  - Ensure all tests pass and all acceptance criteria are covered, ask the user if questions arise.

---

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Each task references specific requirements for traceability.
- Checkpoints ensure incremental validation at logical boundaries.
- Property tests validate universal correctness properties; unit tests cover specific examples and edge cases.
- The backend pipeline steps are largely independent and can be developed in parallel after task 1 is done.
- All credentials (`LLM_API_KEY`, `SEARCH_API_KEY`) are environment variables only — never hardcode them.

---

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "2.2", "3", "10"] },
    { "id": 2, "tasks": ["4.1", "5.1", "11.1", "11.2", "11.3", "11.4", "12", "13", "14.1"] },
    { "id": 3, "tasks": ["6.1", "7", "15"] },
    { "id": 4, "tasks": ["8", "16.1", "17.1", "18.1", "19.1", "20.1", "20.2", "21.1", "21.2", "22.1", "23"] },
    { "id": 5, "tasks": ["9"] },
    { "id": 6, "tasks": ["24"] },
    { "id": 7, "tasks": ["25.1", "25.2", "25.3"] },
    { "id": 8, "tasks": ["26"] }
  ]
}
```
