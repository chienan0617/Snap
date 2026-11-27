import { FabricObject, type TOriginX, type TOriginY } from 'fabric';
import { PIP_MASK_ORDER, type PipLayerState, type PipMaskShape } from '../types/editor';

export function getNextPipMask(current: PipMaskShape): PipMaskShape {
  if (current === 'cutout') return 'cutout';
  const idx = PIP_MASK_ORDER.indexOf(current);
  return PIP_MASK_ORDER[(idx + 1) % PIP_MASK_ORDER.length];
}

export function measurePipBox(
  pip: PipLayerState,
  unitScale = 1,
): { width: number; height: number } {
  const s = unitScale;
  if (pip.mask === 'cutout') {
    // Organic cutout sticker scaled naturally to ~50% of 1080 logical width
    const aspect = pip.width > 0 && pip.height > 0 ? pip.width / pip.height : 1;
    const maxEdge = 540 * s;
    if (aspect >= 1) {
      return {
        width: Math.ceil(maxEdge),
        height: Math.max(Math.ceil(120 * s), Math.ceil(maxEdge / aspect)),
      };
    }
    return {
      width: Math.max(Math.ceil(120 * s), Math.ceil(maxEdge * aspect)),
      height: Math.ceil(maxEdge),
    };
  }
  if (
    pip.mask === 'square' ||
    pip.mask === 'circle' ||
    pip.mask === 'heart' ||
    pip.mask === 'star'
  ) {
    return { width: Math.ceil(360 * s), height: Math.ceil(360 * s) };
  }
  if (pip.mask === 'polaroid') {
    return { width: Math.ceil(360 * s), height: Math.ceil(440 * s) };
  }
  // Rounded & rect preserve natural aspect ratio inside 380 max edge
  const aspect = pip.width > 0 && pip.height > 0 ? pip.width / pip.height : 1;
  if (aspect >= 1) {
    return {
      width: Math.ceil(380 * s),
      height: Math.max(Math.ceil(200 * s), Math.ceil((380 / aspect) * s)),
    };
  }
  return {
    width: Math.max(Math.ceil(200 * s), Math.ceil(380 * aspect * s)),
    height: Math.ceil(380 * s),
  };
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function traceHeartPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const topCurveHeight = h * 0.3;
  const cx = x + w / 2;
  ctx.beginPath();
  ctx.moveTo(cx, y + topCurveHeight);
  ctx.bezierCurveTo(cx, y, x, y, x, y + topCurveHeight);
  ctx.bezierCurveTo(
    x,
    y + (h + topCurveHeight) / 2,
    cx,
    y + (h + topCurveHeight) / 1.32,
    cx,
    y + h,
  );
  ctx.bezierCurveTo(
    cx,
    y + (h + topCurveHeight) / 1.32,
    x + w,
    y + (h + topCurveHeight) / 2,
    x + w,
    y + topCurveHeight,
  );
  ctx.bezierCurveTo(x + w, y, cx, y, cx, y + topCurveHeight);
  ctx.closePath();
}

function traceStarPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const cx = x + w / 2;
  const cy = y + h * 0.53;
  const outerR = Math.min(w, h) * 0.49;
  const innerR = Math.min(w, h) * 0.255;
  const pts: { x: number; y: number }[] = [];

  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const radius = i % 2 === 0 ? outerR : innerR;
    pts.push({
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
    });
  }

  const cornerSmooth = 0.2;
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[(i - 1 + pts.length) % pts.length];
    const curr = pts[i];
    const next = pts[(i + 1) % pts.length];

    const startX = curr.x + (prev.x - curr.x) * cornerSmooth;
    const startY = curr.y + (prev.y - curr.y) * cornerSmooth;
    const endX = curr.x + (next.x - curr.x) * cornerSmooth;
    const endY = curr.y + (next.y - curr.y) * cornerSmooth;

    if (i === 0) {
      ctx.moveTo(startX, startY);
    } else {
      ctx.lineTo(startX, startY);
    }
    ctx.quadraticCurveTo(curr.x, curr.y, endX, endY);
  }
  ctx.closePath();
}

export type PipImageSource = HTMLImageElement | HTMLCanvasElement;

function getImageSourceDimensions(img: PipImageSource | null): { w: number; h: number } {
  if (!img) return { w: 0, h: 0 };
  if ('naturalWidth' in img) {
    return { w: img.naturalWidth || img.width || 0, h: img.naturalHeight || img.height || 0 };
  }
  return { w: img.width || 0, h: img.height || 0 };
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: PipImageSource,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const { w: rawW, h: rawH } = getImageSourceDimensions(img);
  const imgW = rawW || 1;
  const imgH = rawH || 1;
  const scale = Math.max(w / imgW, h / imgH);
  const drawW = imgW * scale;
  const drawH = imgH * scale;
  ctx.drawImage(img, x + (w - drawW) / 2, y + (h - drawH) / 2, drawW, drawH);
}

/**
 * Draws a foreground Picture-in-Picture photo with vector shape clipping mask
 * (rounded, rect, square, circle, heart, star, or Polaroid frame) centered at (0, 0).
 */
