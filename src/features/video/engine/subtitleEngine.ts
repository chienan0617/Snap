import { getFontDefinition } from '../../../registries/fonts';
import { DEFAULT_SUBTITLE_STYLE, MIN_OVERLAY_DURATION_MS } from '../constants/videoConfig';
import type { SubtitleCue, SubtitleStyleConfig } from '../types/video.types';

function makeCueId(index: number): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `sub_${crypto.randomUUID()}`;
  }
  return `sub_${Date.now().toString(36)}_${index}`;
}

/**
 * Formats milliseconds into standard SRT timestamp `HH:MM:SS,mmm`.
 */
export function formatSrtTimestamp(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const hours = Math.floor(safe / 3_600_000);
  const mins = Math.floor((safe % 3_600_000) / 60_000);
  const secs = Math.floor((safe % 60_000) / 1000);
  const millis = safe % 1000;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(millis).padStart(3, '0')}`;
}

/**
 * Parses an SRT timestamp (`HH:MM:SS,mmm` or `HH:MM:SS.mmm`) into milliseconds.
 */
export function parseSrtTimestamp(raw: string): number | null {
  const match = raw.trim().match(/^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  const secs = Number(match[3]);
  const millis = Number(match[4].padEnd(3, '0'));
  if (
    !Number.isFinite(hours) ||
    !Number.isFinite(mins) ||
    !Number.isFinite(secs) ||
    !Number.isFinite(millis)
  ) {
    return null;
  }
  return hours * 3_600_000 + mins * 60_000 + secs * 1000 + millis;
}

/**
 * Parses standard SubRip (.srt) text into normalized SubtitleCue items sorted by startMs.
 */
export function parseSrtToCues(srtText: string): SubtitleCue[] {
  const normalized = srtText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  for (let i = 0; i < blocks.length; i += 1) {
    const lines = blocks[i]
      .split('\n')
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0);
    if (lines.length < 2) continue;

    const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx < 0) continue;

    const parts = lines[timeLineIdx].split('-->');
    if (parts.length < 2) continue;

    const startMs = parseSrtTimestamp(parts[0]);
    const endMs = parseSrtTimestamp(parts[1].trim().split(/\s+/)[0] ?? '');
    if (startMs === null || endMs === null) continue;

    const text = lines
      .slice(timeLineIdx + 1)
      .join('\n')
      .trim();
    if (!text) continue;

    cues.push({
      id: makeCueId(i),
      text,
      startMs: Math.max(0, startMs),
      endMs: Math.max(startMs + MIN_OVERLAY_DURATION_MS, endMs),
    });
  }

  return cues.sort((a, b) => a.startMs - b.startMs);
}

/**
 * Serializes SubtitleCue items into valid UTF-8 SubRip (.srt) text.
 */
export function formatCuesToSrt(cues: readonly SubtitleCue[]): string {
  const sorted = [...cues].sort((a, b) => a.startMs - b.startMs);
  return sorted
    .map((cue, idx) => {
      const start = formatSrtTimestamp(cue.startMs);
      const end = formatSrtTimestamp(Math.max(cue.startMs + MIN_OVERLAY_DURATION_MS, cue.endMs));
      return `${idx + 1}\n${start} --> ${end}\n${cue.text.trim()}`;
    })
    .join('\n\n');
}

/**
 * Splits a multi-line script into evenly timed sequential SubtitleCue items across the timeline.
 */
export function splitScriptToCues(
  scriptText: string,
  startFromMs: number,
  totalDurationMs: number,
): SubtitleCue[] {
  const lines = scriptText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) return [];

  const safeStart = Math.max(0, Math.round(startFromMs));
  const defaultSpan = lines.length * 2400;
  const availableMs =
    totalDurationMs > safeStart + MIN_OVERLAY_DURATION_MS
      ? totalDurationMs - safeStart
      : defaultSpan;

  const perLineMs = Math.max(MIN_OVERLAY_DURATION_MS, Math.floor(availableMs / lines.length));
  const cues: SubtitleCue[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const startMs = safeStart + i * perLineMs;
    const endMs =
      i === lines.length - 1
        ? Math.max(startMs + MIN_OVERLAY_DURATION_MS, safeStart + availableMs)
        : startMs + perLineMs;
    cues.push({
      id: makeCueId(i),
      text: lines[i],
      startMs,
      endMs,
    });
  }

  return cues;
}

export function getActiveSubtitlesAtTime(
  subtitles: readonly SubtitleCue[],
  timeMs: number,
): SubtitleCue[] {
  const t = Math.round(timeMs);
  return subtitles.filter((cue) => t >= cue.startMs && t <= cue.endMs);
}

export function sanitizeSubtitleStyle(raw: unknown): SubtitleStyleConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SUBTITLE_STYLE };
  const obj = raw as Partial<SubtitleStyleConfig>;
  const validPresets: SubtitleStyleConfig['preset'][] = [
    'classic-bar',
    'cinema-outline',
    'yellow-cinema',
    'glass-pill',
    'minimal-shadow',
  ];
  return {
    preset: obj.preset && validPresets.includes(obj.preset) ? obj.preset : DEFAULT_SUBTITLE_STYLE.preset,
    fontId: typeof obj.fontId === 'string' && obj.fontId ? obj.fontId : DEFAULT_SUBTITLE_STYLE.fontId,
    fontSize:
      typeof obj.fontSize === 'number' && Number.isFinite(obj.fontSize)
        ? Math.max(24, Math.min(72, Math.round(obj.fontSize)))
        : DEFAULT_SUBTITLE_STYLE.fontSize,
    textColor: typeof obj.textColor === 'string' ? obj.textColor : DEFAULT_SUBTITLE_STYLE.textColor,
    outlineColor:
      typeof obj.outlineColor === 'string' ? obj.outlineColor : DEFAULT_SUBTITLE_STYLE.outlineColor,
    bgColor: typeof obj.bgColor === 'string' ? obj.bgColor : DEFAULT_SUBTITLE_STYLE.bgColor,
    bgOpacity:
      typeof obj.bgOpacity === 'number' && Number.isFinite(obj.bgOpacity)
        ? Math.max(0, Math.min(1, obj.bgOpacity))
        : DEFAULT_SUBTITLE_STYLE.bgOpacity,
    yPosition:
      typeof obj.yPosition === 'number' && Number.isFinite(obj.yPosition)
        ? Math.max(0.1, Math.min(0.95, obj.yPosition))
        : DEFAULT_SUBTITLE_STYLE.yPosition,
    bold: typeof obj.bold === 'boolean' ? obj.bold : DEFAULT_SUBTITLE_STYLE.bold,
  };
}

function wrapSubtitleLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const result: string[] = [];
  const paragraphs = text.split('\n');

  for (const para of paragraphs) {
    if (!para.trim()) continue;
    let current = '';
    for (const ch of Array.from(para)) {
      const candidate = current + ch;
      if (current.length > 0 && ctx.measureText(candidate).width > maxWidth) {
        result.push(current);
        current = ch;
      } else {
        current = candidate;
      }
    }
    if (current) result.push(current);
  }

  return result.length > 0 ? result : [''];
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0');
  const num = parseInt(full.slice(0, 6), 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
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

/**
 * Draws a SubtitleCue onto the video canvas (shared identically by live preview & export).
 */
export function drawSubtitleOnCanvas(
  ctx: CanvasRenderingContext2D,
  cue: SubtitleCue,
  style: SubtitleStyleConfig,
  width: number,
  height: number,
): void {
  const trimmed = cue.text.trim();
  if (!trimmed) return;

  const shortEdge = Math.min(width, height);
  const unitScale = shortEdge / 1080;
  const fontDef = getFontDefinition(style.fontId);
  const fontSizePx = Math.max(14, Math.round(style.fontSize * unitScale));
  const weight = style.bold ? 700 : fontDef.fontWeight;

  ctx.save();
  ctx.font = `${weight} ${fontSizePx}px ${fontDef.fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const maxTextWidth = width * 0.86;
  const lines = wrapSubtitleLines(ctx, trimmed, maxTextWidth);
  const lineHeight = fontSizePx * 1.36;
  const lineWidths = lines.map((line) => ctx.measureText(line).width);
  const maxLineW = Math.max(...lineWidths, fontSizePx);

  const padX = fontSizePx * 0.56;
  const padY = fontSizePx * 0.3;
  const boxW = Math.min(width * 0.94, maxLineW + padX * 2);
  const boxH = lines.length * lineHeight + padY * 2;
  const centerX = width / 2;
  const centerY = Math.max(
    boxH / 2 + 12 * unitScale,
    Math.min(height - boxH / 2 - 12 * unitScale, style.yPosition * height),
  );

  // Optional background bar / glass pill
  if (style.bgOpacity > 0.01) {
    const rectX = centerX - boxW / 2;
    const rectY = centerY - boxH / 2;
    const radius = style.preset === 'glass-pill' ? Math.min(boxH / 2, fontSizePx * 0.65) : fontSizePx * 0.28;
    drawRoundedRect(ctx, rectX, rectY, boxW, boxH, radius);
    ctx.fillStyle = hexToRgba(style.bgColor, style.bgOpacity);
    ctx.fill();

    if (style.preset === 'glass-pill') {
      ctx.lineWidth = Math.max(1, 1.5 * unitScale);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
      ctx.stroke();
    }
  }

  const startY = centerY - ((lines.length - 1) * lineHeight) / 2;
  const useOutline =
    style.preset === 'cinema-outline' || style.preset === 'yellow-cinema';

  for (let i = 0; i < lines.length; i += 1) {
    const ly = startY + i * lineHeight;
    const line = lines[i];

    if (useOutline) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(2.4, fontSizePx * 0.14);
      ctx.strokeStyle = style.outlineColor;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = fontSizePx * 0.16;
      ctx.shadowOffsetY = fontSizePx * 0.05;
      ctx.strokeText(line, centerX, ly);
    } else if (style.preset === 'minimal-shadow' || style.bgOpacity <= 0.05) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
      ctx.shadowBlur = fontSizePx * 0.28;
      ctx.shadowOffsetY = fontSizePx * 0.08;
    }

    ctx.fillStyle = style.textColor;
    ctx.fillText(line, centerX, ly);
  }

  ctx.restore();
}
