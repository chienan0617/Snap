import { FabricObject, type TOriginX, type TOriginY } from 'fabric';
import { hexToRgb, mixHex } from './paletteExtractor';
import type { StickerLayerState, StickerTheme } from '../types/editor';

interface StickerPalette {
  bg: string;
  bgEnd?: string;
  border: string;
  titleColor: string;
  subColor: string;
  chipFill: string;
  barTrack: string;
  barFill: string;
}

function resolveStickerPalette(theme: StickerTheme, accentHex: string): StickerPalette {
  const rgb = hexToRgb(accentHex || '#3B4558');

  if (theme === 'light') {
    return {
      bg: '#F4F5F7',
      border: 'rgba(11, 12, 16, 0.12)',
      titleColor: '#0B0C10',
      subColor: '#525866',
      chipFill: 'rgba(11, 12, 16, 0.08)',
      barTrack: 'rgba(11, 12, 16, 0.14)',
      barFill: '#0B0C10',
    };
  }

  if (theme === 'dark') {
    return {
      bg: '#13151B',
      border: 'rgba(255, 255, 255, 0.16)',
      titleColor: '#F4F5F7',
      subColor: '#A6ABB8',
      chipFill: 'rgba(255, 255, 255, 0.1)',
      barTrack: 'rgba(255, 255, 255, 0.16)',
      barFill: '#F4F5F7',
    };
  }

  if (theme === 'gradient') {
    const start = mixHex(accentHex || '#3B4558', '#1C2029', 0.2);
    const end = mixHex(accentHex || '#3B4558', '#0B0C10', 0.65);
    return {
      bg: start,
      bgEnd: end,
      border: 'rgba(255, 255, 255, 0.24)',
      titleColor: '#FFFFFF',
      subColor: 'rgba(244, 245, 247, 0.78)',
      chipFill: 'rgba(255, 255, 255, 0.16)',
      barTrack: 'rgba(255, 255, 255, 0.22)',
      barFill: '#FFFFFF',
    };
  }

  // 'glass' default (Editorial Obsidian frosted)
  return {
    bg: `rgba(${Math.round(rgb.r * 0.25 + 14)}, ${Math.round(rgb.g * 0.25 + 15)}, ${Math.round(rgb.b * 0.25 + 20)}, 0.72)`,
    border: 'rgba(255, 255, 255, 0.24)',
    titleColor: '#F4F5F7',
    subColor: '#C9CDD8',
    chipFill: 'rgba(255, 255, 255, 0.13)',
    barTrack: 'rgba(255, 255, 255, 0.2)',
    barFill: '#F4F5F7',
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fillCardShell(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  pal: StickerPalette,
  unitScale: number,
): void {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.36)';
  ctx.shadowBlur = 24 * unitScale;
  ctx.shadowOffsetY = 8 * unitScale;

  if (pal.bgEnd) {
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, pal.bg);
    grad.addColorStop(1, pal.bgEnd);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = pal.bg;
  }
  ctx.fill();
  ctx.restore();

  // Crisp hairline perimeter
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.lineWidth = Math.max(1.2, 1.8 * unitScale);
  ctx.strokeStyle = pal.border;
  ctx.stroke();
  ctx.restore();
}

function drawImageCoverClipped(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const imgW = img.naturalWidth || img.width || 1;
  const imgH = img.naturalHeight || img.height || 1;
  const scale = Math.max(w / imgW, h / imgH);
  const drawW = imgW * scale;
  const drawH = imgH * scale;
  const dx = x + (w - drawW) / 2;
  const dy = y + (h - drawH) / 2;

  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, radius);
  ctx.clip();
  ctx.drawImage(img, dx, dy, drawW, drawH);
  ctx.restore();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

const measureCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
const measureCtx = measureCanvas ? measureCanvas.getContext('2d') : null;

