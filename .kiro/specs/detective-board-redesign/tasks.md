# Implementation Plan: Detective Board Redesign

## Overview

Implementation is in TypeScript (frontend: React, Zustand, React Flow) and Python (backend: FastAPI, Pydantic), matching the existing code. Work proceeds backend first (category model, notes in exports, card image resolution), then frontend types and pure libraries, then store changes (redo, notes, markers, persistence, import/export, card images), then Board UI (paper styles, card pictures, textured threads, overhead light, notes, markers), then the home and building screens, then deliberate snapshot updates, and finally a full verification checkpoint. Frontend tests live in `rabbit-hole/frontend/tests/`, backend tests in `rabbit-hole/backend/tests/`, following the existing `*.test.ts` / `*.property.test.ts` / `test_*.py` naming.

Tasks 1 to 9 are the earlier, completed implementation and stay checked. The requirements and design were later updated, so tasks 10 to 17 are new and unchecked. They add the Ambient_Dark_Layer and flicker bounds (Req 1), the ring layout replacing the grid `autoLayout` (Req 2), full removal of the map, location markers and the "Place on map" action (Req 7), the flashlight and dark-until-loaded Building_Screen replacing the detective walk (Req 13), multi-source card derivation in the backend pipeline (Req 14), and Wikipedia image resolution plus the log-level fix (Req 15). Task 17 is the new final checkpoint, including the Playwright check. Where an earlier task built a feature that is now removed or replaced, it stays checked and carries a "Superseded by" note pointing at the new task.

## Tasks

- [x] 1. Backend: relationship category, notes in exports, card image model
  - [x] 1.1 Add category, note and card image models to `rabbit-hole/backend/app/models/schema.py`
    - Add `RelationshipCategory` enum (organisational, financial, communication, location, family, other)
    - Add `StringLink.category: RelationshipCategory | None = None`
    - Add `Note` model and `PipelineResult.notes` with an empty-list default
    - Add `CardImage` model (image_id, kind, entity_name, credit, licence, source_page_url, origin_url, retrieved_at) and `Card.image: CardImage | None = None`
    - _Requirements: 3.6, 6.1, 6.2, 9.5, 9.7_

  - [x] 1.2 Assign and validate category in `rabbit-hole/backend/app/pipeline/relationship_builder.py`
    - Extend the system prompt JSON contract with a `category` key
    - Set category only after the existing verbatim-quote and source check passes; leave `source_id`, `label`, `evidence_quote` untouched
    - Missing category becomes `other`; invalid value becomes `other` with a structured `logger.warning` carrying request ID, session ID, stage and `error_category=invalid_category`, never the raw value
    - _Requirements: 6.4, 6.5, 6.6, 10.5, 10.6, 11.10_

  - [x] 1.3 Write backend tests in `rabbit-hole/backend/tests/test_relationship_builder.py`
    - Unit tests: valid value passthrough for each of the six values, missing value, invalid value, legacy StringLink without `category` loads as null
    - Assert the log record has the required fields and does not contain the invalid string
    - **Property 7: Backend rewrites invalid categories to "other" without altering other StringLink fields**
    - **Property 8: Category is only assigned alongside an existing source**
    - **Validates: Requirements 6.6, 10.5, 10.6, 11.1, 11.10**

  - [x] 1.4 Render "My notes" in `rabbit-hole/backend/app/services/pdf_export.py`
    - Append a "My notes" section labelled user-written after "All Sources"
    - Escape note text so it renders as plain text; show linked card title for attached notes
    - Keep existing export route and 30s timeout behaviour unchanged
    - _Requirements: 9.7, 9.11_

  - [x] 1.5 Write backend tests in `rabbit-hole/backend/tests/test_export.py`
    - Request with `notes` renders a "My notes" section after sources and labelled user-written
    - Note text containing HTML/script markup is escaped
    - Request without `notes` still succeeds
    - _Requirements: 9.7, 9.11_

- [x] 2. Backend: card image resolution and serving
  - [x] 2.1 Create `rabbit-hole/backend/app/services/image_guard.py`
    - `validate_image_url` and `safe_fetch_image`: HTTPS only; resolve the host and reject private, loopback, link-local, multicast and reserved addresses; follow at most 3 redirects manually and re-validate each hop; accept only `image/jpeg`, `image/png`, `image/webp`; stream and abort past 5 MB; short timeout
    - Return a typed error with an `error_category` (`unsafe_url`, `too_large`, `not_image`, `fetch_failed`); never log credentials or query strings
    - _Requirements: 3.7, 3.8_

  - [x] 2.2 Create `rabbit-hole/backend/app/pipeline/image_resolver.py`
    - Resolve one `CardImage` per person, place and organization card from an already retrieved source page (matching `og:image`) or the public reference source (summary API, then Commons `imageinfo` for credit and licence)
    - Assign only on exactly one normalised title match and never for disambiguation pages; person photos only when the reference source has an entry, otherwise no image; organizations get a logo; raster formats only
    - Record the full Image_Credit and `retrieved_at`; on any failure assign no image and log `request_id`, `session_id`, `stage="ImageResolver"` and `error_category`
    - Superseded in part by 15.1 and 15.2: the exact input-name versus returned-title equality check in `_fetch_summary` and the per-entity `no_unique_match` log level are corrected there
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.8_

  - [x] 2.3 Create `rabbit-hole/backend/app/services/image_store.py` and `rabbit-hole/backend/app/routers/images.py`
    - In-memory `ImageStore` keyed by random `image_id`; `GET /images/{image_id}` returns validated bytes with the stored content type, `X-Content-Type-Options: nosniff` and `Cache-Control`; unknown ids return 404
    - Register the router in `app/main.py` and add `/images` to the Vite dev proxy in `frontend/vite.config.ts`
    - _Requirements: 3.9_

  - [x] 2.4 Add the `ImageResolver` step to `rabbit-hole/backend/app/pipeline/orchestrator.py`
    - Emit `pipeline.step` named `ImageResolver` after cards exist, resolve with bounded concurrency, store validated bytes, and emit one `card.image` event (`{card_id, image}`) per resolved card
    - Isolate failures like the other stages, and include images in the final `pipeline.complete` result
    - Add a label for `ImageResolver` to `STEP_LABELS` in `frontend/src/screens/BuildingScreen.tsx`
    - _Requirements: 3.1, 3.8, 3.9_

  - [x] 2.5 Write backend tests in `rabbit-hole/backend/tests/test_image_guard.py`, `test_image_resolver.py` and `test_images_router.py`
    - Mock all HTTP and DNS; no real network access
    - **Property 25: Card_Image is assigned only on a unique confirmed match**
    - **Property 26: Unsafe image URLs are rejected**
    - **Property 27: Every assigned Card_Image carries an Image_Credit and a Backend-origin URL**
    - Cover an unambiguous match, an ambiguous match, no match, a person without a reference entry, credit recording, non-HTTPS, private address, unsafe redirect, oversize and non-image rejection, and orchestrator isolation of a failing step
    - **Validates: Requirements 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 11.14**

