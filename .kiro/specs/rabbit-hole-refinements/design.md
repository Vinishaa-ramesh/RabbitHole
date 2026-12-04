# Rabbit Hole Refinements Bugfix Design

## Overview

This design addresses the eight defects in `bugfix.md` with targeted changes to the existing React/FastAPI implementation. The work is split into four backend concerns (deterministic card selection and content deduplication, bounded/deduplicated parallel pipeline work, local paste filtering, and referential-integrity enforcement) and four frontend concerns (search results dropdown with board focus, click-gesture routing, bundled loading media with found-card audio, and a paginated paper Investigation File).

The implementation strategy is:

- Keep the existing REST endpoints, SSE event names, Pydantic models, TypeScript domain models, Zustand ownership of board state, and export payloads unchanged.
- Add small, pure, testable modules where the current code has no seam: `text_clean.py` and `card_selection.py` on the backend, `textFilter.ts`, `SearchVideoLayer.tsx`, `popSound.ts`, and a report pagination helper on the frontend.
- Move card emission in the orchestrator to after selection so omitted Cards are never emitted, referenced, or exported.
- Preserve evidence validation exactly: every retained factual Card still cites a Source with a non-empty URL and excerpt, every factual relationship still requires a verbatim quote in its cited Source, and omitted Cards never contribute references to retained Cards.
- Preserve the existing single-click, empty-canvas double-click, drag, touch, undo/redo, timeline, session-only, JSON, and PDF behaviour.

No new external services, runtime dependencies, accounts, server-side board persistence, or API fields are introduced.

## Glossary

- **Bug_Condition (C)**: The union of the eight defective input/state situations defined in `bugfix.md` §1.1–1.8. `isBugCondition(x)` returns true when any one of them holds.
- **Property (P)**: The required observable result for a buggy input: a correct search/click interaction, a deterministic source-supported Card set, bounded deduplicated work, clean filtered text, correct loading media/audio, or a paginated paper report.
- **Preservation**: Behaviour for inputs outside C that must remain observationally unchanged, including all clauses in `bugfix.md` §3.1–3.12.
- **F / F'**: The original (unfixed) and fixed implementations respectively.
- **StoryEntity**: An entity returned by `EntityExtractor.extract(story_text)` for the submitted story, before discovered-source entities are merged. Its extraction index is its priority.
- **DiscoveryOrder**: The stable first-seen order produced by `_merge_entities`: story entities in extraction order, then source-only entities in source order and per-source extraction order.
- **CardCandidate**: A merged entity plus its `source_ids`, `story_index` (or null), `discovery_index`, and the Card that would be emitted for it.
- **EligibleCandidate**: A CardCandidate with at least one cited Source that exists in the retained source map and has a non-empty URL and excerpt.
- **normalize_card_text**: NFKC + case-fold + replace each run of non-alphanumeric characters with one space + collapse whitespace + trim. Used only for duplicate detection, never for display.
- **RequestFingerprint**: A SHA-256 hash of the complete prompt-affecting payload for a stage (stage name, model-relevant fields, and bounded text). Identical fingerprints share one in-flight/completed request.
- **RequestDeduper**: A per-pipeline-run single-flight cache keyed by RequestFingerprint. It stores the in-flight `asyncio.Task`, so concurrent duplicates await the same task and later duplicates reuse the completed result.
- **Spotlight**: The existing `spotlightCardId` mode that leaves the selected Card and directly linked Cards undimmed and dims the rest.
- **SoloHighlight**: A new UI-only `soloHighlightCardId` mode that outlines one Card without dimming any other Card. It is mutually exclusive with Spotlight and is never exported.
- **FilteredStoryText**: The output of the deterministic local paste filter. Clean input is returned byte-for-byte unchanged.
- **FoundCardCount**: The number of distinct Card ids currently in the session store. Duplicate/replayed `card.added` events do not increase it.
- **ReportPage**: A deterministic page descriptor for the Investigation File: `turning_point`, `cards`, `sources`, or `notes`, with the section's slice of content.

## Bug Details

### Bug Condition

The eight defects are independent, but they share one condition: the current implementation has no explicit boundary between "what should be shown/done" and "what happened to be produced/rendered". Search state is not connected to the Board, click gestures are not disambiguated, the pipeline emits every merged entity, independent work is scheduled inline, pasted text is used verbatim, the loading visual is hard-coded to the flashlight, duplicate content is only detected at entity-merge level, and the Investigation File renders every section into one dark scroll.

**Formal Specification:**
```
TYPE BugInput =
    SearchInput | CardGesture | PipelineRun | PasteInput
  | BuildingState | FileOpenState

FUNCTION isBugCondition(x)
  INPUT: x of type BugInput
  OUTPUT: boolean

  RETURN SearchDefect(x)
      OR ClickDefect(x)
      OR CardSetDefect(x)
      OR WorkScheduleDefect(x)
      OR PasteDefect(x)
      OR LoadingMediaDefect(x)
      OR DuplicateContentDefect(x)
      OR FilePresentationDefect(x)
END FUNCTION

FUNCTION SearchDefect(x)
  RETURN x.kind = "search"
     AND x.query <> ""
     AND matchingCards(x.cards, x.query, x.typeFilter) <> empty
     AND NOT selectableDropdownWithResults(x)
END FUNCTION

FUNCTION ClickDefect(x)
  RETURN x.kind = "cardGesture"
     AND (
       (x.gesture = "doubleClick"
         AND (fileDrawerOpened(x) OR NOT spotlightToggled(x.cardId)))
       OR
       (x.gesture = "sClick"
         AND (fileDrawerOpened(x)
              OR NOT soloHighlightToggled(x.cardId)
              OR otherCardsDimmed(x)))
     )
END FUNCTION

FUNCTION CardSetDefect(x)
  -- eligibleCandidateCount includes the Story Card.
  RETURN x.kind = "pipelineRun"
     AND (
       emittedCardCount(x) > 35
       OR (eligibleCandidateCount(x) >= 35 AND emittedCardCount(x) <> 35)
       OR (eligibleCandidateCount(x) < 35
           AND emittedCardCount(x) <> eligibleCandidateCount(x))
       OR NOT deterministicTypeMixedSelection(x)
       OR hasDanglingReferences(x.result)
     )
END FUNCTION

FUNCTION WorkScheduleDefect(x)
  RETURN x.kind = "pipelineRun"
     AND (
       maxInFlight(x.searchRequests) > SEARCH_BOUND
       OR maxInFlight(x.fetchRequests) > FETCH_BOUND
       OR maxInFlight(x.llmRequests) > LLM_BOUND
       OR duplicateFingerprintExecuted(x.requests)
       OR promptPayloadExceedsBound(x.requests)
     )
END FUNCTION

FUNCTION PasteDefect(x)
  RETURN x.kind = "paste"
     AND NOT isUrl(x.text)
     AND (
       (containsBoilerplate(x.text)
         AND (extractionInput(x) <> filter(x.text)
              OR storySourceExcerpt(x) <> filter(x.text)[0:500]))
       OR (length(trim(filter(x.text))) < 50 AND pipelineStarted(x))
     )
END FUNCTION

FUNCTION LoadingMediaDefect(x)
  RETURN x.kind = "building"
     AND (
       (pipelineRunning(x) AND (flashlightShown(x) OR NOT searchVideoShown(x)))
       OR (foundCardCountIncreased(x) AND NOT exactlyOnePopPlayed(x))
       OR (duplicateOrReplayedCardEvent(x) AND extraPopPlayed(x))
       OR (audioFailed(x) AND pipelineOrVisualFailed(x))
       OR (reducedMotion(x) AND videoAutoplays(x))
     )
END FUNCTION

FUNCTION DuplicateContentDefect(x)
  RETURN x.kind = "pipelineRun"
     AND (
       existsPair(emittedCards(x),
                  sameNormalizedTitle AND distinctCardIds)
       OR existsPair(emittedCards(x),
                     bodyLengthAtLeast40 AND sameNormalizedBody
                     AND distinctCardIds)
       OR sourceReferencesMergedBetweenDistinctEntities(x)
     )
END FUNCTION

FUNCTION FilePresentationDefect(x)
  RETURN x.kind = "fileOpen"
     AND (
       continuousDarkScroll(x)
       OR NOT hasPreviousNextAndPageIndicator(x)
       OR sectionMissingAcrossPages(x,
            {TurningPoint, Cards, Sources, MyNotes})
       OR exportDependsOnVisiblePage(x)
     )
END FUNCTION
```

