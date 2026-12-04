# Implementation Plan: Rabbit Hole Refinements

## Overview

Bugfix plan for eight refinement defects: search dropdown, click gestures, 35-Card cap with type mix, bounded parallel work, paste filtering, loading video and pop sound, duplicate content, and a paginated paper Investigation File. Order: exploration tests, preservation tests, fix, tests and checks, checkpoint, browser verification.

## Tasks

Conventions: backend tests live in `rabbit-hole/backend/tests/` (pytest + Hypothesis, run from `rabbit-hole/backend`). Frontend tests live in `rabbit-hole/frontend/tests/` (the existing layout; Vitest + fast-check, run with `npm test`). Type check with `npm run build` (runs `tsc`) in `rabbit-hole/frontend`. Do not start dev servers from the agent; ask the user to run them for browser verification.

- [x] 1. Write bug condition exploration tests
  - **Property 1: Bug Condition** - Eight Refinement Defects (search, gestures, card cap, scheduling, paste, loading media, duplicate content, file pagination)
  - **CRITICAL**: These tests MUST FAIL on unfixed code - failure confirms the bugs exist
  - **DO NOT attempt to fix the tests or the code when they fail**
  - **NOTE**: These tests encode the expected behavior and will validate the fix when they pass after implementation
  - **GOAL**: Surface counterexamples that demonstrate each defect exists
  - **Scoped PBT Approach**: Scope each property to the concrete failing case(s) from `isBugCondition` in design.md
  - Backend, new files in `rabbit-hole/backend/tests/`:
    - `test_card_selection.py` and `test_orchestrator_selection.py`: with 60 source-supported merged entities, assert exactly 35 Cards including the Story Card (`card.added` events and `pipeline.complete.cards`), at least one Card of every available type, and no link, Trail id, Turning Point, or runner-up referencing an omitted Card. With 3 eligible entities assert 4 Cards and no padding. Expect failure: the unfixed pipeline emits 61 Cards.
    - Duplicate content: `Acme Corp.` and `ACME CORP` yield one Card; two distinct entities with an identical 60-character body yield one Card; omitted entity Sources are not copied to the retained Card; entities that only share a Source both stay.
    - `test_text_clean.py` and `test_story_submit_filter.py`: banner-heavy paste is filtered before extraction, Story Source excerpt and Story Card; a filtered result of 49 characters returns 422 with the existing minimum-length detail and starts no pipeline. Expect failure: the module does not exist and raw text reaches extraction.
    - Scheduling (additions to `test_search_agent.py`, `test_relationship_builder.py`, `test_source_retriever.py`): instrumented fakes assert max in-flight search <= 4, fetch <= 8, LLM <= 4, and one underlying call per identical fingerprint. Expect failure: calls are serial and duplicates repeat.
  - Frontend, new files in `rabbit-hole/frontend/tests/`:
    - `searchFilter.dropdown.test.tsx`: typing `acme` with Cards `Acme Corp` and `Alice Smith` shows one selectable option; selecting it calls `setCenter` and sets Spotlight. Expect failure: no dropdown.
    - `board.clickModes.test.tsx`: click then double-click on a Card opens no drawer and toggles Spotlight; S+click toggles SoloHighlight, opens no drawer and dims no other Card. Expect failure: the drawer opens on the first click.
    - `buildingScreen.media.test.tsx`: the `search-video` element replaces `flashlight-layer`; one pop per strict increase of found-card count; a replayed `card.added` is silent; reduced motion shows `search-loading-static` and mounts no video. Expect failure.
    - `fileScreen.pagination.test.tsx`: paper surface, Previous/Next, `Page x of y`, all sections reachable across pages. Expect failure: one continuous dark scroll.
  - Run the tests on UNFIXED code
  - **EXPECTED OUTCOME**: Tests FAIL (this is correct - it proves the bugs exist)
  - Document counterexamples found (for example "61 Cards emitted for 60 entities", "drawer opens on first click of a double-click", "no listbox rendered for query `acme`")
  - Mark the task complete when the tests are written, run, and failures are documented
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8_