- [x] 3. Frontend foundations: types, colour map, assets, layout, paper style, flicker plan
  - [x] 3.1 Extend `rabbit-hole/frontend/src/types/index.ts`
    - Add `RelationshipCategory`, `StringLink.category?`, `Note`, `LocationMarker`, `CardImage`, `Card.image?`, `PaperStyle`
    - Extend `BoardSnapshot` with `notes` and `locationMarkers`
    - _Requirements: 3.6, 6.3, 7.7, 8.10_

  - [x] 3.2 Add colour, asset and motion helpers
    - Create `src/lib/colourLegend.ts` with `CATEGORY_COLOURS`, `NEUTRAL_COLOUR`, `threadColour()`; seven distinct values
    - Create `src/lib/mapAssets.ts` with `MAP_BACKDROP_SRC` and the `PLACEHOLDER_IMAGES` registry (silhouette, logo placeholder, generic), plus bundled static assets under `frontend/assets/` (cork, wood frame, map, placeholders, `thread-twist.webp`, fonts)
    - Superseded in part by 12.1 to 12.3: `mapAssets.ts` and the map asset are deleted; the `PLACEHOLDER_IMAGES` registry moves to `src/lib/placeholderAssets.ts`
    - Create `src/hooks/useReducedMotion.ts` reading `prefers-reduced-motion`
    - _Requirements: 1.1, 1.12, 3.12, 6.12, 6.19, 7.2_

  - [x] 3.3 Write `rabbit-hole/frontend/tests/colourLegend.property.test.ts`
    - **Property 5: Thread colour matches category, with neutral fallback**
    - **Validates: Requirements 6.9, 6.10, 6.12, 11.2**
    - Example tests for each of the six categories and the missing-category fallback

  - [x] 3.4 Add `autoLayout` and clamp tilt in `rabbit-hole/frontend/src/lib/boardDerivation.ts`
    - Deterministic packing with a minimum 24px gap; existing stored positions are never changed
    - Clamp `tiltForId` / `CARD_TILT_RANGE` to [-3, 3]
    - Superseded in part by 11.1: the grid-shelf packer in `autoLayout` is replaced by the ring layout; the tilt clamp stays
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_

  - [x] 3.5 Write `rabbit-hole/frontend/tests/boardDerivation.property.test.ts`
    - **Property 1: Auto-layout produces non-overlapping, gapped positions**
    - **Property 2: Auto-layout is deterministic**
    - **Property 3: Stored positions are never overwritten by auto-layout**
    - **Property 4: Card rotation stays within bounds**
    - **Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5**
    - Superseded in part by 11.2: the grid-packer layout properties are replaced by ring-layout properties; the rotation property stays

  - [x] 3.6 Create `rabbit-hole/frontend/src/lib/paperStyle.ts` and `rabbit-hole/frontend/src/lib/flickerPlan.ts`
    - `paperStyleForType`: clipping for story, event, quote; written_note for question; printed_text for person, organization, document
    - `FLICKER_LIMITS` and pure `planNextFlicker(rng, lastEventAtMs, lastDarkAtMs, nowMs)`: slight flicker at most 300 ms and 20 percent drop; dark flicker at most 400 ms, at least 15 s after the previous dark flicker, overlay at most 0.45; at least 1 s between events
    - Add a small contrast helper used by tests
    - _Requirements: 1.3, 1.7, 1.8, 1.9_

  - [x] 3.7 Write `rabbit-hole/frontend/tests/paperStyle.property.test.ts` and `flickerPlan.property.test.ts`
    - **Property 23: Paper style is a pure function of card type**
    - **Property 24: Flicker plans stay within the stated limits**
    - Include the contrast check at the maximum dark overlay
    - **Validates: Requirements 1.3, 1.7, 1.8, 1.9, 11.11, 11.12**

- [x] 4. Session store: redo, notes, markers, persistence, import/export, card images
  - [x] 4.1 Add redo to `rabbit-hole/frontend/src/store/sessionStore.ts`
    - Add `future` stack and `redo()`; every mutating action that pushes history clears `future`
    - Include `notes` and `locationMarkers` in snapshots
    - Add `redo` / `canRedo` to `src/hooks/useUndoHistory.ts`
    - _Requirements: 8.8_

  - [x] 4.2 Write `rabbit-hole/frontend/tests/sessionStore.redo.property.test.ts`
    - **Property 14: Undo and redo are mutual inverses over the full board state**
    - **Property 15: A new action after undo clears the redo stack**
    - **Validates: Requirements 8.8, 11.4**

  - [x] 4.3 Add notes slice to `sessionStore.ts`
    - `addFreeNote`, `addAttachedNote`, `updateNoteText`, `moveNote`, `deleteNote`, each one undo entry
    - Reject empty or whitespace-only text; truncate to 2000 characters
    - `detachNotesForRemovedCard` runs inside the same `set()` and the same single history entry as the card removal (`dismissGhostCard`), setting each note's position to card position plus offset
    - _Requirements: 8.5, 8.6, 8.7, 8.10, 8.11, 8.13, 8.14, 8.15_

  - [x] 4.4 Write `rabbit-hole/frontend/tests/sessionStore.notes.property.test.ts`
    - **Property 16: Sticky note creation is rejected for empty or whitespace-only text**
    - **Property 17: Sticky note text is length-bounded**
    - **Property 18: Removing a card converts its attached notes to free notes at their last position, in one undo entry**
    - Example tests: create, edit, delete are each one undo entry; one undo after removing a card restores the card and its attached notes; undo/redo restores the note set
    - **Validates: Requirements 8.5, 8.6, 8.7, 8.8, 8.13, 8.14, 8.15**

  - [x] 4.5 Add location marker slice to `sessionStore.ts`
    - `placeLocationMarker`, `moveLocationMarker`, `removeLocationMarker`, each one undo entry
    - Placement never creates a StringLink; removal leaves the card unchanged
    - Superseded by 12.2: the location marker slice is removed from the store
    - _Requirements: 7.7, 7.9, 7.10, 7.13_

  - [x] 4.6 Write `rabbit-hole/frontend/tests/sessionStore.locationMarkers.property.test.ts`
    - **Property 19: Location marker placement never creates a StringLink**
    - Example tests: one undo entry per place/move/remove, card unchanged on removal, undo/redo restores markers
    - **Validates: Requirements 7.7, 7.10, 7.13, 11.4**
    - Superseded by 12.4: this test file is deleted together with the feature it tests, and 12.5 adds absence tests

  - [x] 4.7 Create `rabbit-hole/frontend/src/lib/notesPersistence.ts` and wire into `sessionStore.ts`
    - `saveNotesAndMarkers` / `loadNotesAndMarkers` using localStorage with try/catch on quota and unavailable storage; validate loaded data defensively
    - Save after every notes or markers mutation; load on session initialisation
    - Superseded in part by 12.2: persistence becomes notes only (`saveNotes` / `loadNotes`), and a legacy `markers` field is read and discarded
    - _Requirements: 7.11, 8.9_

  - [x] 4.8 Write `rabbit-hole/frontend/tests/notesPersistence.test.ts`
    - Save then load restores notes and markers; corrupt or missing storage returns null without throwing; storage write failure does not break actions
    - Session restoration after simulated refresh
    - _Requirements: 7.11, 8.9, 11.4_

  - [x] 4.9 Extend `rabbit-hole/frontend/src/lib/exportJson.ts` and add `importSession` to `sessionStore.ts`
    - Export `category`, each card's Image_Credit fields, top-level `notes` (labelled user-written) and `location_markers`; keep notes out of cards, links, sources
    - `importJSON` validates defensively, parses before applying, demotes notes with unknown `card_id` to free notes and returns conversion messages, accepts a missing `notes` key, and restores Image_Credit unchanged
    - `importSession` replaces state and resets `history` and `future`
    - Superseded in part by 12.3: `location_markers` is removed from export and ignored on import
    - _Requirements: 3.15, 6.17, 6.18, 9.5, 9.6, 9.8, 9.9, 9.10_

  - [x] 4.10 Write round-trip tests in `rabbit-hole/frontend/tests/exportJson.roundtrip.property.test.ts`
    - **Property 9: JSON export/import round-trips category, notes, location markers and Image_Credit**
    - **Property 10: Importing a note with a dangling card reference demotes it to a Free_Note**
    - **Property 11: Importing JSON without a notes collection yields zero notes**
    - Example tests: malformed JSON leaves the store untouched; old export files still import
    - Keep existing `exportJson.test.ts` and `exportJson.property.test.ts` assertions unchanged
    - **Validates: Requirements 3.15, 6.17, 6.18, 9.5, 9.6, 9.8, 9.9, 9.10, 11.6**

  - [x] 4.11 Apply `card.image` events in `applySSEEvent` in `sessionStore.ts`
    - Handle `{type: "card.image", data: {card_id, image}}` by updating that card's `image`; ignore events for unknown cards; keep it idempotent for duplicate events
    - Add `card.image` to the SSE event types in `src/types`
    - _Requirements: 3.1, 3.13_

  - [x] 4.12 Write `rabbit-hole/frontend/tests/sessionStore.cardImage.test.ts`
    - Event sets the image, unknown card is ignored, duplicate event leaves state unchanged, image survives drag and undo
    - _Requirements: 3.1, 3.13_

