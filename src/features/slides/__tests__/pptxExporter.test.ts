import { describe, expect, it, vi } from 'vitest';
import type PptxGenJSType from 'pptxgenjs';
import { DEFAULT_ELEMENT_ANIMATION } from '../constants/slideConfig';
import { exportDeckToPptx, parseCssColorForPptx } from '../exporters/pptxExporter';
import type { SlideDeckPayload } from '../types/slides.types';

class MockSlide {
  background: unknown = null;
  texts: Array<{ content: unknown; opts: Record<string, unknown> }> = [];
  shapes: Array<{ shapeName: string; opts: Record<string, unknown> }> = [];
  images: Array<Record<string, unknown>> = [];
  tables: Array<{ rows: unknown[]; opts: Record<string, unknown> }> = [];
  charts: Array<{ type: string; data: unknown[]; opts: Record<string, unknown> }> = [];
  notes: string[] = [];

  addText = vi.fn((content: unknown, opts: Record<string, unknown>) => {
    this.texts.push({ content, opts });
    return this;
  });
  addShape = vi.fn((shapeName: string, opts: Record<string, unknown>) => {
    this.shapes.push({ shapeName, opts });
    return this;
  });
  addImage = vi.fn((opts: Record<string, unknown>) => {
    this.images.push(opts);
    return this;
  });
  addTable = vi.fn((rows: unknown[], opts: Record<string, unknown>) => {
    this.tables.push({ rows, opts });
    return this;
  });
  addChart = vi.fn((type: string, data: unknown[], opts: Record<string, unknown>) => {
    this.charts.push({ type, data, opts });
    return this;
  });
  addNotes = vi.fn((text: string) => {
    this.notes.push(text);
    return this;
  });
}

const createdInstances: MockPptxGenJS[] = [];

class MockPptxGenJS {
  layout = '';
  author = '';
  company = '';
  title = '';
  definedLayouts: Array<Record<string, unknown>> = [];
  slides: MockSlide[] = [];

  defineLayout = vi.fn((layout: Record<string, unknown>) => {
    this.definedLayouts.push(layout);
  });

  addSlide = vi.fn(() => {
    const s = new MockSlide();
    this.slides.push(s);
    return s;
  });

  write = vi.fn(async () => new Blob(['fake-pptx-bytes'], { type: 'application/octet-stream' }));
}

function createTrackingPptxCtor(): new () => PptxGenJSType {
  createdInstances.length = 0;
  return function MockPptxCtor() {
    const instance = new MockPptxGenJS();
    createdInstances.push(instance);
    return instance;
  } as unknown as new () => PptxGenJSType;
}

