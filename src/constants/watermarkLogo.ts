/**
 * Pure vector CA monogram paths extracted directly from CA_logo (1).svg.
 * Original artboard: 1254x1254 with solid #000000 rect.
 * Tight bounding box of the two CA paths:
 *   x: 211..1034 (width = 823)
 *   y: 376..858  (height = 482)
 * Stripping the black square ensures an unobtrusive, luminance-adaptive watermark.
 */
export const CA_MONOGRAM_VIEWBOX = {
  minX: 211,
  minY: 376,
  width: 823,
  height: 482,
  aspectRatio: 823 / 482,
} as const;

export const CA_MONOGRAM_PATHS = [
  'M 663 376 L 455 376 C 320 376, 211 485, 211 620 C 211 753, 308 858, 441 858 L 542 858 L 608 758 L 447 758 C 371 758, 309 696, 309 620 C 309 544, 371 481, 447 481 L 592 481 Z',
  'M 740 376 L 1034 856 L 921 856 L 739 562 L 634 717 L 509 717 Z',
] as const;

export const WATERMARK_SPEC = {
  /** Width as a fraction of the exported image's short edge (spec: 8%–11%) */
  widthRatioOfShortEdge: 0.095,
  /** Right and bottom inset margin as a fraction of the short edge (spec: 3%–4%) */
  marginRatioOfShortEdge: 0.036,
  /** Subtle, editorial restraint opacity (spec: 0.24–0.32) */
  opacity: 0.28,
  /** Luminance threshold (0..255) above which watermark switches from white to deep charcoal */
  lightCornerThreshold: 148,
} as const;

export interface WatermarkRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WatermarkTheme {
  mode: 'light-on-dark' | 'dark-on-light';
  fill: string;
  shadowColor: string;
  opacity: number;
}

export function computeWatermarkLayout(canvasWidth: number, canvasHeight: number): WatermarkRect {
  const shortEdge = Math.min(canvasWidth, canvasHeight);
  const width = Math.round(shortEdge * WATERMARK_SPEC.widthRatioOfShortEdge);
  const height = Math.round(width / CA_MONOGRAM_VIEWBOX.aspectRatio);
  const margin = Math.round(shortEdge * WATERMARK_SPEC.marginRatioOfShortEdge);

  const x = Math.max(0, canvasWidth - margin - width);
  const y = Math.max(0, canvasHeight - margin - height);

  return { x, y, width, height };
}

export function computeRelativeLuminance(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function resolveWatermarkTheme(averageLuminance: number): WatermarkTheme {
  if (averageLuminance >= WATERMARK_SPEC.lightCornerThreshold) {
    return {
      mode: 'dark-on-light',
      fill: '#111216',
      shadowColor: 'rgba(255, 255, 255, 0.28)',
      opacity: WATERMARK_SPEC.opacity,
    };
  }
  return {
    mode: 'light-on-dark',
    fill: '#FFFFFF',
    shadowColor: 'rgba(0, 0, 0, 0.28)',
    opacity: WATERMARK_SPEC.opacity,
  };
}

export function buildWatermarkSvgString(fill: string): string {
  const { minX, minY, width, height } = CA_MONOGRAM_VIEWBOX;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${width} ${height}" width="${width}" height="${height}">`,
    `<g fill="${fill}" fill-rule="nonzero">`,
    ...CA_MONOGRAM_PATHS.map((d) => `<path d="${d}" />`),
    '</g>',
    '</svg>',
  ].join('');
}

export function buildWatermarkSvgDataUrl(fill: string): string {
  const svg = buildWatermarkSvgString(fill);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