export function measureStickerDimensions(
  sticker: StickerLayerState,
  unitScale = 1,
): { width: number; height: number } {
  const s = unitScale;

  if (sticker.kind === 'location' || sticker.kind === 'mention' || sticker.kind === 'hashtag') {
    const fontSize = 34 * s;
    let textWidth = 180 * s;
    if (measureCtx) {
      measureCtx.save();
      measureCtx.font = `600 ${fontSize}px "IBM Plex Sans", "Noto Sans TC", sans-serif`;
      const raw =
        sticker.kind === 'mention'
          ? sticker.title.startsWith('@')
            ? sticker.title
            : `@${sticker.title}`
          : sticker.kind === 'hashtag'
            ? sticker.title.startsWith('#')
              ? sticker.title
              : `#${sticker.title}`
            : sticker.title;
      textWidth = Math.max(96 * s, measureCtx.measureText(raw || '標籤').width);
      measureCtx.restore();
    }
    const extraIcon = sticker.kind === 'location' ? 42 * s : 0;
    return {
      width: Math.min(820 * s, Math.ceil(textWidth + extraIcon + 64 * s)),
      height: Math.ceil(78 * s),
    };
  }

  if (sticker.kind === 'music') return { width: Math.ceil(490 * s), height: Math.ceil(138 * s) };
  if (sticker.kind === 'date') return { width: Math.ceil(350 * s), height: Math.ceil(92 * s) };
  if (sticker.kind === 'polaroid') return { width: Math.ceil(380 * s), height: Math.ceil(465 * s) };
  if (sticker.kind === 'poll') return { width: Math.ceil(460 * s), height: Math.ceil(236 * s) };
  return { width: Math.ceil(440 * s), height: Math.ceil(202 * s) }; // 'qa'
}

/**
 * Draws any structured StickerLayerState centered around (0, 0).
 * Used identically by StyledStickerObject on the live canvas and offscreen Export Pipeline.
 */