- [x] 2. Write preservation property tests (BEFORE implementing fix)
  - **Property 2: Preservation** - Non-Buggy Behavior, Evidence Integrity, and Session Semantics
  - **IMPORTANT**: Follow observation-first methodology
  - Observe on UNFIXED code, then write property-based tests asserting the observed behavior for inputs where `isBugCondition` is false:
    - Backend (`rabbit-hole/backend/tests/`, for example `test_preservation_refinements.py`): for candidate sets of 34 or fewer (Story Card included) the pipeline emits the same Cards, Sources, links, Trail, Turning Point and runner-ups, with the same SSE event types and `pipeline.complete` ordering; source excerpts are at most 500 characters; every factual Card cites a Source with URL and excerpt; every relationship quote is a verbatim substring of its cited Source; blocked, paywalled, error and empty pages are skipped; same entity in several Sources gives one Card citing all of them; no guilt or blame language in Turning Point or runner-ups.
    - Backend: URL input still calls `ArticleFetcher`; clean non-URL text of 50 or more characters reaches extraction byte-for-byte unchanged; empty and under-50 raw input is rejected before the pipeline starts.
    - Frontend (`rabbit-hole/frontend/tests/`): empty query with no type filter leaves the Board undimmed and `selectFilteredCardIds` is unchanged (existing `searchFilter.property.test.ts`); single click opens the drawer with the same Source URL, excerpt and date; edge click, empty-canvas double-click Sticky Note, drag commit, Escape drag cancel and touch tap are unchanged; undo/redo, ghost pin/dismiss, user-guess Strings, notes and timeline behave as before; Building Screen step labels, found-card count, error with Back and hidden-until-complete behavior; JSON export and import round-trip and PDF payload contain all Cards, Strings, Sources and notes (labelled not evidence) with no UI-only state.
  - Run the tests on UNFIXED code
  - **EXPECTED OUTCOME**: Tests PASS (this confirms the baseline behavior to preserve)
  - Mark the task complete when the tests are written, run, and passing on unfixed code
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12_

