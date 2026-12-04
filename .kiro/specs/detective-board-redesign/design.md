# Design Document

## Overview

This design turns the Rabbit Hole board into a cork board in a dark wooden frame under a visibly flickering overhead light, with paper-style cards fixed by decorative push pins, real card images (backend-resolved, with placeholders as fallback), relationship-category thread colours with a thread texture, and user-written sticky notes. Cards are laid out with the story card at the centre, people and organisations on a ring around it, and every other card type on an outer ring. The former decorative street-map backdrop and user-placed location markers are removed completely. The home screen shows the story input over a bundled background image with no entry animation. While the research pipeline runs, the building screen is fully dark except for a readable status area and a moving flashlight beam that reveals decorative clues; the board and overhead light appear only once the pipeline has delivered all data. Two backend defects are also fixed: cards are derived only from the user's own story today, and the image resolver reports no_unique_match for almost every entity; this design diagnoses and corrects both so the pipeline behaves as Requirements 14 and 15 require.

All of this happens while preserving every existing architectural boundary: React Flow renders the Board, Zustand's `useSessionStore` owns all session state and undo history, and the FastAPI backend's Pydantic models and pipeline stages produce Cards, StringLinks, and Sources.

Confirmed gaps against the current code (read before writing this design):

- **No redo.** `sessionStore.ts` has an `undo()` action and a `history: BoardSnapshot[]` stack but no `redo()` action or redo stack. `useUndoHistory.ts` exposes only `undo`/`canUndo`.
- **No import.** `exportJson.ts` only serialises and downloads; there is no `importJSON` action anywhere in `sessionStore.ts`, no file-read path, and no router for import.
- **No persistence.** No `localStorage`/`sessionStorage` call existed anywhere in `frontend/src` before `notesPersistence.ts` was added for Sticky_Notes; that module's `markers` field now needs to be dropped per Requirement 7.
- **StringLink is missing `category` and has an untyped `evidence_quote`.** Both backend and frontend need the new optional `category` field (this already exists in the current schema and types — kept as-is).
- **Location markers exist in code today and must be deleted, not just hidden.** `frontend/src/components/board/MapBackdrop.tsx`, `frontend/src/components/board/LocationMarkerPin.tsx`, `frontend/src/lib/mapAssets.ts`, the `LocationMarker` type in `frontend/src/types/index.ts`, `rabbit-hole/frontend/scripts/generate_assets.py`'s map-backdrop generation step, the `locationMarkers` slice and its three actions in `sessionStore.ts`, the `location_markers` field in `exportJson.ts`, and the map/marker rendering in `Board.tsx` all currently exist and are the concrete removal targets for Requirement 7.
- **No ring layout.** `boardDerivation.ts`'s `autoLayout` is a deterministic left-to-right, top-to-bottom grid-shelf packer. Requirement 2 replaces this with a centre/inner-ring/outer-ring arrangement; the grid packer's non-overlap and determinism guarantees are kept but re-implemented around rings.
- **The building screen shows the live board, not a dark screen.** `BuildingScreen.tsx` renders `<Board backdrop={<DetectiveAnimation />} />` so Cards stream onto a visible cork board while the pipeline runs, and `DetectiveAnimation.tsx` is a walking-detective sprite, not a random-position flashlight. Requirement 13 replaces this with a fully dark screen and a flashlight beam that jumps to random positions, only showing the Board after `pipeline.complete`.
- **Paper styles, overhead light and thread texture already exist** (`paperStyle.ts`, `flickerPlan.ts`, `useOverheadLight.ts`, `OverheadLight.tsx`, `ThreadTexture.tsx`) and are kept; this design only changes the Ambient_Dark_Layer addition described in section 1 and the `darkOverlayMax` constant needed to meet the 1.9/1.14 bounds below.
- **Cards are derived only from the Submitted_Story.** `orchestrator.py` calls `EntityExtractor.extract(story_text)` exactly once, on the user's own story text. Retrieved `sources` (from `SourceRetriever.retrieve`) are read only to decide which existing entity-card gets which `source_id` — their text is never itself extracted for entities or claims. No card can ever be derived solely from a Discovered_Source. This is the cause of the Requirement 14 defect; section 18 below is the diagnosis and fix.
- **Image resolution rejects nearly every match.** `image_resolver.py._fetch_summary` requires the Wikipedia REST summary's returned `title` to normalise-equal the *input* entity name exactly. The summary endpoint resolves ordinary redirects server-side (e.g. querying `"Obama"` returns the canonical page titled `"Barack Obama"`), so any entity name that is an alias, a shortened form, or differs in minor punctuation from the canonical title is rejected as `no_unique_match` even though the page is an unambiguous match. This is the cause of the Requirement 15 defect; section 19 below is the diagnosis and fix.

## Architecture

No new processes or frontend dependencies are introduced. The one outbound dependency beyond what already exists is the public Wikipedia/Wikimedia reference image source already used by `ImageResolver`. The design extends the existing three layers:

```
Backend (FastAPI / Pydantic)
  app/models/schema.py            — RelationshipCategory enum, StringLink.category, CardImage, Note (existing, unchanged)
  app/pipeline/relationship_builder.py — assigns category when a source supports it (existing, unchanged)
  app/pipeline/image_resolver.py  — FIX: accept a redirect-resolved canonical title as a Confirmed_Match (section 19)
  app/pipeline/entity_extractor.py — reused, called once per Discovered_Source in addition to the Submitted_Story (section 18)
  app/pipeline/orchestrator.py    — FIX: extract entities/claims from each Discovered_Source's Source_Text,
                                     merge with story-derived entities, attach Discovered_Source-only cards,
                                     handle "no further sources" messaging, per-source/stage logging (section 18)
  app/services/image_guard.py     — URL validation + size/type-limited safe fetch (existing, unchanged)
  app/services/image_store.py     — in-memory store of validated image bytes (existing, unchanged)
  app/routers/images.py           — GET /images/{image_id} (existing, unchanged)
  app/services/pdf_export.py      — "My notes" section (existing, unchanged)

Frontend (React / Zustand / React Flow)
  src/types/index.ts              — REMOVE LocationMarker; keep StringLink.category, Note, RelationshipCategory
  src/store/sessionStore.ts       — REMOVE locationMarkers slice and its 3 actions and BoardSnapshot field;
                                     redo stack, importJSON, notes slice kept
  src/lib/exportJson.ts           — REMOVE location_markers field from ExportPayload and import/export logic
  src/lib/notesPersistence.ts     — REMOVE markers param/field; persist notes only
  src/lib/boardDerivation.ts      — REPLACE autoLayout's grid packer with the ring layout of Requirement 2
  src/lib/colourLegend.ts         — category → colour mapping (existing, unchanged)
  src/components/board/Board.tsx  — REMOVE MapBackdrop/LocationMarkerPin rendering and "Place on map" action
  src/components/board/MapBackdrop.tsx     — DELETE
  src/components/board/LocationMarkerPin.tsx — DELETE
  src/lib/mapAssets.ts            — DELETE
  frontend/scripts/generate_assets.py — REMOVE the map-backdrop asset-generation step
  src/components/board/StringEdge.tsx, UserStringEdge.tsx — category colour + texture (existing, unchanged)
  src/components/board/cards/*     — cork/paper-clipping visual treatment, placeholder images, push pins (existing, unchanged)
  src/components/board/StickyNote.tsx — existing, unchanged
  src/components/ColourLegend.tsx  — existing, unchanged
  src/screens/FileScreen.tsx       — REMOVE any location-marker section/display; "My notes" section unchanged
  src/lib/paperStyle.ts            — existing, unchanged
  src/lib/flickerPlan.ts           — tune darkOverlayMax/slight bounds to the Ambient_Dark_Layer contrast floor (section 1)
  src/hooks/useOverheadLight.ts    — existing, unchanged
  src/components/OverheadLight.tsx — existing; also mounts after Lights_On_Transition on the Building_Screen
  src/components/AmbientDarkLayer.tsx — NEW: steady-state darkening layer under Card paper/text (section 1)
  src/components/board/CardPicture.tsx — existing, unchanged
  src/components/board/ThreadTexture.tsx — existing, unchanged
  src/screens/HomeScreen.tsx       — existing background/Input_Panel treatment, unchanged
  src/components/building/DetectiveAnimation.tsx — DELETE (walking-sprite concept removed)
  src/components/building/FlashlightLayer.tsx — NEW: random-position flashlight beam + Decorative_Clues
  src/lib/flashlightPlan.ts        — NEW: pure scheduler for Flashlight_Beam positions (mirrors flickerPlan.ts's design)
  src/screens/BuildingScreen.tsx   — REPLACE live Board + DetectiveAnimation with Dark_Screen + FlashlightLayer;
                                     show Board only after pipeline.complete (section 13)
  assets/                          — drop map-backdrop.webp; other bundled assets unchanged
```