export function drawStickerAtOrigin(
  ctx: CanvasRenderingContext2D,
  sticker: StickerLayerState,
  unitScale = 1,
  coverImg: HTMLImageElement | null = null,
): void {
  const s = unitScale;
  const { width: w, height: h } = measureStickerDimensions(sticker, s);
  const left = -w / 2;
  const top = -h / 2;
  const pal = resolveStickerPalette(sticker.theme, sticker.accentColor);

  ctx.save();

  // 1. Social Pills: location / mention / hashtag
  if (sticker.kind === 'location' || sticker.kind === 'mention' || sticker.kind === 'hashtag') {
    fillCardShell(ctx, left, top, w, h, h / 2, pal, s);

    const fontSize = 34 * s;
    ctx.font = `600 ${fontSize}px "IBM Plex Sans", "Noto Sans TC", sans-serif`;
    ctx.fillStyle = pal.titleColor;
    ctx.textBaseline = 'middle';

    if (sticker.kind === 'location') {
      // Vector map pin icon
      const px = left + 36 * s;
      const py = 0;
      ctx.save();
      ctx.strokeStyle = pal.titleColor;
      ctx.lineWidth = 2.8 * s;
      ctx.beginPath();
      ctx.arc(px, py - 5 * s, 10 * s, Math.PI, 0, false);
      ctx.quadraticCurveTo(px + 10 * s, py + 7 * s, px, py + 15 * s);
      ctx.quadraticCurveTo(px - 10 * s, py + 7 * s, px - 10 * s, py - 5 * s);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px, py - 5 * s, 3.2 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.textAlign = 'left';
      const label = truncateText(ctx, sticker.title || '地點標籤', w - 92 * s);
      ctx.fillText(label, left + 64 * s, 1 * s);
    } else {
      const prefix = sticker.kind === 'mention' ? '@' : '#';
      const raw = sticker.title || `${prefix}ca.studio`;
      const text = raw.startsWith(prefix) ? raw : `${prefix}${raw}`;
      ctx.textAlign = 'center';
      ctx.fillText(truncateText(ctx, text, w - 48 * s), 0, 1 * s);
    }

    ctx.restore();
    return;
  }

  // 2. Music Player Card
  if (sticker.kind === 'music') {
    fillCardShell(ctx, left, top, w, h, 26 * s, pal, s);

    const coverSize = 96 * s;
    const coverX = left + 21 * s;
    const coverY = top + (h - coverSize) / 2;

    if (coverImg && coverImg.naturalWidth > 0) {
      drawImageCoverClipped(ctx, coverImg, coverX, coverY, coverSize, coverSize, 16 * s);
    } else {
      // Crisp darkroom vinyl disc emblem fallback
      drawRoundedRect(ctx, coverX, coverY, coverSize, coverSize, 16 * s);
      ctx.fillStyle = pal.chipFill;
      ctx.fill();
      ctx.strokeStyle = pal.border;
      ctx.lineWidth = 1.4 * s;
      ctx.stroke();

      const cx = coverX + coverSize / 2;
      const cy = coverY + coverSize / 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 30 * s, 0, Math.PI * 2);
      ctx.strokeStyle = pal.titleColor;
      ctx.lineWidth = 2.4 * s;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 8 * s, 0, Math.PI * 2);
      ctx.fillStyle = pal.titleColor;
      ctx.fill();
    }

    const textX = coverX + coverSize + 20 * s;
    const textMaxW = w - (coverSize + 64 * s);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = pal.titleColor;
    ctx.font = `600 ${28 * s}px "IBM Plex Sans", "Noto Sans TC", sans-serif`;
    ctx.fillText(truncateText(ctx, sticker.title || 'Midnight Film', textMaxW), textX, top + 24 * s);

    ctx.fillStyle = pal.subColor;
    ctx.font = `500 ${20 * s}px "IBM Plex Sans", "Noto Sans TC", sans-serif`;
    ctx.fillText(
      truncateText(ctx, sticker.subtitle || 'CA Studio', textMaxW),
      textX,
      top + 60 * s,
    );

    // Playback progress bar
    const barY = top + 102 * s;
    const barH = 7 * s;
    const barW = textMaxW - 32 * s;
    drawRoundedRect(ctx, textX, barY, barW, barH, barH / 2);
    ctx.fillStyle = pal.barTrack;
    ctx.fill();

    const pct = Math.max(0.06, Math.min(1, (sticker.progress || 40) / 100));
    drawRoundedRect(ctx, textX, barY, barW * pct, barH, barH / 2);
    ctx.fillStyle = pal.barFill;
    ctx.fill();

    // Small play triangle right of bar
    const playX = textX + barW + 14 * s;
    const playY = barY + barH / 2;
    ctx.beginPath();
    ctx.moveTo(playX, playY - 8 * s);
    ctx.lineTo(playX + 12 * s, playY);
    ctx.lineTo(playX, playY + 8 * s);
    ctx.closePath();
    ctx.fillStyle = pal.titleColor;
    ctx.fill();

    ctx.restore();
    return;
  }

  // 3. Date / Countdown Film Stamp Card
  if (sticker.kind === 'date') {
    fillCardShell(ctx, left, top, w, h, 20 * s, pal, s);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = pal.titleColor;
    ctx.font = `600 ${32 * s}px "JetBrains Mono", "Noto Sans TC", monospace`;
    ctx.fillText(
      truncateText(ctx, sticker.title || '2026.11.26', w - 40 * s),
      0,
      sticker.subtitle ? -14 * s : 0,
    );

    if (sticker.subtitle) {
      ctx.fillStyle = pal.subColor;
      ctx.font = `500 ${17 * s}px "IBM Plex Sans", "Noto Sans TC", sans-serif`;
      ctx.fillText(truncateText(ctx, sticker.subtitle, w - 44 * s), 0, 22 * s);
    }

    ctx.restore();
    return;
  }

  // 4. Polaroid Frame Card
  if (sticker.kind === 'polaroid') {
    fillCardShell(ctx, left, top, w, h, 14 * s, pal, s);

    const pad = 22 * s;
    const innerW = w - pad * 2;
    const innerH = innerW;
    const imgX = left + pad;
    const imgY = top + pad;

    if (coverImg && coverImg.naturalWidth > 0) {
      drawImageCoverClipped(ctx, coverImg, imgX, imgY, innerW, innerH, 6 * s);
    } else {
      drawRoundedRect(ctx, imgX, imgY, innerW, innerH, 6 * s);
      ctx.fillStyle = pal.chipFill;
      ctx.fill();
      ctx.strokeStyle = pal.border;
      ctx.lineWidth = 1.4 * s;
      ctx.stroke();

      // Subtle camera aperture mark
      const cx = imgX + innerW / 2;
      const cy = imgY + innerH / 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 34 * s, 0, Math.PI * 2);
      ctx.strokeStyle = pal.subColor;
      ctx.lineWidth = 2.2 * s;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 12 * s, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Bottom handwritten note
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = pal.titleColor;
    ctx.font = `700 ${28 * s}px "LXGW WenKai TC", "Noto Serif TC", cursive`;
    ctx.fillText(
      truncateText(ctx, sticker.title || '光影剛好的午後', innerW),
      0,
      imgY + innerH + 40 * s,
    );

    if (sticker.subtitle) {
      ctx.fillStyle = pal.subColor;
      ctx.font = `500 ${15 * s}px "JetBrains Mono", monospace`;
      ctx.fillText(
        truncateText(ctx, sticker.subtitle, innerW),
        0,
        imgY + innerH + 74 * s,
      );
    }

    ctx.restore();
    return;
  }

  // 5. Interactive Visual Poll Card
  if (sticker.kind === 'poll') {
    fillCardShell(ctx, left, top, w, h, 26 * s, pal, s);

    const padX = 28 * s;
    const innerW = w - padX * 2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = pal.titleColor;
    ctx.font = `600 ${26 * s}px "IBM Plex Sans", "Noto Sans TC", sans-serif`;
    ctx.fillText(truncateText(ctx, sticker.title || '投票選擇', innerW), 0, top + 46 * s);

    const pctA = Math.max(5, Math.min(95, Math.round(sticker.progress || 64)));
    const pctB = 100 - pctA;
    const rows = [
      { label: sticker.subtitle || '選項 A', pct: pctA, y: top + 92 * s },
      { label: sticker.optionB || '選項 B', pct: pctB, y: top + 158 * s },
    ];

    for (const row of rows) {
      const rowH = 52 * s;
      drawRoundedRect(ctx, left + padX, row.y, innerW, rowH, 16 * s);
      ctx.fillStyle = pal.chipFill;
      ctx.fill();

      drawRoundedRect(ctx, left + padX, row.y, innerW * (row.pct / 100), rowH, 16 * s);
      ctx.fillStyle = pal.barTrack;
      ctx.fill();

      ctx.textAlign = 'left';
      ctx.fillStyle = pal.titleColor;
      ctx.font = `600 ${22 * s}px "IBM Plex Sans", "Noto Sans TC", sans-serif`;
      ctx.fillText(truncateText(ctx, row.label, innerW - 96 * s), left + padX + 18 * s, row.y + rowH / 2);

      ctx.textAlign = 'right';
      ctx.fillStyle = pal.subColor;
      ctx.font = `600 ${19 * s}px "JetBrains Mono", monospace`;
      ctx.fillText(`${row.pct}%`, left + w - padX - 18 * s, row.y + rowH / 2);
    }

    ctx.restore();
    return;
  }

  // 6. Q&A Visual Card
  fillCardShell(ctx, left, top, w, h, 26 * s, pal, s);
  const padX = 28 * s;
  const innerW = w - padX * 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = pal.titleColor;
  ctx.font = `600 ${26 * s}px "IBM Plex Sans", "Noto Sans TC", sans-serif`;
  ctx.fillText(truncateText(ctx, sticker.title || '想問我什麼？', innerW), 0, top + 52 * s);

  const boxY = top + 94 * s;
  const boxH = 78 * s;
  drawRoundedRect(ctx, left + padX, boxY, innerW, boxH, 18 * s);
  ctx.fillStyle = pal.chipFill;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 1.4 * s;
  ctx.stroke();

  ctx.fillStyle = pal.subColor;
  ctx.font = `500 ${21 * s}px "IBM Plex Sans", "Noto Sans TC", sans-serif`;
  ctx.fillText(
    truncateText(ctx, sticker.subtitle || '在這裡輸入你的想法…', innerW - 36 * s),
    0,
    boxY + boxH / 2,
  );

  ctx.restore();
}