- [x] 3. Fix the eight Rabbit Hole refinement defects

  - [x] 3.1 Add deterministic card selection and content dedupe (backend)
    - Create `app/pipeline/card_selection.py` with `MAX_CARDS = 35`, `BODY_DEDUPE_MIN_CHARS = 40`, `CardCandidate`, `normalize_card_text`, `rank_key`, `select_cards`, `SelectionResult`
    - Eligibility: keep candidates with at least one resolvable Source with non-empty URL and excerpt; never add another entity's Sources
    - Rank: StoryEntities in extraction order, then distinct Source count descending, then discovery order
    - Dedupe by normalized title and by normalized body (body of 40 or more characters), keeping the higher-ranked Card, without merging Source ids
    - Limit: 34 non-story slots; if at least 34 deduped candidates exist select exactly 34; otherwise keep all with no padding; seed one candidate per available Card type, fill the rest by rank, then restore rank order
    - Add `story_index` and `discovery_index` to `_Merged` in `app/pipeline/orchestrator.py`
    - _Bug_Condition: CardSetDefect(x) OR DuplicateContentDefect(x) from design.md_
    - _Expected_Behavior: Properties 3 and 4 (exactly 35 Cards when enough supported candidates exist, type mix, no padding, no duplicates)_
    - _Preservation: 3.4, 3.5, 3.12; Property 10_
    - _Requirements: 2.3, 2.7, 3.4, 3.5, 3.12_

  - [x] 3.2 Enforce referential integrity in the orchestrator
    - Build all CardCandidates first, call `select_cards`, and emit `card.added` only for the retained Cards (Story Card first)
    - Pass only retained entities to ImageResolver, RelationshipBuilder, TrailBuilder and TurningPointIdentifier
    - Require both link endpoints to be retained; filter the Trail to retained ids (fallback to the Story Card); validate `turning_point.card_id`, `source_id` and runner-ups before emitting `turning_point.identified` and `pipeline.complete`
    - Log a content-free `pipeline_selection_summary` (counts only)
    - Keep SSE event names, payload models and `PipelineResult` unchanged
    - _Bug_Condition: CardSetDefect(x) where hasDanglingReferences(x.result)_
    - _Expected_Behavior: Property 3 referential closure_
    - _Preservation: 3.5, 3.12_
    - _Requirements: 2.3, 3.5_

  - [x] 3.3 Add bounded parallel work, request dedupe and prompt bounds (backend)
    - Create `app/pipeline/request_dedupe.py` (`RequestDeduper`, SHA-256 fingerprints, `asyncio.shield`, bounded cache, hit/miss counters)
    - `search_agent.py`: dedupe identical queries, run on a shared `ThreadPoolExecutor(max_workers=4)`, keep deterministic output order and per-query failure isolation; call it with `asyncio.to_thread` from the orchestrator
    - `source_retriever.py`: dedupe by URL before fetching; keep the semaphore of 8 and the 500-character truncation
    - `entity_extractor.py` and orchestrator: bound story prompt to 12,000 characters, dedupe identical excerpt extractions, bound Card context to 500 characters, share one LLM semaphore (4)
    - `relationship_builder.py`: optional `semaphore` and `deduper`; concurrent unique calls; keep the adjacent-pair window, verbatim-quote check and output order; dedupe final links
    - Dispute checks concurrent under the shared LLM bound; apply the prompt bounds table to dispute, Trail and Turning Point prompts
    - Update the existing `test_search_agent.py` API-error test to fail on query content instead of call order
    - Logs carry counts and stage names only, never prompts, queries, excerpts or URLs with credentials
    - _Bug_Condition: WorkScheduleDefect(x) from design.md_
    - _Expected_Behavior: Property 5_
    - _Preservation: 3.4, 3.6_
    - _Requirements: 2.4, 3.4, 3.6_

  - [x] 3.4 Add the deterministic local paste filter (backend and frontend)
    - Create `app/pipeline/text_clean.py` (`filter_story_text`, `is_url_input`); make `orchestrator._is_url` delegate to it
    - Rules: advertisement markers, cookie/consent notices, subscription prompts, sharing/navigation lines, sign-up consent lines, blank-line collapse; line-anchored and length-limited; clean input returned byte-for-byte unchanged; idempotent; no LLM or network
    - `app/routers/story.py`: after the raw validation, filter non-URL input and return the existing 422 message when the filtered trimmed length is under 50
    - `orchestrator.run`: use the filtered text for extraction, Story Source excerpt and Story Card; emit one `pipeline.error` and stop when under 50 characters; never filter URL input
    - Create `src/lib/textFilter.ts` mirroring the rules; in `src/screens/HomeScreen.tsx` show the existing "Please enter at least 50 characters" message and skip `fetch` when the filtered text is too short; submit the original input otherwise
    - Share one case table between the backend and frontend tests to prevent rule drift
    - _Bug_Condition: PasteDefect(x) from design.md_
    - _Expected_Behavior: Property 6_
    - _Preservation: 3.7_
    - _Requirements: 2.5, 3.7_

  - [x] 3.5 Implement search dropdown and Board focus (frontend)
    - `src/store/sessionStore.ts`: add `selectSearchResults(state, query, typeFilter)` (empty query returns none, store order, same case-insensitive title/body match, type filter applied) and `setSpotlight`; leave `selectFilteredCardIds` unchanged
    - `src/components/SearchFilter.tsx`: controlled component with `role="combobox"`, listbox/option wiring, `aria-activedescendant`, ArrowUp/ArrowDown/Enter/Escape/Tab, pointer selection with `onMouseDown` preventDefault, and a "No matching cards" status row; visible focus
    - `src/screens/BoardScreen.tsx`: pass query, type filter and results; on selection call `setSpotlight` and set `focusRequest` with an incrementing nonce
    - `src/components/board/Board.tsx`: accept `focusRequest` and centre via `setCenter` (duration 0 under reduced motion), using measured node size with a 220x120 fallback
    - _Bug_Condition: SearchDefect(x) from design.md_
    - _Expected_Behavior: Property 1 (selectable results, Board centred, Spotlight applied)_
    - _Preservation: 3.1, 3.9_
    - _Requirements: 2.1, 3.1, 3.9_

  - [x] 3.6 Implement double-click Spotlight and S+click SoloHighlight (frontend)
    - `sessionStore.ts`: add UI-only `soloHighlightCardId` and `toggleSoloHighlight`; make it mutually exclusive with Spotlight; clear both on `reset` and `importSession`; keep both out of history snapshots and exports
    - `Board.tsx`: `DRAWER_OPEN_DELAY_MS = 220` with a `pendingDrawerRef` timer; track the `s` key via window keydown/keyup/blur (ignore inputs, textareas, selects, contenteditable and modifier combos); `onNodeClick` handles S+click, `detail > 1`, and the delayed drawer open (keyboard clicks with `detail === 0` still open it); `onNodeDoubleClick` cancels the timer and toggles Spotlight; `onNodeDragStart` cancels the timer
    - Render `data-solo-highlight="true"` and an outline only on the matching node; do not change other nodes' opacity
    - Leave empty-canvas double-click, edge clicks and touch tap unchanged
    - _Bug_Condition: ClickDefect(x) from design.md_
    - _Expected_Behavior: Property 2_
    - _Preservation: 3.2, 3.3, 3.9_
    - _Requirements: 2.2, 3.2, 3.3, 3.9_

  - [x] 3.7 Implement bundled loading video and found-card pop (frontend)
    - Create `src/components/building/SearchVideoLayer.tsx` using the bundled `search_video.mp4` (muted, looping, `playsInline`, `aria-hidden`); under reduced motion mount no video and show `search-loading-static`; on video error show the same static visual
    - Add an `*.mp4` module declaration if needed (`src/types/assets.d.ts`); confirm `search_video.mp4` exists in `src/assets/` and, if it is missing, ask the user where it is rather than inventing one
    - Create `src/lib/popSound.ts`: lazily created Web Audio sine pop (about 100 ms), all calls wrapped in try/catch, silent on failure
    - `src/screens/BuildingScreen.tsx`: replace `FlashlightLayer` with `SearchVideoLayer`; use a `maxFoundRef` watermark so `playPop()` runs once per strict increase while the pipeline is active; keep step labels, count, messages, error/Back, lights-on and hidden-board behavior
    - Leave `FlashlightLayer` and its isolated tests in the tree
    - _Bug_Condition: LoadingMediaDefect(x) from design.md_
    - _Expected_Behavior: Property 7_
    - _Preservation: 3.8, 3.9_
    - _Requirements: 2.6, 3.8, 3.9_

  - [x] 3.8 Implement the paginated paper Investigation File (frontend)
    - Create `src/lib/reportPagination.ts` (`buildReportPages`, `CARDS_PER_PAGE = 4`, `SOURCES_PER_PAGE = 6`, `NOTES_PER_PAGE = 5`); order Turning Point (if present), Cards, Sources, My Notes; each of the last three has at least one page
    - `src/screens/FileScreen.tsx`: light paper surface using existing tokens, native Previous/Next buttons disabled at bounds, `role="status"` page indicator, `:focus-visible` outline, clamped page index, test ids `file-page`, `file-prev`, `file-next`, `file-page-indicator`; keep header, `ExportControls` and Back outside the page
    - `src/components/CardSources.tsx`: add `variant?: "dark" | "paper"` (default `"dark"`) changing colors only
    - Do not change `exportJSON`, `importSession` or the PDF request; pagination state stays local
    - Update `investigationFile.property.test.ts` and `fileScreen.notes.test.tsx` to navigate pages with a shared helper without weakening assertions
    - Update `buildingScreen.test.tsx`: replace flashlight assertions with video/static assertions and keep the rest
    - _Bug_Condition: FilePresentationDefect(x) from design.md_
    - _Expected_Behavior: Property 8_
    - _Preservation: 3.9, 3.10, 3.11_
    - _Requirements: 2.8, 3.9, 3.10, 3.11_

  - [x] 3.9 Verify bug condition exploration tests now pass
    - **Property 1: Expected Behavior** - Eight Refinement Defects Fixed
    - **IMPORTANT**: Re-run the SAME tests from task 1 - do NOT write new tests
    - The tests from task 1 encode the expected behavior
    - Run: `pytest tests/test_card_selection.py tests/test_orchestrator_selection.py tests/test_text_clean.py tests/test_story_submit_filter.py tests/test_search_agent.py tests/test_relationship_builder.py tests/test_source_retriever.py` in `rabbit-hole/backend`; `npx vitest --run` on the new frontend files from task 1 in `rabbit-hole/frontend`
    - **EXPECTED OUTCOME**: Tests PASS (confirms the bugs are fixed, including exactly 35 Cards with a type mix when at least 35 supported candidates exist)
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8_

  - [x] 3.10 Verify preservation tests still pass
    - **Property 2: Preservation** - Non-Buggy Behavior, Evidence Integrity, and Session Semantics
    - **IMPORTANT**: Re-run the SAME tests from task 2 - do NOT write new tests
    - Run the preservation tests from task 2 plus the full backend suite (`pytest`) and full frontend suite (`npm test`)
    - **EXPECTED OUTCOME**: Tests PASS (confirms no regressions)
    - Fix any regression in the code; never delete or weaken an existing test
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12_

