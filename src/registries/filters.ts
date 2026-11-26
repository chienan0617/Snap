export interface FilterRecipe {
  /** Additive brightness offset (-0.4..0.4) */
  brightness: number;
  /** Contrast multiplier (0.5..1.6, 1 = neutral) */
  contrast: number;
  /** Saturation multiplier (0..1.8, 1 = neutral) */
  saturation: number;
  /** Warm (+1) / cool (-1) temperature shift */
  temperature: number;
  /** Shadow lift fade amount (0..0.25) */
  fade: number;
  /** Optional warm/cool highlight tint [r, g, b, alpha] */
  tint?: readonly [number, number, number, number];
  /** Radial vignette darkening (0..0.55) */
  vignette: number;
  /** Subtle monochrome film grain amplitude (0..22) */
  grain: number;
}

export interface FilterDefinition {
  id: string;
  label: string;
  shortTag: string;
  recipe: FilterRecipe;
  /** Lightweight CSS filter approximation for fast preview thumbnails */
  cssPreview: string;
}

export const FILTER_REGISTRY: readonly FilterDefinition[] = [
  {
    id: 'original',
    label: '原圖',
    shortTag: 'RAW',
    recipe: {
      brightness: 0,
      contrast: 1,
      saturation: 1,
      temperature: 0,
      fade: 0,
      vignette: 0,
      grain: 0,
    },
    cssPreview: 'none',
  },
  {
    id: 'airy-jp',
    label: '日系通透',
    shortTag: 'JP',
    recipe: {
      brightness: 0.06,
      contrast: 0.94,
      saturation: 0.92,
      temperature: -0.14,
      fade: 0.08,
      tint: [224, 240, 255, 0.09],
      vignette: 0.04,
      grain: 4,
    },
    cssPreview: 'brightness(1.07) contrast(0.94) saturate(0.92) hue-rotate(-4deg)',
  },
  {
    id: 'warm-film',
    label: '底片暖調',
    shortTag: 'FILM',
    recipe: {
      brightness: 0.02,
      contrast: 1.05,
      saturation: 0.95,
      temperature: 0.24,
      fade: 0.1,
      tint: [255, 226, 188, 0.1],
      vignette: 0.18,
      grain: 12,
    },
    cssPreview: 'brightness(1.02) contrast(1.06) sepia(0.18) saturate(1.05)',
  },
  {
    id: 'urban-cool',
    label: '冷冽都會',
    shortTag: 'COOL',
    recipe: {
      brightness: -0.02,
      contrast: 1.14,
      saturation: 0.84,
      temperature: -0.26,
      fade: 0.03,
      tint: [190, 218, 245, 0.1],
      vignette: 0.16,
      grain: 6,
    },
    cssPreview: 'contrast(1.14) saturate(0.84) hue-rotate(-8deg) brightness(0.97)',
  },
  {
    id: 'noir-bw',
    label: '黑白高反差',
    shortTag: 'B&W',
    recipe: {
      brightness: -0.02,
      contrast: 1.28,
      saturation: 0,
      temperature: 0,
      fade: 0.04,
      vignette: 0.28,
      grain: 14,
    },
    cssPreview: 'grayscale(1) contrast(1.28) brightness(0.98)',
  },
  {
    id: 'cream-soft',
    label: '奶油柔光',
    shortTag: 'SOFT',
    recipe: {
      brightness: 0.07,
      contrast: 0.89,
      saturation: 0.88,
      temperature: 0.16,
      fade: 0.13,
      tint: [255, 244, 224, 0.12],
      vignette: 0.06,
      grain: 5,
    },
    cssPreview: 'brightness(1.08) contrast(0.9) sepia(0.14) saturate(0.9)',
  },
  {
    id: 'golden-hour',
    label: '黃昏琥珀',
    shortTag: 'GOLD',
    recipe: {
      brightness: 0.03,
      contrast: 1.09,
      saturation: 1.15,
      temperature: 0.34,
      fade: 0.05,
      tint: [255, 198, 128, 0.14],
      vignette: 0.22,
      grain: 7,
    },
    cssPreview: 'contrast(1.09) saturate(1.18) sepia(0.24) brightness(1.03)',
  },
  {
    id: 'vivid-chrome',
    label: '富士鮮活',
    shortTag: 'PRO',
    recipe: {
      brightness: 0.02,
      contrast: 1.12,
      saturation: 1.22,
      temperature: -0.05,
      fade: 0.02,
      tint: [216, 244, 238, 0.06],
      vignette: 0.1,
      grain: 5,
    },
    cssPreview: 'contrast(1.12) saturate(1.24) brightness(1.02)',
  },
  {
    id: 'muted-editorial',
    label: '雜誌低飽和',
    shortTag: 'EDIT',
    recipe: {
      brightness: -0.04,
      contrast: 1.08,
      saturation: 0.62,
      temperature: 0.06,
      fade: 0.09,
      tint: [224, 218, 206, 0.08],
      vignette: 0.26,
      grain: 9,
    },
    cssPreview: 'contrast(1.08) saturate(0.62) brightness(0.96) sepia(0.08)',
  },
] as const;

export function getFilterDefinition(id: string): FilterDefinition {
  return FILTER_REGISTRY.find((f) => f.id === id) ?? FILTER_REGISTRY[0];
}
