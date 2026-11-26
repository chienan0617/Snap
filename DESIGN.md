---
name: CA Studio
description: Editorial Obsidian Glass darkroom interface for modern mobile and desktop photo composition.
colors:
  ground: "#0B0C10"
  surface-elevated: "#13151B"
  surface-glass: "rgba(24, 24, 28, 0.56)"
  surface-panel: "rgba(16, 17, 21, 0.78)"
  surface-active: "rgba(255, 255, 255, 0.14)"
  ink-primary: "#F4F5F7"
  ink-secondary: "#B4B8C2"
  ink-muted: "#878C99"
  accent-solid: "#F4F5F7"
  accent-on-solid: "#0B0C10"
  border-hairline: "rgba(255, 255, 255, 0.12)"
  border-specular: "rgba(255, 255, 255, 0.22)"
  danger: "#EF4444"
  guide-snap: "#F4F5F7"
typography:
  headline:
    fontFamily: "\"IBM Plex Sans\", \"Noto Sans TC\", sans-serif"
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  title:
    fontFamily: "\"IBM Plex Sans\", \"Noto Sans TC\", sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  body:
    fontFamily: "\"IBM Plex Sans\", \"Noto Sans TC\", sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  sublabel:
    fontFamily: "\"IBM Plex Sans\", \"Noto Sans TC\", sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "0em"
  label:
    fontFamily: "\"IBM Plex Sans\", \"Noto Sans TC\", sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "0.01em"
  caption:
    fontFamily: "\"IBM Plex Sans\", \"Noto Sans TC\", sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "0.01em"
  micro:
    fontFamily: "\"JetBrains Mono\", ui-monospace, monospace"
    fontSize: "0.625rem"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "0.01em"
  numeric:
    fontFamily: "\"JetBrains Mono\", ui-monospace, monospace"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "0em"
rounded:
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.accent-solid}"
    textColor: "{colors.accent-on-solid}"
    rounded: "{rounded.pill}"
    padding: "8px 16px"
  button-glass:
    backgroundColor: "{colors.surface-glass}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  panel-glass:
    backgroundColor: "{colors.surface-panel}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.lg}"
    padding: "16px"
---

# Design System: CA Studio

## Overview

**Creative North Star: "The Editorial Obsidian Darkroom"**

CA Studio is an Operate-mode creative workspace built around a single conviction: the user's photograph is the sole chromatic centerpiece. The surrounding workspace recedes into matte obsidian (`#0B0C10`), softly lit by a low-opacity ambient halo extracted directly from the active photograph. Floating tools and inspectors sit on frosted obsidian glass surfaces edged with hairline specular highlights, delivering tactile precision inspired by Apple Photos and Leica darkrooms while retaining Instagram Story immediacy on phones.

Every control speaks plain Traditional Chinese, uses crisp monochrome white and silver hierarchy, and stays completely free of decorative purple/pink AI gradients, nested card clutter, or noisy chrome.

**Key Characteristics:**
- Photo-reactive ambient darkroom glow (`opacity <= 0.18`) behind neutral obsidian surfaces.
- Two-tier frosted glass material with specular top borders (`backdrop-filter: blur(20px–28px) saturate(160%)`).
- Monochrome white/silver active pills and crisp tabular numerals for measurements.
- Dual-device fluency: Instagram-style right-edge circular glass rail on mobile (`< 768px`), three-zone studio workbench on desktop (`>= 768px`).

## Colors

The palette is intentionally achromatic so the user's image and extracted swatch chips carry all emotional color.

### Primary
- **Studio Ivory White** (`#F4F5F7`): Primary action buttons (Export, Confirm), active capsule indicators, and high-emphasis typography. Paired with **Obsidian Ground** (`#0B0C10`) text for maximum clarity.

### Neutral
- **Obsidian Ground** (`#0B0C10`): Root studio canvas backdrop and deep viewport surround.
- **Elevated Slate** (`#13151B`): Fallback surface when backdrop blur is unavailable and subtle recessed input wells.
- **Floating Glass** (`rgba(24, 24, 28, 0.56)`): Mobile circular controls, desktop top bar, and left tool rail.
- **Inspector Glass** (`rgba(16, 17, 21, 0.78)`): Desktop right inspector panel, mobile bottom sheets, and export modal.
- **Active Glass Capsule** (`rgba(255, 255, 255, 0.14)`): Selected tool pills, segmented tab indicator, and pressed states.
- **Primary Ink** (`#F4F5F7`): Panel titles, control labels, active icons (`>= 15:1` contrast).
- **Secondary Ink** (`#B4B8C2`): Descriptions, unselected tool labels, secondary metadata (`>= 8.5:1` contrast).
- **Muted Ink** (`#878C99`): Disabled indicators and Phase 2 preview badges (`>= 5.1:1` contrast).
- **Hairline Border** (`rgba(255, 255, 255, 0.12)`): Structural glass boundaries and dividers.
- **Specular Highlight** (`rgba(255, 255, 255, 0.22)`): Top inset rim on floating glass controls and focused input edges.
- **Destructive Red** (`#EF4444`): Trash dropzone active state and delete actions only.

### Named Rules
**The Photo-Only Color Rule.** Chrome never introduces purple, violet, neon cyan, or multi-stop decorative gradients. Color enters the interface solely through the user's photograph, its extracted ambient glow (capped at `0.18` opacity), and the live color swatch chips.

**The Contrast Floor Rule.** Every readable label on dark glass maintains at least `4.5:1` contrast; never drop body or helper text below `#878C99`.

## Typography

**UI Sans:** `"IBM Plex Sans", "Noto Sans TC", sans-serif`
**Measurements & Ratios:** `"JetBrains Mono", ui-monospace, monospace` (strictly with `font-variant-numeric: tabular-nums` for percentages, dimensions, zoom levels, and font sizes)