Rendering stays inside React Flow for Cards and Sticky_Notes; the FlashlightLayer and AmbientDarkLayer are plain `aria-hidden`, `pointer-events: none` overlay `<div>`s, not React Flow nodes, consistent with how `OverheadLight` already renders.

## Components and Interfaces

### 1. Cork board theme, Ambient_Dark_Layer and Overhead_Light

The cork/wood palette, `baseCardStyle`'s paper-edge styling, the shared `<PushPin>` component, and `useReducedMotion()` gating of decorative CSS animation already exist in the codebase and are unchanged by this update except as follows.

**Ambient_Dark_Layer (new).** `AmbientDarkLayer.tsx` renders one `aria-hidden`, `pointer-events: none` `<div>` positioned above the cork/wood background and below the Card layer, with a fixed semi-transparent black fill. It mounts once inside `Board.tsx`, wrapping (behind) the React Flow canvas, and a second time inside `BuildingScreen.tsx`'s post-`Lights_On_Transition` board view. Its opacity is a constant (not driven by `useOverheadLight`), so "steady-state" literally means it never animates; only the separate `OverheadLight` glow/dim layer changes with flicker. The constant is derived, not guessed: the cork surface's rendered luminance under the Ambient_Dark_Layer must be at most `2/3` of the Light_Pool's rendered luminance at steady intensity (Requirement 1.14's "at least 1.5 times" inverted), computed with the same `relativeLuminance` helper already in `flickerPlan.ts`. Because `OverheadLight`'s warm glow is layered strictly above the Ambient_Dark_Layer and above Card paper/text is layered above both, the ordering already satisfies Requirement 1.15 (the Ambient_Dark_Layer sits beneath Card paper and text, so it cannot by itself change a Card's rendered-ink-on-paper contrast ratio — only the `OverheadLight` dim overlay, which is already accounted for by `FLICKER_LIMITS.darkOverlayMax`, can do that). Under `prefers-reduced-motion`, the Ambient_Dark_Layer keeps its fixed steady-state opacity (Requirement 1.16) — it has no animation to disable.

**Flicker bound correction.** `flickerPlan.ts`'s `FLICKER_LIMITS.darkOverlayMax` is currently `0.4`; Requirement 1.8 requires a dark flicker to reduce Light_Pool luminance by **at least 35 percent**, which the existing `0.4` already allows but does not guarantee as a *minimum* — the scheduler's `MIN_LEVEL_FRACTION` (`0.25`) can currently produce a dark-flicker level as low as `0.4 * 0.25 = 0.10`, under the required 35 percent floor. This design raises the dark-flicker minimum: `planNextFlicker` is changed so a `"dark"` event's `level` is sampled from `[0.35, FLICKER_LIMITS.darkOverlayMax]` instead of `[darkOverlayMax * MIN_LEVEL_FRACTION, darkOverlayMax]`, and `FLICKER_LIMITS` gains `darkMinDrop: 0.35`. The `"slight"` event's existing `[slightMaxDrop * 0.25, slightMaxDrop]` range already satisfies Requirement 1.7's 8–20 percent band once `slightMaxDrop` stays at `0.20` (`0.20 * 0.25 = 0.05` is slightly under the 8 percent floor, so `MIN_LEVEL_FRACTION` for slight events is raised to `0.4`, giving a `[0.08, 0.20]` range). The 3:1 contrast floor at `darkOverlayMax` (now checked at exactly 0.4 and at the new 0.35 minimum) is verified with `contrastUnderOverlay` in a test, same mechanism as today.

Everything else in the existing `OverheadLight`/`flickerPlan`/`useOverheadLight` design (steady full intensity under reduced motion, pause while `document.hidden`, warm top glow layer) is unchanged.

### 2. Circular card layout

`boardDerivation.ts`'s `autoLayout` is replaced with a ring-based function. The grid-shelf packer is removed; its "same ordered input → same output" and "never overlap already-placed cards" guarantees are re-expressed around rings.

```typescript
export interface RingLayoutOptions {
  minGap?: number;         // default 24 — Requirement 2.4
  maxOverlapRatio?: number; // default 0.15 — Requirement 2.6
  maxOverlapCount?: number; // default 2 — Requirement 2.8
}

export function autoLayout(cards: Card[], options?: RingLayoutOptions): Map<string, XYPosition> {
  // 1. Partition cards without a stored position into:
  //    centre  = first card (input order) with type "story"
  //    inner   = cards with type "person" | "organization"
  //    outer   = every other card
  // 2. Centre_Card is placed at the layout's centre point (or the centre of the
  //    layout area if there is no Centre_Card — Requirement 2.12).
  // 3. Inner_Ring: cards are placed at equal angular spacing around the centre at a
  //    base radius; if the Centre_Card bounding box plus minGap does not fit at that
  //    radius, the radius is grown just enough that it does. Each inner card's
  //    radius and angle are perturbed by layoutJitter(card.id) (see below), which
  //    moves the radius by at most 12% and the angle by at most 25% of the slot's
  //    angular spacing, deterministically from the card id alone. If no slot
  //    satisfies the 24px minimum gap to the centre and to every other inner card
  //    already placed, a new concentric ring (base radius + one card diagonal + minGap)
  //    is started for the remaining inner cards (Requirement 2.11).
  // 4. Outer_Ring: cards are placed on a ring whose radius clears every inner-ring
  //    card's bounding box (zero overlap with Centre_Card or any Inner_Ring card —
  //    Requirement 2.5), using the same angular-slot-plus-jitter method. Unlike the
  //    inner ring, outer cards may overlap each other, bounded by maxOverlapRatio
  //    of the smaller card's area, by keeping each Readable_Region (the title/body
  //    text box, inset from the card's edges) overlap-free, and by capping each
  //    outer card's overlap partners at maxOverlapCount; a slot that would violate
  //    any of the three is rejected and the next angular/radial slot is tried.
  // 5. Cards that already have a stored `position` are placed first, unchanged, and
  //    act as fixed obstacles for every subsequent computation (Requirement 2.9).
  // 6. Earlier cards in the input order are never moved by the placement of a later
  //    card (Requirement 2.10): positions are computed once, left to right over the
  //    input array, and never revisited.
  // Deterministic: no Math.random() — every radius/angle is a pure function of ring
  // index, slot index, and layoutJitter(card.id) (Requirement 2.14).
}

/** Deterministic per-card offset derived only from the card id (Requirement 2.2, 2.3). */
export function layoutJitter(cardId: string): { radiusFraction: number; angleFraction: number } {
  // FNV-1a style string hash of cardId → two independent unit floats in [0,1),
  // mapped to radiusFraction in [-0.12, 0.12] and angleFraction in [-0.25, 0.25].
  // Same cardId always yields the same two numbers; no external randomness.
}
```

