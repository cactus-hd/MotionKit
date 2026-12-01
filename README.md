# Motion Kit · 0.7.0

A standalone, local-first motion studio for building typographic photo-reveal animations. The interface is built with React and TypeScript; the frame renderer remains a deterministic Canvas 2D engine so preview and exports share the same composition and timing.

## Product features

- 12 reveal modes with synchronized text compression, image aperture and word separation.
- Per-project motion curve, energy, detail, angle, typography, canvas ratio and background controls, including custom HEX canvas colours.
- Typography customization: automatic or custom text colour, per-word colour overrides, italic, blur/glow/shadow/outline effects, and horizontal / vertical placement.
- Live Canvas preview, touch-first timeline with zoom and frame snapping, photo reordering, per-image crop framing, safe-area guides, and Motion Compare with four simultaneous style previews.
- Editable final-reveal hold from 0–60 seconds, playback-rate control, loop / play-once behavior, and a dedicated timing inspector.
- Motion Library with six editable starting recipes.
- Home workspace with recent projects, duplicate, rename, delete, import and portable backup.
- Editor workflow: bounded Undo/Redo history for composition, image framing and order; coalesced slider history; keyboard shortcuts; serialized IndexedDB autosave; and explicit save state.
- Quick export profiles for Reels/TikTok, portrait feed, square posts and landscape video.
- Four-destination bottom navigation (Home, Templates, Projects and Settings) plus a separate create button.
- Motion Kit brand lockup uses the supplied `public/logo.png` asset.
- IndexedDB project persistence with uploaded images, custom backgrounds and custom fonts.
- Portable `.wcap` backups, including support for existing Word & Capsule backup files.
- Export: animated GIF, WebM, MP4 (only where supported), PNG, JPEG and WebP still frames.
- English-only dark interface with selective Liquid Glass surfaces; Vazirmatn/Ravi font fallbacks remain available for Arabic-script project text.

## Requirements

- Node.js 20.19+ (or 22.12+)
- npm 10+ recommended

## Install and run

```bash
npm install
npm run dev
```

Open the local URL printed by Vite.

## Build and preview

```bash
npm run build
npm run preview
```

## Tests

```bash
npm test
```

The dependency-free Node tests cover renderer registration, synchronized reveal choreography, timeline interactions, zoom and snapping, image framing and order, undo/redo history, export profiles, duration, custom background colours, text styling and word-level colour overrides, English-only locale scope, and portable project backup round-trips.

## Architecture

```text
src/
  App.tsx                  application state, persistence and navigation
  components/
    HomePage.tsx           Home, Templates, Projects navigation and Settings screens
    EditorPage.tsx         frame-first editor and inspector
    TimelineEditor.tsx     synchronized, touch-first image timeline
    CanvasPreview.tsx      live preview driven by the shared renderer
  engine/
    text-style.js           word-level color runs, text effects and alignment helpers
    renderer.js            deterministic Canvas 2D composition and timeline
    exporter.ts            GIF, MediaRecorder video and still-image exports
    assets.ts              bundled and uploaded image/font asset loading
  data/presets.ts          motion recipes and project defaults
  animation-modes.js       12 deterministic reveal renderers
  project-store.js         IndexedDB persistence (legacy DB name retained for existing projects)
  project-backup.js        portable .wcap import/export
  i18n.ts                  English messages
  components/GlassSurface.tsx restrained wrapper around @samasante/liquid-glass
  types.ts                 shared types
public/
  logo.png                 supplied Motion Kit logo
```

## Branding and compatibility

The app is branded Motion Kit. The IndexedDB database name and `.wcap` format identifier are intentionally retained so existing local projects and Word & Capsule backups continue to open. New project and export labels use Motion Kit.

## Liquid Glass

Selected controls use [@samasante/liquid-glass](https://github.com/samasante/liquid-glass) (MIT, Sam Asante). Chrome and Edge support live DOM bending; Safari and Firefox keep the frosted tint and edge-light treatment. The UI keeps a dark translucent CSS fallback if the optical filter is unavailable.

## Local data and privacy

Projects remain in the current browser profile using IndexedDB. The app does not upload projects to a server. Clearing site data can remove saved work; export a `.wcap` backup to preserve or transfer a project.

## Deployment

The included `vercel.json` configures the Vite build output (`dist`) and static asset cache headers.
## V0.6.0 — Timing and custom canvas colour

- Added an adjustable final-reveal hold (0–60 seconds), shared by the preview, timeline and GIF/video exporters.
- Added a dedicated Timing tool with fine playback-rate control, hold presets and a live runtime estimate.
- Added custom HEX canvas backgrounds with contrast-aware text rendering.
- Extended the image track to show the final hold as a separate timeline segment.
- Older projects are migrated by merging the new defaults; existing image backgrounds and project backups remain compatible.

## V0.7.0 — Production workflow and composition tools

- Added bounded Undo/Redo history for composition settings, per-image framing and photo order; rapid slider changes are coalesced into a single history step.
- Added keyboard workflow shortcuts for playback, frame stepping, save, export, undo/redo and timeline boundaries.
- Added timeline zoom from 50% to 250%, frame snapping and drag-to-reorder image clips.
- Added per-image framing controls for horizontal/vertical crop position and zoom, persisted in IndexedDB and `.wcap` backups.
- Added safe-area and thirds guides for composition checks in the preview.
- Added four quick export profiles for common social and landscape formats.
- Serialized IndexedDB writes to prevent overlapping autosaves from racing, and limited project-list refresh to explicit saves.
- Added defensive crop normalization and accessible keyboard handling for native controls.