- [x] 4. Write remaining unit, property and integration tests
  - Backend: `test_card_selection.py` properties (output size is `min(35, 1 + eligible_after_dedupe)`, Story Card first, ordering by `(-distinct_source_count, discovery_index)`, every available type present when slots permit, no duplicate normalized titles/bodies, no Source merging, determinism); `test_text_clean.py` (each rule family, idempotence, clean identity including line endings, 49/50 boundary, URL bypass, no network/LLM imports); request-dedupe property (execution count equals distinct fingerprints, concurrency within bound); prompt-bound tests in `test_llm_resilience.py`; selection/Trail/Turning Point referential-closure property; SSE integration in `test_sse_integration.py` (event types unchanged, at most 35 Cards, Story Card first, `pipeline.complete` references only emitted Cards)
  - Frontend: `textFilter.test.ts` (same case table as the backend; `HomeScreen` makes no `fetch` when filtered text is too short); `sessionStore.soloHighlight.test.ts`; `selectSearchResults` property in `searchFilter.property.test.ts`; `board.searchFocus.test.tsx` (setCenter target, repeat selection re-centres, reduced-motion duration 0); `reportPagination` partition property; found-card pop-count property (pops equal strict increases of the running maximum); audio-throws and video-error non-fatal tests; export from page 1 contains all Cards, Sources and notes; media never enters the store, JSON or PDF request
  - Security and integrity: prompt-injection text in a pasted story and in a fetched source stays data; broken card, source and link references cannot appear in export/import round-trip
  - Report passed, failed and unrun tests honestly
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 3.4, 3.5, 3.6, 3.7, 3.10, 3.12_