export class StyledStickerObject extends FabricObject {
  public layerId: string;
  public stickerData: StickerLayerState;
  private coverImg: HTMLImageElement | null = null;

  constructor(
    sticker: StickerLayerState,
    canvasWidth: number,
    canvasHeight: number,
    coverImg: HTMLImageElement | null,
  ) {
    const dims = measureStickerDimensions(sticker, 1);
    super({
      left: sticker.x * canvasWidth,
      top: sticker.y * canvasHeight,
      width: dims.width,
      height: dims.height,
      originX: 'center' as TOriginX,
      originY: 'center' as TOriginY,
      scaleX: sticker.scale,
      scaleY: sticker.scale,
      angle: sticker.angle,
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
    this.layerId = sticker.id;
    this.stickerData = sticker;
    this.coverImg = coverImg;
    this.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false });
  }

  public syncSticker(
    sticker: StickerLayerState,
    canvasWidth: number,
    canvasHeight: number,
    coverImg: HTMLImageElement | null,
  ): void {
    this.stickerData = sticker;
    this.coverImg = coverImg;
    const dims = measureStickerDimensions(sticker, 1);
    this.set({
      left: sticker.x * canvasWidth,
      top: sticker.y * canvasHeight,
      width: dims.width,
      height: dims.height,
      scaleX: sticker.scale,
      scaleY: sticker.scale,
      angle: sticker.angle,
      visible: sticker.visible,
      selectable: !sticker.locked,
      evented: !sticker.locked,
    });
    this.setCoords();
  }

  public override _render(ctx: CanvasRenderingContext2D): void {
    drawStickerAtOrigin(ctx, this.stickerData, 1, this.coverImg);
  }
}
