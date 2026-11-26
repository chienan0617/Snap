import { getStroke, type StrokeOptions } from 'perfect-freehand';
import { hexToRgb } from './paletteExtractor';
import type { BrushMode, BrushStroke } from '../types/editor';

export function buildSmoothPolygonPoints(
  stroke: Pick<BrushStroke, 'mode' | 'size' | 'points'>,
  canvasWidth: number,
  canvasHeight: number,
): number[][] {
  if (stroke.points.length === 0) return [];
  const shortEdge = Math.min(canvasWidth, canvasHeight);
  const unitScale = shortEdge / 1080;

  const pixelPoints = stroke.points.map(([nx, ny, p]) => [
    nx * canvasWidth,
    ny * canvasHeight,
    p,
  ]);

  // Duplicate single-tap point slightly so dot taps render cleanly
  const inputPoints =
    pixelPoints.length === 1
      ? [pixelPoints[0], [pixelPoints[0][0] + 0.5, pixelPoints[0][1] + 0.5, pixelPoints[0][2]]]
      : pixelPoints;

  const modeConfig: Record<BrushMode, StrokeOptions> = {
    marker: {
      size: Math.max(2, stroke.size * unitScale),
      thinning: 0.52,
      smoothing: 0.62,
      streamline: 0.56,
      simulatePressure: true,
    },
    highlighter: {
      size: Math.max(4, stroke.size * 1.85 * unitScale),
      thinning: 0.1,
      smoothing: 0.68,
      streamline: 0.6,
      simulatePressure: false,
      start: { cap: true, taper: 0 },
      end: { cap: true, taper: 0 },
    },
    neon: {
      size: Math.max(2, stroke.size * 0.88 * unitScale),
      thinning: 0.42,
      smoothing: 0.64,
      streamline: 0.58,
      simulatePressure: true,
    },
    eraser: {
      size: Math.max(6, stroke.size * 1.75 * unitScale),
      thinning: 0.12,
      smoothing: 0.55,
      streamline: 0.5,
      simulatePressure: false,
    },
  };

  return getStroke(inputPoints, modeConfig[stroke.mode]);
}

function traceSmoothPolygon(ctx: CanvasRenderingContext2D, outline: number[][]): void {
  if (outline.length < 2) return;
  ctx.beginPath();
  const [firstX, firstY] = outline[0];
  ctx.moveTo(firstX, firstY);

  for (let i = 0; i < outline.length; i += 1) {
    const [x0, y0] = outline[i];
    const [x1, y1] = outline[(i + 1) % outline.length];
    const midX = (x0 + x1) / 2;
    const midY = (y0 + y1) / 2;
    ctx.quadraticCurveTo(x0, y0, midX, midY);
  }
  ctx.closePath();
}

export function drawBrushStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Pick<BrushStroke, 'mode' | 'color' | 'size' | 'points'>,
  canvasWidth: number,
  canvasHeight: number,
): void {
  const outline = buildSmoothPolygonPoints(stroke, canvasWidth, canvasHeight);
  if (outline.length < 2) return;

  const shortEdge = Math.min(canvasWidth, canvasHeight);
  const unitScale = shortEdge / 1080;

  ctx.save();
  traceSmoothPolygon(ctx, outline);

  if (stroke.mode === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000000';
    ctx.fill();
    ctx.restore();
    return;
  }

  if (stroke.mode === 'highlighter') {
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = stroke.color;
    ctx.fill();
    ctx.restore();
    return;
  }

  if (stroke.mode === 'neon') {
    const rgb = hexToRgb(stroke.color);
    const glow = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.92)`;

    // Outer luminous halo
    ctx.shadowColor = glow;
    ctx.shadowBlur = Math.max(8, stroke.size * 1.45 * unitScale);
    ctx.fillStyle = stroke.color;
    ctx.fill();

    // Crisp bright filament core
    ctx.shadowColor = glow;
    ctx.shadowBlur = Math.max(4, stroke.size * 0.55 * unitScale);
    ctx.fillStyle = '#FFFFFF';
    ctx.globalAlpha = 0.82;
    ctx.fill();
    ctx.restore();
    return;
  }

  // Default marker
  ctx.fillStyle = stroke.color;
  ctx.fill();
  ctx.restore();
}

/**
 * Renders all brush strokes (including partial eraser strokes via destination-out)
 * onto an isolated transparent offscreen canvas so erasing never affects the base photo.
 */
export function renderBrushLayerCanvas(
  width: number,
  height: number,
  strokes: readonly BrushStroke[],
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  for (const stroke of strokes) {
    drawBrushStroke(ctx, stroke, canvas.width, canvas.height);
  }
  return canvas;
}
