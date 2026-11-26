import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, beforeEach } from 'vitest';
import {
  buildWatermarkSvgString,
  computeRelativeLuminance,
  computeWatermarkLayout,
  resolveWatermarkTheme,
} from '../constants/watermarkLogo';
import { interpolateRecipe } from '../engine/filterPipeline';
import { snapNormalizedPosition, snapRotationAngle } from '../engine/snapGuides';
import { FILTER_REGISTRY, getFilterDefinition } from '../registries/filters';
import { FONT_REGISTRY } from '../registries/fonts';
import {
  MAX_EXPORT_PIXELS,
  resolveExportCanvasSize,
  resolveLogicalCanvasSize,
} from '../registries/ratios';
import { INITIAL_DOCUMENT, useEditorStore } from '../store/useEditorStore';

describe('CA_logo asset & Export Watermark Pipeline', () => {
  it('preserves exact CA_logo (1).svg vector asset in src/assets/ca-logo.svg', () => {
    const svgPath = resolve(process.cwd(), 'src/assets/ca-logo.svg');
    const content = readFileSync(svgPath, 'utf8');
    expect(content).toContain('viewBox="0 0 1254 1254"');
    expect(content).toContain('M 663 376');
    expect(content).toContain('M 740 376');
  });

  it('strips the black square background in export watermark SVG', () => {
    const svg = buildWatermarkSvgString('#FFFFFF');
    expect(svg).not.toContain('<rect');
    expect(svg).toContain('fill="#FFFFFF"');
    expect(svg).toContain('M 663 376');
    expect(svg).toContain('M 740 376');
  });

  it.each([
    ['9:16', 1080, 1920],
    ['4:5', 1080, 1350],
    ['1:1', 1080, 1080],
    ['16:9', 1920, 1080],
  ])('computes restrained, in-bounds bottom-right watermark for %s (%dx%d)', (_label, w, h) => {
    const rect = computeWatermarkLayout(w, h);
    const shortEdge = Math.min(w, h);

    // Spec: 8%–11% of short edge
    expect(rect.width / shortEdge).toBeGreaterThanOrEqual(0.08);
    expect(rect.width / shortEdge).toBeLessThanOrEqual(0.11);

    // Spec: 3%–4% margin from right and bottom edges
    const rightMargin = w - (rect.x + rect.width);
    const bottomMargin = h - (rect.y + rect.height);
    expect(rightMargin / shortEdge).toBeGreaterThanOrEqual(0.03);
    expect(rightMargin / shortEdge).toBeLessThanOrEqual(0.045);
    expect(bottomMargin / shortEdge).toBeGreaterThanOrEqual(0.03);
    expect(bottomMargin / shortEdge).toBeLessThanOrEqual(0.045);

    // Strictly inside canvas bounds
    expect(rect.x).toBeGreaterThan(0);
    expect(rect.y).toBeGreaterThan(0);
    expect(rect.x + rect.width).toBeLessThan(w);
    expect(rect.y + rect.height).toBeLessThan(h);
  });

  it('adapts watermark contrast automatically for dark vs bright corners', () => {
    const darkLum = computeRelativeLuminance(11, 12, 16);
    const darkTheme = resolveWatermarkTheme(darkLum);
    expect(darkTheme.mode).toBe('light-on-dark');
    expect(darkTheme.fill).toBe('#FFFFFF');
    expect(darkTheme.opacity).toBeGreaterThanOrEqual(0.24);
    expect(darkTheme.opacity).toBeLessThanOrEqual(0.32);

    const lightLum = computeRelativeLuminance(245, 244, 240);
    const lightTheme = resolveWatermarkTheme(lightLum);
    expect(lightTheme.mode).toBe('dark-on-light');
    expect(lightTheme.fill).toBe('#111216');
    expect(lightTheme.opacity).toBeGreaterThanOrEqual(0.24);
    expect(lightTheme.opacity).toBeLessThanOrEqual(0.32);
  });
});

