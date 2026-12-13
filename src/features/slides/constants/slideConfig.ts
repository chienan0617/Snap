import { FONT_REGISTRY, type FontDefinition } from '../../../registries/fonts';
import type {
  ElementAnimation,
  ElementAnimationType,
  SlideAspectRatio,
  SlideSize,
  SlideThemeId,
  SlideTransitionType,
} from '../types/slides.types';

export const MAX_SLIDES_PER_DECK = 60;
export const MAX_HISTORY_STEPS = 50;
export const SNAP_THRESHOLD_PX = 8;
export const MIN_ELEMENT_SIZE_PX = 24;
export const MAX_TABLE_ROWS = 12;
export const MAX_TABLE_COLS = 8;
export const DEFAULT_SLIDE_TITLE = '未命名簡報';

export const SLIDE_LOGICAL_SIZES: Readonly<Record<SlideAspectRatio, SlideSize>> = {
  '16:9': { width: 1920, height: 1080 },
  '4:3': { width: 1440, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
  '1:1': { width: 1080, height: 1080 },
} as const;

export const SLIDE_PPTX_INCHES: Readonly<Record<SlideAspectRatio, SlideSize>> = {
  '16:9': { width: 10, height: 5.625 },
  '4:3': { width: 10, height: 7.5 },
  '9:16': { width: 5.625, height: 10 },
  '1:1': { width: 7.5, height: 7.5 },
} as const;

export const ASPECT_RATIO_OPTIONS: ReadonlyArray<{
  id: SlideAspectRatio;
  label: string;
  hint: string;
}> = [
  { id: '16:9', label: '16:9', hint: '寬螢幕簡報' },
  { id: '4:3', label: '4:3', hint: '經典投影' },
  { id: '9:16', label: '9:16', hint: '直式簡報' },
  { id: '1:1', label: '1:1', hint: '方形社群' },
] as const;

export const TRANSITION_OPTIONS: ReadonlyArray<{
  id: SlideTransitionType;
  label: string;
}> = [
  { id: 'none', label: '無轉場' },
  { id: 'fade', label: '柔和淡入' },
  { id: 'slide-left', label: '向左滑動' },
  { id: 'zoom', label: '微幅縮放' },
] as const;

export const ANIMATION_OPTIONS: ReadonlyArray<{
  id: ElementAnimationType;
  label: string;
}> = [
  { id: 'none', label: '無動畫' },
  { id: 'fade-in', label: '淡入' },
  { id: 'rise', label: '輕盈上浮' },
  { id: 'pop', label: '彈性彈出' },
  { id: 'slide-in', label: '側向滑入' },
] as const;

export const DEFAULT_ELEMENT_ANIMATION: Readonly<ElementAnimation> = {
  type: 'none',
  durationMs: 500,
  delayMs: 0,
  order: 0,
} as const;

/** Reuse all 16 curated Traditional Chinese & Latin fonts from Photo Studio's FONT_REGISTRY */
export const SLIDE_FONTS: ReadonlyArray<FontDefinition> = FONT_REGISTRY;

export function resolveSlideFontByFamily(fontFamily: string): FontDefinition {
  const normalized = fontFamily.trim().toLowerCase();
  const exact = SLIDE_FONTS.find(
    (f) =>
      f.fontFamily.toLowerCase() === normalized ||
      f.primaryFamily.toLowerCase() === normalized ||
      normalized.includes(f.primaryFamily.toLowerCase()),
  );
  return exact ?? SLIDE_FONTS[0];
}

export interface SlideThemePalette {
  id: SlideThemeId;
  nameZh: string;
  isDark: boolean;
  bgSolid: string;
  bgGradientCss: string;
  bgGradientColors: [string, string];
  surfaceFill: string;
  surfaceBorder: string;
  glassFill: string;
  glassBorder: string;
  inkPrimary: string;
  inkSecondary: string;
  inkMuted: string;
  accentPrimary: string;
  accentSecondary: string;
  accentTertiary: string;
  tableHeaderBg: string;
  tableCellBg: string;
  tableBorder: string;
  chartPalette: readonly [string, string, string, string, string];
  swatches: readonly string[];
}

export const SLIDE_THEMES: Readonly<Record<SlideThemeId, SlideThemePalette>> = {
  'obsidian-glass': {
    id: 'obsidian-glass',
    nameZh: '深色毛玻璃',
    isDark: true,
    bgSolid: '#0B0C10',
    bgGradientCss: 'linear-gradient(135deg, #0B0C10 0%, #151923 58%, #0E1117 100%)',
    bgGradientColors: ['#0B0C10', '#151923'],
    surfaceFill: '#151821',
    surfaceBorder: 'rgba(255, 255, 255, 0.16)',
    glassFill: 'rgba(255, 255, 255, 0.08)',
    glassBorder: 'rgba(255, 255, 255, 0.22)',
    inkPrimary: '#F4F5F7',
    inkSecondary: '#C5C9D4',
    inkMuted: '#9BA2B2',
    accentPrimary: '#D4A373',
    accentSecondary: '#7B9683',
    accentTertiary: '#9FB3C8',
    tableHeaderBg: '#1E2330',
    tableCellBg: '#12151E',
    tableBorder: '#2D3343',
    chartPalette: ['#D4A373', '#7B9683', '#9FB3C8', '#E6C29F', '#6B7C93'],
    swatches: ['#F4F5F7', '#C5C9D4', '#D4A373', '#7B9683', '#9FB3C8', '#E6C29F', '#151821', '#0B0C10'],
  },
  'editorial-paper': {
    id: 'editorial-paper',
    nameZh: '淺色雜誌紙',
    isDark: false,
    bgSolid: '#F5F3EE',
    bgGradientCss: 'linear-gradient(135deg, #F7F5F0 0%, #EFECE4 100%)',
    bgGradientColors: ['#F7F5F0', '#EFECE4'],
    surfaceFill: '#FFFFFF',
    surfaceBorder: 'rgba(20, 22, 27, 0.12)',
    glassFill: 'rgba(255, 255, 255, 0.72)',
    glassBorder: 'rgba(20, 22, 27, 0.14)',
    inkPrimary: '#14161B',
    inkSecondary: '#474D59',
    inkMuted: '#6C7280',
    accentPrimary: '#B86B4B',
    accentSecondary: '#3D6B59',
    accentTertiary: '#355C7D',
    tableHeaderBg: '#EAE6DC',
    tableCellBg: '#FFFFFF',
    tableBorder: '#D5CFC3',
    chartPalette: ['#B86B4B', '#3D6B59', '#355C7D', '#C9975B', '#64748B'],
    swatches: ['#14161B', '#474D59', '#B86B4B', '#3D6B59', '#355C7D', '#C9975B', '#EAE6DC', '#FFFFFF'],
  },
  'slate-mineral': {
    id: 'slate-mineral',
    nameZh: '霧藍礦石',
    isDark: true,
    bgSolid: '#111822',
    bgGradientCss: 'linear-gradient(145deg, #0F1620 0%, #1B2736 55%, #121B26 100%)',
    bgGradientColors: ['#0F1620', '#1B2736'],
    surfaceFill: '#1A2433',
    surfaceBorder: 'rgba(226, 236, 246, 0.16)',
    glassFill: 'rgba(226, 236, 246, 0.08)',
    glassBorder: 'rgba(226, 236, 246, 0.22)',
    inkPrimary: '#EEF2F6',
    inkSecondary: '#BDC9D7',
    inkMuted: '#8FA1B5',
    accentPrimary: '#D9B682',
    accentSecondary: '#7EA698',
    accentTertiary: '#93B5C6',
    tableHeaderBg: '#233245',
    tableCellBg: '#16202D',
    tableBorder: '#32455C',
    chartPalette: ['#D9B682', '#93B5C6', '#7EA698', '#C7927A', '#7A8FA6'],
    swatches: ['#EEF2F6', '#BDC9D7', '#D9B682', '#93B5C6', '#7EA698', '#C7927A', '#1A2433', '#111822'],
  },
} as const;

export const SLIDE_THEME_LIST: ReadonlyArray<SlideThemePalette> = [
  SLIDE_THEMES['obsidian-glass'],
  SLIDE_THEMES['editorial-paper'],
  SLIDE_THEMES['slate-mineral'],
] as const;

export const BACKGROUND_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  kind: 'solid' | 'gradient';
  color: string;
  gradientCss?: string;
  gradientColors?: [string, string];
}> = [
  {
    id: 'obsidian-grad',
    label: '黑曜柔霧',
    kind: 'gradient',
    color: '#0B0C10',
    gradientCss: SLIDE_THEMES['obsidian-glass'].bgGradientCss,
    gradientColors: ['#0B0C10', '#151923'],
  },
  {
    id: 'obsidian-solid',
    label: '純粹黑曜',
    kind: 'solid',
    color: '#0B0C10',
  },
  {
    id: 'paper-grad',
    label: '暖白雜誌',
    kind: 'gradient',
    color: '#F5F3EE',
    gradientCss: SLIDE_THEMES['editorial-paper'].bgGradientCss,
    gradientColors: ['#F7F5F0', '#EFECE4'],
  },
  {
    id: 'paper-solid',
    label: '極簡純白',
    kind: 'solid',
    color: '#FFFFFF',
  },
  {
    id: 'mineral-grad',
    label: '霧藍礦石',
    kind: 'gradient',
    color: '#111822',
    gradientCss: SLIDE_THEMES['slate-mineral'].bgGradientCss,
    gradientColors: ['#0F1620', '#1B2736'],
  },
  {
    id: 'forest-dark',
    label: '深林青黛',
    kind: 'gradient',
    color: '#101B18',
    gradientCss: 'linear-gradient(140deg, #0E1715 0%, #1B2C27 100%)',
    gradientColors: ['#0E1715', '#1B2C27'],
  },
  {
    id: 'warm-charcoal',
    label: '暖岩炭灰',
    kind: 'gradient',
    color: '#181615',
    gradientCss: 'linear-gradient(140deg, #161413 0%, #26211E 100%)',
    gradientColors: ['#161413', '#26211E'],
  },
  {
    id: 'sand-stone',
    label: '溫潤砂岩',
    kind: 'solid',
    color: '#EAE4DA',
  },
] as const;