function buildSampleDeck(watermarkEnabled = false): SlideDeckPayload {
  return {
    aspectRatio: '16:9',
    themeId: 'obsidian-glass',
    watermarkEnabled,
    slides: [
      {
        id: 'slide-1',
        background: {
          kind: 'gradient',
          color: '#0B0C10',
          gradientCss: 'linear-gradient(135deg, #0B0C10, #151923)',
          gradientColors: ['#0B0C10', '#151923'],
        },
        transition: 'fade',
        speakerNotes: '第一頁講者提示重點',
        elements: [
          {
            id: 'hidden-el',
            type: 'text',
            groupId: null,
            x: 100,
            y: 100,
            width: 300,
            height: 80,
            rotationDeg: 0,
            opacity: 1,
            zIndex: 0,
            locked: false,
            hidden: true,
            animation: { ...DEFAULT_ELEMENT_ANIMATION },
            text: '應該略過的隱藏文字',
            fontFamily: '"IBM Plex Sans", "Noto Sans TC", sans-serif',
            fontSize: 32,
            fontWeight: 600,
            italic: false,
            underline: false,
            align: 'left',
            color: '#F4F5F7',
            backgroundColor: null,
            lineHeight: 1.3,
            shadow: false,
          },
          {
            id: 'glass-1',
            type: 'shape',
            groupId: null,
            x: 192,
            y: 108,
            width: 960,
            height: 540,
            rotationDeg: 0,
            opacity: 1,
            zIndex: 1,
            locked: false,
            hidden: false,
            animation: { ...DEFAULT_ELEMENT_ANIMATION },
            shapeKind: 'glass-card',
            fillColor: 'rgba(255, 255, 255, 0.08)',
            strokeColor: 'rgba(255, 255, 255, 0.22)',
            strokeWidth: 2,
            borderRadius: 24,
            glassBlurPx: 20,
          },
          {
            id: 'txt-1',
            type: 'text',
            groupId: null,
            x: 240,
            y: 160,
            width: 600,
            height: 120,
            rotationDeg: 0,
            opacity: 1,
            zIndex: 2,
            locked: false,
            hidden: false,
            animation: { ...DEFAULT_ELEMENT_ANIMATION },
            text: '重點一\n重點二',
            fontId: 'sans',
            fontFamily: '"IBM Plex Sans", "Noto Sans TC", sans-serif',
            fontSize: 48,
            fontWeight: 700,
            italic: false,
            underline: false,
            align: 'left',
            listStyle: 'bullet',
            color: '#F4F5F7',
            backgroundColor: null,
            lineHeight: 1.4,
            shadow: false,
          },
          {
            id: 'img-1',
            type: 'image',
            groupId: null,
            x: 1200,
            y: 120,
            width: 480,
            height: 360,
            rotationDeg: 0,
            opacity: 1,
            zIndex: 3,
            locked: false,
            hidden: false,
            animation: { ...DEFAULT_ELEMENT_ANIMATION },
            src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
            isSticker: true,
            fit: 'contain',
            borderRadius: 0,
          },
          {
            id: 'tbl-1',
            type: 'table',
            groupId: null,
            x: 192,
            y: 680,
            width: 640,
            height: 260,
            rotationDeg: 0,
            opacity: 1,
            zIndex: 4,
            locked: false,
            hidden: false,
            animation: { ...DEFAULT_ELEMENT_ANIMATION },
            rows: 2,
            cols: 2,
            cells: [
              ['項目', '數值'],
              ['轉換率', '42%'],
            ],
            headerRow: true,
            headerBgColor: '#1E2330',
            cellBgColor: '#12151E',
            textColor: '#F4F5F7',
            borderColor: '#2D3343',
          },
          {
            id: 'cht-1',
            type: 'chart',
            groupId: null,
            x: 960,
            y: 540,
            width: 768,
            height: 400,
            rotationDeg: 0,
            opacity: 1,
            zIndex: 5,
            locked: false,
            hidden: false,
            animation: { ...DEFAULT_ELEMENT_ANIMATION },
            chartKind: 'bar',
            title: '季度輸出',
            labels: ['Q1', 'Q2', 'Q3'],
            values: [20, 45, 80],
            colors: ['#D4A373', '#7B9683', '#9FB3C8'],
            showLegend: true,
            labelColor: '#C5C9D4',
          },
          {
            id: 'vid-1',
            type: 'video',
            groupId: null,
            x: 100,
            y: 420,
            width: 320,
            height: 180,
            rotationDeg: 0,
            opacity: 1,
            zIndex: 6,
            locked: false,
            hidden: false,
            animation: { ...DEFAULT_ELEMENT_ANIMATION },
            mediaAssetId: 'asset-video-1',
            fileName: 'demo-clip.mp4',
            autoplayInPresent: true,
            loop: false,
            muted: true,
          },
        ],
      },
    ],
  };
}

describe('pptxExporter', () => {
  it('parses hex and rgba CSS colors accurately for PptxGenJS', () => {
    expect(parseCssColorForPptx('#0b0c10')).toEqual({ hex: '0B0C10', transparency: 0 });
    expect(parseCssColorForPptx('rgba(255, 255, 255, 0.2)')).toEqual({
      hex: 'FFFFFF',
      transparency: 80,
    });
  });

  it('maps all native editable elements, coordinates, speaker notes, and optional watermark accurately', async () => {
    const progressEvents: number[] = [];
    const controller = new AbortController();

    const res = await exportDeckToPptx(
      buildSampleDeck(true),
      '品牌回顧',
      (pct) => progressEvents.push(pct),
      controller.signal,
      {
        PptxConstructor: createTrackingPptxCtor(),
      },
    );

    expect(res.ok).toBe(true);
    expect(progressEvents[progressEvents.length - 1]).toBe(100);
    const instance = createdInstances[0];
    expect(instance).toBeDefined();
    expect(instance.definedLayouts[0]).toEqual({
      name: 'CA_STUDIO_CUSTOM',
      width: 10,
      height: 5.625,
    });

    const slide = instance.slides[0];
    // Hidden element skipped; 1 real text + 1 video placeholder label text
    expect(slide.texts).toHaveLength(2);
    expect(slide.texts[0].opts.fontFace).toBe('Noto Sans TC');
    expect(slide.texts[0].opts.x).toBeCloseTo(1.25, 3);

    // 1 glass-card shape + 1 video placeholder card shape
    expect(slide.shapes).toHaveLength(2);
    expect(slide.shapes[0].shapeName).toBe('roundRect');
    expect(slide.shapes[0].opts.x).toBeCloseTo(1, 3);

    // 1 real sticker image + 1 CA corner watermark SVG image
    expect(slide.images).toHaveLength(2);

    // Native table & native bar chart & speaker notes
    expect(slide.tables).toHaveLength(1);
    expect(slide.tables[0].rows).toHaveLength(2);
    expect(slide.charts).toHaveLength(1);
    expect(slide.charts[0].type).toBe('bar');
    expect(slide.notes).toEqual(['第一頁講者提示重點']);
  });

  it('aborts cleanly when AbortSignal is already triggered', async () => {
    const controller = new AbortController();
    controller.abort();

    const res = await exportDeckToPptx(
      buildSampleDeck(false),
      '測試取消',
      () => undefined,
      controller.signal,
      {
        PptxConstructor: createTrackingPptxCtor(),
      },
    );

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('EXPORT_ABORTED');
    }
  });
});
