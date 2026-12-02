# Motion Kit · 0.8.0

A local-first motion design and mobile video-editing studio. The original typographic photo-reveal editor remains available, and Video Studio adds a separate FFmpeg-powered editing workflow. The interface uses React and TypeScript; the original reveal renderer remains a deterministic Canvas 2D engine.

## Video Studio (0.8.0)

Motion Kit now includes a mobile-first, local video editor alongside the original motion/reveal editor. Open **Video Studio** from Home to import video, images and one music track; trim and split clips; reorder clips; adjust clip speed, crop, filters, colour, volume and text overlays; then export a verified MP4 with FFmpeg WebAssembly.

### Requirements and first run

- Node.js 22.12 or newer (Vite 8 requirement).
- Run `npm install`, then `npm run dev`. The install hook copies the single-thread FFmpeg core assets from `@ffmpeg/core` into `public/ffmpeg`.
- On first export, the browser loads the local FFmpeg core. The source media stays on the device; the WASM engine is downloaded from the app origin.
- Browser editing is memory intensive. The editor limits imported file size and uses a lower total input budget on phones. Start with 480p/720p and short clips on mobile.
- Export currently renders MP4 (H.264/AAC). Codec support depends on the FFmpeg core build and the browser used to verify playback.

### Video Studio capabilities

- Sequential multi-clip video/image timeline, trim in/out, split, reorder, and constant speed control (0.25×–4×).
- A soundtrack/voice-over track with trim, volume, fade in/out and waveform preview.
- Text overlays with timing, position, colour, font size, weight, italic, alignment, stroke and shadow.
- Crop/fit, aspect ratios, zoom and per-clip image position.
- Eight filter presets plus brightness, contrast and saturation controls.
- Local IndexedDB project storage and MP4 export through FFmpeg WASM.

### Current Video Studio scope

This is the first functional Video Studio foundation, not yet a full InShot replacement. The primary picture track is sequential (video and still-image clips); it supports trim, split, reorder and constant clip speed. There is one music/voice-over track and timed text overlays. Variable speed-ramp curves, transitions, multiple simultaneous video/PIP tracks, keyframe animation, multi-track audio and advanced audio mixing are not included in this release. They should be added as explicit timeline features rather than presented as controls that do not affect the render.

The original Motion/Reveal editor remains available. Video Studio is a separate project type and uses its own IndexedDB database so existing reveal projects are not modified.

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

- Node.js 22.12 or newer (the repository `.nvmrc` selects 22.16.0).
- npm 10+ recommended.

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
  video/
    model.ts               clip timeline, trim/split, timing and normalization
    store.ts               local video-project IndexedDB store
    ffmpeg-engine.ts       local FFmpeg processing and verified MP4 export
  types.ts                 shared types
scripts/
  copy-ffmpeg-core.mjs     copies the installed FFmpeg core into public/ffmpeg
public/
  logo.png                 supplied Motion Kit logo
```

## Branding and compatibility

The app is branded Motion Kit. The IndexedDB database name and `.wcap` format identifier are intentionally retained so existing local projects and Word & Capsule backups continue to open. New project and export labels use Motion Kit.

## Liquid Glass

Selected controls use [@samasante/liquid-glass](https://github.com/samasante/liquid-glass) (MIT, Sam Asante). Chrome and Edge support live DOM bending; Safari and Firefox keep the frosted tint and edge-light treatment. The UI keeps a dark translucent CSS fallback if the optical filter is unavailable.

## Local data and privacy

Projects remain in the current browser profile using IndexedDB. The app does not upload projects to a server. Video files are processed locally in the browser. Clearing site data can remove saved work; export a `.wcap` backup for the original Reveal projects. Video Studio projects currently remain in their own local IndexedDB store; portable video-project backup is not included yet.

## Deployment

The included `vercel.json` configures the Vite build output (`dist`) and static asset cache headers. The FFmpeg core assets are generated from the installed npm package during `postinstall`, `predev` and `prebuild`; do not commit generated `public/ffmpeg` files unless you have reviewed the applicable FFmpeg licensing requirements.
## V0.6.0 — Timing and custom canvas colour

- Added an adjustable final-reveal hold (0–60 seconds), shared by the preview, timeline and GIF/video exporters.
- Added a dedicated Timing tool with fine playback-rate control, hold presets and a live runtime estimate.
- Added custom HEX canvas backgrounds with contrast-aware text rendering.
- Extended the image track to show the final hold as a separate timeline segment.
- Older projects are migrated by merging the new defaults; existing image backgrounds and project backups remain compatible.

## V0.8.0 — Production workflow and composition tools

- Added bounded Undo/Redo history for composition settings, per-image framing and photo order; rapid slider changes are coalesced into a single history step.
- Added keyboard workflow shortcuts for playback, frame stepping, save, export, undo/redo and timeline boundaries.
- Added timeline zoom from 50% to 250%, frame snapping and drag-to-reorder image clips.
- Added per-image framing controls for horizontal/vertical crop position and zoom, persisted in IndexedDB and `.wcap` backups.
- Added safe-area and thirds guides for composition checks in the preview.
- Added four quick export profiles for common social and landscape formats.
- Serialized IndexedDB writes to prevent overlapping autosaves from racing, and limited project-list refresh to explicit saves.
- Added defensive crop normalization and accessible keyboard handling for native controls.
