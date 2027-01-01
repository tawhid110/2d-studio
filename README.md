<p align="center">
  <img src="public/icon.svg" alt="2D Forge icon" width="88" height="88" />
</p>

<h1 align="center">2D Forge</h1>

<p align="center">
  <strong>100% local-first, zero-WebGL Pure-2D Canvas &amp; 2.5D software-projected kinetic motion graphics studio — built as an installable offline PWA for mobile and desktop.</strong>
</p>

<p align="center">
  Paste a compact DSL (or JSON) script → Preview deterministically at 60 FPS → Export hardware-accelerated MP4/WebM with procedural SFX &amp; audio directly on your device.
</p>

---

## Screenshots

### Desktop Studio Preview (16:9) & Mobile Vertical Reel (9:16)

| Desktop Preview (`1920×1080`) | Mobile Preview (`390×844` · `1080×1920`) |
| :---: | :---: |
| <img src="docs/screenshots/02-preview-desktop.png" alt="2D Forge Desktop Preview showing 2.5D octahedron, syntax-highlighted code block, arc gauge, timeline scrubber, and Export MP4 bar" width="600" /> | <img src="docs/screenshots/04-mobile-preview.png" alt="2D Forge Mobile Preview showing vertical 9:16 paper editorial theme with audio bars, animated counter, and split compare widget" width="230" /> |

### Clean Paste-First Boot Screen & Built-In Master AI Spec Guide

| Paste-First Boot Screen | Built-In Master AI Spec Guide (`2d-forge-ai-guide.md`) |
| :---: | :---: |
| <img src="docs/screenshots/01-boot-paste.png" alt="2D Forge clean paste-first input screen with Paste, Clear, and Render Preview buttons" width="440" /> | <img src="docs/screenshots/03-ai-guide-modal.png" alt="Master AI Spec Guide modal with one-click Copy Guide and Download .md actions" width="440" /> |

---

## How to Use (30-Second Workflow)

