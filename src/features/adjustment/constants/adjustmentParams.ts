import type {
  AdjustmentGroupId,
  AdjustmentParamKey,
  AdjustmentParamMeta,
  AdjustmentParams,
} from '../types/adjustment.types';

export const ADJUSTMENT_GROUPS: ReadonlyArray<{
  id: AdjustmentGroupId;
  labelZh: string;
}> = Object.freeze([
  { id: 'light', labelZh: '光影' },
  { id: 'color', labelZh: '色彩' },
  { id: 'detail', labelZh: '細節' },
]);

export const ADJUSTMENT_PARAM_LIST: ReadonlyArray<AdjustmentParamMeta> =
  Object.freeze([
    // Light (光影) — 6 params
    {
      key: 'exposure',
      group: 'light',
      labelZh: '曝光',
      min: -100,
      max: 100,
      defaultValue: 0,
      step: 1,
      iconName: 'Sun',
      trackTone: 'neutral',
    },
    {
      key: 'contrast',
      group: 'light',
      labelZh: '對比',
      min: -100,
      max: 100,
      defaultValue: 0,
      step: 1,
      iconName: 'Contrast',
      trackTone: 'neutral',
    },
    {
      key: 'highlights',
      group: 'light',
      labelZh: '高光',
      min: -100,
      max: 100,
      defaultValue: 0,
      step: 1,
      iconName: 'Sunrise',
      trackTone: 'neutral',
    },
    {
      key: 'shadows',
      group: 'light',
      labelZh: '陰影',
      min: -100,
      max: 100,
      defaultValue: 0,
      step: 1,
      iconName: 'Moon',
      trackTone: 'neutral',
    },
    {
      key: 'whites',
      group: 'light',
      labelZh: '白色',
      min: -100,
      max: 100,
      defaultValue: 0,
      step: 1,
      iconName: 'Circle',
      trackTone: 'neutral',
    },
    {
      key: 'blacks',
      group: 'light',
      labelZh: '黑色',
      min: -100,
      max: 100,
      defaultValue: 0,
      step: 1,
      iconName: 'CircleDot',
      trackTone: 'neutral',
    },

    // Color (色彩) — 4 params
    {
      key: 'temperature',
      group: 'color',
      labelZh: '色溫',
      min: -100,
      max: 100,
      defaultValue: 0,
      step: 1,
      iconName: 'Thermometer',
      trackTone: 'temperature',
    },
    {
      key: 'tint',
      group: 'color',
      labelZh: '色調',
      min: -100,
      max: 100,
      defaultValue: 0,
      step: 1,
      iconName: 'Pipette',
      trackTone: 'tint',
    },
    {
      key: 'vibrance',
      group: 'color',
      labelZh: '自然飽和',
      min: -100,
      max: 100,
      defaultValue: 0,
      step: 1,
      iconName: 'Sparkles',
      trackTone: 'neutral',
    },
    {
      key: 'saturation',
      group: 'color',
      labelZh: '飽和度',
      min: -100,
      max: 100,
      defaultValue: 0,
      step: 1,
      iconName: 'Droplets',
      trackTone: 'neutral',
    },

    // Detail & Style (細節與風格) — 5 params
    {
      key: 'clarity',
      group: 'detail',
      labelZh: '清晰度',
      min: -100,
      max: 100,
      defaultValue: 0,
      step: 1,
      iconName: 'Focus',
      trackTone: 'neutral',
    },
    {
      key: 'sharpen',
      group: 'detail',
      labelZh: '銳化',
      min: 0,
      max: 100,
      defaultValue: 0,
      step: 1,
      iconName: 'Triangle',
      trackTone: 'neutral',
    },
    {
      key: 'vignette',
      group: 'detail',
      labelZh: '暗角',
      min: 0,
      max: 100,
      defaultValue: 0,
      step: 1,
      iconName: 'Aperture',
      trackTone: 'neutral',
    },
    {
      key: 'grain',
      group: 'detail',
      labelZh: '顆粒',
      min: 0,
      max: 100,
      defaultValue: 0,
      step: 1,
      iconName: 'Grip',
      trackTone: 'neutral',
    },
    {
      key: 'fade',
      group: 'detail',
      labelZh: '褪色',
      min: 0,
      max: 100,
      defaultValue: 0,
      step: 1,
      iconName: 'CloudFog',
      trackTone: 'neutral',
    },
  ] satisfies AdjustmentParamMeta[]);

function buildParamMap(): Readonly<Record<AdjustmentParamKey, AdjustmentParamMeta>> {
  const map = {} as Record<AdjustmentParamKey, AdjustmentParamMeta>;
  for (const meta of ADJUSTMENT_PARAM_LIST) {
    map[meta.key] = meta;
  }
  return Object.freeze(map);
}

export const ADJUSTMENT_PARAM_MAP: Readonly<
  Record<AdjustmentParamKey, AdjustmentParamMeta>
> = buildParamMap();

export const ADJUSTMENT_PARAM_KEYS: ReadonlyArray<AdjustmentParamKey> = Object.freeze(
  ADJUSTMENT_PARAM_LIST.map((m) => m.key),
);

export const DEFAULT_ADJUSTMENT_PARAMS: Readonly<AdjustmentParams> = Object.freeze({
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  temperature: 0,
  tint: 0,
  vibrance: 0,
  saturation: 0,
  clarity: 0,
  sharpen: 0,
  vignette: 0,
  grain: 0,
  fade: 0,
} satisfies AdjustmentParams);

export function getParamsByGroup(
  group: AdjustmentGroupId,
): ReadonlyArray<AdjustmentParamMeta> {
  return ADJUSTMENT_PARAM_LIST.filter((meta) => meta.group === group);
}