- [x] 5. Checkpoint - Store and backend layers
  - Run `pytest` in `rabbit-hole/backend` and `npm test` in `rabbit-hole/frontend`; ensure all tests pass, ask the user if questions arise.

- [x] 6. Board UI: theme, pictures, threads, light, notes, markers
  - [x] 6.1 Apply cork, paper styles and push pins to cards
    - Add `BOARD_THEME`, `paperStyleCss` and clipping, written-note and printed-text styles to `src/components/board/cards/cardStyles.ts`, keeping existing `COLORS` keys; bundle the handwriting and typewriter fonts under `assets/fonts/`
    - Create `PushPin.tsx` (shaded head, cast shadow) and compose it into every card component; pinned ghost cards render the pin, unpinned ghost cards do not
    - Written-note cards must differ from a Sticky_Note in shape, colour and font family, and keep the type label and source indicator; keep turning-point wording and source indicators
    - Keep text contrast at least 4.5:1 at steady light; gate decorative transitions with `useReducedMotion`
    - _Requirements: 1.2, 1.3, 1.4, 1.10, 1.11, 1.12, 4.1, 4.3, 4.4, 4.5, 10.2, 10.3_

  - [x] 6.2 Create `CardPicture.tsx` and `PlaceholderImage.tsx` and compose them into every card
    - `CardPicture` shows the Backend-served Card_Image (`/images/{id}`) with alt text naming the entity and "illustrative", plus a credit caption; otherwise a `PlaceholderImage` (silhouette for person, logo placeholder for organization, generic otherwise) with placeholder alt text
    - `onError` removes only the image and falls back to the placeholder; no request for any image other than `/images/{id}` and bundled assets
    - Show the Image_Credit and source page link in the file drawer
    - _Requirements: 3.1, 3.5, 3.9, 3.10, 3.11, 3.12, 3.13, 3.14, 10.8_

  - [x] 6.3 Write `rabbit-hole/frontend/tests/cardPicture.test.tsx`
    - **Property 21: Card pictures request only Backend-served or bundled images**
    - **Property 22: Card text remains visible when its picture fails to load**
    - Cover at least three card types; assert image and placeholder alt text and credit caption; spy on `fetch`, `XMLHttpRequest` and `Image`
    - **Validates: Requirements 3.9, 3.10, 3.11, 3.12, 3.14, 11.7**

  - [x] 6.4 Category-coloured, textured threads, legend and category prompt
    - `ThreadTexture.tsx`: SVG pattern from `thread-twist.webp` imported with `?inline`, and `useThreadTextureStatus()` (`loading | ready | failed`)
    - `StringEdge.tsx` uses `threadColour()` for the base stroke, adds the multiply-blended texture stroke, and sets an accessible label with the category name; on `failed` it renders a solid line
    - `UserStringEdge.tsx` keeps the dashed style, "(guess)" label and a looser texture regardless of category or texture status, with a user-created label and no sourced-category presentation
    - Create `ColourLegend.tsx` with the six categories, Neutral, Guess style, and the required disclaimer; avoid the words cause, guilt, culprit, wrongdoing outside the disclaimer
    - Create `CategoryPrompt` replacing `window.prompt` in `onConnect`; skipping stores `category: null`
    - _Requirements: 6.7, 6.8, 6.9, 6.10, 6.13, 6.14, 6.15, 6.16, 6.19, 6.20, 6.21, 6.22, 6.23, 10.1, 10.4, 10.7_

  - [x] 6.5 Extend `rabbit-hole/frontend/tests/edgeRender.test.tsx` and add `threadTexture.test.tsx` and `colourLegend.property.test.ts` cases
    - **Property 6: Guess threads are always visually distinct from sourced threads**
    - **Property 28: Thread texture fallback preserves the guess distinction**
    - Colour per category, neutral fallback, accessible label text, legend entries and disclaimer, legend wording restriction, solid fallback, no network request for the texture
    - **Validates: Requirements 6.9, 6.10, 6.13, 6.14, 6.15, 6.16, 6.21, 6.22, 6.23, 10.7, 11.2, 11.13**

  - [x] 6.6 Create `OverheadLight.tsx` and `src/hooks/useOverheadLight.ts`
    - Warm glow layer at the top plus a black dimming layer, both `aria-hidden` and `pointer-events: none`, above the board and below the toolbar and drawers
    - `useOverheadLight` runs a timeout chain from `planNextFlicker`, pauses while `document.hidden`, and stays at steady full intensity under reduced motion
    - _Requirements: 1.6, 1.7, 1.8, 1.9, 1.12_

  - [x] 6.7 Write `rabbit-hole/frontend/tests/overheadLight.test.tsx`
    - With fake timers, verify durations, dark-flicker spacing, event rate and card visibility stay within limits, and that reduced motion produces no flicker
    - _Requirements: 1.7, 1.8, 1.9, 1.12, 11.12_

  - [x] 6.8 Create sticky note, location marker and map backdrop components
    - `StickyNote.tsx` (`stickyNoteNode`): plain-text textarea with `maxLength` 2000 and remaining counter, "user-written" label, visually distinct from cards, Delete button, keyboard operable, no `dangerouslySetInnerHTML`
    - `LocationMarkerPin.tsx` (`locationMarkerNode`): `PushPin`, card title, "user-placed" label
    - `MapBackdrop.tsx`: bundled image, `aria-hidden`, visible caption that marker positions do not represent real geography
    - Superseded in part by 12.1: `LocationMarkerPin.tsx` and `MapBackdrop.tsx` are deleted; `StickyNote.tsx` stays
    - _Requirements: 7.1, 7.4, 7.5, 7.8, 7.12, 8.15, 8.16, 8.17, 8.18, 8.19, 10.1_

  - [x] 6.9 Wire everything into `rabbit-hole/frontend/src/components/board/Board.tsx`
    - Wood frame and cork surface with a transparent React Flow canvas; add an optional `backdrop` prop rendered between the cork and the canvas; mount `OverheadLight`; register `stickyNoteNode` and `locationMarkerNode`; render map backdrop and `ColourLegend`
    - Use `autoLayout` for cards with no stored position; render attached notes at card position plus offset
    - `onPaneDoubleClick` creates a free note; card double-click keeps spotlight behaviour and creates no note
    - Escape cancels a drag of a card, note or location marker via `dragEpoch` remount without calling the store; commit only on drag stop
    - "Add note" control on each card; marker placement action on a card
    - Superseded in part by 10.2, 11.1, 12.1 and 13.3: the ambient dark layer is added, the ring layout feeds `autoLayout`, the map backdrop, marker node type and "Place on map" action are removed, and the `backdrop` prop is removed
    - _Requirements: 1.1, 1.6, 2.1, 2.3, 4.2, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 7.6, 7.9, 7.14, 8.2, 8.3, 8.4, 8.11, 8.12_

  - [x] 6.10 Write board interaction tests in `rabbit-hole/frontend/tests/board.dragNotes.test.tsx` and `sessionStore.drag.property.test.ts`
    - **Property 12: No Session_Store update occurs during a drag; exactly one occurs on drop**
    - **Property 13: Drag cancellation restores the last committed position with no history entry (cards and location markers)**
    - **Property 20: Location marker and note dragging follow the commit-on-drop pattern**
    - Note creation via toolbar button, empty-space double-click and card attachment; card double-click creates no note; keyboard create, edit, move, delete
    - **Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.6, 7.9, 7.14, 8.1, 8.2, 8.3, 8.4, 8.11, 8.19, 11.3, 11.5**
    - Superseded in part by 12.4: the location marker drag cases are removed; card and note cases stay

  - [x] 6.11 Update toolbar, File screen and export controls
    - `BoardScreen.tsx`: add "Add note" and "Redo" buttons next to Undo
    - `FileScreen.tsx`: "My notes" section labelled user-written, attached card titles, empty state; leave all other File screen layout unchanged
    - `ExportControls.tsx`: "Import JSON" button using `FileReader` (no network), inline error and a dismissible inline notice at import time listing each converted note; include `notes` in the PDF request body
    - _Requirements: 1.13, 8.1, 9.1, 9.2, 9.3, 9.4, 9.9, 9.10_

  - [x] 6.12 Write `rabbit-hole/frontend/tests/fileScreen.notes.test.tsx` and `board.network.test.tsx`
    - File screen: notes listed, user-written label, attached card title, empty state; import notice lists each converted note
    - Board render with map backdrop, markers and textured threads makes no `fetch` or XHR request; backdrop is `aria-hidden` with caption; reduced-motion preference disables decorative animation
    - **Validates: Requirements 1.12, 7.2, 7.3, 7.4, 7.5, 9.1, 9.2, 9.3, 9.4, 9.9, 11.7**
    - Superseded in part by 12.4: the map backdrop and marker assertions are removed; the no-network and notes assertions stay

