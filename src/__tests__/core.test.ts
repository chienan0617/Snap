import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, beforeEach } from 'vitest';
import {
  buildWatermarkSvgString,
  computeRelativeLuminance,
  computeWatermarkLayout,
  resolveWatermarkTheme,
} from '../constants/watermarkLogo';
import { buildSmoothPolygonPoints } from '../engine/brushRenderer';
import { computeContainAndCoverScales } from '../engine/CanvasEngine';
import { hexToHsv, hsvToHex, normalizeHexInput } from '../engine/colorMath';
import { computeCutoutUploadDimensions } from '../engine/cutoutProcessor';
import { hasActiveAdjustments, interpolateRecipe } from '../engine/filterPipeline';
import { getNextPipMask, measurePipBox } from '../engine/pipRenderer';
import { snapNormalizedPosition, snapRotationAngle } from '../engine/snapGuides';
import { measureStickerDimensions } from '../engine/stickerRenderer';
import { debugLogger, explainFetchFailure } from '../services/debugLogger';
import { mapCutoutErrorToZhMessage, mapServerErrorCode } from '../services/photoStudioApi';
import { CutoutLibraryStore, MAX_SAVED_CUTOUTS } from '../storage/cutoutLibraryStore';
import { FILTER_REGISTRY, getFilterDefinition } from '../registries/filters';
import { FONT_REGISTRY } from '../registries/fonts';
import {
  MAX_EXPORT_PIXELS,
  resolveExportCanvasSize,
  resolveLogicalCanvasSize,
} from '../registries/ratios';
import { searchStickers, STICKER_REGISTRY } from '../registries/stickers';
import { TOOL_REGISTRY } from '../registries/tools';
import {
  DEFAULT_ADJUSTMENTS,
  IdbStorageAdapter,
  normalizeLoadedDocument,
} from '../storage/idbStorageAdapter';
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
  });

  it.each([
    ['9:16', 1080, 1920],
    ['4:5', 1080, 1350],
    ['1:1', 1080, 1080],
    ['16:9', 1920, 1080],
  ])('computes restrained, in-bounds bottom-right watermark for %s (%dx%d)', (_label, w, h) => {
    const rect = computeWatermarkLayout(w, h);
    const shortEdge = Math.min(w, h);

    expect(rect.width / shortEdge).toBeGreaterThanOrEqual(0.08);
    expect(rect.width / shortEdge).toBeLessThanOrEqual(0.11);

    const rightMargin = w - (rect.x + rect.width);
    const bottomMargin = h - (rect.y + rect.height);
    expect(rightMargin / shortEdge).toBeGreaterThanOrEqual(0.03);
    expect(rightMargin / shortEdge).toBeLessThanOrEqual(0.045);
    expect(bottomMargin / shortEdge).toBeGreaterThanOrEqual(0.03);
    expect(bottomMargin / shortEdge).toBeLessThanOrEqual(0.045);

    expect(rect.x).toBeGreaterThan(0);
    expect(rect.y).toBeGreaterThan(0);
    expect(rect.x + rect.width).toBeLessThan(w);
    expect(rect.y + rect.height).toBeLessThan(h);
  });

  it('adapts watermark contrast automatically for dark vs bright corners', () => {
    const darkTheme = resolveWatermarkTheme(computeRelativeLuminance(11, 12, 16));
    expect(darkTheme.mode).toBe('light-on-dark');
    expect(darkTheme.fill).toBe('#FFFFFF');

    const lightTheme = resolveWatermarkTheme(computeRelativeLuminance(245, 244, 240));
    expect(lightTheme.mode).toBe('dark-on-light');
    expect(lightTheme.fill).toBe('#111216');
  });
});

