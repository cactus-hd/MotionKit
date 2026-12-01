# Motion Kit — Design direction (0.7.0)

Motion Kit is a focused, dark typographic motion workspace. The supplied monochrome logo is the visual mark; avoid generating replacement marks or introducing unrelated accent colors.

## Workspace principles

- The Canvas renderer remains the single source of truth for preview and exports. UI controls must update project data consumed by that renderer; avoid visual-only controls.
- Keep the preview visually dominant. Inspector panels should be contextual and compact, with clear active states and no decorative card stacks.
- The bottom navigation is a compact mobile dock: an outlined glass capsule with four destinations (Home, Templates, Projects, Settings) and a separate circular create action.
- Use Liquid Glass selectively. Keep contrast explicit, keep photo previews unfiltered, and preserve a readable dark CSS fallback when optical bending is unavailable.
- Preserve keyboard access and native focus behaviour. Shortcuts must not hijack buttons, links, text inputs, selects, or editable content.

## Editing workflow

- Timeline is a chronological, left-to-right coordinate system, including in RTL-authored text projects.
- Zoom and snapping must affect timeline interaction only; they must not alter the actual composition duration or playback timing.
- Image ordering and per-image framing are project data shared by preview, timeline, persistence and export.
- Safe-area / thirds guides are preview overlays only and must never enter exported pixels.
- Undo/Redo is bounded and coalesces continuous slider changes. Current history scope covers composition settings, image framing and image ordering; binary asset upload/removal and export-only settings are outside the history stack.
- Autosaves are serialized so overlapping writes cannot reorder the latest project state.

## Export and templates

- Social export profiles are starting points, not forced presets: selecting one updates canvas ratio, resolution and frame rate while retaining the selected format and quality.
- Keep user project data local in IndexedDB. `.wcap` backup is the portable boundary for moving projects between browser profiles.
- New features should extend existing project defaults and normalize older projects rather than requiring destructive database migrations.