- [x] 7. Home and building screens
  - [x] 7.1 Replace the home desk scene with the background image in `rabbit-hole/frontend/src/screens/HomeScreen.tsx`
    - Use `rabbit-hole/frontend/assets/input-background.png` as a bundled CSS page background (cover, solid dark fallback colour) and put the textarea, label, errors and submit button in a readable `Input_Panel` with at least 4.5:1 text contrast
    - Delete `DeskScene.tsx` (and its props) and `useEntryAnimation.ts`, and remove the door and camera animation, blue computer screen, blinking pointer, "Skip intro" control and `sessionStorage` seated-view flag; remove their imports and styles
    - Keep the textarea mounted, enabled, focused on mount and with an accessible name; keep validation, errors, submit button and keyboard shortcut unchanged; leave `DetectiveAnimation` and `OverheadLight` untouched
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7, 12.8, 12.9_

  - [x] 7.2 Update `rabbit-hole/frontend/tests/homeScreen.test.tsx`
    - **Property 29: Typed input is kept on the Home_Screen with no intro state**
    - Replace the desk-scene, pointer, skip, focus-at-end, same-session and reduced-motion tests with: background image style and fallback colour, Input_Panel present, input enabled and named from first render, no skip control, pointer, desk scene or `sessionStorage` access, background decorative, no `fetch` or XHR request for the background, Input_Panel text and error colours reach at least 4.5:1 against the panel colour (using the contrast helper from 3.6), existing validation and submit still work; do not weaken the validation and submit tests
    - **Validates: Requirements 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7, 12.8, 11.15**


  - [x] 7.3 Create `DetectiveAnimation.tsx` and update `rabbit-hole/frontend/src/screens/BuildingScreen.tsx`
    - Superseded by 13.1 to 13.3: the walking detective is replaced by the flashlight and dark screen, and `DetectiveAnimation.tsx` is deleted
    - Detective SVG sprite walking with a flashlight cone; Decorative_Clues from a fixed seeded array (footprints, short dates, fingerprints, question marks) revealed as the beam passes; runs until the pipeline completes or errors; reduced motion shows the same fixed layout without movement
    - Mount through the `Board` `backdrop` prop so it sits behind the streamed cards in a non-interactive `aria-hidden` layer; mount `OverheadLight`; keep progress label, card count, error message, back button and existing labels unchanged
    - Clues never enter the store, cards or any export
    - _Requirements: 1.6, 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.8, 13.9, 13.10, 10.10_

  - [x] 7.4 Write `rabbit-hole/frontend/tests/detectiveAnimation.test.tsx`
    - Superseded by 13.5: replaced by `flashlightLayer.test.tsx`
    - **Property 30: Decorative clues are deterministic and never reach the store or exports**
    - Visible while running, removed on complete and on error, `aria-hidden`, `pointer-events: none`, progress text and error message still visible, reduced-motion fixed positions identical across renders
    - **Validates: Requirements 13.1, 13.3, 13.4, 13.5, 13.6, 13.7, 13.9, 11.16**