- [x] 5. Run linting and type checks
  - Frontend: `npm run build` (runs `tsc`) in `rabbit-hole/frontend`; run any configured linter
  - Backend: run the project's configured linter/type checker if one exists (check `pyproject.toml`, `setup.cfg`, `ruff`/`mypy` config); if none is configured, report that it was not run
  - Fix discovered errors and regressions; do not suppress them
  - _Requirements: 3.4, 3.5_

- [x] 6. Checkpoint - Ensure all tests pass
  - Run the full backend and frontend suites and confirm they pass
  - Ensure all tests pass, ask the user if questions arise
  - Report exactly which tests passed, failed, or were not run

- [x] 7. Browser verification with Playwright MCP (only after tasks 1-6 are complete)
  - Ask the user to start the backend and frontend dev servers; do not leave long-running processes started by the agent
  - Run one pass, without circling back repeatedly:
    - Search: dropdown options, type filtering, selection by mouse and by ArrowDown+Enter, Board centres and Spotlight applies, empty and no-match states
    - Gestures: single click opens the drawer; double-click toggles Spotlight with no drawer; S+click outlines one Card with no drawer and no dimming; drag moves Cards and Strings; empty-canvas double-click creates a note; touch-emulated tap opens the drawer
    - Pipeline: Building Screen shows `search_video.mp4` (static visual under reduced motion), honest step labels and count, at most 35 Cards on the Board; pasted text with banners is cleaned and a too-short filtered paste shows the minimum-length message without starting
    - Investigation File: paper surface, Previous/Next and page indicator, all sections across pages, keyboard operation with visible focus; export JSON and PDF from a non-final page and verify they contain all Cards, Sources and notes
    - Regression: undo/redo, timeline, notes, ghost Cards, user-drawn Strings
    - Check the browser console for errors and the network tab for failed requests
  - Do not claim audio audibility, real video playback or provider behavior as verified unless it was actually observed; report what was and was not executed
  - _Requirements: 2.1, 2.2, 2.3, 2.5, 2.6, 2.8, 3.2, 3.3, 3.8, 3.10_

## Notes

- Tasks 1 and 2 run on unfixed code. Task 1 is expected to fail and task 2 is expected to pass.
- Task 3.9 and 3.10 re-run the same tests; do not write new tests there.
- Playwright MCP runs once, after all other tasks are complete.
- Never report a test as passing unless it was executed.
