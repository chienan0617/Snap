import {
  MIN_ELEMENT_SIZE_PX,
  SLIDE_LOGICAL_SIZES,
  SLIDE_PPTX_INCHES,
  SNAP_THRESHOLD_PX,
} from '../constants/slideConfig';
import type {
  AlignmentGuide,
  Rect,
  SlideAspectRatio,
  SlideElement,
  SlideSize,
} from '../types/slides.types';

export function getSlideLogicalSize(ratio: SlideAspectRatio): SlideSize {
  const size = SLIDE_LOGICAL_SIZES[ratio];
  return { width: size.width, height: size.height };
}

export function getSlidePptxInches(ratio: SlideAspectRatio): SlideSize {
  const size = SLIDE_PPTX_INCHES[ratio];
  return { width: size.width, height: size.height };
}

/**
 * Converts a logical canvas pixel measurement to PowerPoint inches.
 * Defaults to 16:9 standard width (10 in) when slideInchesWidth is omitted.
 */
export function pxToInches(
  px: number,
  slideLogicalWidth: number,
  slideInchesWidth = 10,
): number {
  if (!Number.isFinite(px) || !Number.isFinite(slideLogicalWidth) || slideLogicalWidth <= 0) {
    return 0;
  }
  const inchesWidth = Number.isFinite(slideInchesWidth) && slideInchesWidth > 0 ? slideInchesWidth : 10;
  return Number(((px / slideLogicalWidth) * inchesWidth).toFixed(4));
}

/**
 * Converts screen-space pointer deltas into logical canvas pixel deltas.
 * Guards against non-positive or non-finite stageScale values.
 */
export function screenDeltaToLogical(
  dx: number,
  dy: number,
  stageScale: number,
): { dx: number; dy: number } {
  const safeScale = Number.isFinite(stageScale) && stageScale > 0 ? stageScale : 1;
  return {
    dx: Number.isFinite(dx) ? dx / safeScale : 0,
    dy: Number.isFinite(dy) ? dy / safeScale : 0,
  };
}

/**
 * Computes the largest uniform CSS scale that fits the logical slide inside a viewport container.
 */
export function computeFitStageScale(
  containerWidth: number,
  containerHeight: number,
  slideSize: SlideSize,
  paddingPx = 48,
): number {
  if (
    !Number.isFinite(containerWidth) ||
    !Number.isFinite(containerHeight) ||
    slideSize.width <= 0 ||
    slideSize.height <= 0
  ) {
    return 0.5;
  }
  const availW = Math.max(80, containerWidth - paddingPx * 2);
  const availH = Math.max(80, containerHeight - paddingPx * 2);
  const scale = Math.min(availW / slideSize.width, availH / slideSize.height);
  return Math.max(0.1, Math.min(2, Number(scale.toFixed(4))));
}

/**
 * Computes the axis-aligned bounding box around one or more slide elements.
 */