- [x] 8. Deliberate snapshot updates
  - [x] 8.1 Update `rabbit-hole/frontend/tests/__snapshots__/cards.snapshot.test.tsx.snap` and any other affected snapshots
    - Run `npx vitest --run` first and confirm that only theme-related diffs appear (paper styles, pins, pictures and placeholders, tilt range)
    - Review every diff in the `.snap` file; confirm card titles, bodies, type labels, source indicators and ghost and turning-point wording are unchanged
    - Update only the affected files with `npx vitest --run tests/cards.snapshot.test.tsx -u`, then re-run without `-u`
    - Do not delete or loosen any snapshot assertion, and do not add snapshot-ignoring options or use a blanket `-u` across the suite
    - _Requirements: 4.5, 10.2, 11.8, 11.9_

- [x] 9. Checkpoint - Previous-scope verification (superseded by task 17)
  - Full test suites and the Playwright check were run for the earlier scope. The updated requirements add tasks 10 to 16, so the final verification is now task 17.

- [x] 10. Ambient dark layer and flicker visibility (Requirement 1)
  - [x] 10.1 Tighten flicker bounds in `rabbit-hole/frontend/src/lib/flickerPlan.ts`
    - Add `FLICKER_LIMITS.darkMinDrop = 0.35`; sample a `"dark"` event's `level` from `[0.35, darkOverlayMax]` instead of `[darkOverlayMax * MIN_LEVEL_FRACTION, darkOverlayMax]`
    - Raise the slight-flicker `MIN_LEVEL_FRACTION` to `0.4` so a slight drop falls in `[0.08, 0.20]`
    - Keep durations (300 ms slight, 400 ms dark), the 15 s dark spacing and the 1 s event spacing unchanged
    - _Requirements: 1.7, 1.8, 1.9_

  - [x] 10.2 Create `rabbit-hole/frontend/src/components/AmbientDarkLayer.tsx` and mount it in `Board.tsx`
    - One `aria-hidden`, `pointer-events: none` div above the cork and frame and below the card layer, with a constant fill that is never driven by `useOverheadLight`
    - Derive the opacity constant with the existing `relativeLuminance` helper so the Light_Pool at steady intensity is at least 1.5 times the luminance of the cork outside it; export the constant for tests
    - Keep the same steady darkness under reduced motion; the layer has no animation
    - Layer the OverheadLight glow above it and card paper and text above both, so card contrast is unchanged
    - _Requirements: 1.14, 1.15, 1.16, 1.9, 1.10_

  - [x]* 10.3 Update `rabbit-hole/frontend/tests/flickerPlan.property.test.ts` and `overheadLight.test.tsx`
    - **Property 27: Flicker plans stay within the stated limits, now with a dark-flicker minimum drop**
    - Assert slight drops in 8 to 20 percent, dark drops at least 35 percent and at most `darkOverlayMax`, text contrast at least 3:1 at both ends, and no flicker under reduced motion
    - Do not loosen existing assertions
    - **Validates: Requirements 1.7, 1.8, 1.9, 1.12, 11.12, 11.19**

  - [x]* 10.4 Write `rabbit-hole/frontend/tests/ambientDarkLayer.test.tsx`
    - **Property 28: The Ambient_Dark_Layer keeps the Light_Pool at least 1.5 times brighter than the surrounding cork, without lowering Card contrast**
    - Cover the luminance ratio, contrast of at least 4.5:1 at steady intensity and at least 3:1 at the strongest dim, layer order, and identical output with and without reduced motion
    - **Validates: Requirements 1.14, 1.15, 1.16, 1.9, 1.10, 11.19**

- [x] 11. Ring layout replaces the grid `autoLayout` (Requirement 2)
  - [x] 11.1 Replace `autoLayout` in `rabbit-hole/frontend/src/lib/boardDerivation.ts` and update `nextPosition` in `sessionStore.ts`
    - Add `RingLayoutOptions` (`minGap` 24, `maxOverlapRatio` 0.15, `maxOverlapCount` 2) and `layoutJitter(cardId)` (FNV-1a style hash; radius within 12 percent and angle within 25 percent of slot spacing)
    - Centre_Card is the first story card in input order; person and organization cards go on the Inner_Ring; every other type goes on the Outer_Ring
    - Inner_Ring keeps a 24 px gap to the centre and to each other and starts a further concentric ring when no slot fits; Outer_Ring never overlaps the centre or Inner_Ring, and bounded outer overlap keeps each Readable_Region free, the overlap area at most 15 percent of the smaller card, and at most 2 overlap partners
    - With no Centre_Card, ring around the layout centre; stored positions are placed first and never changed; earlier cards are never moved by later ones; no `Math.random()`
    - `autoLayout` takes no links argument and never creates a StringLink
    - Update the store's `nextPosition` to call `autoLayout` incrementally for cards without a stored position; keep `tiltForId` clamped to [-3, 3]
    - Remove the grid-shelf packer code
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 2.13, 2.14, 2.15_

  - [x]* 11.2 Write `rabbit-hole/frontend/tests/boardDerivation.ring.property.test.ts` and update `boardDerivation.property.test.ts`
    - **Property 1: Ring layout keeps Inner_Ring and Centre_Card non-overlapping with a minimum gap**
    - **Property 2: Outer_Ring cards never overlap the Centre_Card or Inner_Ring**
    - **Property 3: Outer_Ring overlap stays within the stated bounds**
    - **Property 4: Layout_Jitter is a deterministic function of card id alone**
    - **Property 5: Ring layout is deterministic and never moves already-placed cards**
    - **Property 6: Ring layout falls back to a centred arrangement with no Centre_Card**
    - **Property 7: Ring placement never creates a relationship**
    - **Property 8: Card rotation stays within bounds**
    - Remove only the grid-packer-specific cases that the ring layout replaces; keep the rotation case
    - Example tests: Centre_Card position, person and organization on the inner ring, other types on the outer ring, a further concentric ring when the inner ring is full, a later card does not move earlier cards, incremental store placement
    - **Validates: Requirements 2.1 to 2.15, 11.18**