describe('Aspect Ratios, Snap Guides & Registries', () => {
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

  it('fits initial photos flush to exact canvas width or height in Contain mode', () => {
    // 4:3 landscape photo inside 9:16 canvas must fit exact width (1080px)
    const landscapeInStory = computeContainAndCoverScales(1600, 1200, 1080, 1920);
    expect(1600 * landscapeInStory.containScale).toBeCloseTo(1080, 4);

    // 9:16 portrait photo inside 16:9 canvas must fit exact height (1080px)
    const portraitInWide = computeContainAndCoverScales(900, 1600, 1920, 1080);
    expect(1600 * portraitInWide.containScale).toBeCloseTo(1080, 4);
  });

  it('snaps near-center coordinates, safe margins, and 45-degree rotation angles', () => {
    const centered = snapNormalizedPosition(0.506, 0.492, 0);
    expect(centered.x).toBe(0.5);
    expect(centered.y).toBe(0.5);
    expect(centered.guides.verticalCenter).toBe(true);
    expect(centered.guides.horizontalCenter).toBe(true);

    expect(snapNormalizedPosition(0.03, 0.25, 0).guides.safeBoundsWarning).toBe(true);
    expect(snapRotationAngle(43.2)).toEqual({ angle: 45, snapped: 45 });
    expect(snapRotationAngle(92.1)).toEqual({ angle: 90, snapped: 90 });
  });

  it('combines filter recipes with 15-parameter adjustments and registers split filter/adjust tools', () => {
    expect(FONT_REGISTRY.length).toBe(16);
    expect(FILTER_REGISTRY.length).toBe(9);
    expect(TOOL_REGISTRY.some((t) => t.id === 'filter')).toBe(true);
    expect(TOOL_REGISTRY.some((t) => t.id === 'adjust')).toBe(true);
    expect(hasActiveAdjustments(DEFAULT_ADJUSTMENTS)).toBe(false);

    const adj = { ...DEFAULT_ADJUSTMENTS, exposure: 52, contrast: 34, vignette: 30, grain: 25 };
    expect(hasActiveAdjustments(adj)).toBe(true);

    const combined = interpolateRecipe(getFilterDefinition('warm-film').recipe, 50, adj);
    expect(combined.brightness).toBeGreaterThan(0.15);
    expect(combined.contrast).toBeGreaterThan(1.1);
    expect(combined.vignette).toBeGreaterThan(0.2);
    expect(combined.grain).toBeGreaterThan(10);
  });
});

describe('Phase 2: Sticker Registry, PiP Masks & Smooth Brush Engine', () => {
  it('supports searching all 8 structured sticker cards by keyword and category', () => {
    expect(STICKER_REGISTRY.length).toBe(8);
    expect(searchStickers('音樂', 'all').map((s) => s.kind)).toContain('music');
    expect(searchStickers('', 'interactive').map((s) => s.kind)).toEqual(['poll', 'qa']);
    expect(searchStickers('拍立得', 'card').map((s) => s.kind)).toEqual(['polaroid']);
  });

  it('computes valid dimensions for all sticker kinds and PiP clip masks', () => {
    for (const def of STICKER_REGISTRY) {
      const dims = measureStickerDimensions(
        {
          id: 's1',
          ...def.defaults,
          x: 0.5,
          y: 0.5,
          scale: 1,
          angle: 0,
          visible: true,
          locked: false,
        },
        1,
      );
      expect(dims.width).toBeGreaterThan(100);
      expect(dims.height).toBeGreaterThan(60);
    }

    const basePip = {
      id: 'p1',
      src: 'data:image/png;base64,',
      width: 800,
      height: 600,
      x: 0.5,
      y: 0.5,
      scale: 1,
      angle: 0,
      shadow: true,
      border: true,
      caption: 'Note',
      visible: true,
      locked: false,
    };
    expect(measurePipBox({ ...basePip, mask: 'circle' })).toEqual({ width: 360, height: 360 });
    expect(measurePipBox({ ...basePip, mask: 'heart' })).toEqual({ width: 360, height: 360 });
    expect(measurePipBox({ ...basePip, mask: 'square' })).toEqual({ width: 360, height: 360 });
    expect(measurePipBox({ ...basePip, mask: 'star' })).toEqual({ width: 360, height: 360 });
    expect(measurePipBox({ ...basePip, mask: 'polaroid' })).toEqual({ width: 360, height: 440 });
    expect(measurePipBox({ ...basePip, mask: 'rounded' }).width).toBe(380);
    expect(measurePipBox({ ...basePip, mask: 'rect' }).width).toBe(380);
  });

  it('generates smooth perfect-freehand stroke polygons for all 4 brush modes', () => {
    const points: [number, number, number][] = [
      [0.2, 0.2, 0.4],
      [0.35, 0.28, 0.6],
      [0.5, 0.45, 0.7],
      [0.65, 0.52, 0.5],
    ];
    for (const mode of ['marker', 'highlighter', 'neon', 'eraser'] as const) {
      const outline = buildSmoothPolygonPoints({ mode, size: 18, points }, 1080, 1920);
      expect(outline.length).toBeGreaterThan(8);
    }
  });
});

