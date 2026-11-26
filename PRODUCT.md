# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React 19 + TypeScript + Vite + Tailwind CSS v4 (`@tailwindcss/vite`) + Fabric.js v7 + Lucide React + node-vibrant + Zustand + Zundo + perfect-freehand + idb-keyval. Pure static frontend SPA deployable to Vercel, Cloudflare Pages, or GitHub Pages with zero backend dependency and zero AI/ONNX/WASM bundles through Phase 2.

## Users

Social visual creators, photographers, and everyday mobile/desktop users preparing Instagram Stories, portrait posts, and branded photo layouts in Traditional Chinese (zh-TW) and English. They work both one-handed on phones (`< 768px`, iOS Safari / Android Chrome) and in wide desktop browsers (`>= 768px`).

## Product Purpose

CA Studio is an extensible modern photo creation platform combining Instagram Story-level immediacy with darkroom-grade visual polish and automatic, unobtrusive CA brand watermarking on export. Success in Phase 1 means opening the app straight into the studio canvas, importing or starting a layout in seconds, composing filters, smart backgrounds, and Traditional Chinese text with zero IME glitches, and exporting high-resolution watermarked assets cleanly on both phone and desktop.

## Positioning

A zero-friction darkroom photo studio in the browser that reacts visually to the user's own photograph (photo-extracted dual-tone smart background, coordinated color swatches, subtle ambient darkroom glow) while enforcing a clean, non-removable, luminance-adaptive vector `CA` watermark strictly inside the offscreen export pipeline so the editing canvas remains uncluttered.

## Operating Context

- **Studio-First Entry**: Opens directly into the canvas stage with drag-and-drop, file picker, clipboard paste (`Ctrl/Cmd+V`), and a "Start from blank gradient canvas" option. Base photos can be replaced anytime without losing text or filter settings.
- **Dual-Device Adaptation**:
  - Mobile (`< 768px`): Full-bleed canvas, right-edge circular glass tool rail, bottom sliding glass sheets, left vertical font-size slider during text editing, pinch/drag gestures, and drag-to-bottom-trash deletion.
  - Desktop (`>= 768px`): Minimal glass top bar (brand mark, aspect ratio selector, Undo/Redo, Phase 2 drafts preview, Export), left vertical tool rail, wheel-zoom/pan central stage, right dynamic glass inspector, and full keyboard shortcuts (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`, `Delete`, arrow nudging).
- **Phased Roadmap**: Phase 1 + Phase 2 live as a complete offline-first creative platform (including Sticker Registry, PiP clip masks, `perfect-freehand` brush, 6 tone adjustments, unified layer management, and `idb-keyval` IndexedDB auto-save drafts). Zero ONNX/WASM AI models in Phase 1–2 bundles.

## Capabilities and Constraints

- **Canvas Ratios**: `9:16` (default IG Story), `4:5`, `1:1`, `16:9`, and `Original`. Main photo defaults to Contain (revealing smart extracted dual-tone gradient) with free transform plus one-click Cover, Contain, Reset, and corner radius controls.
- **Smart Backgrounds**: Auto-extracted dual-tone gradient (`node-vibrant`), solid color, custom dual-tone gradient, and Gaussian-blurred extended source photo.
- **Typography & Traditional Chinese IME**: 5 curated TC/Latin Google Fonts pairings loaded on demand with `document.fonts.ready` guard; 4 IG-style treatments (plain, solid rounded pill, frosted glass pill, neon/outline); synchronized DOM overlay text editor to guarantee bug-free Zhuyin/Cangjie IME composition; 6–8 photo-extracted coordinated swatches + canvas pixel eyedropper.
- **Non-Destructive Filters**: Original + 8 modern preset filters with `0–100%` intensity slider and consistent Canvas2D/WebGL output.
- **Export & Mandatory Watermark**: Glass export modal showing live watermarked preview, PNG / JPEG (92%), 1x (1080p short edge) / 2x (capped at ≤16MP for iOS Safari safety), Download, Clipboard Copy, and Web Share API on supported mobile browsers.
- **Language**: Pure Traditional Chinese (zh-TW) UI copy.

## Brand Commitments

- **Brand Name**: CA Studio.
- **Official Vector Mark**: `src/assets/ca-logo.svg` imported directly from the user's `CA_logo (1).svg` (`1254×1254` white geometric CA monogram on `#000000`).
- **UI & Favicon Treatment**: Preserves the original rounded black square badge with hairline glass border.
- **Export Watermark Treatment**: Strips the black square `<rect>` and renders strictly the transparent `CA` monogram vector paths at bottom-right (`9.5%` of short edge width, `3.5%` margin, `0.28` opacity), automatically adapting to pure white or deep charcoal with subtle contrast shadow based on bottom-right corner luminance. Mandatory and non-removable.

## Evidence on Hand

- `src/assets/ca-logo.svg` (copied verbatim from `C:\Users\jimmy\Downloads\CA_logo (1).svg`).
- Product plan from Google Drive (`Ca Studio Photo Platform Plan.md`) and 9 confirmed user decisions from `/grill-me`.
- No user testimonials, marketing statistics, or third-party client photography exist; never fabricate any.

## Product Principles

1. **The photograph is the only color hero** — studio chrome stays neutral obsidian and monochrome white/silver so editing judgment is never biased.
2. **Zero friction from open to export** — Studio-First entry, instant smart gradient generation, and live watermarked preview before saving.
3. **Native Traditional Chinese craft** — IME composition must never duplicate characters, misplace candidate windows, or drop fonts on export.
4. **Extensible by architecture, honest in scope** — Registries and StorageAdapter interfaces prepare Phases 2–4 cleanly while clearly labeling preview slots.

## Accessibility & Inclusion

- WCAG AA contrast (`>= 4.5:1` for normal text, `>= 3:1` for UI controls/icons) across all dark glass surfaces.
- Mobile touch targets `>= 44×44px` with `>= 8px` spacing and full safe-area inset compliance.
- WCAG 2.2 AA single-pointer button/slider/keyboard alternatives alongside drag and pinch interactions.
- Full `prefers-reduced-motion` support and keyboard-visible focus rings.