- [x] 12. Remove the map, location markers and user pin placement (Requirement 7)
  - [x] 12.1 Delete the frontend map and marker components and the board hooks into them
    - First move the `PLACEHOLDER_IMAGES` registry from `src/lib/mapAssets.ts` into a new `src/lib/placeholderAssets.ts` and update its imports (`PlaceholderImage.tsx`, `CardPicture.tsx` and any other user)
    - Delete `src/components/board/MapBackdrop.tsx`, `src/components/board/LocationMarkerPin.tsx` and `src/lib/mapAssets.ts`
    - In `Board.tsx` remove the `MapBackdrop` and `LocationMarkerPin` imports, the `locationMarkerNode` registration, the marker nodes and their drag-cancel handling, the map caption, and the "Place on map" action and any card-menu entry for it
    - Confirm by search that `FileScreen.tsx` and other screens contain no marker display; remove any found
    - _Requirements: 7.1, 7.2, 7.3, 7.8, 7.9, 7.10, 7.11_

  - [x] 12.2 Remove marker state from types, the store and persistence
    - `src/types/index.ts`: delete the `LocationMarker` interface and `BoardSnapshot.locationMarkers`
    - `sessionStore.ts`: delete the `locationMarkers` state, `placeLocationMarker`, `moveLocationMarker`, `removeLocationMarker`, and every `locationMarkers` use in snapshot cloning, `undo`, `redo`, `importSession`, `reset` and card removal
    - `notesPersistence.ts`: rename to `saveNotes` / `loadNotes`, persist notes only, keep `STORAGE_KEY` unchanged, and make `loadNotes` read and drop a legacy `markers` field without throwing or logging a failure; update the store's callers
    - Ghost card pinning, notes and threads are left unchanged
    - _Requirements: 7.4, 7.5, 7.11_

  - [x] 12.3 Remove markers from export, import, PDF, assets and asset generation
    - `exportJson.ts`: remove `location_markers` from `ExportPayload` and the export code; `importJSON` reads and discards a `location_markers` key if present, imports everything else unchanged, and raises no error
    - Confirm `rabbit-hole/backend/app/services/pdf_export.py` and the export request model contain no map or marker handling; remove any found
    - Remove the map-backdrop step from `rabbit-hole/frontend/scripts/generate_assets.py` and delete `rabbit-hole/frontend/assets/map-backdrop.webp`
    - _Requirements: 7.3, 7.6, 7.7, 7.8_

  - [x]* 12.4 Update and remove tests for the removed feature
    - Delete `tests/sessionStore.locationMarkers.property.test.ts`; the feature it tests no longer exists
    - Update `notesPersistence.test.ts` (notes only, plus a legacy `markers` field case), `exportJson.roundtrip.property.test.ts` and the other export tests (no `location_markers`), `board.dragNotes.test.tsx` and `sessionStore.drag.property.test.ts` (remove the marker cases of Properties 13 and 20, keep cards and notes), `board.network.test.tsx` and `fileScreen.notes.test.tsx` (remove map and marker assertions)
    - Do not delete or weaken any assertion that is not about the removed feature
    - _Requirements: 7.3, 7.4, 7.5, 7.7, 11.20_

  - [x]* 12.5 Write absence and legacy-data tests
    - Frontend `tests/sessionStore.mapRemoval.test.ts`: **Property 12: No location marker state, action, or export field exists** and **Property 13: Legacy location-marker data is discarded without error on load or import**
    - Example tests: no "Place on map" control, map backdrop or caption on the Board, no marker section on the File screen, no network request for map data, and unchanged Ghost_Card_Pinning behaviour with its undo history
    - Backend `tests/test_export.py`: the PDF export contains no map image, marker or marker section, and a request carrying legacy marker data still succeeds
    - **Validates: Requirements 7.1 to 7.11, 11.20**

- [x] 13. Flashlight and dark-until-loaded Building_Screen (Requirement 13)
  - [x] 13.1 Create `rabbit-hole/frontend/src/lib/flashlightPlan.ts`
    - Pure `planNextBeamMove(rng, lastMoveAtMs)` returning `{x, y, atMs}` with `atMs` 1000 to 3000 ms after the last move and x and y in [4, 96] percent of the viewport
    - Export `FlashlightPosition` and the interval constants
    - _Requirements: 13.2, 13.11_

  - [x] 13.2 Create `rabbit-hole/frontend/src/components/building/FlashlightLayer.tsx`
    - Full-viewport `aria-hidden`, `pointer-events: none` dark overlay with a radial hole centred on the current beam position; the beam moves on a `setTimeout` chain driven by `planNextBeamMove`, and the chain pauses while `document.hidden` and is cleared on unmount
    - Move the seeded `mulberry32` generator and the old-comic-book clue glyphs (footprints, short fixed-pool dates, fingerprints, question marks) out of `DetectiveAnimation.tsx` into this module as a frozen module-level array; a clue is shown only while the beam is within its reveal radius
    - Clues and beam positions never read the story, pipeline output, store or exports, and clue dates are visibly unlike any stored ISO date
    - Under reduced motion, show one fixed beam position with the same fixed set of clues inside it at the same positions every render
    - _Requirements: 13.2, 13.3, 13.9, 13.10, 13.11, 13.12, 13.13, 10.10_

  - [x] 13.3 Rework `rabbit-hole/frontend/src/screens/BuildingScreen.tsx` and remove the detective
    - While the pipeline runs, render only the Dark_Screen (near-black, no cork, frame, card, thread, note or OverheadLight), the Status_Layer (existing progress label with its `aria-live` announcement, card count, error message, back button, contrast at least 4.5:1, above the dark layer) and `FlashlightLayer`
    - Do not render `Board` during the run; render it after the Lights_On_Transition with `AmbientDarkLayer` and `OverheadLight` mounted
    - On the store's switch to `screen === "board"`, hold for at most 600 ms: unmount `FlashlightLayer` immediately, show a brightening animation with at most 3 flashes in any one second (pulses at least 350 ms apart), then show the board; under reduced motion skip the animation and swap at once
    - On `pipeline.error`, clear the beam timers, keep the Dark_Screen, and keep the error message and back button readable and operable
    - Check `App.tsx` for how the screen swap happens and keep existing progress labels and error messages unchanged
    - Remove the `backdrop` prop from `Board.tsx` and delete `src/components/building/DetectiveAnimation.tsx`
    - _Requirements: 13.1, 13.4, 13.5, 13.6, 13.7, 13.8, 13.14, 13.15, 1.6_

  - [x]* 13.4 Write `rabbit-hole/frontend/tests/flashlightPlan.property.test.ts`
    - **Property 34: The Dark_Screen shows no board content, and the Flashlight_Beam moves only within the stated interval** (scheduler half)
    - Interval bounds of 1000 to 3000 ms, positions within the margin, determinism for a given rng
    - **Validates: Requirements 13.2, 11.16**

  - [x]* 13.5 Write `rabbit-hole/frontend/tests/flashlightLayer.test.tsx` and update `buildingScreen.test.tsx`
    - Delete `tests/detectiveAnimation.test.tsx`, which tests the removed component
    - **Property 34: The Dark_Screen shows no board content, and the Flashlight_Beam moves only within the stated interval**
    - **Property 35: Decorative clues are revealed only inside the beam, are deterministic, and never reach the store or exports**
    - **Property 36: Reduced motion freezes the Building_Screen and makes the Lights_On_Transition instant**
    - With fake timers: no card, thread, note, cork, frame or overhead light while running; the beam moves and stops on complete and on error; the board and OverheadLight appear only after the transition; at most 3 flashes in one second and finished within 600 ms; Status_Layer readable and operable; `aria-hidden` on the beam and clues; clues absent from the store, JSON export and PDF request
    - Reduced motion: stationary beam, identical clues and positions across renders, instant transition
    - **Validates: Requirements 13.1 to 13.15, 10.10, 11.16, 11.17**