describe('Phase 2: Unified Layer Management, Undo/Redo & StorageAdapter', () => {
  beforeEach(() => {
    useEditorStore.setState({
      doc: INITIAL_DOCUMENT,
      selectedLayer: null,
      selectedTextId: null,
      editingTextId: null,
      mobileSheetOpen: false,
      exportModalOpen: false,
      draftsModalOpen: false,
    });
    useEditorStore.temporal.getState().clear();
  });

  it('manages unified z-order, lock, visibility, brush strokes, and Undo/Redo cleanly', () => {
    const store = useEditorStore.getState();
    store.startBlankCanvas();
    const txtId = store.addTextLayer('台北暗房日常');
    const stkId = store.addStickerLayer('music');
    expect(useEditorStore.getState().activeTool).toBe('widget');
    expect(TOOL_REGISTRY.some((t) => t.id === 'sticker')).toBe(true);
    expect(TOOL_REGISTRY.some((t) => t.id === 'widget')).toBe(true);
    const pipId = store.addPipLayer({ src: 'data:image/png;base64,', width: 400, height: 400 });

    // Initial bottom-to-top z-order: text -> sticker -> pip
    expect(useEditorStore.getState().doc.layerOrder.map((r) => r.id)).toEqual([
      txtId,
      stkId,
      pipId,
    ]);

    // Tap-to-cycle PiP photo shape loops through all 7 shapes cleanly
    expect(store.cyclePipMask(pipId)).toBe('rect');
    expect(store.cyclePipMask(pipId)).toBe('square');
    expect(store.cyclePipMask(pipId)).toBe('circle');
    expect(store.cyclePipMask(pipId)).toBe('heart');
    expect(store.cyclePipMask(pipId)).toBe('star');
    expect(store.cyclePipMask(pipId)).toBe('polaroid');
    expect(store.cyclePipMask(pipId)).toBe('rounded');

    // Move text layer up by one slot
    store.moveLayerOrder(txtId, 'text', 'up');
    expect(useEditorStore.getState().doc.layerOrder.map((r) => r.id)).toEqual([
      stkId,
      txtId,
      pipId,
    ]);

    // Toggle lock & visibility
    store.toggleLayerLock(stkId, 'sticker');
    store.toggleLayerVisibility(pipId, 'pip');
    expect(useEditorStore.getState().doc.stickerLayers[0].locked).toBe(true);
    expect(useEditorStore.getState().doc.pipLayers[0].visible).toBe(false);

    // Add & undo brush stroke
    store.addBrushStroke({
      mode: 'neon',
      color: '#FFFFFF',
      size: 16,
      points: [
        [0.1, 0.1, 0.5],
        [0.4, 0.4, 0.5],
      ],
    });
    expect(useEditorStore.getState().doc.brushStrokes.length).toBe(1);

    // Ephemeral UI changes never pollute temporal history
    const pastBeforeUi = useEditorStore.temporal.getState().pastStates.length;
    store.setDraftsModalOpen(true);
    store.setMobileSheetOpen(true);
    expect(useEditorStore.temporal.getState().pastStates.length).toBe(pastBeforeUi);

    // Undo removes the brush stroke cleanly
    useEditorStore.temporal.getState().undo();
    expect(useEditorStore.getState().doc.brushStrokes.length).toBe(0);
    useEditorStore.temporal.getState().redo();
    expect(useEditorStore.getState().doc.brushStrokes.length).toBe(1);
  });

  it('persists, duplicates, lists, deletes, and migrates drafts via IdbStorageAdapter', async () => {
    const adapter = new IdbStorageAdapter();
    const now = Date.now();
    await adapter.saveDraft({
      id: 'draft_test_1',
      title: '暗房試拍',
      createdAt: now,
      updatedAt: now,
      ratioId: '9:16',
      thumbnailDataUrl: null,
      document: { ...INITIAL_DOCUMENT, hasCanvas: true },
    });

    const listed = await adapter.listDrafts();
    expect(listed.some((d) => d.id === 'draft_test_1')).toBe(true);

    const copy = await adapter.duplicateDraft('draft_test_1');
    expect(copy).not.toBeNull();
    expect(copy?.title).toContain('副本');

    // Backward-compatible migration of Phase 1 doc missing Phase 2 fields
    const migrated = normalizeLoadedDocument({ hasCanvas: true, ratioId: '1:1' }, INITIAL_DOCUMENT);
    expect(migrated.adjustments).toEqual(DEFAULT_ADJUSTMENTS);
    expect(migrated.stickerLayers).toEqual([]);
    expect(migrated.pipLayers).toEqual([]);
    expect(migrated.brushStrokes).toEqual([]);

    if (copy) await adapter.deleteDraft(copy.id);
    await adapter.deleteDraft('draft_test_1');
    expect(await adapter.getDraft('draft_test_1')).toBeNull();
  });

  it('ships a valid PWA web manifest and accurate custom HSV/HEX color math', () => {
    const manifestPath = resolve(process.cwd(), 'public/manifest.webmanifest');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
      name: string;
      short_name: string;
      display: string;
      icons: { src: string }[];
    };
    expect(manifest.short_name).toBe('CA Studio');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.map((i) => i.src)).toContain('./icon-512.png');

    expect(normalizeHexInput('#f0a')).toBe('#FF00AA');
    expect(normalizeHexInput('1a2b3c')).toBe('#1A2B3C');
    expect(normalizeHexInput('#12')).toBeNull();

    for (const hex of ['#FFFFFF', '#000000', '#FF0000', '#00FF00', '#0000FF', '#D9B88F']) {
      const hsv = hexToHsv(hex);
      expect(hsvToHex(hsv.h, hsv.s, hsv.v)).toBe(hex);
    }
  });
});