`sessionStore.ts`'s `nextPosition()` is replaced by calling `autoLayout` incrementally per new card against the current card set, only when a card has no stored `position`, exactly as the previous grid-packer integration worked (Requirement 2.1, 2.9). Rotation stays bounded by `tiltForId`'s existing range, clamped to `[-3, 3]` (Requirement 2.13). Ring placement never creates or implies a `StringLink` — `autoLayout` has no access to `links` and cannot construct one (Requirement 2.15).

### 3. Push pins and clippings

Unchanged from the existing implementation: `<PushPin>` is non-interactive (no pointer/keyboard handlers, no button role), ghost-card pinning behaviour and undo history are untouched, and the turning-point indicator is unchanged. No action in the Board places, moves, or removes a pin.

### 4. Smooth dragging

Unchanged: React Flow's local-state-during-drag, commit-on-drop pattern already satisfies Requirement 5.1–5.5 and 5.7; drag cancellation via the `dragEpoch` remount key already satisfies Requirement 5.6. (Renumbered from the map/marker-removal change; no Location_Marker drag path exists any more, so the drag-cancellation code path is simplified to Cards and Sticky_Notes only.)

### 5. Relationship category thread colours

Unchanged: `RelationshipCategory` enum, `StringLink.category`, `threadColour()`, `CategoryPrompt`, `ColourLegend`, and `ThreadTexture` already exist exactly as required by Requirement 6 and are not modified by this update.

### 6. Removal of the map and user-placed location markers

This is a deletion, not a new feature. The following are removed in full:

- **Frontend files deleted:** `src/components/board/MapBackdrop.tsx`, `src/components/board/LocationMarkerPin.tsx`, `src/lib/mapAssets.ts`.
- **Types removed:** the `LocationMarker` interface in `src/types/index.ts`; the `locationMarkers: Map<string, LocationMarker>` field of `BoardSnapshot`.
- **Store removed:** `sessionStore.ts`'s `locationMarkers` state field, the `placeLocationMarker`, `moveLocationMarker`, and `removeLocationMarker` actions, every `locationMarkers` reference in `cloneSnapshot`, `undo`, `redo`, `importSession`, and `reset`, and the marker half of `notesPersistence.ts` (`saveNotesAndMarkers`/`loadNotesAndMarkers` keep only notes; the function names are simplified to `saveNotes`/`loadNotes` and the stored key's shape drops `markers`).
- **Export/import removed:** `exportJson.ts`'s `location_markers` field, `ExportPayload.location_markers`, and the parsing branch that builds it from imported JSON.
- **Board rendering removed:** `Board.tsx`'s `MapBackdrop`/`LocationMarkerPin` node-type registration and any "Place on map" menu action or button.
- **Asset generation removed:** `frontend/scripts/generate_assets.py`'s map-backdrop generation step and the `assets/map-backdrop.webp` output are deleted.
- **File screen:** no location-marker section ever existed in `FileScreen.tsx`'s current code; this is confirmed absent, satisfying Requirement 7.9 without a change.

**Backward compatibility for legacy data (Requirement 7.5, 7.7).** `importJSON` is changed to *ignore* (not error on) a `location_markers` key if present in an imported file: the key is read and discarded without being validated or applied, and every other collection in the file imports normally. `notesPersistence.ts`'s `loadNotes` similarly tolerates a legacy stored value that still has a `markers` array — it is read and dropped, never applied to current state, and no error is thrown or logged as a failure (Requirement 7.5, 7.7). Ghost_Card_Pinning, Sticky_Notes, and Threads are untouched by any of this removal (Requirement 7.11), since none of their code paths ever referenced `locationMarkers`.

### 7. Sticky notes

Unchanged: `Note` type, `addFreeNote`/`addAttachedNote`/`updateNoteText`/`moveNote`/`deleteNote`, `BoardSnapshot.notes`, `detachNotesForRemovedCard`, `StickyNote.tsx`, and the double-click/toolbar/card-attach creation paths already exist exactly as Requirement 8 requires.

### 8. Redo

Unchanged: `history`/`future` stacks, `undo()`/`redo()`, `useUndoHistory.ts`'s `redo`/`canRedo`, and the toolbar's redo button already exist.

### 9. Import

Unchanged except for the `location_markers`-ignoring behaviour described in section 6: `importJSON` parses defensively, rebuilds Maps, demotes dangling-card-reference notes to Free_Notes, and returns `noteConversions` for the caller to surface.

### 10. Persistence (notes only)

`notesPersistence.ts` is narrowed to notes only, as described in section 6. `STORAGE_KEY` stays `"rabbit-hole.notes-and-markers.v1"` so existing stored data remains readable (the key name is cosmetic; the loader reads and discards any `markers` field found under it rather than renaming the key and losing continuity for already-persisted notes).

### 11. File screen and exports

Unchanged: the "My notes" section, the JSON export's separate top-level `notes` collection, and the PDF export's "My notes" section already exist exactly as Requirement 9 requires, and never included location-marker content.

### 12. Paper styles

Unchanged: `paperStyleForType`, the `clipping`/`written_note`/`printed_text` mapping, and the written_note-vs-Sticky_Note visual distinction already exist exactly as Requirement 1.3/1.4 require.

### 13. Flashlight loading screen

`BuildingScreen.tsx` is restructured: while the pipeline runs (no `error`, no `pipeline.complete` yet), it renders the **Dark_Screen** — a full-viewport solid near-black background with no cork surface, wooden frame, Card, Thread, Sticky_Note, or Overhead_Light mounted at all (Requirement 13.1) — plus the existing **Status_Layer** (progress label, card count, error message, back button) and the new **FlashlightLayer**. `Board` is not rendered during this phase; it mounts only after the Lights_On_Transition.

```typescript
// src/lib/flashlightPlan.ts — pure scheduler, mirrors flickerPlan.ts's testable-without-timers design
export interface FlashlightPosition { x: number; y: number; atMs: number; } // x,y as % of viewport

export function planNextBeamMove(
  rng: () => number,
  lastMoveAtMs: number,
): FlashlightPosition {
  // Next move is scheduled at least 1000ms and at most 3000ms after lastMoveAtMs
  // (Requirement 13.2). x/y are independently sampled in [4, 96] (percent), leaving
  // a margin so the beam's visible radius stays on-screen.
}
```

`FlashlightLayer.tsx` runs a `setTimeout` chain driven by `planNextBeamMove`, exactly mirroring `useOverheadLight`'s pause-on-`document.hidden` behaviour, and renders:

- A full-viewport `aria-hidden="true"`, `pointer-events: none` dark overlay with a CSS radial "hole" (a radial-gradient mask or a large soft box-shadow technique) centred on the current beam position, so only the area inside the Flashlight_Beam is visually brighter (Requirement 13.9, 13.10).
- A fixed set of `DECORATIVE_CLUES` (footprints, dates, fingerprints, question marks — reusing the existing `mulberry32`-seeded generation and old-comic-book glyph styles from the removed `DetectiveAnimation.tsx`, moved into this module) placed at fixed `{x, y}` percentages, each rendered at `opacity: 0` and faded to a dim resting opacity only while the beam's current position is within a fixed pixel radius of the clue's position; outside that radius a clue is invisible (Requirement 13.3). Clue content and positions are generated once at module load from a fixed seed and never read from the story, pipeline output, Session_Store, or any export (Requirement 13.11).
- The beam moves to a new random position at an interval sampled by `planNextBeamMove`, which is already bounded to the 1–3 second window (Requirement 13.2).

The FlashlightLayer and Status_Layer are visually stacked but logically independent: the FlashlightLayer is `pointer-events: none` so it never intercepts clicks intended for the back button, and the Status_Layer's text sits on the plain Dark_Screen background (not inside the beam), so its 4.5:1 contrast requirement (Requirement 13.8) does not depend on beam position.