- [x] 14. Multi-source card derivation in the backend pipeline (Requirement 14)
  - [x] 14.1 Add the schema fields in `rabbit-hole/backend/app/models/schema.py`
    - `Card.additional_source_ids: list[str] = Field(default_factory=list)`
    - Allow the SSE type `pipeline.message` carrying `{message, failed_or_empty_count}`
    - _Requirements: 14.4, 14.7, 14.11_

  - [x] 14.2 Extract entities from each Discovered_Source in `rabbit-hole/backend/app/pipeline/orchestrator.py`
    - After retrieval, call `EntityExtractor.extract` on each non-empty source excerpt concurrently with bounded concurrency; a failure for one source is logged with `_log_stage_failure` and skipped
    - Merge entities by `normalise_title` (import it from `image_resolver.py`); an entity named in several sources becomes one Card with `source_id` set to the first source (the story source when it names the entity) and the remaining ids in `additional_source_ids`
    - Build Cards for entities found only in a Discovered_Source with that source as `source_id`; never build a Card whose only support is a search snippet
    - Discard any proposed Card or relationship whose cited source is not in the session's Source collection or whose excerpt is not a verbatim substring of that source's retained text; log it with `error_category="unsupported_citation"`, `request_id`, `session_id` and stage, without source text
    - Keep claim classifications separate and keep publication date, event date and retrieval time distinct
    - When no source with non-empty text is retrieved, build story-only cards and emit `pipeline.message` with "No further sources were retrieved." and the failed or empty count
    - Log one `pipeline_sourcing_summary` line per run with the discovered, retrieved and failed counts and the cards per source, with no source text, user submission or credentials
    - Create `.kiro/specs/detective-board-redesign/card-source-diagnosis.md` recording each cause and fix (story-only extraction; the 500-character excerpt limit kept as an accepted limitation; the image title-equality cause from 15.1)
    - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5, 14.6, 14.7, 14.9, 14.10, 14.11, 14.12, 14.13, 14.14, 14.15, 10.11, 11.24_

  - [x] 14.3 Add the disputed-claim check in `orchestrator.py`
    - When two sources name the same normalised entity, pass both excerpts to a minimal disagreement prompt through the existing `llm_json.chat_json` helper
    - On a conflict, set the Card's claim classification to `disputed`, keep both source references, and state the competing accounts separately instead of merging the excerpts; otherwise leave classification unchanged
    - An LLM failure here is logged and treated as no conflict; no new service dependency
    - _Requirements: 14.8, 14.9, 10.11_

  - [x] 14.4 Surface the new fields in the frontend
    - `src/types/index.ts`: add `Card.additional_source_ids?: string[]` and the `pipeline.message` SSE variant
    - `sessionStore.ts`: handle `pipeline.message` by storing the text and count; `exportJson.ts` and import round-trip `additional_source_ids` and ignore unknown ids safely
    - `BuildingScreen.tsx` status area and `FileScreen.tsx` show the message and list every source of a card (`source_id` plus `additional_source_ids`) with disputed cards showing both accounts
    - _Requirements: 14.4, 14.7, 14.8, 14.11_

  - [x]* 14.5 Extend `rabbit-hole/backend/tests/test_orchestrator.py` and `test_source_integrity.py`
    - Mock search, retrieval and LLM calls in the existing style; no real network access
    - **Property 37: Entity extraction runs on Discovered_Source text, not only the Submitted_Story**
    - **Property 38: Every Card cites at least one Source that exists in the session, with a verbatim excerpt**
    - **Property 39: An entity named by multiple sources produces one card referencing all of them**
    - **Property 40: Unsupported citations are discarded, never fabricated**
    - **Property 41: A run with no Discovered_Source still produces the Submitted_Story's cards and a user-facing message**
    - Example tests: a card whose only source is discovered, a disputed card keeping both accounts, separate classifications, one failing source skipped, no snippet-only card, and the sourcing summary log without source text
    - Add assertions for `additional_source_ids` without weakening existing ones
    - **Validates: Requirements 14.1 to 14.15, 11.22, 11.24**

  - [x]* 14.6 Write frontend tests for the new fields
    - Update `exportJson.roundtrip.property.test.ts` for the `additional_source_ids` round trip
    - Add tests that `pipeline.message` is shown in the status area, that `FileScreen` lists every source for a multi-source card, and that a disputed card shows both accounts
    - _Requirements: 14.4, 14.7, 14.8, 14.11_