**Character:** Crisp geometric Latin paired with clean Traditional Chinese strokes; tabular monospace reserved strictly for numeric instrumentation, never decorative captions.

### Hierarchy
- **Title** (`600`, `15px`, `1.35`): Inspector section headers, modal headers, empty-state headline.
- **Body** (`400`, `14px`, `1.5`): Control copy, preview hints, error guidance.
- **Label** (`500`, `12px`, `1.3`): Tool rail captions, slider field labels, segmented pills.
- **Numeric** (`500`, `12px`, `1.2`, tabular-nums): `9:16`, `1080 × 1920`, `72%`, `48px`.

### Named Rules
**The No-Eyebrow Rule.** Section headers stand directly on their own weight without tracked-out uppercase kickers or `01 / 02` prefixes above them.

## Layout

- **Desktop (`>= 768px`)**: Fixed full-viewport app shell (`100dvh`, zero page scroll). Top bar (`56px` height) spans full width; below it a three-column flexbox workspace: left vertical tool rail (`76px`), centered interactive canvas stage (`flex-1`, generous darkroom breathing room), and right dynamic inspector (`312px` fixed width, internal vertical scroll with slim dark scrollbar).
- **Mobile (`< 768px`)**: Full-bleed edge-to-edge canvas stage (`100dvh`) respecting `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)`. Floating compact top bar (brand mark, Undo/Redo, Export), right-edge vertical stack of `44×44px` circular glass tool buttons (`gap-2`), and slide-up glass bottom sheet for active tool controls that never traps or clips the viewport.
- **Spacing Rhythm**: Strict 4px/8px grid (`4px`, `8px`, `12px`, `16px`, `24px`).

## Elevation & Depth

Depth is communicated through **two-tier translucent glass stacking, specular top borders, and soft downward ambient shadows**—never hard offset borders or zero-offset neon halos.

### Shadow Vocabulary
- **Canvas Stage Shadow** (`0 24px 64px -16px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(255, 255, 255, 0.08)`): Anchors the active composition frame cleanly against the ambient obsidian background.
- **Floating Control Shadow** (`0 8px 28px -8px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.14)`): Lifts circular mobile buttons, floating capsules, and popovers above the canvas.
- **Modal Depth Shadow** (`0 32px 80px -20px rgba(0, 0, 0, 0.85), inset 0 1px 0 rgba(255, 255, 255, 0.16)`): Isolates the Export Modal over its dimmed backdrop scrim (`rgba(5, 6, 9, 0.72)`).

## Shapes

- **Pill (`9999px`)**: Primary Export CTA, mobile circular tool buttons, ratio capsules, active tab toggles.
- **Medium Radius (`12px`)**: Glass buttons, filter thumbnails, tool rail tiles, segmented containers.
- **Large Radius (`16px–24px`)**: Inspector panels, empty upload zone, export modal, mobile bottom sheet top corners (`24px 24px 0 0`).
- **One-Pixel Perimeter**: All glass containers use a uniform `1px` perimeter stroke (`rgba(255, 255, 255, 0.12)`); never place a thick accent bar on only one edge.

## Components

### Buttons
- **Shape:** Full pill (`9999px`) for primary/circular icon controls; `12px` radius for inspector actions.
- **Primary:** Solid `#F4F5F7` fill with `#0B0C10` text (`font-weight: 600`), subtle opacity shift (`0.9`) on hover and `scale(0.98)` on press (`160ms cubic-bezier(0.22, 1, 0.36, 1)`).
- **Glass Secondary:** `rgba(255, 255, 255, 0.06)` fill, `1px solid rgba(255, 255, 255, 0.12)` border, hover raises fill to `rgba(255, 255, 255, 0.12)`.
- **Focus:** `2px solid #F4F5F7` with `2px` offset via `:focus-visible`.

### Tool Rail & Mobile Circular Dock
- Consistent `Lucide React` icons (`18px–20px`, `strokeWidth={1.75}`), `aria-hidden="true"` when accompanied by visible labels, explicit `aria-label` and `aria-pressed` on icon-only controls.
- Phase 2 preview tools (Stickers, Brush, Drafts) render at `opacity: 0.65` with a micro `P2` tag and open a clear, non-broken preview popover on click.

### Sliders & Numeric Controls
- Minimal hairline track (`4px` height, `rgba(255,255,255,0.16)`), crisp `#F4F5F7` active fill and circular thumb (`16px` desktop / `20px` mobile), paired with tabular monospace numeric readout.

### Browser Surfaces
- Custom `::selection` (`rgba(244, 245, 247, 0.22)`), crisp `#F4F5F7` text caret, `6px` transparent-track dark scrollbars.

## Do's and Don'ts

### Do:
- **Do** keep `44×44px` minimum hit targets and `8px` spacing between all mobile controls.
- **Do** guard every keyboard shortcut and Enter handler with `!e.isComposing && e.keyCode !== 229` for Traditional Chinese IME safety.
- **Do** respect `prefers-reduced-motion: reduce` by collapsing non-essential transitions and ambient glow animations.
- **Do** provide single-pointer button/slider alternatives (Fit/Fill, Center, Rotate, Nudge) alongside canvas drag gestures.

### Don't:
- **Don't** use purple, violet, pink, or iridescent AI-style gradients on any UI button, card, or background chrome.
- **Don't** use emoji as structural icons; every icon must come from Lucide React or the official `CA_logo` SVG.
- **Don't** place the `CA` watermark onto the editable Fabric canvas; it exists strictly in the offscreen export pipeline.
- **Don't** nest bordered glass cards inside bordered glass cards.