### Examples

- **Search**: With Cards `["Acme Corp", "Alice Smith"]` and query `acme`, the current control renders no dropdown. Expected: one option, `Acme Corp`; selecting it centres the Board on that Card and spotlights it.
- **Double-click**: Double-clicking a Card currently opens the File Drawer on the first click and toggles Spotlight on the second. Expected: Spotlight toggles and the drawer never opens. S+click currently opens the drawer and has no single-Card highlight. Expected: only the clicked Card is outlined; all other Cards keep their current opacity.
- **Card volume**: 60 merged entities currently produce 61 Cards including the Story Card. Expected: exactly 35 Cards, with every available Card type represented, deterministic ordering, and no relationship, Trail, Turning Point, or runner-up pointing at an omitted Card.
- **Too few candidates**: 3 eligible source-supported entities produce 4 Cards including the Story Card, never padding to 35.
- **Duplicate content**: Two entities `Acme Corp.` and `ACME CORP` with the same normalized title produce one Card. Two different entities with the same 60-character body produce only the higher-ranked Card, and the omitted entity's Sources are not copied onto the retained Card.
- **Parallel work**: Six entity searches currently issue six sequential Tavily calls. Expected: at most four run at once; two identical queries issue one call; repeated identical relationship prompts issue one LLM call.
- **Paste**: `"Advertisement\nWe use cookies. Accept all\n\n" + article` currently sends the banners into extraction. Expected: only `article` reaches extraction, the Story Source excerpt, and the Story Card. If the filtered article is 49 characters, the existing minimum-length message is shown and no request is made.
- **Loading media**: The Building Screen currently shows the flashlight. Expected: `search_video.mp4` plays muted and loops; a pop plays once when the distinct found-card count rises; replaying a `card.added` for an existing id is silent; reduced motion shows a static visual with no autoplay; a blocked `AudioContext` or video error does not affect the pipeline.
- **Investigation File**: The current screen is one continuous dark page. Expected: a light paper report with `Previous`, `Next`, and `Page x of y`; all sections remain reachable; JSON/PDF exports contain the full investigation from any page.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**

- Empty search query with no type filter leaves the full Board undimmed and unfiltered. The type filter's existing semantics are not changed; the new dropdown is the only added search surface.
- Single-clicking a Card or String opens the File Drawer with the same Source URL, excerpt, and publication date. Double-clicking empty canvas still creates a free Sticky Note. Single-tap touch behaviour still opens the drawer.
- Card dragging commits once on drop, attached Strings follow the Card, Escape cancels an in-progress drag, user Strings remain visually distinct "guesses", pin/dismiss ghost Card, undo/redo, notes, and the timeline strip behave exactly as before.
- Every factual Card still references a valid Source with URL and excerpt; every factual relationship still requires a verbatim supporting quotation; claim classifications and competing accounts remain separate; Turning Point language stays neutral and uses "possible turning point".
- `pipeline.complete` still contains `cards`, `links`, `sources`, `trail`, `turning_point`, and `runner_ups`, with references resolving to retained Cards and Sources. SSE event types and progress-step semantics are unchanged.
- Source retrieval still skips blocked/paywalled/error/empty pages, truncates excerpts to 500 characters, treats retrieved text as untrusted data, and reports fetch failures rather than inventing content.
- URL submissions still use `ArticleFetcher`. Clean non-URL text still bypasses `ArticleFetcher` and is preserved exactly when no boilerplate is present. Empty and under-50-character submissions are still rejected before the Pipeline starts.
- The Building Screen still shows honest step labels, the found-card count, pipeline messages, and an error with a working Back action. Board content is still hidden until the Pipeline completes.
- Reduced motion still suppresses decorative animation and keeps status text readable. New search-result and page-turning controls are keyboard operable with visible focus.
- JSON and PDF exports still contain all Cards, Strings, Sources, and user-written notes (labelled as not evidence), independent of pagination or filtering. Board state remains browser-session-only.
- The same entity found in multiple Sources still produces one Card referencing every supporting Source. Distinct entities are not merged merely because they share a Source.

**Scope:**

All inputs that do not meet one of the eight bug conditions are outside the fix. In particular:

- URL fetching, search-result ranking by the provider, source extraction, claim classification, image resolution, undo/redo history, note persistence, and PDF rendering internals are not redesigned.
- The existing `selectFilteredCardIds` semantics remain available for the search/filter behaviour; the dropdown is added without introducing Board dimming for queries.
- No change is made to `SourceRetriever`'s public-URL policy or to the PDF endpoint's 30-second timeout.
- Existing `FlashlightLayer` code and its isolated tests may remain in the tree; only the Building Screen stops rendering it.

## Hypothesized Root Cause

1. **Search state is orphaned**: `BoardScreen` stores `_query` and `_typeFilter` but never passes them to `Board`, and `SearchFilter` only emits callbacks. There is no result list, no combobox/listbox, and no Board focus API wired to selection.
2. **Click events are not disambiguated**: React Flow invokes `onNodeClick` for the clicks that precede `onNodeDoubleClick`, and `Board.onNodeClick` immediately opens `FileDrawer`. There is no deferred/cancelled drawer open, no `S`-key tracking, and no single-Card highlight state distinct from Spotlight.
3. **No selection stage exists**: `ResearchPipeline.run` emits one Card per `_Merged` entity. `_merge_entities` only merges the same normalized entity name; it has no importance ranking, type-diversity policy, 35-Card limit, or title/body content dedupe. Downstream stages receive every entity, so omitted Cards cannot be distinguished from retained ones.
4. **Work is scheduled where it is used**: `SearchAgent.search` loops synchronously over entities; `RelationshipBuilder.build_links` awaits each pair in a `for` loop; `_check_dispute` is awaited per Card before emission; and there is no request cache. Story extraction also sends unbounded text, and several prompts carry fields the task does not need.
5. **Pasted text is used verbatim**: `HomeScreen` validates the raw string and `orchestrator.run` assigns non-URL input directly to `story_text`. No local filter exists before extraction, Story Source creation, or Story Card creation.
6. **Loading media is hard-coded**: `BuildingScreen` always renders `FlashlightLayer`. There is no video component, no audio helper, and no count-watermark logic that would make sounds idempotent under replayed events.
7. **Dedupe stops at entity identity**: `normalise_title` merges repeated occurrences of the same entity and deliberately combines their Sources, but it does not compare normalized Card titles/bodies across distinct entities and has no lower-ranked-duplicate rule.
8. **The report has no page model**: `FileScreen` maps all sections into one continuous dark container. Exports are already built from full store state, so pagination can be added without touching export logic, but the render layer has no page descriptors or controls.