export function drawPipAtOrigin(
  ctx: CanvasRenderingContext2D,
  pip: PipLayerState,
  img: PipImageSource | null,
  unitScale = 1,
): void {
  const s = unitScale;
  const { width: w, height: h } = measurePipBox(pip, s);
  const left = -w / 2;
  const top = -h / 2;
  const hasDrawableImg = getImageSourceDimensions(img).w > 0;

  ctx.save();

  // Organic transparent AI cutout sticker: preserve full alpha silhouette with zero rectangular clipping
  if (pip.mask === 'cutout') {
    if (pip.shadow) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
      ctx.shadowBlur = 22 * s;
      ctx.shadowOffsetY = 8 * s;
    }
    if (img && hasDrawableImg) {
      ctx.drawImage(img, left, top, w, h);
    }
    ctx.restore();
    return;
  }

  if (pip.mask === 'polaroid') {
    // Polaroid frame shell
    ctx.save();
    traceRoundedRect(ctx, left, top, w, h, 12 * s);
    if (pip.shadow) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = 28 * s;
      ctx.shadowOffsetY = 10 * s;
    }
    ctx.fillStyle = '#F4F5F7';
    ctx.fill();
    ctx.restore();

    const pad = 20 * s;
    const imgSize = w - pad * 2;
    const imgX = left + pad;
    const imgY = top + pad;

    ctx.save();
    traceRoundedRect(ctx, imgX, imgY, imgSize, imgSize, 4 * s);
    ctx.clip();
    if (img && hasDrawableImg) {
      drawCoverImage(ctx, img, imgX, imgY, imgSize, imgSize);
    } else {
      ctx.fillStyle = '#1B1E26';
      ctx.fillRect(imgX, imgY, imgSize, imgSize);
    }
    ctx.restore();

    if (pip.caption) {
      ctx.fillStyle = '#14161C';
      ctx.font = `700 ${26 * s}px "LXGW WenKai TC", "Noto Serif TC", cursive`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pip.caption.slice(0, 24), 0, imgY + imgSize + 42 * s);
    }

    ctx.restore();
    return;
  }

  const traceMask = () => {
    if (pip.mask === 'circle') {
      ctx.beginPath();
      ctx.arc(0, 0, Math.min(w, h) / 2, 0, Math.PI * 2);
      ctx.closePath();
    } else if (pip.mask === 'heart') {
      traceHeartPath(ctx, left, top, w, h);
    } else if (pip.mask === 'star') {
      traceStarPath(ctx, left, top, w, h);
    } else if (pip.mask === 'rect') {
      ctx.beginPath();
      ctx.rect(left, top, w, h);
      ctx.closePath();
    } else if (pip.mask === 'square') {
      traceRoundedRect(ctx, left, top, w, h, 30 * s);
    } else {
      traceRoundedRect(ctx, left, top, w, h, 28 * s);
    }
  };

  // Shadow pass
  if (pip.shadow) {
    ctx.save();
    traceMask();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
    ctx.shadowBlur = 28 * s;
    ctx.shadowOffsetY = 10 * s;
    ctx.fillStyle = '#0B0C10';
    ctx.fill();
    ctx.restore();
  }

  // Clipped image pass
  ctx.save();
  traceMask();
  ctx.clip();
  if (img && hasDrawableImg) {
    drawCoverImage(ctx, img, left, top, w, h);
  } else {
    ctx.fillStyle = '#1B1E26';
    ctx.fillRect(left, top, w, h);
  }
  ctx.restore();

  // Optional clean border
  if (pip.border) {
    ctx.save();
    traceMask();
    ctx.lineWidth = Math.max(2, 4 * s);
    ctx.strokeStyle = 'rgba(244, 245, 247, 0.85)';
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

export class StyledPipObject extends FabricObject {
  public layerId: string;
  public pipData: PipLayerState;
  private pipImage: PipImageSource | null = null;

  constructor(
    pip: PipLayerState,
    canvasWidth: number,
    canvasHeight: number,
    img: PipImageSource | null,
  ) {
    const dims = measurePipBox(pip, 1);
    super({
      left: pip.x * canvasWidth,
      top: pip.y * canvasHeight,
      width: dims.width,
      height: dims.height,
      originX: 'center' as TOriginX,
      originY: 'center' as TOriginY,
      scaleX: pip.scale,
      scaleY: pip.scale,
      angle: pip.angle,
      hasBorders: true,
      hasControls: true,
      borderColor: 'rgba(244, 245, 247, 0.78)',
      borderScaleFactor: 1.5,
      cornerColor: '#FFFFFF',
      cornerStrokeColor: '#0B0C10',
      cornerSize: 11,
      cornerStyle: 'circle',
      transparentCorners: false,
      padding: 8,
      objectCaching: false,
    });
    this.layerId = pip.id;
    this.pipData = pip;
    this.pipImage = img;
    this.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false });
  }

  public syncPip(
    pip: PipLayerState,
    canvasWidth: number,
    canvasHeight: number,
    img: PipImageSource | null,
  ): void {
    this.pipData = pip;
    this.pipImage = img;
    const dims = measurePipBox(pip, 1);
    this.set({
      left: pip.x * canvasWidth,
      top: pip.y * canvasHeight,
      width: dims.width,
      height: dims.height,
      scaleX: pip.scale,
      scaleY: pip.scale,
      angle: pip.angle,
      visible: pip.visible,
      selectable: !pip.locked,
      evented: !pip.locked,
    });
    this.setCoords();
  }

  public override _render(ctx: CanvasRenderingContext2D): void {
    drawPipAtOrigin(ctx, this.pipData, this.pipImage, 1);
  }
}
