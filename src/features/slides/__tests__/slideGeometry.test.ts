import { describe, expect, it } from 'vitest';
import {
  applyResizeHandleDelta,
  computeFitStageScale,
  computeSelectionBounds,
  computeSnapGuides,
  getSlideLogicalSize,
  getSlidePptxInches,
  pxToInches,
  rectsIntersect,
  reflowElementsForRatio,
  screenDeltaToLogical,
} from '../engine/slideGeometry';
import { DEFAULT_ELEMENT_ANIMATION } from '../constants/slideConfig';
import type { ShapeSlideElement, TextSlideElement } from '../types/slides.types';

function makeTextEl(overrides: Partial<TextSlideElement> = {}): TextSlideElement {
  return {
    id: overrides.id ?? 'txt-1',
    type: 'text',
    groupId: null,
    x: 100,
    y: 200,
    width: 400,
    height: 120,
    rotationDeg: 0,
    opacity: 1,
    zIndex: 1,
    locked: false,
    hidden: false,
    animation: { ...DEFAULT_ELEMENT_ANIMATION },
    text: 'Hello',
    fontFamily: '"IBM Plex Sans", "Noto Sans TC", sans-serif',
    fontSize: 48,
    fontWeight: 700,
    italic: false,
    underline: false,
    align: 'left',
    color: '#F4F5F7',
    backgroundColor: null,
    lineHeight: 1.3,
    shadow: false,
    ...overrides,
  };
}

function makeShapeEl(overrides: Partial<ShapeSlideElement> = {}): ShapeSlideElement {
  return {
    id: overrides.id ?? 'shp-1',
    type: 'shape',
    groupId: null,
    x: 600,
    y: 300,
    width: 300,
    height: 200,
    rotationDeg: 0,
    opacity: 1,
    zIndex: 2,
    locked: false,
    hidden: false,
    animation: { ...DEFAULT_ELEMENT_ANIMATION },
    shapeKind: 'glass-card',
    fillColor: 'rgba(255,255,255,0.08)',
    strokeColor: 'rgba(255,255,255,0.2)',
    strokeWidth: 2,
    borderRadius: 20,
    glassBlurPx: 20,
    ...overrides,
  };
}

describe('slideGeometry', () => {
  it('returns exact logical and PPTX inch dimensions for all 4 ratios', () => {
    expect(getSlideLogicalSize('16:9')).toEqual({ width: 1920, height: 1080 });
    expect(getSlideLogicalSize('4:3')).toEqual({ width: 1440, height: 1080 });
    expect(getSlideLogicalSize('9:16')).toEqual({ width: 1080, height: 1920 });
    expect(getSlideLogicalSize('1:1')).toEqual({ width: 1080, height: 1080 });

    expect(getSlidePptxInches('16:9')).toEqual({ width: 10, height: 5.625 });
    expect(getSlidePptxInches('4:3')).toEqual({ width: 10, height: 7.5 });
  });

  it('converts logical px to PPTX inches with < 1px equivalent accuracy', () => {
    const xInches = pxToInches(960, 1920, 10);
    expect(xInches).toBeCloseTo(5, 4);

    const yInches = pxToInches(540, 1920, 10);
    expect(yInches).toBeCloseTo(2.8125, 4);

    // Non-positive logical width safely returns 0
    expect(pxToInches(100, 0, 10)).toBe(0);
  });

  it('converts screen delta to logical delta and guards stageScale <= 0', () => {
    expect(screenDeltaToLogical(50, -25, 0.5)).toEqual({ dx: 100, dy: -50 });
    expect(screenDeltaToLogical(30, 40, 0)).toEqual({ dx: 30, dy: 40 });
    expect(screenDeltaToLogical(30, 40, -2)).toEqual({ dx: 30, dy: 40 });
  });

  it('computes multi-element selection bounding box accurately', () => {
    expect(computeSelectionBounds([])).toBeNull();

    const bounds = computeSelectionBounds([
      makeTextEl({ x: 100, y: 200, width: 400, height: 120 }),
      makeShapeEl({ x: 600, y: 150, width: 300, height: 400 }),
    ]);
    expect(bounds).toEqual({ x: 100, y: 150, width: 800, height: 400 });
  });

  it('snaps moving element center to canvas center within threshold and emits guides', () => {
    const slideSize = { width: 1920, height: 1080 };
    // Box width=200, centerX=964 (within 8px of 960), height=100, centerY=536 (within 8px of 540)
    const result = computeSnapGuides(
      { x: 864, y: 486, width: 200, height: 100 },
      [],
      slideSize,
      8,
    );

    expect(result.snappedX).toBe(860);
    expect(result.snappedY).toBe(490);
    expect(result.guides).toHaveLength(2);
    expect(result.guides.some((g) => g.orientation === 'vertical' && g.position === 960)).toBe(true);
    expect(result.guides.some((g) => g.orientation === 'horizontal' && g.position === 540)).toBe(true);
  });

  it('snaps moving element edge to sibling edge and leaves unsnapped axes untouched', () => {
    const slideSize = { width: 1920, height: 1080 };
    const sibling = { x: 300, y: 200, width: 200, height: 100 };
    // Moving left edge is 305 (5px away from sibling left 300), y is far from everything
    const result = computeSnapGuides(
      { x: 305, y: 740, width: 180, height: 90 },
      [sibling],
      slideSize,
      8,
    );

    expect(result.snappedX).toBe(300);
    expect(result.snappedY).toBe(740);
    expect(result.guides).toHaveLength(1);
    expect(result.guides[0].source).toBe('sibling');
  });

  it('proportionally reflows elements across aspect ratio changes without clipping', () => {
    const el = makeTextEl({ x: 200, y: 200, width: 1520, height: 300, fontSize: 64 });
    const portrait = reflowElementsForRatio([el], '16:9', '9:16');
    const p = portrait[0] as TextSlideElement;

    expect(p.x).toBeGreaterThanOrEqual(0);
    expect(p.y).toBeGreaterThanOrEqual(0);
    expect(p.x + p.width).toBeLessThanOrEqual(1080);
    expect(p.y + p.height).toBeLessThanOrEqual(1920);
    expect(p.fontSize).toBeLessThan(64);
    expect(p.fontSize).toBeGreaterThanOrEqual(12);
  });

  it('applies resize handle deltas and checks marquee intersection', () => {
    const resized = applyResizeHandleDelta(
      { x: 100, y: 100, width: 200, height: 100 },
      'nw',
      30,
      -20,
    );
    expect(resized).toEqual({ x: 130, y: 80, width: 170, height: 120 });

    expect(
      rectsIntersect(
        { x: 0, y: 0, width: 100, height: 100 },
        { x: 90, y: 90, width: 50, height: 50 },
      ),
    ).toBe(true);
    expect(
      rectsIntersect(
        { x: 0, y: 0, width: 100, height: 100 },
        { x: 150, y: 150, width: 50, height: 50 },
      ),
    ).toBe(false);

    const scale = computeFitStageScale(1000, 600, { width: 1920, height: 1080 }, 40);
    expect(scale).toBeGreaterThan(0.4);
    expect(scale).toBeLessThan(0.5);
  });
});