## Correctness Properties

Property 1: Bug Condition - Search results are selectable and focus the Board

_For any_ Card collection, non-empty query, and type filter, the Search_Filter SHALL expose exactly the Cards whose title or body contains the query case-insensitively and whose type matches the filter as selectable options; selecting an option by pointer or keyboard SHALL centre the Board on that Card and set Spotlight to it and its directly related Cards; an empty query or zero matches SHALL expose no selectable options.

**Validates: Requirements 2.1, 3.1**

Property 2: Bug Condition - Card gestures are routed without opening the drawer

_For any_ Card gesture sequence, a single click/tap SHALL open the File Drawer, a double-click SHALL toggle Spotlight for that Card and its directly related Cards without opening the File Drawer, and an S+click SHALL toggle SoloHighlight on that Card without opening the File Drawer and without dimming any other Card; empty-canvas double-click, dragging, and touch single-tap SHALL retain their existing behaviour.

**Validates: Requirements 2.2, 3.2, 3.3, 3.9**

Property 3: Bug Condition - Card selection is bounded, deterministic, diverse, and referentially closed

_For any_ set of merged candidates and retained Sources, the pipeline SHALL emit at most 35 Cards including the Story Card; when the eligible source-supported pool (including the Story Card) contains at least 35 Cards it SHALL emit exactly 35, and when it contains fewer it SHALL emit only those supported candidates with no padding; equivalently, at least 34 eligible non-story candidates after deduplication always yields exactly 35 total Cards. Selection SHALL be deterministic, retain the Story Card first, preserve StoryEntity extraction order, rank remaining candidates by distinct supporting Source count descending then DiscoveryOrder, represent every available Card type when slots permit, and ensure every link, Trail id, Turning Point, runner-up, and Card source reference resolves to a retained Card or Source.

**Validates: Requirements 2.3, 3.5, 3.12**

Property 4: Bug Condition - Duplicate Card content is removed without merging distinct entities

_For any_ candidate list, no two emitted Cards SHALL have the same normalized title, and no two emitted Cards with bodies of at least 40 characters SHALL have the same normalized body, where normalization case-folds and collapses whitespace and punctuation; the lower-ranked duplicate SHALL be omitted without copying its Source references to the retained Card, and distinct entities that share only a Source SHALL both remain eligible.

**Validates: Requirements 2.7, 3.12**

Property 5: Bug Condition - Independent work is bounded, deduplicated, and prompt-limited

_For any_ set of independent search, fetch, extraction, dispute, or relationship requests, the number in flight SHALL NOT exceed the configured bound for that resource; two requests with identical RequestFingerprints SHALL execute at most one underlying call; each prompt SHALL contain only its required fields and bounded excerpts; and every existing evidence validation SHALL still run on the results.

**Validates: Requirements 2.4, 3.4, 3.6**

Property 6: Bug Condition - Paste filtering is local, deterministic, and conservative

_For any_ non-URL Story Text, the filter SHALL use no LLM and no network request, SHALL be deterministic and idempotent, SHALL return clean text byte-for-byte unchanged, SHALL remove the specified advertisement/boilerplate lines and excessive blank lines, and its output SHALL be the text used for entity extraction, the Story Source excerpt, and the Story Card; if the filtered trimmed length is below 50 the existing minimum-length message SHALL be shown and the Pipeline SHALL NOT start.

**Validates: Requirements 2.5, 3.7**

Property 7: Bug Condition - Loading media and found-card sound are correct and failure-tolerant

_For any_ sequence of Building Screen states and Card events, the Building Screen SHALL render the bundled `search_video.mp4` instead of the flashlight while the Pipeline runs, SHALL play exactly one pop for each strict increase of the distinct FoundCardCount watermark, SHALL play nothing for duplicate or replayed Card events, SHALL continue pipeline and visual loading if audio or video fails, and SHALL neither autoplay the video nor show motion when Reduced_Motion_Preference is set, instead showing a static loading visual.

**Validates: Requirements 2.6, 3.8, 3.9**

Property 8: Bug Condition - The Investigation File is a complete paginated paper report

_For any_ session state, the Investigation File SHALL render a paper-styled ReportPage with Previous/Next controls and a page indicator; the union of pages SHALL contain the Turning Point (when present), every Card with its Source attribution, every Source, and every user-written note labelled as not evidence; and JSON and PDF exports SHALL include the complete investigation regardless of the visible page.

**Validates: Requirements 2.8, 3.10**

Property 9: Preservation - Non-buggy interactions and session semantics are unchanged

_For any_ input where the bug condition does NOT hold, the fixed implementation SHALL produce the same observable result as the original implementation, preserving empty-query Board display, drawer content, drag/undo/redo/note/timeline behaviour, SSE event handling and progress labels, error/Back behaviour, and browser-session-only state with no server persistence or account requirement.

**Validates: Requirements 3.1, 3.2, 3.3, 3.5, 3.8, 3.11**

Property 10: Preservation - Evidence and chronology guarantees are unchanged

_For any_ pipeline output, every retained factual Card SHALL cite at least one Source with a non-empty URL and excerpt, every retained factual relationship SHALL carry a verbatim quotation from its cited Source, Source excerpts SHALL remain at most 500 characters, claim classifications and competing accounts SHALL remain intact, publication dates SHALL NOT be substituted for event dates, and no Turning Point or runner-up explanation SHALL contain guilt, blame, or culpability language.

**Validates: Requirements 3.4, 3.6, 3.12**

## Fix Implementation

### 1. Search dropdown, selection, and Board focus

**Frontend state and selectors — `src/store/sessionStore.ts`**

- Add `soloHighlightCardId: string | null` (UI-only, not exported, not in undo snapshots).
- Add `setSpotlight(cardId: string | null)`: idempotently sets `spotlightCardId` and clears SoloHighlight. Existing `toggleSpotlight` remains for double-click and clears SoloHighlight.
- Add `toggleSoloHighlight(cardId)`: toggles SoloHighlight; activating it clears Spotlight so no other Card is dimmed.
- Add `selectSearchResults(state, query, typeFilter): Card[]`:
  - return `[]` when `query.length === 0`;
  - preserve `state.cards` insertion order;
  - match `title` or `body` with the same case-insensitive `includes` semantics as `selectFilteredCardIds`;
  - apply the type filter before returning.
- Keep `selectFilteredCardIds` unchanged so existing Property 16 behaviour is preserved.

**Search control — `src/components/SearchFilter.tsx`**

Make the component controlled by `BoardScreen`:

```typescript
interface SearchFilterProps {
  query: string;
  type: CardType | null;
  results: Card[];
  onQueryChange(query: string): void;
  onTypeChange(type: CardType | null): void;
  onSelectResult(cardId: string): void;
}
```

- Render a wrapper with `position: relative`, the existing input/select styling, and a dropdown anchored below the input.
- Input accessibility: `role="combobox"`, `aria-autocomplete="list"`, `aria-expanded`, `aria-controls="card-search-results"`, and `aria-activedescendant` for the active option.
- Show the dropdown only while the input is active and `query.length > 0`. Render a `role="listbox"` with one `role="option"` per result, showing Card title and type. When there are no results, render a non-selectable `role="status"` row reading "No matching cards".
- Keyboard: `ArrowDown`/`ArrowUp` move the active option (opening the list if needed), `Enter` selects the active option, `Escape` closes the list, and `Tab` closes it without preventing navigation. Reset the active index when query or type changes.
- Pointer: `onMouseEnter` sets the active option; `onMouseDown` calls `preventDefault()` so the input does not blur; `onClick` calls `onSelectResult`. Touch uses the same click path.
- On selection, close the dropdown but keep the query text, so the user can see what was searched.