1. **Generate a Script with Any AI (or Write Your Own)**
   - Tap **`AI Guide`** in the top bar and click **`Copy Guide`** (or **`Download .md`**).
   - Paste `2d-forge-ai-guide.md` into ChatGPT, Claude, Gemini, or any LLM and ask for a video (e.g., *"Create a 5-second vertical tech explainer comparing V1 vs V2 with 2.5D geometry and SFX"*).
   - Copy the generated `dsl` code block (outer markdown fences like ```` ```dsl ```` are automatically stripped).

2. **Paste & Preview**
   - Tap **`Paste`** (or paste directly into the box) and hit **`Render Preview`**.
   - Scrub frame-by-frame, toggle **`9:16`** / **`16:9`**, switch preview quality (**`Eco`** / **`Auto`** / **`High`**), toggle audio mute, or enable the **`Debug`** overlay to inspect safe zones and bounding boxes.
   - If a script has syntax or layout issues, 2D Forge shows exact line-numbered diagnostics plus a one-click **Copy AI Repair Prompt** button.

3. **Add Local Images & Background Audio *(Optional)***
   - Tap **`Assets`** in the top bar to upload local **PNG, WebP, or SVG** images and **MP3 / WAV / OGG / M4A** background audio tracks.
   - Copy the short `assetId` pill and reference it in your script with `IMAGE asset=<id>` or `AUDIO_TRACK asset=<id>`. Everything stays 100% in local device memory—nothing is ever uploaded to a server.

4. **Export MP4 / WebM On-Device**
   - Tap **`Export MP4`** (or open the settings icon next to it to customize resolution, FPS, codec/container, or audio).
   - Export runs off the main thread in a Web Worker using WebCodecs + `mediabunny` (`OPFS` streaming with safe RAM fallback) so mobile phones stay responsive.

---

## Quick Start: Copy-Paste Demo Script

Paste this directly into 2D Forge and click **Render Preview**:

```dsl
VIDEO 1080x1920 "Kinetic 2.5D Hook" fps=30 theme=warm_sunset seed=404
SCENE "BuildUp" duration=2.8 theme=warm_sunset backdrop=gradient_mesh header="PURE 2.5D MOTION" caption="Zero WebGL · 100% Canvas 2D"
  CAMERA zoom=1.0->1.06@0..2.8:easeInOutCubic rotation=-2->2@0..2.8:easeInOutCubic
  SFX t=0.1 kind=riser volume=0.45
  SOLID25D octahedron x=0.28->0.5@0..1.2:easeOutQuart y=0.33->0.37@0..1.2:easeOutQuart size=0.16 rotX=0.3->2.2@0..2.8 rotY=0.4->3.6@0..2.8 color="#F59E0B" edgeColor="#FEF3C7"
  STACK column x=0.5 y=0.66 w=0.82 h=0.25 gap=0.025 align=center justify=center
    TEXT "60 FPS ON MOBILE" maxW=0.76 fontSize=0.042 color="#FFFBEB"
    TEXT "DETERMINISTIC MP4" maxW=0.76 fontSize=0.036 color="#FDE68A"
  END_STACK
SCENE "Drop" duration=2.6 theme=warm_sunset backdrop=gradient_mesh transition=zoom_punch header="DROP THE BEAT" caption="Built for 8GB Android Chrome"
  CAMERA zoom=1.08->1.0@0..0.8:easeOutExpo shake="0.05,0.35,0.012,18"
  SFX t=0.05 kind=bass_drop volume=0.55
  SFX t=0.55 kind=accent volume=0.4
  FX starburst x=0.5 y=0.47 r=0.26 color="#F59E0B" startSec=0.05 duration=1.4 count=14
  SOLID25D box x=0.5 y=0.45 size=0.17 rotX=0.4->2.8@0..2.6 rotY=0.5->4.2@0..2.6 color="#FB7185" edgeColor="#FFF1F2"
  TEXT "RENDER READY" x=0.5 y=0.69 fontSize=0.052 scale="spring(0.75->1.0@0.15,240,16)" color="#FFFBEB"
```

> Full syntax, animation expressions (`->`, `ease()`, `spring()`, `keyframes()`), all 17 layer types, and 4 complete examples are documented in [`src/docs/2d-forge-ai-guide.md`](src/docs/2d-forge-ai-guide.md) and accessible anytime from the in-app **AI Guide** button.

---

## Install as a PWA (Offline App)

2D Forge ships with a Web App Manifest, custom adaptive/maskable icons, and an offline-first Service Worker (`public/sw.js`) so you can install it to your home screen and render/export videos **with zero internet connection**.

### Android (Chrome / Edge / Brave)
1. Open the hosted 2D Forge URL in Chrome on Android.
2. Tap the green **`Install`** button in the top header (or open Chrome's **`⋮`** menu → **Add to Home screen / Install app**).
3. Launch **2D Forge** from your home screen in full-screen standalone mode.

### iOS / iPadOS (Safari)
1. Open 2D Forge in **Safari**.
2. Tap the **`Install`** pill in the header for guided instructions, or tap Safari's **Share** (`↑`) button → **Add to Home Screen** → **Add**.

### Desktop (Chrome / Edge)
1. Click the **`Install`** pill in the top bar (or the install icon in the browser address bar).
2. 2D Forge opens in its own dedicated window and works offline.

---

## Key Capabilities

- **Zero WebGL, Pure Canvas 2D + 2.5D Software Projection:** Renders crisp 2D motion graphics, tilted 2.5D cards (`PLANE25D`), and lit polyhedra (`SOLID25D`: `box`, `prism`, `octahedron`, `frustum`) using pure `CanvasRenderingContext2D` / `OffscreenCanvasRenderingContext2D`.
- **100% Deterministic Engine:** `evalSceneAt(doc, t)` and `drawEvaluatedFrame(ctx, frame)` are pure functions of time `t`—scrubbing, preview playback, and MP4 export produce frame-accurate identical output.
- **17 First-Class Layer Types:** `BACKGROUND`, `GROUP`, `STACK`, `TEXT`, `SHAPE`, `WAVE`, `RIG`, `PLANE25D`, `SOLID25D`, `COUNTER`, `CALLOUT`, `FX`, `MOCKUP`, `CODE_BLOCK`, `SPEECH_BUBBLE`, `GAUGE`, `SPLIT_COMPARE`, and `IMAGE`.
- **5 Built-In Visual Themes & 7 Backdrops:** `dark_slate`, `paper_editorial`, `manga_ink`, `terminal_dark`, `warm_sunset` plus procedural grids, dot matrices, speed lines, and gradient meshes.
- **12 Procedural SFX + Local Audio Mixing:** Zero-dependency 48 kHz deterministic audio synthesis (`kick`, `pulse`, `chime`, `whoosh`, `accent`, `impact`, `pop`, `tick`, `riser`, `bass_drop`, `glitch`, `ding`) mixed with optional uploaded `AUDIO_TRACK` background music, `masterVolume`, and a peak soft limiter.
- **Bundled Multilingual Typography:** Ships locally bundled `Space Grotesk`, `Inter`, and `Noto Sans Bengali` WOFF2 fonts for crisp English and বাংলা rendering offline.
- **Lossless Schema v1 → v2 Auto-Migration:** Existing Schema v1 JSON scripts validate, auto-migrate, and render identically with zero breaking changes.
- **Mobile Memory Discipline:** Tracks `ImageBitmap`, audio PCM, and canvas buffers through `ResourceLedger` with automatic disposal on eviction.

---

## Architecture

```text
2d-studio/
├── index.html                  # App entry + PWA manifest & iOS standalone meta tags
├── public/
│   ├── manifest.webmanifest    # Web App Manifest (standalone, relative subpath safe)
│   ├── sw.js                   # Offline-first Service Worker (shell + asset caching)
│   ├── icon.svg                # Brand vector icon
│   ├── pwa-192x192.png         # Standard PWA icon (192×192)
│   ├── pwa-512x512.png         # Standard PWA icon (512×512)
│   ├── pwa-maskable-512x512.png# Android adaptive maskable icon (safe-zone padded)
│   └── apple-touch-icon.png    # iOS Home Screen icon (180×180)
├── docs/screenshots/           # README UI & mobile preview captures
└── src/
    ├── main.tsx                # React bootstrap + Service Worker registration
    ├── App.tsx                 # Top-level minimal paste-first studio shell
    ├── core/                   # 100% pure, React/DOM-free engine (schema, evaluate, layout, render, audioCues, ledger)
    ├── dsl/                    # 100% pure DSL lexer, parser, layerBuilders, valueParsers, decompiler, errorReport
    ├── export/                 # Off-thread Web Worker MP4/WebM export (mediabunny) + streaming PCM synthAudio
    ├── docs/                   # Master AI Spec Guide markdown (bundled for in-app modal)
    ├── ui/                     # StagePreview, ExportPanel, sfxPreview
    ├── features/
    │   ├── studio/             # Paste input view, header, diagnostics banner, script compiler
    │   ├── assets/             # Local PNG/WebP/SVG + audio upload registry & drawer
    │   ├── guide/              # Master AI Spec Guide modal (copy/download)
    │   └── pwa/                # Install prompt hook/button, offline indicator, SW registration
    └── __tests__/              # Vitest unit, migration, layout, DSL, and snapshot suites
```

---

## Local Development

### Prerequisites
- Node.js 20+ (or Bun 1.2+)

### Commands

```bash
# Install dependencies
npm install

# Start development server on http://localhost:3000
npm run dev

# Run TypeScript type check
npx tsc --noEmit

# Run full Vitest test suite
npm test

# Build production bundle (outputs to dist/)
npm run build

# Preview production build locally (recommended for testing PWA offline install)
npm run preview
```

### Deploying to GitHub Pages
This repository includes `.github/workflows/deploy-pages.yml` configured to build with `VITE_BASE_PATH` and deploy `dist/` automatically. All PWA asset paths (`./manifest.webmanifest`, `./sw.js`, and `./pwa-*.png`) use relative `./` URLs so installation works both at custom root domains and at `https://<username>.github.io/<repo>/` subpaths.