- [x] 15. Wikipedia image resolution and log level fix (Requirement 15)
  - [x] 15.1 Fix the acceptance predicate in `rabbit-hole/backend/app/pipeline/image_resolver.py`
    - In `_fetch_summary`, remove the requirement that the returned canonical title equals the input name; accept a `type: "standard"` page reached directly or through a redirect, and reject a `disambiguation` page, any non-standard type, an empty title, and a "may refer to" extract with `_NoImage("no_unique_match")`
    - Add `_description_matches_entity_type(description, entity_type)` using keyword patterns for person, organization and place; reject an actively inconsistent description, and treat an unclassifiable one as consistent
    - Keep the og:image path, Commons credit lookup, `image_guard` checks and the cache keyed by `(normalise_title(title), entity_type)`; never fabricate an image, URL or credit
    - Confirm with the user before adding an opensearch candidate step, since design section 19 resolves a single summary request per entity while Requirement 15.1 mentions search or opensearch
    - Record the cause and fix in `card-source-diagnosis.md`
    - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5, 15.6, 15.7, 15.11, 15.12, 3.3, 3.4, 3.5_

  - [x] 15.2 Fix log levels and add the aggregated summary
    - In `_resolve_entity`, log `no_unique_match` at `info` (or `debug`), never at `warning` or `error`; keep network errors, timeouts, rejected URLs and oversized responses at `warning` with their `error_category`
    - Track resolved, `no_unique_match` and failed counts per run and log one `image_resolution_summary request_id=... session_id=... stage=ImageResolver resolved=%d no_unique_match=%d failed=%d` line at `info` from the orchestrator, with no entity names or query parameters
    - `no_unique_match` is counted separately from `failed`
    - _Requirements: 15.8, 15.9, 15.10, 11.23_

  - [x]* 15.3 Extend `rabbit-hole/backend/tests/test_image_resolver.py`
    - Mock all HTTP; no real network access
    - **Property 29: Card_Image is assigned only on a unique confirmed match, now accepting redirect-resolved canonical titles**
    - **Property 42: Entity-name aliasing never blocks a Confirmed_Match, but type-mismatched descriptions do**
    - **Property 43: no_unique_match is never logged as a failure**
    - Cover Normalised_Title matching, an alias resolving to a different canonical title, a disambiguation page, a non-standard page, an entity-type mismatch, a person without a reference entry, one aggregated summary line per run at info level, and a network failure logged at warning
    - Update only existing tests that encoded the removed title-equality behaviour, and say so in the test comments; keep every other assertion
    - **Validates: Requirements 15.1 to 15.12, 3.3, 3.4, 3.5, 11.23**

- [x] 16. Review snapshots after the layout, theme and removal changes
  - Run `npx vitest --run` in `rabbit-hole/frontend` and review every snapshot diff; confirm titles, bodies, type labels, source indicators and ghost and turning-point wording are unchanged
  - Update only the affected files with `npx vitest --run tests/cards.snapshot.test.tsx -u` where a diff comes from the intended changes, then re-run without `-u`; do not delete or loosen snapshot assertions or run a blanket `-u`
  - _Requirements: 4.5, 10.2, 11.8, 11.9_

- [x] 17. Final checkpoint - Full test suites and Playwright check of the running app
  - Run `pytest` in `rabbit-hole/backend`, and `npm test` plus `npx tsc --noEmit` and the lint command in `rabbit-hole/frontend`; report passed, failed and unrun tests honestly
  - Start the backend and frontend dev servers as background processes, then use the Playwright MCP tools against the running frontend to check:
    - the home page shows the background image behind a readable input panel, plays no entry animation, shows no skip control or blinking pointer, and accepts typing and submit immediately
    - during a run the building screen is fully dark with a moving flashlight beam revealing clues and no visible cards, the progress text stays readable, and the lights come on and the board appears only after completion
    - the board shows the story card in the centre, people and organisations on a ring around it, and other cards further out, with readable text
    - the cork board, frame and ambient dark layer render, the overhead light flickers without hiding content, and no console errors appear
    - there is no map backdrop, map caption, location marker or "Place on map" control anywhere on the board, its menus, or the File screen, and no map network request
    - a story with discoverable sources produces at least one card not traceable to the pasted story text, checked on the File screen source list, and ordinary public figures and organisations get real images with credits instead of constant placeholders
    - card images load only from `/images/...`, threads are textured and coloured by category with the legend and disclaimer, and a guess thread is dashed with a "(guess)" label
    - a card can be dragged and a sticky note added by toolbar button, empty-space double-click and card attachment, undo and redo work, a page refresh restores notes, and the File screen shows "My notes"
    - the backend log shows one image resolution summary at info level and no per-entity `no_unique_match` warnings
  - Stop the background servers afterwards; ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP. Task 16 is required because the theme and layout work can change existing snapshots.
- Each task references specific requirements for traceability. Requirement numbers in tasks 1 to 9 refer to the earlier requirements numbering; tasks 10 to 17 use the current `requirements.md`.
- Property tests use at least 100 iterations (fast-check on the frontend, hypothesis on the backend) and are tagged `Feature: detective-board-redesign, Property {n}: {title}`. Property numbers in tasks 10 to 15 follow the current `design.md`; numbers in tasks 1 to 9 follow the earlier design.
- Tasks 11.1, 12.2 and 14.4 all edit `sessionStore.ts`, tasks 10.2, 12.1 and 13.3 all edit `Board.tsx`, and tasks 14.2, 14.3 and 15.2 all edit `orchestrator.py`, so each group runs in separate waves.
- Task 12.1 must move the placeholder registry out of `mapAssets.ts` before deleting it, or card pictures will break.
- Tasks 12.4, 13.5 and 15.3 delete or update tests only because the feature or behaviour they covered was removed or was incorrect; no other assertion is weakened.
- Task 15.1 needs a user decision on adding an opensearch step before it is implemented.
- The Playwright check in task 17 is run by the agent through the Playwright MCP tools, not by a committed e2e test.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1", "3.1", "3.6"] },
    { "id": 1, "tasks": ["1.2", "1.4", "2.2", "2.3", "3.2", "3.4", "3.7", "4.1"] },
    { "id": 2, "tasks": ["1.3", "1.5", "2.4", "3.3", "3.5", "4.2", "4.3"] },
    { "id": 3, "tasks": ["2.5", "4.4", "4.5"] },
    { "id": 4, "tasks": ["4.6", "4.7"] },
    { "id": 5, "tasks": ["4.8", "4.9"] },
    { "id": 6, "tasks": ["4.10", "4.11"] },
    { "id": 7, "tasks": ["4.12"] },
    { "id": 8, "tasks": ["5"] },
    { "id": 9, "tasks": ["6.1", "6.4", "6.6", "7.1"] },
    { "id": 10, "tasks": ["6.2", "6.5", "6.7", "6.8", "7.2"] },
    { "id": 11, "tasks": ["6.3", "6.9"] },
    { "id": 12, "tasks": ["6.10", "6.11", "7.3"] },
    { "id": 13, "tasks": ["6.12", "7.4", "8.1"] },
    { "id": 14, "tasks": ["10.1", "11.1", "12.1", "13.1", "14.1", "15.1"] },
    { "id": 15, "tasks": ["10.2", "12.2", "13.2", "14.2"] },
    { "id": 16, "tasks": ["12.3", "13.3", "14.3"] },
    { "id": 17, "tasks": ["10.3", "10.4", "11.2", "13.4", "14.4", "15.2"] },
    { "id": 18, "tasks": ["12.4", "12.5", "13.5", "14.5", "15.3"] },
    { "id": 19, "tasks": ["14.6"] },
    { "id": 20, "tasks": ["16"] },
    { "id": 21, "tasks": ["17"] }
  ]
}
```