**Screen wiring — `src/screens/BoardScreen.tsx`**

- Replace the unused `_query`/`_typeFilter` names with `query` and `typeFilter`.
- Subscribe to `cards` and compute `results = selectSearchResults({ cards } as SessionState, query, typeFilter)` with `useMemo`.
- Add `focusRequest` state: `{ cardId: string; nonce: number } | null`.
- On result selection:
  1. call `setSpotlight(cardId)`;
  2. increment `nonce` and set `focusRequest`, so selecting the same Card twice re-centres it.
- Pass `focusRequest` to `Board`.

**Board focus — `src/components/board/Board.tsx`**

- Extend `BoardProps` with `focusRequest?: { cardId: string; nonce: number } | null`.
- Add an effect keyed on `focusRequest?.nonce`:
  - resolve the Card from the store and the React Flow node via `flowRef.current.getNode(cardId)`;
  - use the node's measured width/height when available, otherwise the `autoLayout` position with a 220×120 fallback;
  - call `flowRef.current.setCenter(centreX, centreY, { zoom: flow.getZoom(), duration: reducedMotion ? 0 : 250 })`;
  - do nothing if the Card or React Flow instance is unavailable.
- Keep the existing `fitView`/viewport restore behaviour; search focus is the only caller of `setCenter`.

### 2. Double-click Spotlight versus S+click SoloHighlight

**Store — `src/store/sessionStore.ts`**

- `toggleSpotlight` clears `soloHighlightCardId`.
- `toggleSoloHighlight` clears `spotlightCardId` when activating, guaranteeing that other Cards are not dimmed.
- `reset` and `importSession` clear both fields. Neither field enters `BoardSnapshot`, history, JSON, or PDF.

**Gesture routing — `src/components/board/Board.tsx`**

- Add `const DRAWER_OPEN_DELAY_MS = 220` and a `pendingDrawerRef` timer. A single click schedules the drawer; a double-click cancels it. This is what prevents the first click of a double-click from opening the drawer.
- Track the physical `s` key with window `keydown`/`keyup` listeners:
  - ignore events whose target is `input`, `textarea`, `select`, or `[contenteditable]`;
  - ignore Ctrl/Meta/Alt combinations;
  - clear the ref on `keyup` and window `blur`.
- `onNodeClick(event, node)`:
  1. if the Card exists and the plain `s` key is held: cancel any pending drawer, call `toggleSoloHighlight(card.id)`, and return;
  2. if `event.detail > 1`: cancel any pending drawer and return (the second click of a double-click);
  3. otherwise cancel any previous timer and schedule `setDrawerCard(card)` after `DRAWER_OPEN_DELAY_MS`.
  - Keyboard-generated clicks have `detail === 0` and therefore still open the drawer, preserving keyboard access.
- `onNodeDoubleClick(event, node)`:
  - cancel the pending drawer timer;
  - toggle Spotlight for the Card, as today;
  - do not close a drawer that was already open before the gesture.
- `onNodeDragStart` cancels the pending drawer timer in addition to its existing drag tracking, so a drag can never open the drawer after drop.
- Empty-canvas double-click handling is unchanged (`onContainerDoubleClick` still creates a draft free note).
- Edge clicks remain immediate and unchanged.
- Touch single-tap uses the normal click path and opens the drawer; no `S`-key state is required.

**Solo visual — `src/components/board/Board.tsx`**

- Read `soloHighlightCardId` from the store.
- For the matching node add `data-solo-highlight="true"` and a light outline/glow style. Do not alter any other node's opacity or style.
- Spotlight dimming (`selectDimmedCardIds`) is unchanged; because the two modes clear each other, SoloHighlight never leaves other Cards dimmed.

### 3. Deterministic Card selection, content dedupe, and referential integrity

**New pure module — `app/pipeline/card_selection.py`**

Constants and types:

```python
MAX_CARDS = 35                 # includes the Story Card
BODY_DEDUPE_MIN_CHARS = 40     # measured on the trimmed raw body

@dataclass(frozen=True)
class CardCandidate:
    entity: Entity
    card: Card
    source_ids: tuple[str, ...]
    story_index: int | None      # not None for StoryEntity
    discovery_index: int
```

Functions:

- `normalize_card_text(value: str) -> str`: NFKC, case-fold, replace each maximal run of non-alphanumeric characters with a single space, collapse whitespace, trim.
- `rank_key(candidate)`: `(0, story_index)` for StoryEntities; `(1, -len(distinct source_ids), discovery_index)` for the rest.
- `select_cards(story_card, candidates, sources_by_id, limit=MAX_CARDS) -> SelectionResult`:
  1. **Eligibility**: keep candidates with at least one `source_id` that resolves in `sources_by_id` to a Source with non-empty `url` and `excerpt`. Drop unresolved source ids from the retained candidate's citation list (never add another entity's sources).
  2. **Rank**: stable-sort eligible candidates by `rank_key`.
  3. **Dedupe**: scan in rank order with the Story Card seeded as already seen:
     - skip a candidate whose normalized title was already seen;
     - skip a candidate whose trimmed raw body is at least 40 characters and whose normalized body was already seen;
     - record the retained title/body keys only for retained candidates.
     - Do not merge `source_ids` between candidates. Sharing a Source alone never removes a candidate.
  4. **Limit and type mix**:
     - `slots = limit - 1` for non-story Cards;
     - if deduped candidates fit in `slots`, retain all in rank order (no padding);
     - otherwise group by final `Card.type` (person, organization, event, document), preserving rank order inside each group;
     - seed one candidate per available type, ordering the seeds by each type's best-ranked candidate, then fill remaining slots by global rank order, skipping already seeded candidates;
     - sort the selected set back into global rank order for emission.
  5. Return `SelectionResult(cards=[story_card, *selected], selected_candidates, omitted_count, title_duplicate_count, body_duplicate_count, type_counts)`.
- The type seed step is what prevents a 35-Card set from being entirely one type while other eligible types remain, while the rank fill keeps the required priority order "as far as possible". With at most four non-story Card types and 34 slots, every available type can always be seeded.

**Orchestrator — `app/pipeline/orchestrator.py`**

- Extend `_Merged` with `story_index` and `discovery_index`; populate them in `_merge_entities`:
  - enumerate `story_entities` and pass `story_index=index`;
  - assign `discovery_index` from the existing `order` list when the entity is first added.
- Stop emitting Cards inside the merge loop. Build all CardCandidates first, then call `select_cards(story_card, candidates, sources_by_id)`.
- Keep the early Story Card `card.added` emission before search. Emit `card.added` only for `SelectionResult.cards[1:]`, in rank order, after dispute checks.
- Build `entity_name_to_card` and `all_cards` only from retained Cards. `all_sources` remains unchanged (retrieved Sources are evidence and are not pruned).
- Run `_check_dispute` only for retained cards, concurrently with the shared LLM bound.
- Pass only retained entities to `ImageResolver`, `RelationshipBuilder`, `TrailBuilder`, and `TurningPointIdentifier`.
- After relationship resolution, additionally require both endpoint ids to be retained Card ids before appending/emitting a link.
- Sanitize the Trail to `[cid for cid in trail if cid in retained_card_ids]`; if empty, fall back to `[story_card.id]`.
- Before emitting `turning_point.identified` and `pipeline.complete`, validate:
  - `turning_point.card_id` is retained, else use the Story Card;
  - `turning_point.source_id` is in the source map, else use the Turning Point Card's `source_id`;
  - each runner-up Card id is retained and each runner-up source id resolves, dropping invalid runner-ups.