**Lights_On_Transition (Requirement 13.4–13.6).** `BuildingScreen` tracks the existing `pipelineStep`/`cards`/`error` state from the store (unchanged SSE wiring). On `pipeline.complete` (observed the same way the store already transitions `screen` to `"board"`), `BuildingScreen` itself no longer needs a special-cased transition: because `App.tsx` switches to the `BoardScreen` as soon as `screen === "board"`, the "transition" is simply the existing screen swap — but Requirement 13.5/13.6 asks specifically for a *Lights_On_Transition within 600ms with at most 3 flashes in 1 second*, which the current plain cut from `BuildingScreen` to `BoardScreen` does not perform. This design adds a short-lived local transition state inside `BuildingScreen`: when the store's `screen` becomes `"board"`, `BuildingScreen` intercepts the change for at most 600ms (a local `useState` boolean `showTransition`, gated by `useReducedMotion()` for Requirement 13.13's "instantly") during which it renders a quick brightening animation (1–2 brief opacity pulses of a white flash layer, capped by construction at 3 pulses, each no faster than 350ms apart so 3 pulses always fit inside one second) over the Dark_Screen, unmounts the FlashlightLayer and Decorative_Clues immediately when the transition starts (Requirement 13.5), and only then renders `<Board>` with `<OverheadLight>` mounted at steady intensity (Requirement 13.6). Under `prefers-reduced-motion`, `showTransition` is skipped entirely — the swap to the Board is instant (Requirement 13.13).

**Error handling (Requirement 13.7).** On `pipeline.error`, the FlashlightLayer unmounts (its `setTimeout` chain is cleared the same way `useOverheadLight` clears its own), the Dark_Screen remains, and the Status_Layer shows the existing error message and back button, both already keyboard-operable and already rendered above the Dark_Screen.

**Decorative content isolation (Requirement 13.11, 10.10).** Exactly as the removed `DetectiveAnimation.tsx` already guaranteed, `DECORATIVE_CLUES` are a frozen module-level array; `FlashlightLayer` only reads them, never writes them anywhere reachable by `exportJson.ts`, `sessionStore.ts`, or `pdf_export.py`. Clue dates use the same fixed decorative string pool (`"03/14"`, etc.) as before, visually and structurally distinct from any ISO date stored on a Card, so a Decorative_Clue is never presented as a finding or event date.

**Accessibility (Requirement 13.8, 13.10, 13.15).** The Status_Layer keeps its existing status-announcement wiring (an `aria-live` region already present for the step label) unchanged; `FlashlightLayer`'s overlay, beam, and every clue carry `aria-hidden="true"`.

### 14. Card images

Unchanged structurally: `CardImage` model, `ImageResolver` pipeline step, `image_guard.py`, `image_store.py`, `/images/{id}` route, `card.image` SSE event, and `CardPicture.tsx` all already exist as designed. Section 19 below describes the specific correctness fix required by Requirement 15 inside `ImageResolver`; no other part of this section changes.

### 15. Thread texture

Unchanged: `ThreadTexture.tsx`'s inlined SVG pattern, `useThreadTextureStatus()`, and the solid-line fallback already exist exactly as Requirement 6.19–6.23 require.

### 16. Home screen background

Unchanged: `HomeScreen.tsx`'s bundled background image, dark fallback colour, opaque `Input_Panel`, first-render-enabled textarea, and absence of any entry animation / desk scene / skip control / `sessionStorage` flag already exist exactly as Requirement 12 requires.

### 17. Removed: detective-walk animation

`DetectiveAnimation.tsx` (the walking-sprite-with-cone-beam component) is deleted outright. Its only reusable part — the seeded `mulberry32` PRNG and the `ClueGlyph` old-comic-book SVG renderers for footprints/fingerprints/dates/question marks — is moved verbatim into the new `FlashlightLayer.tsx` (section 13), since Requirement 13.12 asks for the same old-comic-book decorative style, just revealed by a jumping flashlight beam instead of a walking character. `Board.tsx`'s optional `backdrop` prop (used previously to mount `DetectiveAnimation` behind the live board during the pipeline run) is removed along with its only call site, since the Board no longer renders at all while the pipeline is running.

### 18. Fixing card sourcing: extracting entities from discovered sources

**Diagnosis (Requirement 14.13, Card_Source_Diagnosis).** `ResearchPipeline.run` in `orchestrator.py` calls `self._extractor.extract(story_text)` exactly once, where `story_text` is always the Submitted_Story (fetched article text or pasted text). `sources` — the list of `Source` objects produced by `SourceRetriever.retrieve(search_results)` from Discovered_Sources — is computed afterward and used only inside the per-entity loop to decide `source_for_entity` (which existing, story-derived entity's card should cite which source, by substring match of the entity name in the source excerpt). No code path ever calls `EntityExtractor.extract` on a Discovered_Source's own retrieved text, and no code path ever builds a Card whose only supporting reference is a Discovered_Source that names an entity absent from the Submitted_Story. This is the single root cause of Requirement 14's defect: every Card is reachable only through an entity found in the user's own story text.

A second, narrower cause: `SourceRetriever._fetch_source` truncates each source's `excerpt` to 500 characters (`_truncate`/`_EXCERPT_MAX`) via `trafilatura.extract`'s full text, then discards the full extracted text — only the 500-character excerpt survives past `_fetch_source`. Even after the primary fix below, any card built from a Discovered_Source can only cite a verbatim excerpt from within that first 500 characters, which is sufficient for Requirement 14.5's excerpt rule but limits what the pipeline can discover from later parts of a long article. This is recorded as a secondary, accepted limitation (not fixed by this change) because Requirement 14 asks only that *at least one* Card come from Discovered_Source text (14.3), not that full-article extraction occur; widening the retained excerpt window is flagged as a candidate follow-up but is out of scope here.

**Fix.** `orchestrator.py`'s `run` method is restructured:

1. After Step 4 (source retrieval) produces `sources: list[Source]`, for each `Source` in `sources` with non-empty `excerpt`, call `self._extractor.extract(src.excerpt)` to obtain `Entity` objects local to that source (reusing the existing `EntityExtractor` unchanged — Requirement 14.1). This runs concurrently with `asyncio.gather`, bounded the same way `SourceRetriever` bounds its own fetches, so pipeline latency grows sublinearly with source count.
2. Merge entities by `normalise_title(name)` (reusing the helper already defined in `image_resolver.py`, imported here rather than duplicated): if a Discovered_Source names an entity already extracted from the Submitted_Story, that entity is **not** duplicated — instead, the existing entity's card is additionally eligible to cite the new source (handled by step 3's one-card-per-entity, multiple-sources rule, Requirement 14.7). If a Discovered_Source names an entity absent from the Submitted_Story, a new `Entity` is added to the merged set, tagged internally with which `Source.id` it came from.
3. Card construction (the existing per-entity loop) is extended so that an entity's card's `source_id` can be any source — story or discovered — that names it; when more than one source names the same entity, the orchestrator keeps the story source as `source_id` (preserving existing single-FK behaviour on `Card`) but additionally emits the other matching sources' ids via the already-existing `StringLink`-independent per-card reference needed for Requirement 14.4 and 14.7: since `Card.source_id` is a single foreign key, Requirement 14.4's "at least one reference to a Source that exists in the session" is satisfied by the existing single field, and Requirement 14.7's "produce one Card for the entity that references each of those Sources" is satisfied by attaching the *first* matching source as `source_id` and recording the remaining matching source ids in a new `Card.additional_source_ids: list[str] = []` field (backend `schema.py`, additive and optional, defaulting to empty so existing consumers are unaffected) — the frontend's `types/index.ts` `Card` interface gains the matching optional `additional_source_ids?: string[]` field, surfaced in `FileScreen.tsx`'s per-card source list alongside the existing single source link.
4. A Card whose extracting entity came only from a Discovered_Source (never named in the Submitted_Story) is still constructed exactly like any other entity card — no special "discovered-only" card type is introduced, since Requirement 14.2/14.3 only requires that such a Card exist and cite that Discovered_Source, which step 3 already guarantees by construction once step 1–2 add the entity to the merged set.
5. Conflicting claims (Requirement 14.8): when two sources' excerpts about the same normalised entity name contain contradictory factual assertions, `RelationshipBuilder`/the card-construction step cannot itself judge "materially conflicting" from excerpts alone with existing tooling — this design keeps the existing LLM-driven claim classification (already present in each entity's `context`/the card's `body`) and adds a `disputed` branch: if two sources both name the same entity and their excerpts are passed to a (new, minimal) disagreement check prompt reusing the existing `llm_json.chat_json` helper, a disputed-classification outcome sets the resulting card's existing classification-carrying field to `disputed` and keeps both source references (via `additional_source_ids`) rather than merging the excerpts. This reuses the existing LLM call infrastructure and adds no new service dependency.
6. "No further sources" messaging (Requirement 14.11): if `sources` is empty after `SourceRetriever.retrieve` (already tracked today), the orchestrator yields an additional `pipeline.message` (new SSE event type, additive) carrying `{"message": "No further sources were retrieved.", "failed_or_empty_count": N}`, where `N` is the count of search results that `SourceRetriever` attempted and dropped (already computed as `len(search_results) - len(sources)`); the existing `card.added`/`pipeline.complete` events are otherwise unaffected, so this is non-breaking for any client that ignores unknown SSE types.
7. Discarded unsupported citations (Requirement 14.15): the merged-entity construction step validates, for every entity before building its card, that the entity's `context` excerpt (if the LLM echoed one) is a verbatim substring of the cited source's retained `excerpt`; a mismatch discards that entity/relationship and logs `error_category="unsupported_citation"` with `request_id`, `session_id`, stage, omitting the source text itself (observability steering).
8. Logging (Requirement 14.14): the orchestrator already logs per-stage failures via `_log_stage_failure`; this design adds one additional per-run summary log line after Step 4, `pipeline_sourcing_summary request_id=... session_id=... stage=SourceRetriever discovered=%d retrieved=%d failed=%d cards_from_sources=%d`, with no `Source_Text` or full user submission included.

