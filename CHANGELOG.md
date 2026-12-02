## 0.7.0 — Production workflow and composition tools

- Added bounded Undo/Redo history for project composition, per-image crop framing and photo order; continuous controls coalesce into clean history steps.
- Added keyboard shortcuts for playback, frame stepping, Home/End seeking, Save, Export and history navigation.
- Added timeline zoom controls (50–250%), 30 fps frame snapping and drag-to-reorder photo clips.
- Added per-image horizontal/vertical framing and 100–300% zoom, saved in projects and portable `.wcap` backups.
- Added thirds and safe-area guides to the Canvas preview.
- Added Reels/TikTok, portrait feed, square and landscape quick-export profiles.
- Serialized IndexedDB autosaves to avoid stale writes racing and stopped refreshing the whole project library after every autosave.
- Improved crop fallback normalization and ensured keyboard shortcuts do not steal Space/arrow behavior from native controls.

## 0.6.5 — Typography customization and text placement

- Added automatic or custom HEX text colour, plus per-word colour overrides that follow complete words across the capsule split.
- Added italic typography and adjustable blur, glow, drop-shadow and outline effects.
- Added horizontal and vertical composition alignment (left / centre / right and top / centre / bottom).
- Applied the same text styling through the shared Canvas renderer so live preview, GIF, video and still exports remain consistent.
- Added defensive normalization for older or malformed project settings while preserving the existing `.wcap` backup format and local project database.
- Added automated coverage for text runs, partial-word split boundaries, colour validation, alignment geometry, effect scaling and editor integration.

## 0.6.0 — Timeline duration and custom canvas colour

- Added a configurable final-reveal hold from 0 to 60 seconds.
- Unified timeline, preview, play-once and animated export duration calculations.
- Added a dedicated Timing inspector with hold presets and fine playback speed control.
- Added custom HEX background colour selection with readable foreground contrast.
- Added a visible end-hold segment to the image timeline.
- Kept existing project records and `.wcap` backups compatible through default-setting migration.

# Changelog

## 4.4.0 — Liquid Glass contrast fix, synchronized reveal, Motion Compare

- Set the Liquid Glass brightness optic to neutral (`0`); positive brightness had created an opaque white veil over Home surfaces.
- Kept explicit high-contrast foreground colors on creation cards, Import and bottom navigation.
- Unified the text split distance and image aperture for all 12 animation modes so every style begins with a compact word and separates only as the reveal opens.
- Added Motion Compare: four live previews of the current word, images and canvas settings; selecting a preview applies its animation style.
- Started comparisons at the first visible reveal frame and capped comparison canvases at 24 FPS / 1× DPR to reduce mobile GPU load.
- Added regression tests for animation choreography, Liquid Glass brightness, Home contrast and Motion Compare behavior.

## 4.3.0 — Contrast-safe Home, unified reveal choreography, Motion Compare

- Fixed the Liquid Glass brightness optic that had laid an opaque white veil over Home controls; the primary cards, import action and navigation now retain a dark tint with explicit high-contrast text.
- Unified the text gap and image-mask aperture on the same eased progress value for all 12 animation styles.
- Rendered each animation mask at its full design aperture and clipped it to the live gap, preventing early text separation or mask/text desynchronization.
- Added Motion Compare: four live, synchronized previews at a time using the current word, photo sequence, canvas, and motion settings; selecting a preview applies that style.
- Added regression tests for the compact-to-open text choreography and preserved capsule aperture measurements.

## 4.2.0 — Dark Liquid Glass workspace and English-only UI

- Removed the Persian interface and Persian sample-image set.
- Kept Vazirmatn/Ravi font fallbacks and Arabic-script Canvas shaping for user-authored project text.
- Rebuilt Home surfaces in a restrained dark palette to match the Editor.
- Added selective Liquid Glass materials for primary actions, import, project menus and navigation.
- Preserved a CSS frosted-material fallback for browsers without live DOM refraction.


## 4.0.0 — Independent React/TypeScript rebuild

- Rebuilt the application shell with React 19, TypeScript and Vite.
- Reworked Home into a compact creation and motion-library workspace.
- Reworked the editor around a large live preview, real image/motion tracks and a contextual tool inspector.
- Kept the deterministic Canvas 2D rendering core and 12 animation modes.
- Initially scoped the interface and sample-photo sets to English and Persian (superseded by 4.2.0 English-only UI).
- Isolated local project storage under a new V4 IndexedDB database while keeping `.wcap` import/export.
- Added test coverage for locale scope, timeline behavior and project backup integrity.

## 4.1.0 — Editor interaction and visual refinement

- Rebuilt the editor stage around the supplied frame-first mobile reference.
- Added a synchronized horizontal timeline viewport, fixed track labels, direct ruler scrubbing, draggable playhead handle, photo clip selection and a dedicated range scrubber.
- Removed the invisible full-track range overlay that blocked mobile thumbnail and track interactions.
- Kept the chronological timeline axis left-to-right for a consistent editing coordinate system.
- Reduced generic eyebrow labels, numbered decoration and repeated card actions on Home.
- Kept the canvas renderer, project storage and export pipeline unchanged.


## 4.5.0 — Motion Kit rebrand and navigation dock

- Renamed the product UI and package to Motion Kit.
- Added the supplied logo as `public/logo.png`, app icon and header/fallback lockup.
- Rebuilt bottom navigation as a four-icon outlined capsule with a separate circular create action.
- Added a real Projects destination that scrolls to the existing project library.
- Preserved the existing IndexedDB database and `.wcap` format for project and backup compatibility.

## 0.8.0 — Video Studio foundation

- Added a mobile-first video editing workspace with an independent multi-clip timeline.
- Added local video, image and audio import, project persistence, trim, split, reorder and clip speed controls.
- Added canvas ratios, fit/crop, zoom, image position, filter presets and colour adjustments.
- Added timed text overlays with typography, position, stroke and shadow controls.
- Added soundtrack volume, trim and fade controls with waveform preview.
- Added local FFmpeg WebAssembly MP4 export with progress, cancellation, media metadata verification and input size limits.
- Added Home launch and recent video project cards while preserving the original motion/reveal editor and project store.