- Emit `pipeline.complete` from the same retained `all_cards`, `all_links`, `trail`, `turning_point`, and `runner_ups` used for the SSE events.
- Log a content-free `pipeline_selection_summary` with candidate, eligible, duplicate-title, duplicate-body, selected, omitted, and per-type counts.

**Resulting invariants**

- `pipeline.complete.cards` equals the set of `card.added` Cards (plus the Story Card), with no omitted Card.
- Every `link.source_card_id`, `link.target_card_id`, `trail` id, `turning_point.card_id`, and `runner_ups[].card_id` is in the retained Card id set.
- Every Card `source_id`/`additional_source_ids` entry resolves to a Source with non-empty URL and excerpt. No Source list is merged between distinct entities.

### 4. Bounded parallel work, request deduplication, and prompt bounds

**Per-run budget — `app/pipeline/orchestrator.py`**

Create these at the start of `run` so they are bound to the active event loop:

```python
SEARCH_CONCURRENCY = 4
FETCH_CONCURRENCY = 8       # existing SourceRetriever bound
LLM_CONCURRENCY = 4
llm_semaphore = asyncio.Semaphore(LLM_CONCURRENCY)
request_deduper = RequestDeduper(max_entries=512)
```

The same `llm_semaphore` is shared by source extraction, dispute checks, relationship calls, Trail, and Turning Point. Search and fetch keep separate bounds so they cannot starve LLM work.

**New helper — `app/pipeline/request_dedupe.py`**

- `RequestDeduper.run(key, factory)` stores `asyncio.create_task(factory())` keyed by `key`, returns `await asyncio.shield(task)`, and reuses completed tasks.
- Factories catch their own expected failures and return a sentinel (`None`/`[]`), so a failure is not mistaken for a successful result.
- If the cache is full, evict the oldest completed task; if none is complete, execute without caching rather than blocking.
- Expose `hits`, `misses`, and `size` counters for logging only.
- RequestFingerprints are SHA-256 of the exact bounded prompt payload, including stage name and all fields sent to the model. Raw prompts and source text are never logged.

**Search — `app/pipeline/search_agent.py`**

- Keep the public synchronous `search(entities)` signature so existing callers/tests remain valid.
- Build a bounded query per entity: whitespace-collapsed name (200 chars) + context (200 chars), total 400 chars.
- Deduplicate identical queries before dispatch, preserving first-query order.
- Execute unique queries on a module-level shared `ThreadPoolExecutor(max_workers=SEARCH_CONCURRENCY)` (thread-safe across requests) and collect with `as_completed`; store results by query, then reassemble in query order so output remains deterministic. A shared pool prevents concurrent pipeline runs from multiplying the bound.
- Keep per-query exception isolation and the existing URL blocklist/URL dedupe.
- In the orchestrator, call it via `await asyncio.to_thread(self._search_agent.search, entities)` so the event loop is not blocked.
- Log query count, unique count, result count, and failure count without query text.

**Fetch — `app/pipeline/source_retriever.py`**

- Before creating tasks, deduplicate `SearchResult` by URL, preserving first occurrence. This prevents duplicate in-flight fetches even if called with a non-deduplicated list.
- Keep the existing semaphore of 8, redirect/timeout policy, 500-character truncation, empty/error skipping, and result order.

**Extraction — `app/pipeline/entity_extractor.py` and `orchestrator.py`**

- Bound the story extraction prompt to the first 12,000 characters. Keep validation against the full retained story text, so an extracted name must still appear verbatim in the story to receive Story Source support.
- Bound per-source extraction prompts to the retained excerpt (already ≤500 characters).
- Bound model-produced `context` to 500 characters before it becomes a Card body.
- In `_extract_from_sources`, run each unique excerpt through `RequestDeduper` with the shared `llm_semaphore`, then perform the existing per-source name-support validation. Two Sources with identical excerpts share one extraction call but keep their own Source ids.
- Keep the existing `_EXTRACT_CONCURRENCY` behaviour replaced by the shared LLM bound; a failure still yields an empty list for that Source.

**Relationship building — `app/pipeline/relationship_builder.py`**

- Add optional `semaphore` and `deduper` keyword arguments; direct callers get a local semaphore/deduper.
- Keep the existing adjacent-pair window (`j in [i+1, i+3)`) and co-occurrence check, so no new relationships are invented.
- Build the exact bounded user payload (entity names ≤200 chars each, excerpt ≤500 chars). Use a RequestFingerprint of that payload for the LLM call. Group duplicate payloads so only one `chat_json` call is made, then build each pair's link from the shared parsed result and its own Source.
- Execute unique calls concurrently under the shared LLM semaphore, preserving pair order in the output.
- Preserve the verbatim-quote check, category resolution, label truncation, `is_user_guess=False`, and the rule that a missing/invalid quote yields no link.
- Deduplicate final links by `(source_card_id, target_card_id, source_id, evidence_quote)` while preserving order.

**Dispute checks — `app/pipeline/orchestrator.py`**

- Run `_check_dispute` for retained multi-source Cards concurrently under the same LLM semaphore, rather than awaiting each Card serially.
- Bound the prompt title to 200 characters and each cited excerpt to 500 characters. Use a RequestFingerprint of the complete bounded prompt for deduplication.
- Preserve the existing rule that conflict is only recorded when at least two distinct cited Sources yield verbatim, distinct quotes; any failure or malformed result means no conflict.

**Trail and Turning Point — `trail_builder.py`, `turning_point.py`**

- Keep one LLM call per stage (they are dependent, not parallelizable with each other).
- Bound Trail titles to 200 characters and Turning Point title/body/excerpt fields to 200/500/500 characters respectively.
- Keep all existing validation: real Card ids only, neutral-language filtering, valid Source fallback, and 0–2 runner-ups.

**Prompt bounds summary**

| Payload | Bound |
|---|---|
| Story entity extraction | first 12,000 chars |
| Source entity extraction | 500 chars |
| Search query | 400 chars total |
| Relationship names / excerpt | 200 / 200 / 500 chars |
| Dispute title / each excerpt | 200 / 500 chars |
| Trail title | 200 chars |
| Turning Point title / body / excerpt | 200 / 500 / 500 chars |
| Entity context stored on Card | 500 chars |

### 5. Deterministic local paste filter

**New backend module — `app/pipeline/text_clean.py`**

```python
def filter_story_text(text: str) -> str: ...
def is_url_input(text: str) -> bool: ...  # same ^https?:// rule as orchestrator
```

`orchestrator._is_url` delegates to `is_url_input` so URL detection has one implementation; existing imports of `_is_url` in tests remain valid.

Rules:

- Pure function: no LLM, no network, no environment access.
- Split into lines for matching. A line is removable only if it matches a conservative rule:
  - exact advertisement markers: `Advertisement`, `Sponsored`, `Sponsored Content`, `Paid Content`, `Promoted`, allowing surrounding punctuation/space;
  - cookie/consent notices up to 240 chars containing a cookie/consent/GDPR term and an accept/agree/preferences/settings/policy/privacy term;
  - subscription prompts up to 120 chars containing subscribe/subscription/newsletter/sign up/sign in/log in/register/already a subscriber/create a free account;
  - sharing/navigation lines: `Share this`, `Share on …`, `Follow us …`, `Read more …`, `Related articles`, `More from …`, `Also read …`, `Copy link`, `Print`, `Back to top`, `Skip to content`, `Menu`, standalone social-network names or social-only lists, and pipe/bullet-separated common navigation labels;
  - sign-up consent lines containing both a sign-up/subscribe term and a terms/privacy term.
- Remove matching lines, then collapse runs of more than one blank line to one blank line.
- If no line was removed and no blank-line run changed, return the original string unchanged (byte-for-byte clean pass-through, including line endings and trailing whitespace).
- Otherwise return the cleaned lines joined with `\n`, trimmed of leading/trailing blank lines. The function is idempotent.
- Do not remove a line merely because it contains a keyword inside normal article prose; the patterns are line-anchored and length-limited.

**Backend enforcement — `app/routers/story.py` and `orchestrator.py`**

- In `submit_story`, keep the existing raw empty/under-50 validation first. Then, for non-URL input only, call `filter_story_text`; if `len(filtered.strip()) < 50`, raise the existing 422 `"Input is too short. Please provide at least 50 characters."`. Store/forward the original text; the orchestrator is authoritative.
- In `ResearchPipeline.run`, for non-URL input, set `story_text = filter_story_text(story_input)` before extraction and before Story Source/Card construction. If filtered trimmed length is below 50, emit a single `pipeline.error` with the same minimum-length message and return without starting extraction. URL input still goes to `ArticleFetcher` and is never filtered.
- The filtered text is what feeds `EntityExtractor`, `story_source.excerpt = story_text[:500]`, and `story_card.body = story_text[:300]`.

**Frontend mirror — `src/lib/textFilter.ts`**

- Implement the same line rules and clean pass-through semantics in TypeScript so the user gets immediate validation without a network request.
- `HomeScreen.handleSubmit` order:
  1. run existing `isValidStoryInput(input)` for raw empty/short messages (unchanged);
  2. if non-URL, compute `filtered = filterStoryText(input)`; if `filtered.trim().length < 50`, show the existing `"Please enter at least 50 characters"` message and return without calling `fetch`;
  3. otherwise submit the original `input` unchanged, so the server remains authoritative and clean input is not altered in transit.
- Mirror the same case table in frontend and backend tests to prevent rule drift.

### 6. Bundled loading video and found-card pop

**New component — `src/components/building/SearchVideoLayer.tsx`**

- Import `searchVideo from "../../assets/search_video.mp4"`; Vite bundles it as a static asset.
- Normal motion: render `<video data-testid="search-video" src={searchVideo} autoPlay loop muted playsInline preload="auto" aria-hidden="true">` with `object-fit: cover`, full-bleed, `pointer-events: none`.
- Reduced motion: do not render the autoplaying video; render a static inline-SVG/CSS loading visual (`data-testid="search-loading-static"`, `role="img"`, accessible label "Searching for sources"). The video element is not mounted at all, so it cannot autoplay.
- Video error: set a failed flag and render the same static visual. The pipeline and status layer are unaffected.
- Add an `*.mp4` module declaration (for example `src/types/assets.d.ts`) if TypeScript does not already infer Vite's asset URL type.

**Building Screen — `src/screens/BuildingScreen.tsx`**

- Replace `{!error && !lit && <FlashlightLayer />}` with `{!error && !lit && <SearchVideoLayer />}`.
- Keep the status layer, step labels, found-card count, pipeline messages, error/Back behaviour, lights-on transition, and board-hidden-until-complete behaviour unchanged.
- Add a found-card sound effect driven by `cards.size`:
  - keep a `maxFoundRef` watermark initialized to the count at mount;
  - when `cards.size > maxFoundRef.current`, update the watermark and, if the pipeline is active (`!error && !lit`), call `playPop()` once;
  - never lower the watermark on a decrease, so a replay or a `pipeline.complete` reconciliation cannot produce repeated sounds;
  - duplicate `card.added`/`card.ghost` ids do not change `cards.size` and therefore produce no sound.

**New audio helper — `src/lib/popSound.ts`**

- Lazily create a Web Audio `AudioContext` (or `webkitAudioContext`) and play a short sine "pop" (fast downward frequency sweep with a short gain envelope, about 100 ms).
- Wrap creation, `resume()`, node wiring, and start/stop in `try/catch`; if audio is unavailable, blocked, or fails, return silently. Never throw into React.
- Reuse one context; disconnect nodes on `onended`. No audio file, network request, or external library is needed.

### 7. Content-level Card deduplication

This is implemented by `card_selection.py` as described in §3, with these explicit rules:

- `normalize_card_text` is used for both title and body comparison; it is never used for Source merging or display. Two titles that normalize to the same value are duplicates, including when the normalized value is empty; the lower-ranked Card is omitted rather than treating an empty key as a wildcard.
- Body dedupe applies only when the trimmed raw body is at least 40 characters. Short repeated labels such as "person" are not collapsed.
- The lower-ranked duplicate is omitted. Its `source_id` and `additional_source_ids` are not appended to the retained Card.
- Distinct entities that share a Source, or that have different non-duplicate bodies, are both retained. Entity-level merging by `_merge_entities` still combines repeated occurrences of the same entity and preserves all of that entity's Sources (requirement 3.12).
- Because dedupe runs before selection, omitted duplicates also do not consume a slot in the 35-Card limit.

### 8. Paginated paper Investigation File

**Page model — `src/lib/reportPagination.ts` (new, pure)**

```typescript
export const CARDS_PER_PAGE = 4;
export const SOURCES_PER_PAGE = 6;
export const NOTES_PER_PAGE = 5;

type ReportPage =
  | { kind: "turning_point" }
  | { kind: "cards"; cards: Card[]; sectionPage: number; sectionPageCount: number }
  | { kind: "sources"; sources: Source[]; sectionPage: number; sectionPageCount: number }
  | { kind: "notes"; notes: Note[]; sectionPage: number; sectionPageCount: number };

export function buildReportPages(input: {
  turningPoint: TurningPoint | null;
  cards: Card[];
  sources: Source[];
  notes: Note[];
}): ReportPage[];
```

- Page order: Turning Point (only when present), Cards, Sources, My Notes.
- Cards/Sources/Notes are chunked by the constants above. Each of those sections always has at least one page so its existing empty state remains reachable.
- `sectionPage`/`sectionPageCount` drive continuation labels such as "Board Cards (35) — 2/9".
- The function is pure and deterministic; it does not read the store or the current page.

**Screen — `src/screens/FileScreen.tsx`**

- Replace the continuous dark content container with a dark backdrop and a centred paper surface using `COLORS.lightPaper`/`COLORS.agedPaper`, dark ink (`#1a1a1a`/`#3d352b`), a subtle border and shadow, and a page-like min-height.
- Keep the existing header, `ExportControls`, and Back button outside the page surface.
- Render only the active ReportPage. Add a control bar with native buttons `← Previous` and `Next →`, disabled at the bounds, plus a `role="status" aria-live="polite"` indicator `Page {n} of {m}`.
- Native buttons provide keyboard operation and visible focus; add an explicit `:focus-visible` outline. No global arrow-key handler is needed.
- Clamp the current index if the page count shrinks (for example after import): `safeIndex = Math.min(pageIndex, pages.length - 1)`.
- Section content:
  - Turning Point page: existing title, explanation, and Source link.
  - Cards pages: existing Card fields and `CardSources` with a `variant="paper"` prop so source links/quotes use dark ink and the darker red accent on paper.
  - Sources pages: existing URL, publication date, and excerpt blockquote.
  - Notes pages: existing user-written/not-evidence label, empty state, attachment title, and note text.
