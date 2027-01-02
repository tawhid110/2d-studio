# 2D Forge v2 — Publishable Mobile-First Studio Roadmap

This document tracks the step-by-step upgrade of **2D Forge** into a publishable, mobile-first code-to-animation studio.

---

## Step 1: DSL v2 Motion Shorthands & Built-in Vector Icons
- [x] Add one-word entrance/exit motion shorthands (`enter=pop|slide_up|slide_down|slide_left|slide_right|fade|zoom`, `exit=fade|pop|slide_down|slide_up`, plus optional `enterDur` / `exitDur`) in `src/dsl/layerBuilders.ts`, `src/dsl/types.ts`, and `src/dsl/motionPresets.ts` (compiles cleanly into standard `SceneDocument` keyframes without breaking `SCENE_SCHEMA_VERSION` or existing tests).
- [x] Add built-in crisp vector `ICON` directive (e.g. `ICON rocket x=0.5 y=0.5 size=0.14 color="#F59E0B"`) supporting 16 creator icons (`rocket`, `bolt`, `heart`, `star`, `check`, `play`, `code`, `flame`, `globe`, `music`, `sparkles`, `lock`, `bell`, `trophy`, `arrow_up`, `phone`) backed by deterministic Pure-2D Canvas paths in `src/core/icons.ts` and `src/core/render.ts`.
- [x] Update `src/docs/2d-forge-ai-guide.md` and add Vitest unit tests covering `enter`/`exit` compilation and `ICON` evaluation/rendering.

## Step 2: Mobile-First Hybrid Touch + Code Studio
- [x] Upgrade app navigation into a responsive mobile-first studio shell (`max-w-7xl` 2-column desktop split + thumb-zone mobile bottom tab bar: `Studio`, `AI`, `Feed`, `Projects`, keeping mobile sticky height compact and all touch targets `>= 44px`).
- [x] **Pinned Live Mini-Preview** while editing code on phones (collapsible toggle) so edits update the canvas live without switching views; side-by-side canvas + editor on desktop.
- [x] **Mobile Quick-Insert Snippet Bar** in `CodeInputView`: one-tap insertion chips (`+ SCENE`, `+ TEXT`, `+ SHAPE`, `+ ICON`, `+ GROUP`, `enter=pop`, `->`, easing picker, color swatch picker) plus tap-to-jump line navigation for DSL errors.
- [x] **Interactive Tap-to-Edit Canvas (`StagePreview`)**: tap any rendered layer on the canvas to select it with a clean selection overlay, drag to reposition (`x`/`y`), adjust `scale` / `rotation` / `text` in a compact floating inspector, and sync changes cleanly back to the DSL source.

## Step 3: Compact Touch Timeline, Beat-Tap Markers & Kinetic Captions
- [x] Build modular `src/features/timeline/` with a collapsible visual timeline below the stage: scene blocks (tap to jump, reorder, or adjust duration), layer `start..end` bars, and `SFX` cue markers.
- [x] **Tap-to-Beat Marker Tool**: play the animation/audio and tap the beat pad to stamp `SFX` / beat cues at exact timestamps into the active scene.
- [x] **Kinetic Captions & Phone Voiceover**: paste a short script (or record microphone voiceover on phone into local `LocalAssetRegistry`) to auto-generate timed word-by-word highlight captions (`Karaoke` style) in DSL.

## Step 4: Built-In AI Prompt-to-DSL & Self-Healing Copilot
- [x] Add Express full-stack `server.ts` (`"dev": "tsx server.ts"`, `"start": "node server.ts"`) mounting Vite middleware in dev and static `dist/` in production.
- [x] Implement server-side `/api/ai/generate-dsl` and `/api/ai/fix-dsl` using `@google/genai` `ai.interactions.create({ model: 'gemini-helium', store: false })` grounded with `2d-forge-ai-guide.md`.
- [x] Build `src/features/copilot/` UI tab with natural-language prompt box, aspect/style presets, Quick Remix Chips (*"Make it snappier"*, *"Switch to 9:16"*, *"Add camera punch + SFX"*, *"Add kinetic captions"*), and automatic `checkSceneLayout` self-healing loop.

## Step 5: Shareable Remix Links, Mobile Export Polish & Cloud Sync / Feed
- [x] **Instant Share & Remix URLs**: encode/decode DSL scripts in URL hash (`#remix=...`) so anyone can open a link on their phone, watch immediately, and tap **Remix Code** (zero-login instant sharing).
- [x] **Projects Library (`src/features/projects/`)**: wire local IndexedDB saved projects UI (save, rename, duplicate, delete, load, `.2dforge.json` import/export) into the `Projects` tab.
- [x] **Mobile Export & PWA Polish**: add Screen Wake Lock during export, resolution/format presets (`720p Fast`, `1080p Crisp`, `WebM`, `PNG Thumbnail`), Native Mobile Share Sheet (`navigator.share` with video file), and mobile safe-area + haptic polish.
- [x] **Cloud Accounts & Live Community Remix Feed (Firebase Auth + Firestore)**: provision Firebase via user confirmation, add Google Login, cross-device project sync, and a public Reels-style Community Remix Feed where every creation has a live animated canvas preview and **Remix Code** button.