export function computeSelectionBounds(elements: ReadonlyArray<SlideElement>): Rect | null {
  if (elements.length === 0) return null;

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const el of elements) {
    const x1 = el.x;
    const y1 = el.y;
    const x2 = el.x + Math.max(0, el.width);
    const y2 = el.y + Math.max(0, el.height);
    if (x1 < minX) minX = x1;
    if (y1 < minY) minY = y1;
    if (x2 > maxX) maxX = x2;
    if (y2 > maxY) maxY = y2;
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;

  return {
    x: minX,
    y: minY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

interface SnapTarget {
  value: number;
  start: number;
  end: number;
  source: AlignmentGuide['source'];
}

/**
 * Computes magnetic alignment snapping for a moving bounding box against
 * canvas center/edges and sibling element left/center/right & top/middle/bottom edges.
 */
export function computeSnapGuides(
  movingBox: Rect,
  siblings: ReadonlyArray<Rect>,
  slideSize: SlideSize,
  thresholdPx = SNAP_THRESHOLD_PX,
): { snappedX: number; snappedY: number; guides: AlignmentGuide[] } {
  const safeThreshold = Math.max(1, Number.isFinite(thresholdPx) ? thresholdPx : SNAP_THRESHOLD_PX);

  const verticalTargets: SnapTarget[] = [
    { value: 0, start: 0, end: slideSize.height, source: 'canvas-edge' },
    { value: slideSize.width / 2, start: 0, end: slideSize.height, source: 'canvas-center' },
    { value: slideSize.width, start: 0, end: slideSize.height, source: 'canvas-edge' },
  ];

  const horizontalTargets: SnapTarget[] = [
    { value: 0, start: 0, end: slideSize.width, source: 'canvas-edge' },
    { value: slideSize.height / 2, start: 0, end: slideSize.width, source: 'canvas-center' },
    { value: slideSize.height, start: 0, end: slideSize.width, source: 'canvas-edge' },
  ];

  for (const sib of siblings) {
    const sLeft = sib.x;
    const sCenterX = sib.x + sib.width / 2;
    const sRight = sib.x + sib.width;
    const sTop = sib.y;
    const sCenterY = sib.y + sib.height / 2;
    const sBottom = sib.y + sib.height;

    const spanYStart = Math.min(movingBox.y, sTop);
    const spanYEnd = Math.max(movingBox.y + movingBox.height, sBottom);
    const spanXStart = Math.min(movingBox.x, sLeft);
    const spanXEnd = Math.max(movingBox.x + movingBox.width, sRight);

    verticalTargets.push(
      { value: sLeft, start: spanYStart, end: spanYEnd, source: 'sibling' },
      { value: sCenterX, start: spanYStart, end: spanYEnd, source: 'sibling' },
      { value: sRight, start: spanYStart, end: spanYEnd, source: 'sibling' },
    );
    horizontalTargets.push(
      { value: sTop, start: spanXStart, end: spanXEnd, source: 'sibling' },
      { value: sCenterY, start: spanXStart, end: spanXEnd, source: 'sibling' },
      { value: sBottom, start: spanXStart, end: spanXEnd, source: 'sibling' },
    );
  }

  const movingAnchorsX = [
    { offset: 0, pos: movingBox.x },
    { offset: movingBox.width / 2, pos: movingBox.x + movingBox.width / 2 },
    { offset: movingBox.width, pos: movingBox.x + movingBox.width },
  ];

  const movingAnchorsY = [
    { offset: 0, pos: movingBox.y },
    { offset: movingBox.height / 2, pos: movingBox.y + movingBox.height / 2 },
    { offset: movingBox.height, pos: movingBox.y + movingBox.height },
  ];

  let bestXDelta = Number.POSITIVE_INFINITY;
  let bestXDist = safeThreshold + 0.0001;
  let bestXTarget: SnapTarget | null = null;

  for (const anchor of movingAnchorsX) {
    for (const target of verticalTargets) {
      const dist = Math.abs(target.value - anchor.pos);
      if (
        dist < bestXDist ||
        (Math.abs(dist - bestXDist) < 0.001 &&
          target.source === 'canvas-center' &&
          bestXTarget?.source !== 'canvas-center')
      ) {
        bestXDist = dist;
        bestXDelta = target.value - anchor.pos;
        bestXTarget = target;
      }
    }
  }

  let bestYDelta = Number.POSITIVE_INFINITY;
  let bestYDist = safeThreshold + 0.0001;
  let bestYTarget: SnapTarget | null = null;

  for (const anchor of movingAnchorsY) {
    for (const target of horizontalTargets) {
      const dist = Math.abs(target.value - anchor.pos);
      if (
        dist < bestYDist ||
        (Math.abs(dist - bestYDist) < 0.001 &&
          target.source === 'canvas-center' &&
          bestYTarget?.source !== 'canvas-center')
      ) {
        bestYDist = dist;
        bestYDelta = target.value - anchor.pos;
        bestYTarget = target;
      }
    }
  }

  const snappedX = bestXTarget ? Math.round(movingBox.x + bestXDelta) : Math.round(movingBox.x);
  const snappedY = bestYTarget ? Math.round(movingBox.y + bestYDelta) : Math.round(movingBox.y);

  const guides: AlignmentGuide[] = [];
  if (bestXTarget) {
    guides.push({
      orientation: 'vertical',
      position: bestXTarget.value,
      start: bestXTarget.start,
      end: bestXTarget.end,
      source: bestXTarget.source,
    });
  }
  if (bestYTarget) {
    guides.push({
      orientation: 'horizontal',
      position: bestYTarget.value,
      start: bestYTarget.start,
      end: bestYTarget.end,
      source: bestYTarget.source,
    });
  }

  return { snappedX, snappedY, guides };
}

/**
 * Proportionally scales and re-centers elements when switching slide aspect ratios
 * so no element distorts or clips outside the new logical canvas bounds.
 */
export function reflowElementsForRatio(
  elements: ReadonlyArray<SlideElement>,
  fromRatio: SlideAspectRatio,
  toRatio: SlideAspectRatio,
): SlideElement[] {
  if (fromRatio === toRatio) {
    return elements.map((el) => ({ ...el }));
  }

  const fromSize = getSlideLogicalSize(fromRatio);
  const toSize = getSlideLogicalSize(toRatio);

  const scale = Math.min(toSize.width / fromSize.width, toSize.height / fromSize.height);
  const offsetX = (toSize.width - fromSize.width * scale) / 2;
  const offsetY = (toSize.height - fromSize.height * scale) / 2;

  return elements.map((el) => {
    const nextWidth = Math.max(MIN_ELEMENT_SIZE_PX, Math.round(el.width * scale));
    const nextHeight = Math.max(MIN_ELEMENT_SIZE_PX, Math.round(el.height * scale));
    const rawX = Math.round(el.x * scale + offsetX);
    const rawY = Math.round(el.y * scale + offsetY);

    const clampedX = Math.max(0, Math.min(toSize.width - nextWidth, rawX));
    const clampedY = Math.max(0, Math.min(toSize.height - nextHeight, rawY));

    if (el.type === 'text') {
      return {
        ...el,
        x: clampedX,
        y: clampedY,
        width: nextWidth,
        height: nextHeight,
        fontSize: Math.max(12, Math.round(el.fontSize * scale)),
      };
    }

    if (el.type === 'shape') {
      return {
        ...el,
        x: clampedX,
        y: clampedY,
        width: nextWidth,
        height: nextHeight,
        borderRadius: Math.max(0, Math.round(el.borderRadius * scale)),
      };
    }

    return {
      ...el,
      x: clampedX,
      y: clampedY,
      width: nextWidth,
      height: nextHeight,
    };
  });
}

export type ResizeHandleDirection = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

/**
 * Computes a resized element rect from an initial rect and logical drag delta.
 */
export function applyResizeHandleDelta(
  startRect: Rect,
  handle: ResizeHandleDirection,
  dx: number,
  dy: number,
  minSize = MIN_ELEMENT_SIZE_PX,
): Rect {
  let { x, y, width, height } = startRect;

  if (handle.includes('e')) {
    width = Math.max(minSize, startRect.width + dx);
  }
  if (handle.includes('s')) {
    height = Math.max(minSize, startRect.height + dy);
  }
  if (handle.includes('w')) {
    const nextWidth = Math.max(minSize, startRect.width - dx);
    x = startRect.x + (startRect.width - nextWidth);
    width = nextWidth;
  }
  if (handle.includes('n')) {
    const nextHeight = Math.max(minSize, startRect.height - dy);
    y = startRect.y + (startRect.height - nextHeight);
    height = nextHeight;
  }

  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height),
  };
}

/**
 * Checks whether two axis-aligned rectangles overlap (used for marquee selection).
 */
export function rectsIntersect(a: Rect, b: Rect): boolean {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  );
}