- Add `data-testid="file-page"`, `data-page-kind`, `data-page-number`, and stable `file-prev`, `file-next`, `file-page-indicator` test ids.
- `ExportControls` continues to read the full store. Pagination state is local to `FileScreen` and is never passed to `exportJSON`, `importSession`, or `/export/pdf`.

**CardSources — `src/components/CardSources.tsx`**

- Add `variant?: "dark" | "paper"` (default `"dark"`). Only the paper variant changes colours: links use `#862420`, quotes/labels use `#3d352b`/`#4a4034`; all source/dispute semantics and test ids remain identical.

**Exports**

- JSON: no change. `exportJSON` serializes all Cards, links, Sources, and notes.
- PDF: no change. `ExportControls` builds the request from the full store, not from the visible page. Add an explicit regression test that exports while page 1 is visible and verifies all Cards/Sources are in the payload.

### API, schema, and event impacts

- **REST**: `POST /story/submit`, `GET /story/stream/{session_id}`, `POST /export/pdf`, and `POST /story/dig-deeper` keep their routes and request/response shapes.
- **Validation**: non-URL submissions can now be rejected by the existing 422 minimum-length detail after filtering. No new error code or response field is added.
- **SSE**: event names and payload models are unchanged. The only behavioural difference is that `card.added` is emitted for the selected Card set, never for omitted Cards; the Story Card is still emitted first and `pipeline.complete` is still last.
- **Pydantic**: `Source`, `Card`, `StringLink`, `TurningPoint`, `RunnerUp`, and `PipelineResult` are unchanged. `notes` remains export-only.
- **TypeScript domain types**: unchanged. New state is UI-only (`soloHighlightCardId`, local search dropdown state, local pagination state).
- **Dependencies**: none added. Web Audio, `ThreadPoolExecutor`, `asyncio`, React, Zustand, Vite asset imports, fast-check, and Hypothesis are already available.

### Error handling, security, and research integrity

- **Filter failures**: the filter is pure and total. Backend direct pipeline calls with filtered text under 50 characters emit one `pipeline.error` and return; the HTTP route rejects before a session/pipeline is created.
- **Audio/video failures**: caught and downgraded to silence/static visual. They never alter pipeline state, SSE handling, or error state.
- **Search/LLM failures**: per-request exceptions are caught and logged as before; a shared deduper task always resolves to a sentinel on expected failure, so one failed request does not cancel sibling work.
- **Deduper cancellation**: `asyncio.shield` prevents one consumer's cancellation from cancelling a shared request. Cache eviction never evicts an in-flight task.
- **Untrusted text**: filtering and prompt bounding do not execute or interpret content. Retrieved text remains data. Relationship quotes must still be verbatim substrings of the cited excerpt; unsupported citations are discarded and logged without content.
- **No fabricated evidence**: selection never creates a Card, Source, link, date, quote, or explanation. Omitted Cards' Sources are not reattributed to retained Cards. A Source may remain in the investigation even if its only Card was omitted; it is still a real retrieved Source.
- **Claim separation**: dedupe does not merge `competing_accounts` or change `claim_classification`. Distinct entities keep their own classifications and Sources.
- **Chronology**: selection does not alter dates. Existing `apply_source_dates` and Trail behaviour are untouched; publication dates are not presented as event dates.
- **Logging**: new logs contain counts, stage names, request/session ids, and error categories only. They never contain story text, source excerpts, prompts, query strings, URLs with credentials, or entity names.
- **Resource bounds**: search (4), fetch (8), and LLM (4) concurrency are fixed constants; the 35-Card cap and prompt bounds cap downstream token use. No unbounded `gather` is introduced.

## Testing Strategy

### Validation Approach

Use the bug-condition methodology in two phases. First, write focused exploratory tests that fail on the current implementation and demonstrate each defect. Then implement the fix and run fix-checking properties plus preservation properties. Backend uses pytest + Hypothesis; frontend uses Vitest + fast-check; real-browser verification uses Playwright MCP only after all implementation tasks are complete.

### Exploratory Bug Condition Checking

**Goal**: Surface counterexamples on unfixed code and confirm the root-cause analysis before changing implementation.

**Test Plan**:

1. **Search**: render `BoardScreen`, type a matching query, and assert a selectable option exists. On unfixed code there is none. Also assert `Board` receives no query state.
2. **Gestures**: simulate `click`, `click`, `doubleClick` on a Card with real timers/fake timers and assert the drawer is absent. On unfixed code the first click opens it. Simulate S+click and assert a single-Card highlight exists and no drawer opens.
3. **Card volume**: run the orchestrator with 60 supported entities and assert the result has at most 35 Cards, exactly 35 when enough exist, and no dangling references. On unfixed code it emits 61.
4. **Dedupe**: feed candidates with punctuation/case-variant titles and identical 60-character bodies; assert one Card per duplicate group and no Source merging.
5. **Scheduling**: instrument fake search/LLM clients with active counters and duplicate inputs; assert max concurrency and one call per unique fingerprint. On unfixed code search is serial and duplicate prompts repeat.
6. **Paste**: call the filter with banner-heavy text and assert clean pass-through, idempotence, and no network/LLM imports; call `submit_story` with filtered-short text and assert 422 without a pipeline task.
7. **Media**: render `BuildingScreen` and assert `search-video` replaces `flashlight-layer`; fire duplicate `card.added` events and assert one pop; stub a throwing `AudioContext` and a video error and assert no pipeline/visual failure.
8. **File**: render `FileScreen` and assert a paper page with Previous/Next/indicator exists and that all sections are reachable across pages.

**Expected Counterexamples**:

- No search option is rendered; `_query` never reaches `Board`.
- Drawer opens on the first click of a double-click; S+click has no effect.
- 61 Cards are emitted; links/Trail can reference any of them.
- Duplicate titles/bodies both appear.
- Search calls are sequential; identical prompts produce repeated LLM calls.
- Boilerplate appears in extraction input and Story Source excerpt.
- Flashlight is present, video/pop are absent.
- All sections are in one dark scroll.

### Fix Checking

**Goal**: For every input where `isBugCondition` holds, verify the fixed implementation satisfies Properties 1–8.

**Pseudocode:**
```
FOR ALL input WHERE isBugCondition(input) DO
  result := F'(input)
  ASSERT expectedBehavior(result)
END FOR
```

### Preservation Checking

**Goal**: For every input where `isBugCondition` does not hold, verify F and F' are observationally equivalent.

**Pseudocode:**
```
FOR ALL input WHERE NOT isBugCondition(input) DO
  ASSERT F(input) = F'(input)
END FOR
```

**Testing Approach**: Property-based testing is the primary preservation mechanism because it generates large input spaces for card graphs, candidate lists, text, and event sequences. Example-based tests cover the concrete gesture and rendering flows.

**Preservation Test Cases**:

1. Empty query/type filter leaves the Board undimmed; existing `selectFilteredCardIds` property still passes.
2. Single click opens the drawer with the same Source data; edge click and empty-canvas double-click are unchanged; drag commit/Escape cancel and touch tap are unchanged.
3. Undo/redo, user-guess Strings, notes, ghost pin/dismiss, and timeline ordering pass their existing suites.
4. Pipeline results for small candidate sets (≤34) keep the same Cards, Sources, links, Trail, Turning Point, runner-ups, and SSE types as before; source excerpts remain ≤500 chars and quotes remain verbatim.
5. URL submission still calls `ArticleFetcher`; clean non-URL text is passed through identically; raw empty/under-50 submissions are rejected before the pipeline.
6. Building Screen step labels, counts, messages, error/Back, lights-on transition, and hidden-until-complete behaviour are unchanged.
7. JSON/PDF exports contain all state from any page; import round-trip is unchanged.

### Unit Tests

Backend (`backend/tests/`):

- `test_text_clean.py`: clean identity (including whitespace/line endings), each removable line family, excessive blank lines, idempotence, no network/LLM imports, filtered-short boundary at 49/50, URL bypass.
- `test_story_submit_filter.py`: 422 with the existing detail when filtered text is under 50; clean text accepted; URL not filtered; no pipeline task created on rejection.
- `test_card_selection.py`: eligibility, ranking, StoryEntity priority, source-count ranking, discovery tie-break, exact 35/no-padding, type seeding, title/body dedupe, no Source merging, determinism.
- `test_orchestrator_selection.py`: >35 candidates emit exactly 35 `card.added` events and a matching `pipeline.complete`; omitted ids are absent from links, Trail, Turning Point, and runner-ups; story card first; all references resolve.
- `test_search_agent.py` additions: bounded active calls, duplicate-query single call, deterministic order, per-query failure isolation. Make the existing API-error test order-independent by failing on the query content (for example the Alice query) rather than on call order, since unique queries now run concurrently.
- `test_source_retriever.py` additions: duplicate URL fetched once, order preserved, concurrency ≤8.
- `test_relationship_builder.py` additions: bounded active calls, duplicate prompt single call, output order, verbatim-quote validation still enforced.
- `test_llm_resilience.py` additions: prompt payload bounds for every stage; a failed shared request does not produce fabricated output.

Frontend (`frontend/tests/` or `frontend/src/__tests__/` per existing convention):

- `textFilter.test.ts`: same case table as backend, clean identity, idempotence, filtered-short validation in `HomeScreen` with no `fetch`.
- `searchFilter.dropdown.test.tsx`: option set, type filtering, no-results state, ArrowUp/ArrowDown/Enter/Escape, pointer selection, ARIA combobox/listbox/option wiring.
- `board.searchFocus.test.tsx`: selection sets Spotlight and calls `setCenter` with the Card centre; repeated selection re-centres; reduced motion uses zero duration.
- `board.clickModes.test.tsx`: single click opens drawer after the delay; double-click toggles Spotlight with no drawer; S+click toggles SoloHighlight with no drawer and no dimming; drag cancels a pending drawer; empty-canvas double-click still creates a note; keyboard click opens the drawer.
- `sessionStore.soloHighlight.test.ts`: mode toggling, mutual exclusion with Spotlight, reset/import clearing, no history/export entries.
- `buildingScreen.media.test.tsx`: video instead of flashlight; reduced-motion static visual and no video element; one pop per strict count increase; duplicate/replayed events silent; audio failure and video error are non-fatal.
- `fileScreen.pagination.test.tsx`: page order, section coverage, Previous/Next bounds, indicator, clamping after import, paper surface, keyboard focus, and export-from-page-1 completeness.
- Update `buildingScreen.test.tsx`: replace flashlight assertions with video/static assertions while retaining step-label, error, lights-on, and hidden-board assertions; replace the decorative-clue export check with a check that the video URL/media data never enters the store, JSON, or PDF request.
- Update `investigationFile.property.test.ts` and `fileScreen.notes.test.tsx` to navigate pages with a shared helper, preserving the original all-sources/all-cards/all-notes assertions rather than weakening them.

### Property-Based Tests

Backend (Hypothesis):

- `select_cards` output size is `min(35, 1 + eligible_after_dedupe)` and is deterministic under input permutation only where the ranking keys are distinct; equal inputs produce equal outputs.
- Story Card is always first; StoryEntities precede non-story candidates; non-story candidates are ordered by `(-distinct_source_count, discovery_index)`.
- If `len(eligible_after_dedupe) >= 34`, exactly 34 non-story Cards are selected; if fewer, all are selected.
- If the number of available non-story types is ≤34, every type appears in the selected set.
- For any emitted pair, normalized titles differ and, for bodies ≥40 chars, normalized bodies differ.
- Omitted candidates' Source ids are not added to retained Cards; two distinct entities sharing a Source are both retained.
- For any pipeline result, `links`, `trail`, `turning_point`, and `runner_ups` reference only retained Card ids, and all Card source references resolve.
- Filter idempotence and clean identity: `filter(filter(t)) == filter(t)`; if no rule matches, `filter(t) == t`.
- Request dedupe: for any multiset of fingerprints, underlying execution count equals the number of distinct fingerprints; concurrency never exceeds the configured bound.

Frontend (fast-check):

- `selectSearchResults` equals the set of Cards matching query/type, in store order; empty query returns no options.
- SoloHighlight toggles exactly one Card's outline and never changes any other Card's opacity; Spotlight and SoloHighlight are mutually exclusive.
- Report pages partition the input: concatenating card/source/note pages yields exactly the original arrays in order; page count and indicator are consistent; no item appears twice.
- Found-card sound model: for any sequence of distinct-count updates, pop count equals the number of strict increases of the running maximum, independent of duplicate events.

### Integration Tests

- SSE integration: submit a story with mocked search/LLM, consume the stream, and assert event types are unchanged, the Story Card is first, no more than 35 Cards are emitted, and `pipeline.complete` references only emitted Cards.
- PDF export: existing endpoint tests continue to pass unchanged; add a pagination-independent payload test from the frontend.
- Search/LLM mock integration: assert bounded concurrency and dedupe across the whole orchestrator, not just individual stages.

### Playwright Browser Verification

Run only after all implementation tasks are complete, using Playwright MCP against the running app (the user starts the dev servers; the agent does not leave long-running processes):

1. **Search**: type a query, verify dropdown options and type filtering, select with mouse and with ArrowDown+Enter, verify the Board centres and Spotlight applies; verify empty/no-match states.
2. **Gestures**: single-click opens the drawer; double-click toggles Spotlight with no drawer; S+click outlines one Card with no drawer and no dimming; drag still moves Cards/Strings; empty-canvas double-click creates a note; touch emulation single-tap opens the drawer.
3. **Pipeline**: with a controlled/mocked backend or a test story, verify the Building Screen shows `search_video.mp4` (or static visual under reduced motion), found-card count and step labels remain honest, and at most 35 Cards appear. Spy on the audio context where possible to verify one pop per count increase and silence on replay.
4. **Investigation File**: open the file, verify the paper surface, Previous/Next and page indicator, all sections across pages, keyboard operation and visible focus; export JSON and PDF from a non-final page and verify the downloads contain all Cards, Sources, and notes.
5. **Regression**: check browser console errors and failed network requests; verify undo/redo, timeline, notes, ghost Cards, and user-drawn Strings still work.

### Checks not to claim without execution

The implementation phase must report exactly which of the above were run. In particular, audio audibility, real video playback, real provider rate limits, and Playwright flows must not be reported as passing unless they were actually executed and observed.