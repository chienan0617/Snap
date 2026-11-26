import { Vibrant } from 'node-vibrant/browser';
import { DEFAULT_PALETTE } from '../store/useEditorStore';
import type { ExtractedPalette } from '../types/editor';

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return { r, g, b };
  }
  const num = parseInt(clean.slice(0, 6), 16);
  if (Number.isNaN(num)) return { r: 24, g: 24, b: 28 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function isLightHexColor(hex: string): boolean {
  const { r, g, b } = hexToRgb(hex);
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 158;
}

export function mixHex(hexA: string, hexB: string, weightB: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex(
    a.r * (1 - w) + b.r * w,
    a.g * (1 - w) + b.g * w,
    a.b * (1 - w) + b.b * w,
  );
}

function deduplicateHexList(colors: (string | undefined | null)[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const c of colors) {
    if (!c) continue;
    const normalized = c.toUpperCase();
    if (!seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
    }
  }
  return result;
}

/**
 * Samples top & bottom average hues as a fast fallback if Vibrant returns sparse swatches.
 */
function sampleFallbackColors(img: HTMLImageElement): { top: string; bottom: string } {
  const canvas = document.createElement('canvas');
  canvas.width = 24;
  canvas.height = 24;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      top: DEFAULT_PALETTE.gradientStart,
      bottom: DEFAULT_PALETTE.gradientEnd,
    };
  }
  ctx.drawImage(img, 0, 0, 24, 24);
  const data = ctx.getImageData(0, 0, 24, 24).data;

  const avgRegion = (startRow: number, endRow: number) => {
    let r = 0;
    let g = 0;
    let b = 0;
    let count = 0;
    for (let y = startRow; y < endRow; y++) {
      for (let x = 0; x < 24; x++) {
        const idx = (y * 24 + x) * 4;
        r += data[idx];
        g += data[idx + 1];
        b += data[idx + 2];
        count += 1;
      }
    }
    if (count === 0) return '#1D222C';
    return rgbToHex(r / count, g / count, b / count);
  };

  return {
    top: avgRegion(0, 10),
    bottom: avgRegion(14, 24),
  };
}

export async function extractPaletteFromImage(img: HTMLImageElement): Promise<ExtractedPalette> {
  const fallback = sampleFallbackColors(img);

  try {
    const palette = await Vibrant.from(img).maxColorCount(48).quality(4).getPalette();

    const vibrant = palette.Vibrant?.hex;
    const lightVibrant = palette.LightVibrant?.hex;
    const darkVibrant = palette.DarkVibrant?.hex;
    const muted = palette.Muted?.hex;
    const lightMuted = palette.LightMuted?.hex;
    const darkMuted = palette.DarkMuted?.hex;

    // IG-style harmonious dual-tone gradient: soft, never glaring neon
    const rawStart = muted ?? lightMuted ?? vibrant ?? fallback.top;
    const rawEnd = darkMuted ?? darkVibrant ?? fallback.bottom;

    const gradientStart = mixHex(rawStart, '#14161C', 0.28);
    const gradientEnd = mixHex(rawEnd, '#0B0C10', 0.42);

    // Subtle darkroom ambient halo colors behind the floating stage
    const ambientPrimary = vibrant ?? muted ?? fallback.top;
    const ambientSecondary = darkVibrant ?? darkMuted ?? fallback.bottom;

    const swatches = deduplicateHexList([
      '#FFFFFF',
      '#111216',
      lightVibrant,
      vibrant,
      lightMuted,
      muted,
      darkVibrant,
      darkMuted,
      fallback.top,
      fallback.bottom,
    ]).slice(0, 8);

    return {
      gradientStart,
      gradientEnd,
      ambientPrimary,
      ambientSecondary,
      swatches,
    };
  } catch {
    const gradientStart = mixHex(fallback.top, '#14161C', 0.3);
    const gradientEnd = mixHex(fallback.bottom, '#0B0C10', 0.45);
    return {
      gradientStart,
      gradientEnd,
      ambientPrimary: fallback.top,
      ambientSecondary: fallback.bottom,
      swatches: deduplicateHexList([
        '#FFFFFF',
        '#111216',
        fallback.top,
        fallback.bottom,
        ...DEFAULT_PALETTE.swatches,
      ]).slice(0, 8),
    };
  }
}