describe('Aspect Ratios & iOS Safari Export Ceiling', () => {
  it('clamps 2x export sizes safely under 16MP', () => {
    const sizes = [
      resolveExportCanvasSize('9:16', 4000, 3000, 2),
      resolveExportCanvasSize('16:9', 4000, 3000, 2),
      resolveExportCanvasSize('original', 6000, 4000, 2),
    ];
    for (const s of sizes) {
      expect(s.width * s.height).toBeLessThanOrEqual(MAX_EXPORT_PIXELS);
    }
  });

  it('preserves original aspect ratio cleanly when ratioId is original', () => {
    const logical = resolveLogicalCanvasSize('original', 3000, 2000);
    expect(logical.width / logical.height).toBeCloseTo(1.5, 2);
  });
});

describe('Snap Guides, Registries & Filters', () => {
  it('snaps near-center coordinates and detects safe boundary intrusion', () => {
    const centered = snapNormalizedPosition(0.506, 0.492, 0);
    expect(centered.x).toBe(0.5);
    expect(centered.y).toBe(0.5);
    expect(centered.guides.verticalCenter).toBe(true);
    expect(centered.guides.horizontalCenter).toBe(true);
    expect(centered.guides.safeBoundsWarning).toBe(false);

    const nearEdge = snapNormalizedPosition(0.03, 0.25, 0);
    expect(nearEdge.guides.safeBoundsWarning).toBe(true);
  });

  it('snaps rotation angles near 45-degree increments', () => {
    expect(snapRotationAngle(43.2)).toEqual({ angle: 45, snapped: 45 });
    expect(snapRotationAngle(92.1)).toEqual({ angle: 90, snapped: 90 });
    expect(snapRotationAngle(22)).toEqual({ angle: 22, snapped: null });
  });

  it('ships 5 curated fonts and Original + 8 modern filters with smooth intensity blending', () => {
    expect(FONT_REGISTRY.length).toBe(5);
    expect(FILTER_REGISTRY.length).toBe(9);

    const film = getFilterDefinition('warm-film');
    const zero = interpolateRecipe(film.recipe, 0);
    expect(zero.brightness).toBe(0);
    expect(zero.contrast).toBe(1);
    expect(zero.saturation).toBe(1);
    expect(zero.vignette).toBe(0);
  });
});

describe('Zustand + Zundo Undo/Redo History Isolation', () => {
  beforeEach(() => {
    useEditorStore.setState({
      doc: INITIAL_DOCUMENT,
      selectedTextId: null,
      editingTextId: null,
      mobileSheetOpen: false,
      exportModalOpen: false,
    });
    useEditorStore.temporal.getState().clear();
  });

  it('records document edits in temporal history while ignoring ephemeral UI toggles', () => {
    const store = useEditorStore.getState();
    store.startBlankCanvas();
    const textId = store.addTextLayer('台北暗房日常');
    store.updateTextLayer(textId, { styleVariant: 'glass', fontSize: 80 });

    const pastBeforeUiToggle = useEditorStore.temporal.getState().pastStates.length;
    expect(pastBeforeUiToggle).toBeGreaterThanOrEqual(3);

    // Ephemeral UI state changes must NOT pollute Undo stack
    store.setMobileSheetOpen(true);
    store.setExportModalOpen(true);
    store.setActiveTool('filter', true);
    expect(useEditorStore.temporal.getState().pastStates.length).toBe(pastBeforeUiToggle);

    // Undo restores previous text style
    useEditorStore.temporal.getState().undo();
    const afterUndo = useEditorStore.getState().doc.textLayers.find((l) => l.id === textId);
    expect(afterUndo?.styleVariant).toBe('plain');

    // Redo re-applies glass style
    useEditorStore.temporal.getState().redo();
    const afterRedo = useEditorStore.getState().doc.textLayers.find((l) => l.id === textId);
    expect(afterRedo?.styleVariant).toBe('glass');
  });
});