describe('Phase 3: AI Cutout Preprocessing, API Mapping, Store & Personal Cutout Library', () => {
  beforeEach(() => {
    useEditorStore.setState({
      doc: INITIAL_DOCUMENT,
      selectedLayer: null,
      selectedTextId: null,
      editingTextId: null,
      cutoutModalSession: null,
      cutoutQuota: null,
      cutoutLibrary: [],
    });
    useEditorStore.temporal.getState().clear();
  });

  it('downscales oversized photos to <= 1280px long edge while preserving small images', () => {
    expect(computeCutoutUploadDimensions(4032, 3024)).toEqual({ width: 1280, height: 960 });
    expect(computeCutoutUploadDimensions(3024, 4032)).toEqual({ width: 960, height: 1280 });
    expect(computeCutoutUploadDimensions(1200, 900)).toEqual({ width: 1200, height: 900 });
  });

  it('scales transparent cutouts naturally to ~50% width and keeps cutout silhouette locked from shape cycling', () => {
    const cutoutBox = measurePipBox({
      id: 'c1',
      src: 'data:image/png;base64,',
      width: 800,
      height: 1000,
      x: 0.5,
      y: 0.5,
      scale: 1,
      angle: 0,
      mask: 'cutout',
      shadow: true,
      border: false,
      caption: '',
      visible: true,
      locked: false,
    });
    expect(cutoutBox).toEqual({ width: 432, height: 540 });
    expect(getNextPipMask('cutout')).toBe('cutout');
  });

  it('supports adding cutouts and replacing placed photos with cutouts cleanly under Undo/Redo', () => {
    const store = useEditorStore.getState();
    store.startBlankCanvas();

    const pipId = store.addPipLayer({ src: 'data:image/jpeg;base64,orig', width: 800, height: 600 });
    expect(useEditorStore.getState().doc.pipLayers[0].mask).toBe('rounded');

    store.replacePipWithCutout(pipId, {
      src: 'data:image/png;base64,cutout',
      width: 820,
      height: 620,
    });
    expect(useEditorStore.getState().doc.pipLayers[0].mask).toBe('cutout');
    expect(useEditorStore.getState().doc.pipLayers[0].border).toBe(false);

    // Undo cleanly reverts to the original placed photo
    useEditorStore.temporal.getState().undo();
    expect(useEditorStore.getState().doc.pipLayers[0].mask).toBe('rounded');
    expect(useEditorStore.getState().doc.pipLayers[0].src).toBe('data:image/jpeg;base64,orig');

    // Direct addCutoutLayer places transparent cutout into unified layerOrder
    const cutoutId = store.addCutoutLayer({
      src: 'data:image/png;base64,direct',
      width: 600,
      height: 600,
    });
    expect(useEditorStore.getState().doc.layerOrder.some((r) => r.id === cutoutId)).toBe(true);
    expect(
      useEditorStore.getState().doc.pipLayers.find((p) => p.id === cutoutId)?.mask,
    ).toBe('cutout');
  });

  it('maps server error statuses and codes to friendly Traditional Chinese copy', () => {
    expect(mapServerErrorCode(429, 'RATE_LIMITED')).toBe('RATE_LIMITED');
    expect(mapServerErrorCode(503, 'QUOTA_EXCEEDED')).toBe('QUOTA_EXCEEDED');
    expect(mapServerErrorCode(413)).toBe('PAYLOAD_TOO_LARGE');
    expect(mapServerErrorCode(400)).toBe('INVALID_IMAGE');
    expect(mapCutoutErrorToZhMessage('RATE_LIMITED')).toContain('明天 00:00');
    expect(mapCutoutErrorToZhMessage('QUOTA_EXCEEDED')).toContain('總額度');
    expect(mapCutoutErrorToZhMessage('TIMEOUT')).toContain('未扣次數');
  });

  it('persists, sorts newest-first, deletes, and caps personal cutout library at 30 items', async () => {
    const lib = new CutoutLibraryStore();
    const dummyBlob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });

    for (let i = 1; i <= MAX_SAVED_CUTOUTS + 3; i++) {
      await lib.saveCutout({
        id: `cut_${i}`,
        createdAt: 1000 + i,
        pngBlob: dummyBlob,
        outlinedBlob: dummyBlob,
        width: 400,
        height: 400,
        outlineEnabled: true,
        outlineWidth: 8,
        outlineColor: '#FFFFFF',
      });
    }

    const listed = await lib.listCutouts();
    expect(listed.length).toBe(MAX_SAVED_CUTOUTS);
    expect(listed[0].id).toBe(`cut_${MAX_SAVED_CUTOUTS + 3}`);
    expect(listed.some((item) => item.id === 'cut_1')).toBe(false);

    await lib.deleteCutout(listed[0].id);
    expect((await lib.listCutouts()).length).toBe(MAX_SAVED_CUTOUTS - 1);
  });

  it('records structured debug logs with scope, stage, root-cause reason, and exportable report', () => {
    debugLogger.clear();
    debugLogger.info('photoStudio.quota', 'GET /photoStudio/quota', '配額同步完成', { remaining: 14 });
    debugLogger.error(
      'photoStudio.removeBg',
      'Worker:validate_magic_bytes',
      'AI 去背後端回傳錯誤',
      'HTTP 400 [INVALID_IMAGE] Uploaded file is not valid',
      { requestId: 'req-123' },
    );

    expect(debugLogger.getEntries().length).toBe(2);
    expect(debugLogger.getErrorCount()).toBe(1);

    const report = debugLogger.formatReportText();
    expect(report).toContain('CA Studio Debug Report');
    expect(report).toContain('Worker:validate_magic_bytes');
    expect(report).toContain('req-123');

    const timeoutReason = explainFetchFailure('https://cas.cas617.workers.dev/photoStudio/removeBg', new Error('AbortError'), {
      timedOut: true,
      timeoutMs: 30_000,
      elapsedMs: 30_012,
    });
    expect(timeoutReason).toContain('請求逾時');
    expect(timeoutReason).toContain('30 秒');

    debugLogger.clear();
    expect(debugLogger.getEntries().length).toBe(0);
  });
});