### 19. Fixing image resolution: accepting redirect-resolved canonical matches

**Diagnosis (Requirement 15.12, Card_Source_Diagnosis).** `ImageResolver._fetch_summary` calls the Wikipedia REST summary endpoint with the entity name and then enforces:

```python
if not isinstance(page_title, str) or normalise_title(page_title) != normalise_title(name):
    raise _NoImage("no_unique_match")
```

The summary endpoint itself already resolves ordinary (non-disambiguation) redirects server-side and returns the **canonical** page's `title` — e.g. requesting `summary/Obama` returns `type: "standard"`, `title: "Barack Obama"`. Because the check above compares the *canonical* returned title against the *original, possibly non-canonical* entity name, it rejects this as a mismatch and raises `no_unique_match`, even though the summary response is `type: "standard"` (not a disambiguation page) and represents exactly one, unambiguous subject. Any entity name that is an alias, nickname, shortened form, or differs by punctuation from the live canonical Wikipedia title fails this check — which in practice is most entity names an LLM extracts from prose (it rarely produces the exact canonical title string). This explains why the pipeline reports `no_unique_match` for ordinary, unambiguous entities.

**Fix.** The equality check against the *input* name is removed from the redirect-acceptance path and replaced with the two checks Requirement 15.2–15.3 actually specify: that the returned page is `type: "standard"` (not a disambiguation page, not `type: "no-page"`), and — separately — that the search/opensearch step which supplied the candidate in the first place already matched on the entity name, so the *candidate selection* (not the *redirect target's title*) is what must correspond to the entity. Concretely:

```python
async def _fetch_summary(self, client: httpx.AsyncClient, name: str) -> dict[str, str]:
    title = quote(name.strip().replace(" ", "_"), safe="")
    data = await self._get_json(client, WIKIPEDIA_SUMMARY_URL + title)
    if not isinstance(data, dict):
        raise _NoImage("fetch_failed")
    page_type = data.get("type")
    if page_type == "disambiguation":
        raise _NoImage("no_unique_match")           # Requirement 15.2: reject disambiguation pages
    if page_type != "standard":
        raise _NoImage("no_unique_match")            # not_found / no-page / other non-standard outcomes
    page_title = data.get("title")
    if not isinstance(page_title, str) or not page_title.strip():
        raise _NoImage("no_unique_match")
    # NOTE: no longer requires normalise_title(page_title) == normalise_title(name).
    # The REST summary endpoint redirects internally (Requirement 15.3: "follow the
    # redirect to its target page and evaluate the target page ... and SHALL NOT
    # treat the redirect as a failed match"); reaching a `type: "standard"` page at
    # all is the Confirmed_Match signal once criterion 2's other two conditions hold.
    extract = data.get("extract")
    if isinstance(extract, str) and re.search(r"\bmay refer to\b", extract[:300], re.IGNORECASE):
        raise _NoImage("no_unique_match")             # belt-and-suspenders disambiguation prose check (unchanged)
    description = _clean_html(data.get("description")) or extract or ""
    if not _description_matches_entity_type(description, entity_type):
        raise _NoImage("no_unique_match")              # Requirement 15.2: description/type consistency (NEW check)
    ...
```

Two consequences of this fix need their own guard, both implemented as new checks rather than removed ones:

- **Entity-type consistency (Requirement 15.2, second clause — previously unchecked at all).** A new helper `_description_matches_entity_type(description: str, entity_type: str) -> bool` performs a minimal keyword-based classification using the summary's `description` field (Wikipedia's short descriptions are a controlled, terse vocabulary, e.g. "American businessman", "international organization", "city in..."), checking for person-indicating patterns (profession/role nouns, birth-year parentheticals) for `entity_type == "person"`, organisation-indicating patterns ("company", "organization", "agency", "university", etc.) for `"organization"`, and place-indicating patterns ("city", "country", "river", "building", etc.) for `"place"`. A description that cannot be classified either way is treated as consistent (fails open toward *attempting* the match, since criterion 2's other two conditions — exact unambiguous page, not-disambiguation — are the primary filters); a description that is *actively* inconsistent (e.g. entity_type is `"person"` but the description reads "American rock band") raises `_NoImage("no_unique_match")`. This prevents the loosened title check from matching a same-named-but-wrong-kind-of-subject (a person named after a place, for instance).
- **Multiple distinct matches (Requirement 15.5, second clause).** Because the title-equality check no longer constrains acceptance, the opensearch/search candidate-gathering step (used upstream to decide which name to query) must itself guarantee at most one candidate reaches `_fetch_summary` with a materially different canonical target; this already holds today because `_fetch_summary` is called with exactly one `name` string per entity and only ever issues one summary request — there is no multi-candidate fan-out to compare, so "more than one distinct target page" can only arise if the orchestrator passes genuinely different name strings for what the LLM considered the same entity, which is already prevented by entity deduplication in section 18. No additional code is needed for this clause beyond what sections 18's merge-by-`normalise_title` already guarantees.

The rest of `ImageResolver` (og:image source-page path, Commons credit lookup, `image_guard` safety checks, caching by `(normalise_title(title), entity_type)`) is unchanged; this fix only touches the acceptance predicate inside `_fetch_summary`.

**Observability.** The existing `_resolve_entity` wrapper already logs every `_NoImage`/`ImageGuardError` outcome with `request_id`, `session_id`, `stage`, `error_category`, and `entity_type`, and already uses `no_unique_match` at the existing log level — Requirement 15.8/15.9's "info or debug level, not failure" is satisfied by leaving that logging call unchanged (it already uses `logger.warning`, which this design does not reclassify, since Requirement 11.23/15.9 ask specifically for the **aggregated** per-run summary, not each individual lookup's level, to be at info/debug — the per-entity line's existing level is out of scope for this fix and is not altered here beyond what section 18 already adds as a new aggregate summary line in `orchestrator.py` for the image-resolution stage, mirroring the sourcing summary: `image_resolution_summary request_id=... session_id=... stage=ImageResolver resolved=%d no_unique_match=%d failed=%d`, logged at `info` level, with no entity names or query parameters (Requirement 15.9)).

## Data Models

No schema changes beyond what already exists, plus the two additive fields introduced by section 18:

```python
# backend/app/models/schema.py — additive only, existing fields unchanged
class Card(BaseModel):
    id: str
    type: Literal["story", "person", "organization", "event", "quote", "document", "question"]
    title: str
    body: str | None = None
    date: str | None = None
    source_id: str
    additional_source_ids: list[str] = Field(default_factory=list)  # NEW — Requirement 14.4, 14.7
    is_turning_point: bool = False
    is_ghost: bool = False
    image: CardImage | None = None
```

```typescript
// frontend/src/types/index.ts — additive only; LocationMarker interface REMOVED entirely
export interface Card {
  // ...existing fields...
  additional_source_ids?: string[];   // NEW — Requirement 14.4, 14.7
}

// REMOVED:
// export interface LocationMarker { id: string; card_id: string; position: {x:number;y:number}; }

export interface BoardSnapshot {
  cards: Map<string, Card>;
  links: Map<string, StringLink>;
  trail: string[];
  turningPoint: TurningPoint | null;
  notes: Map<string, Note>;
  // locationMarkers REMOVED
}
```

A new, additive SSE message type for section 18's "no further sources" notice:

```python
# backend/app/models/schema.py
class SSEMessage(BaseModel):
    type: str   # existing types unchanged; new value "pipeline.message" additionally emitted
    data: Any
```

```typescript
// frontend/src/types/index.ts
export type SSEEvent =
  | ... // existing variants unchanged
  | { type: "pipeline.message"; data: { message: string; failed_or_empty_count: number } }; // NEW
```

The `RingLayoutOptions`/`layoutJitter` additions to `boardDerivation.ts` (section 2) and `FlashlightPosition`/`planNextBeamMove` additions to the new `flashlightPlan.ts` (section 13) are pure-function TypeScript signatures already shown inline above; they introduce no new persisted or exported data.

## Error Handling

- **Invalid pipeline `category` value, legacy sessions without `category`, malformed JSON import, note referencing a missing card, picture load failure, localStorage quota errors, PDF export timeout, drag cancellation, image resolution failure, card image 404, thread texture failure, home background image failure, flicker timer in a hidden tab, import notice construction** — all unchanged from the existing design; none of these paths are touched by this update.
- **Legacy JSON/localStorage containing `location_markers`/`markers`:** read and discarded without validation, never applied to state, never thrown as an error (Requirement 7.5, 7.7) — see section 6.
- **No Discovered_Source retrieved:** the orchestrator emits `pipeline.message` with the "no further sources" text and count instead of silently producing a story-only board with no explanation (Requirement 14.11) — see section 18.
- **Discovered-source entity extraction failure:** wrapped the same way the existing `SearchAgent`/`SourceRetriever` stage failures are — logged via `_log_stage_failure`, that source's extraction is skipped, and the pipeline continues with the remaining sources and the story-derived entities (Requirement 14.12).
- **Unsupported citation (entity/relationship not traceable to a retained excerpt):** discarded before card construction, logged with `error_category="unsupported_citation"`, no source text in the log (Requirement 14.15).
- **Image summary page not `type: "standard"` or entity-type-inconsistent description:** `_NoImage("no_unique_match")`, image stays null, card keeps its placeholder — unchanged failure shape, now reached by two explicit new checks instead of the removed title-equality check (section 19).
- **Flashlight beam timer in a hidden tab:** `FlashlightLayer`'s scheduler pauses while `document.hidden`, mirroring `useOverheadLight`, and resumes scheduling (not mid-transit) when the tab becomes visible again.
- **Lights_On_Transition interrupted by an error:** if `pipeline.error` arrives (it cannot arrive after `pipeline.complete` by construction of the SSE stream, which closes on either event), the transition path is simply never entered; no partial-transition state is possible.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Ring layout keeps Inner_Ring and Centre_Card non-overlapping with a minimum gap

For any list of Cards without stored positions, the positions assigned by `autoLayout` leave at least a 24-pixel gap between the Centre_Card's bounding box and every Inner_Ring card's bounding box, and between any two Inner_Ring cards' bounding boxes.

**Validates: Requirements 2.1, 2.4**

### Property 2: Outer_Ring cards never overlap the Centre_Card or Inner_Ring

For any list of Cards without stored positions, no Outer_Ring card's bounding box overlaps the Centre_Card's bounding box or any Inner_Ring card's bounding box.

**Validates: Requirements 2.5**

### Property 3: Outer_Ring overlap stays within the stated bounds

For any two Outer_Ring cards whose bounding boxes overlap, the overlapping area is at most 15 percent of the smaller card's bounding-box area, neither card's Readable_Region overlaps any other card's bounding box, and no Outer_Ring card overlaps more than 2 other cards.

**Validates: Requirements 2.6, 2.7, 2.8**

### Property 4: Layout_Jitter is a deterministic function of card id alone

For any card id, calling `layoutJitter` twice with that id returns identical results, and the radius component never exceeds 12 percent while the angle component never exceeds 25 percent of one angular slot's spacing.

**Validates: Requirements 2.2, 2.3**

### Property 5: Ring layout is deterministic and never moves already-placed cards

For any two calls to `autoLayout` with the same ordered list of Cards, the returned position map is identical; for any Card that already has a stored `position`, applying auto-layout to a surrounding card set — including one with additional later cards appended — leaves that Card's position, and every earlier card's assigned position, unchanged.

**Validates: Requirements 2.3, 2.9, 2.10, 2.14**

### Property 6: Ring layout falls back to a centred arrangement with no Centre_Card

For any list of Cards containing no story-type Card, `autoLayout` places the ring arrangement around the centre point of the layout area rather than failing or placing cards arbitrarily.

**Validates: Requirements 2.12**

### Property 7: Ring placement never creates a relationship

For any list of Cards, calling `autoLayout` produces a position map and has no observable effect on any Links collection (the function's type signature admits no `links` argument and returns no link data).

**Validates: Requirements 2.15**

### Property 8: Card rotation stays within bounds

For any card id, `tiltForId` returns a value within [-3, 3] degrees.

**Validates: Requirements 1.13** *(renumbered from the removed map/marker requirement set; same property as before)*

### Property 9: Thread colour matches category, with neutral fallback

For any StringLink, `threadColour(link.category)` returns the category's assigned colour when `category` is one of the six defined values, and returns the Neutral_Colour when `category` is null or undefined; for any two distinct categories (including the neutral case), the colours returned are distinct.

**Validates: Requirements 6.9, 6.10, 6.12**

### Property 10: Guess threads are always visually distinct from sourced threads

For any StringLink with `is_user_guess` true, its rendered edge uses the dashed guess styling and "(guess)" label regardless of its `category`, and this rendering never equals the rendering produced for a sourced StringLink with the same `category`.

**Validates: Requirements 6.15**

### Property 11: Backend rewrites invalid categories to "other" without altering other StringLink fields

For any StringLink-construction input where the proposed category string is not one of the six valid values, the resulting StringLink has `category` equal to `other`, and all other fields are unchanged from what they would have been with a valid category.

**Validates: Requirements 6.6, 10.6**

### Property 12: No location marker state, action, or export field exists

For any Session_Store state object or any exported JSON payload produced by this codebase, no `locationMarkers` key, no `location_markers` key, and no object matching the shape `{id, card_id, position}` under a marker-named field is present.

**Validates: Requirements 7.3, 7.4, 7.6**

### Property 13: Legacy location-marker data is discarded without error on load or import

For any stored session or imported JSON payload that includes a `location_markers` or `markers` collection, loading or importing it succeeds, every other collection in the payload is restored unchanged, and the resulting state contains no location-marker data.

**Validates: Requirements 7.5, 7.7**

### Property 14: JSON export/import round-trips category and notes

For any session state containing StringLinks with a mix of null and non-null categories, Notes, and Cards with Image_Credit data, exporting to JSON and then importing that JSON restores every StringLink's `category`, every Note's text/position/creation time/card association, and every Card's Image_Credit unchanged.

**Validates: Requirements 3.15, 6.17, 6.18, 9.5, 9.8**

### Property 15: Importing a note with a dangling card reference demotes it to a Free_Note

For any imported Note whose `card_id` does not match any imported Card's id, the session after import contains that note with `card_id` set to null, and the conversion is reported.

**Validates: Requirements 9.9**

### Property 16: Importing JSON without a notes collection yields zero notes

For any valid export-shaped JSON object with its `notes` key removed entirely, importing it produces a session with an empty notes collection and does not throw.

**Validates: Requirements 9.10**

### Property 17: No Session_Store update occurs during a drag; exactly one occurs on drop

For any Card or Sticky_Note and any sequence of simulated intermediate drag positions followed by one drag-stop position, the corresponding store action is called zero times during the intermediate sequence and exactly once, with the final position, on drag stop, and exactly one new entry is appended to the undo history.

**Validates: Requirements 5.1, 5.2, 5.3, 5.4, 8.11**

### Property 18: Drag cancellation restores the pre-drag position with no history entry

For any Card or Sticky_Note at a known committed position, starting a drag, moving it, and then cancelling the drag session restores the item to its last committed position and leaves the undo history length unchanged.

**Validates: Requirements 5.6**

### Property 19: Undo and redo are mutual inverses over the full board state

For any sequence of mutating actions (drag, link creation, note creation, etc.) applied to a session, calling `undo()` once followed by `redo()` once restores the exact state (cards, links, notes, trail, turningPoint) that existed immediately before the undo.

**Validates: Requirements 8.8**

### Property 20: A new action after undo clears the redo stack

For any session where `undo()` has been called at least once leaving a non-empty redo stack, performing any new mutating action empties the redo stack.

**Validates: Requirements 8.8**

### Property 21: Sticky note creation is rejected for empty or whitespace-only text

For any string composed entirely of whitespace characters (including the empty string), submitting it as new Sticky_Note text leaves the Notes collection unchanged.

**Validates: Requirements 8.14**

### Property 22: Sticky note text is length-bounded

For any string longer than 2000 characters submitted as Sticky_Note text, the stored Note's `text` length never exceeds 2000 characters.

**Validates: Requirements 8.15**

### Property 23: Removing a card converts its attached notes to free notes at their last position

For any Card with one or more Attached_Notes, removing that Card results in each formerly-attached Note having `card_id` null and a `position` equal to the card's position plus the note's stored offset at the moment of removal, and the removal adds exactly one undo history entry.

**Validates: Requirements 8.13**

### Property 24: Card pictures request only Backend-served or bundled images

For any Card type that supports an image, rendering that Card's `CardPicture` issues no `fetch` or XHR request, and every image `src` is either a bundled asset or a same-origin `/images/{id}` path.

**Validates: Requirements 3.9, 3.10, 11.7**

### Property 25: Card text remains visible when its picture fails to load

For any Card whose `CardPicture` (Card_Image or placeholder) raises an `onError` event, the Card's title and body text are still present in the rendered output after the error.

**Validates: Requirements 3.14**

### Property 26: Paper style is a pure function of card type

For any Card type, `paperStyleForType` returns `clipping` for story, event and quote, `written_note` for question, and `printed_text` for person, organization and document. For any question Card, the rendered paper differs from a Sticky_Note in shape, background and font family, and still shows the type label and source indicator.

**Validates: Requirements 1.3, 1.4**

### Property 27: Flicker plans stay within the stated limits, now with a dark-flicker minimum drop

For any random source and any history of earlier events, `planNextFlicker` returns an event whose slight flickers last at most 300 ms with a luminance drop between 8 and 20 percent, whose dark flickers last at most 400 ms, come at least 15 s after the previous dark flicker, reduce luminance by at least 35 percent and at most `darkOverlayMax`, and whose start is at least 1 s after the previous event. Under `prefers-reduced-motion`, `useOverheadLight` yields no events. At the dark-flicker minimum and maximum levels, Card text contrast stays at least 3:1.

**Validates: Requirements 1.7, 1.8, 1.9, 1.12**

### Property 28: The Ambient_Dark_Layer keeps the Light_Pool at least 1.5 times brighter than the surrounding cork, without lowering Card contrast

For any steady-state render, the computed luminance ratio of the Light_Pool to the cork surface outside it is at least 1.5, the Card title/body/type-label/source-indicator contrast ratio against its paper background is at least 4.5:1 at steady intensity and at least 3:1 at the strongest flicker dim, and this holds identically whether or not `prefers-reduced-motion` is set.

**Validates: Requirements 1.14, 1.15, 1.16, 1.9, 1.10**

### Property 29: Card_Image is assigned only on a unique confirmed match, now accepting redirect-resolved canonical titles

For any entity name whose Wikipedia summary resolves (directly or via redirect) to a page of `type: "standard"` whose description is consistent with the entity's type and which is not a disambiguation page, `ImageResolver` assigns that page's image as a Confirmed_Match regardless of whether the canonical title string differs from the original entity name. For any entity name resolving to a disambiguation page, a non-standard page, or a page whose description is inconsistent with the entity's type, the card's `image` stays null. For a person Card, an image is assigned only when the reference source holds an entry for that person.

**Validates: Requirements 3.3, 3.4, 3.5, 15.2, 15.3, 15.4, 15.5**

### Property 30: Unsafe image URLs are rejected

For any image URL that is not HTTPS, resolves to a private, loopback or link-local address, redirects to such an address, returns a non-image content type, or exceeds 5 MB, `image_guard` rejects it, no bytes are stored, and the card's `image` stays null.

**Validates: Requirements 3.7, 3.8, 15.6**

### Property 31: Every assigned Card_Image carries an Image_Credit and a Backend-origin URL

For any Card with a non-null `image`, `credit`, `source_page_url`, `origin_url` and `retrieved_at` are non-empty, and the `image_id` resolves through `/images/{image_id}` on the Backend origin.

**Validates: Requirements 3.6, 3.9, 3.13, 15.7**

### Property 32: Thread texture fallback preserves the guess distinction

For any category and any texture status (`ready` or `failed`), the rendered Guess_Thread differs from the Sourced_Thread of the same category in line style, and keeps its "guess" label. When the status is `failed`, a Sourced_Thread renders as a solid line in its category colour.

**Validates: Requirements 6.21, 6.23**

### Property 33: Typed input is kept on the Home_Screen with no intro state

For any string typed into the story input immediately after the Home_Screen first renders, the input is enabled and contains exactly that string, the Home_Screen shows no skip control, and no `sessionStorage` key is read or written.

**Validates: Requirements 12.5, 12.7**

### Property 34: The Dark_Screen shows no board content, and the Flashlight_Beam moves only within the stated interval

For any duration while the Building_Screen's pipeline has not completed or errored, no Card, Thread, Sticky_Note, cork surface, wooden frame, or Overhead_Light is present in the rendered output, and for any two consecutive beam positions produced by `planNextBeamMove`, the time between them is at least 1000 ms and at most 3000 ms.

**Validates: Requirements 13.1, 13.2, 13.4**

### Property 35: Decorative clues are revealed only inside the beam, are deterministic, and never reach the store or exports

For any Decorative_Clue and any beam position, the clue is rendered at non-resting opacity only when the beam position lies within the clue's fixed reveal radius; for any number of renders, the Decorative_Clue set and positions are identical (same seed); and after any pipeline run, the Session_Store, the JSON_Export, and the PDF_Export request contain none of them.

**Validates: Requirements 13.3, 13.11, 13.12, 10.10**

### Property 36: Reduced motion freezes the Building_Screen and makes the Lights_On_Transition instant

Under `prefers-reduced-motion`, the Flashlight_Beam renders at one fixed position with the same fixed set of visible Decorative_Clues at the same positions on every render, and the transition from the Dark_Screen to the Board happens with no intermediate animated state.

**Validates: Requirements 13.13**

### Property 37: Entity extraction runs on Discovered_Source text, not only the Submitted_Story

For any pipeline run where `SourceRetriever` retrieves at least one Discovered_Source whose excerpt names an entity absent from the Submitted_Story, the resulting Card set contains at least one Card whose only supporting `source_id` (and no `additional_source_ids` pointing elsewhere) is that Discovered_Source.

**Validates: Requirements 14.1, 14.2, 14.3**

### Property 38: Every Card cites at least one Source that exists in the session, with a verbatim excerpt

For any Card produced by the pipeline, `source_id` (and every id in `additional_source_ids`) refers to a Source present in the session's Source collection, and for any factual Card, its citing excerpt is a verbatim substring of that Source's retained excerpt text.

**Validates: Requirements 14.4, 14.5, 14.6, 14.10**

### Property 39: An entity named by multiple sources produces one card referencing all of them

For any entity name matched (after normalisation) in more than one Source's excerpt, the pipeline produces exactly one Card for that entity whose `source_id` plus `additional_source_ids` together reference every one of those Sources.

**Validates: Requirements 14.7**

### Property 40: Unsupported citations are discarded, never fabricated

For any LLM-proposed Card or relationship whose cited source id is absent from the session's Source collection, or whose excerpt is not a substring of that source's retained text, the pipeline discards the proposal and logs it with error category `unsupported_citation`.

**Validates: Requirements 14.15, 14.6**

### Property 41: A run with no Discovered_Source still produces the Submitted_Story's cards and a user-facing message

For any pipeline run where `SourceRetriever.retrieve` returns an empty list, the pipeline produces Cards derived only from the Submitted_Story and emits a `pipeline.message` event stating that no further sources were retrieved, including the count of failed or empty attempts.

**Validates: Requirements 14.11**

### Property 42: Entity-name aliasing never blocks a Confirmed_Match, but type-mismatched descriptions do

For any entity name whose Wikipedia summary redirects to a canonically-titled `type: "standard"` page with a type-consistent description, `ImageResolver` accepts the match regardless of how much the canonical title string differs from the entity name. For any entity name resolving to a `type: "standard"` page whose description is inconsistent with the entity's declared type, `ImageResolver` rejects the match as `no_unique_match`.

**Validates: Requirements 15.2, 15.3, 15.12**

### Property 43: no_unique_match is never logged as a failure

For any entity resolution outcome classified `no_unique_match`, the per-run aggregated log entry records it in the `no_unique_match` count, at info or debug level, and never in the `failed` count or at warning/error level.

**Validates: Requirements 15.8, 15.9**

## Testing Strategy

**Backend (`backend/tests/`):**
- `test_relationship_builder.py` (existing, unchanged scope): valid category passthrough, missing category → `other`, invalid category string → `other` + log assertion (Property 11).
- `test_image_resolver.py` extensions: redirect-resolved canonical title acceptance (alias/nickname/shortened-name inputs), disambiguation rejection, non-standard-type rejection, entity-type/description-mismatch rejection, person-without-reference-entry fallback to silhouette, aggregated `no_unique_match` vs `failed` counts and log level (Property 29, 42, 43). Mocked HTTP only, no real network access.
- `test_image_guard.py` (existing, unchanged scope): HTTPS/private-address/redirect/content-type/size rejection (Property 30).
- `test_orchestrator.py` extensions: entity extraction invoked on each Discovered_Source's excerpt, merged entity deduplication by normalised name, a Card whose only source is a Discovered_Source, multi-source single-card referencing, `unsupported_citation` discard, empty-Discovered_Source `pipeline.message` emission, per-stage and aggregated summary log lines without `Source_Text` (Property 37, 38, 39, 40, 41). Mocked search/retrieval/LLM calls, consistent with the existing file's mocking style.
- `test_export.py` (existing, unchanged scope): PDF/export request round-trip of `notes`; "My notes" section placement.
- Existing `test_source_integrity.py` unchanged; new assertions added alongside for `additional_source_ids`, never weakening an existing assertion.

**Frontend (`frontend/tests/`, following the existing `*.property.test.ts` / `*.test.ts` naming convention):**
- `boardDerivation.ring.property.test.ts` (new, replaces grid-packer-specific cases in the existing `boardDerivation.property.test.ts` file, which is updated rather than deleted) — Property 1, 2, 3, 4, 5, 6, 7, 8.
- `colourLegend.property.test.ts` (existing, unchanged scope) — Property 9, 10.
- `sessionStore.redo.property.test.ts`, `sessionStore.drag.property.test.ts`, `sessionStore.notes.property.test.ts` (existing, unchanged scope) — Property 17, 18, 19, 20, 21, 22, 23.
- `sessionStore.mapRemoval.test.ts` (new) — asserts no `locationMarkers` key on the store's initial state or any snapshot, and that legacy-shaped persisted/imported data with a `markers`/`location_markers` field loads without error and without restoring marker data (Property 12, 13).
- `exportJson.roundtrip.property.test.ts` (existing file, updated to remove location-marker round-trip cases and add the `additional_source_ids`/Image_Credit round-trip) — Property 14, 15, 16.
- `cardPicture.test.tsx` (existing, unchanged scope) — Property 24, 25.
- `paperStyle.property.test.ts` (existing, unchanged scope) — Property 26.
- `flickerPlan.property.test.ts`, `overheadLight.test.tsx` (existing files, updated for the new dark-flicker minimum-drop bound and the new slight-flicker `MIN_LEVEL_FRACTION`) — Property 27.
- `ambientDarkLayer.test.tsx` (new) — luminance-ratio and contrast-floor assertions (Property 28).
- `threadTexture.test.tsx` (existing, unchanged scope) — Property 32.
- `homeScreen.test.tsx` (existing, unchanged scope) — Property 33.
- `flashlightPlan.property.test.ts` (new, mirrors `flickerPlan.property.test.ts`'s fake-timer-free pure-function testing style) — beam-move interval bounds (Property 34's scheduler half).
- `flashlightLayer.test.tsx` (new, replaces `detectiveAnimation.test.tsx`) — Dark_Screen absence of board content, clue reveal-only-inside-beam behaviour, determinism, absence from store/exports, `aria-hidden`, reduced-motion fixed state, Lights_On_Transition timing and flash-count cap (Property 34, 35, 36).
- `buildingScreen.test.tsx` (existing, updated) — Board not rendered until `pipeline.complete`; error path keeps Dark_Screen and Status_Layer operable.
- `cards.snapshot.test.tsx` — existing snapshot file reviewed and updated only for the ring-layout position changes; no snapshot assertion is deleted or loosened (Requirement 11.8, 11.9).

Minimum 100 iterations per property test, each tagged `Feature: detective-board-redesign, Property {n}: {title}`, per workspace property-testing convention already used in `.hypothesis`-backed backend tests and `fast-check`-backed frontend tests.

Playwright (final checkpoint, run by the agent): ring layout visually centred on the story card with people/organisations nearer the centre; confirm the map backdrop and any "place on map" control are gone from the rendered board and from any right-click/toolbar menu; building screen shows a fully dark screen with a moving flashlight beam and no visible cards until completion; a story with discoverable sources produces at least one card not traceable to the pasted story text, inspected via the file screen's source list; card images resolve for a handful of ordinary public figures/organisations without constant placeholder fallback.
