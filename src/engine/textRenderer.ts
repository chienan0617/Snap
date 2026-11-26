import { FabricObject, type TOriginX, type TOriginY } from 'fabric';
import { getFontDefinition } from '../registries/fonts';
import { isLightHexColor, hexToRgb } from './paletteExtractor';
import type { TextLayerState } from '../types/editor';

export interface MeasuredTextLayout {
  lines: string[];
  lineWidths: number[];
  lineHeightPx: number;
  fontSizePx: number;
  letterSpacingPx: number;
  paddingX: number;
  paddingY: number;
  boxWidth: number;
  boxHeight: number;
}

function measureLineWidth(
  ctx: CanvasRenderingContext2D,
  line: string,
  letterSpacingPx: number,
): number {
  if (!line) return 0;
  if (Math.abs(letterSpacingPx) < 0.05) {
    return ctx.measureText(line).width;
  }
  const chars = Array.from(line);
  let total = 0;
  for (let i = 0; i < chars.length; i += 1) {
    total += ctx.measureText(chars[i]).width;
    if (i < chars.length - 1) total += letterSpacingPx;
  }
  return total;
}

function drawSpacedLine(
  ctx: CanvasRenderingContext2D,
  line: string,
  startX: number,
  y: number,
  letterSpacingPx: number,
  mode: 'fill' | 'stroke',
): void {
  if (Math.abs(letterSpacingPx) < 0.05) {
    if (mode === 'stroke') {
      ctx.strokeText(line, startX, y);
    } else {
      ctx.fillText(line, startX, y);
    }
    return;
  }

  let cursorX = startX;
  for (const ch of Array.from(line)) {
    if (mode === 'stroke') {
      ctx.strokeText(ch, cursorX, y);
    } else {
      ctx.fillText(ch, cursorX, y);
    }
    cursorX += ctx.measureText(ch).width + letterSpacingPx;
  }
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function measureStyledTextLayout(
  ctx: CanvasRenderingContext2D,
  layer: TextLayerState,
  unitScale = 1,
): MeasuredTextLayout {
  const fontDef = getFontDefinition(layer.fontId);
  const fontSizePx = Math.max(12, layer.fontSize * unitScale);
  const letterSpacingPx = (layer.letterSpacing / 1000) * fontSizePx;
  const lineHeightPx = fontSizePx * layer.lineHeight;

  ctx.save();
  ctx.font = `${fontDef.fontWeight} ${fontSizePx}px ${fontDef.fontFamily}`;

  const rawLines = (layer.text || ' ').split('\n');
  const lines = rawLines.length > 0 ? rawLines : [' '];
  const lineWidths = lines.map((line) => measureLineWidth(ctx, line, letterSpacingPx));
  const maxLineWidth = Math.max(fontSizePx * 0.8, ...lineWidths);
  ctx.restore();

  const hasPill = layer.styleVariant === 'solid' || layer.styleVariant === 'glass';
  const paddingX = hasPill ? fontSizePx * 0.42 : fontSizePx * 0.22;
  const paddingY = hasPill ? fontSizePx * 0.26 : fontSizePx * 0.16;

  const boxWidth = maxLineWidth + paddingX * 2;
  const boxHeight = lines.length * lineHeightPx + paddingY * 2;

  return {
    lines,
    lineWidths,
    lineHeightPx,
    fontSizePx,
    letterSpacingPx,
    paddingX,
    paddingY,
    boxWidth,
    boxHeight,
  };
}

/**
 * Draws a single TextLayerState centered around (0, 0) in local coordinates.
 * Shared identically between Fabric StyledTextObject and the offscreen Export Pipeline.
 */
export function drawStyledTextAtOrigin(
  ctx: CanvasRenderingContext2D,
  layer: TextLayerState,
  unitScale = 1,
  premeasured?: MeasuredTextLayout,
): void {
  const layout = premeasured ?? measureStyledTextLayout(ctx, layer, unitScale);
  const fontDef = getFontDefinition(layer.fontId);

  ctx.save();
  ctx.globalAlpha = layer.opacity;
  ctx.font = `${fontDef.fontWeight} ${layout.fontSizePx}px ${fontDef.fontFamily}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const topY = -layout.boxHeight / 2 + layout.paddingY;
  const contentLeft = -layout.boxWidth / 2 + layout.paddingX;
  const contentWidth = layout.boxWidth - layout.paddingX * 2;
  const pillRadius = layout.fontSizePx * 0.28;
  const pillPadX = layout.fontSizePx * 0.34;
  const pillPadY = layout.fontSizePx * 0.14;

  // Pass 1: Draw per-line background pills for 'solid' and 'glass'
  if (layer.styleVariant === 'solid' || layer.styleVariant === 'glass') {
    const rgb = hexToRgb(layer.color);
    layout.lines.forEach((line, idx) => {
      if (!line.trim()) return;
      const lineW = layout.lineWidths[idx];
      const lineCenterY = topY + idx * layout.lineHeightPx + layout.lineHeightPx / 2;
      let startX = contentLeft;
      if (layer.align === 'center') {
        startX = contentLeft + (contentWidth - lineW) / 2;
      } else if (layer.align === 'right') {
        startX = contentLeft + (contentWidth - lineW);
      }

      const rectX = startX - pillPadX;
      const rectY = lineCenterY - layout.fontSizePx * 0.56 - pillPadY * 0.5;
      const rectW = lineW + pillPadX * 2;
      const rectH = layout.fontSizePx * 1.12 + pillPadY;

      drawRoundedRectPath(ctx, rectX, rectY, rectW, rectH, pillRadius);

      if (layer.styleVariant === 'solid') {
        ctx.fillStyle = layer.color;
        ctx.shadowColor = 'rgba(0, 0, 0, 0.24)';
        ctx.shadowBlur = layout.fontSizePx * 0.22;
        ctx.shadowOffsetY = layout.fontSizePx * 0.06;
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
      } else {
        // Frosted glass pill with tinted obsidian translucent fill and specular hairline border
        const tintFill = isLightHexColor(layer.color)
          ? `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.22)`
          : `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.42)`;
        ctx.fillStyle = tintFill;
        ctx.shadowColor = 'rgba(0, 0, 0, 0.32)';
        ctx.shadowBlur = layout.fontSizePx * 0.28;
        ctx.shadowOffsetY = layout.fontSizePx * 0.08;
        ctx.fill();

        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;

        ctx.lineWidth = Math.max(1.25, layout.fontSizePx * 0.032);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
        ctx.stroke();
      }
    });
  }

  // Pass 2: Draw text glyphs
  layout.lines.forEach((line, idx) => {
    if (!line) return;
    const lineW = layout.lineWidths[idx];
    const lineCenterY = topY + idx * layout.lineHeightPx + layout.lineHeightPx / 2;
    let startX = contentLeft;
    if (layer.align === 'center') {
      startX = contentLeft + (contentWidth - lineW) / 2;
    } else if (layer.align === 'right') {
      startX = contentLeft + (contentWidth - lineW);
    }

    if (layer.styleVariant === 'plain') {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = layout.fontSizePx * 0.22;
      ctx.shadowOffsetY = layout.fontSizePx * 0.04;
      ctx.fillStyle = layer.color;
      drawSpacedLine(ctx, line, startX, lineCenterY, layout.letterSpacingPx, 'fill');
    } else if (layer.styleVariant === 'solid') {
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.fillStyle = isLightHexColor(layer.color) ? '#0B0C10' : '#FFFFFF';
      drawSpacedLine(ctx, line, startX, lineCenterY, layout.letterSpacingPx, 'fill');
    } else if (layer.styleVariant === 'glass') {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.32)';
      ctx.shadowBlur = layout.fontSizePx * 0.14;
      ctx.shadowOffsetY = layout.fontSizePx * 0.03;
      ctx.fillStyle = '#FFFFFF';
      drawSpacedLine(ctx, line, startX, lineCenterY, layout.letterSpacingPx, 'fill');
    } else if (layer.styleVariant === 'neon') {
      const rgb = hexToRgb(layer.color);
      const glow = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.85)`;

      // Outer atmospheric glow + dark contrast outline
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(2, layout.fontSizePx * 0.085);
      ctx.strokeStyle = layer.color;
      ctx.shadowColor = glow;
      ctx.shadowBlur = layout.fontSizePx * 0.42;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
      drawSpacedLine(ctx, line, startX, lineCenterY, layout.letterSpacingPx, 'stroke');

      // Second crisp core glow
      ctx.shadowColor = glow;
      ctx.shadowBlur = layout.fontSizePx * 0.18;
      ctx.fillStyle = isLightHexColor(layer.color) ? '#FFFFFF' : '#F8FAFC';
      drawSpacedLine(ctx, line, startX, lineCenterY, layout.letterSpacingPx, 'fill');
    }
  });

  ctx.restore();
}

const measureCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
const measureCtx = measureCanvas ? measureCanvas.getContext('2d') : null;

/**
 * Custom Fabric.js v7 vector object for IG-style multi-line text layers.
 * Editing happens in ImeTextOverlay (DOM textarea), guaranteeing zero CJK IME glitches.
 */
export class StyledTextObject extends FabricObject {
  public layerId: string;
  public layerData: TextLayerState;
  private cachedLayout: MeasuredTextLayout | null = null;

  constructor(layer: TextLayerState, canvasWidth: number, canvasHeight: number) {
    super({
      left: layer.x * canvasWidth,
      top: layer.y * canvasHeight,
      originX: 'center' as TOriginX,
      originY: 'center' as TOriginY,
      scaleX: layer.scale,
      scaleY: layer.scale,
      angle: layer.angle,
      hasBorders: true,
      hasControls: true,
      borderColor: 'rgba(244, 245, 247, 0.78)',
      borderScaleFactor: 1.5,
      cornerColor: '#FFFFFF',
      cornerStrokeColor: '#0B0C10',
      cornerSize: 11,
      cornerStyle: 'circle',
      transparentCorners: false,
      padding: 10,
      objectCaching: false,
    });
    this.layerId = layer.id;
    this.layerData = layer;
    this.setControlsVisibility({
      mt: false,
      mb: false,
      ml: false,
      mr: false,
    });
    this.recomputeDimensions();
  }

  public syncLayer(layer: TextLayerState, canvasWidth: number, canvasHeight: number): void {
    this.layerData = layer;
    this.set({
      left: layer.x * canvasWidth,
      top: layer.y * canvasHeight,
      scaleX: layer.scale,
      scaleY: layer.scale,
      angle: layer.angle,
    });
    this.recomputeDimensions();
    this.setCoords();
  }

  public recomputeDimensions(): void {
    if (!measureCtx) return;
    const layout = measureStyledTextLayout(measureCtx, this.layerData, 1);
    this.cachedLayout = layout;
    this.set({
      width: Math.ceil(layout.boxWidth),
      height: Math.ceil(layout.boxHeight),
    });
  }

  public override _render(ctx: CanvasRenderingContext2D): void {
    drawStyledTextAtOrigin(ctx, this.layerData, 1, this.cachedLayout ?? undefined);
  }
}
