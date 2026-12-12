import {
  ADJUSTMENT_PARAM_KEYS,
  ADJUSTMENT_PARAM_MAP,
  DEFAULT_ADJUSTMENT_PARAMS,
} from '../constants/adjustmentParams';
import type { AdjustmentParamKey, AdjustmentParams } from '../types/adjustment.types';

export { DEFAULT_ADJUSTMENT_PARAMS };

export function createDefaultAdjustmentParams(): AdjustmentParams {
  return { ...DEFAULT_ADJUSTMENT_PARAMS };
}

export function clampParam(key: AdjustmentParamKey, value: number): number {
  const meta = ADJUSTMENT_PARAM_MAP[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return meta.defaultValue;
  }
  const rounded = Math.round(value);
  if (rounded < meta.min) return meta.min;
  if (rounded > meta.max) return meta.max;
  return rounded === 0 ? 0 : rounded;
}

export function sanitizeAdjustmentParams(
  input: Partial<AdjustmentParams> | Partial<Record<string, unknown>> | null | undefined,
): AdjustmentParams {
  const result = createDefaultAdjustmentParams();
  if (!input || typeof input !== 'object') {
    return result;
  }

  const record = input as Record<string, unknown>;
  for (const key of ADJUSTMENT_PARAM_KEYS) {
    const raw = record[key];
    if (typeof raw === 'number') {
      result[key] = clampParam(key, raw);
    } else if (typeof raw === 'string' && raw.trim() !== '') {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) {
        result[key] = clampParam(key, parsed);
      }
    }
  }

  return result;
}

export function isDefaultParams(params: AdjustmentParams): boolean {
  for (const key of ADJUSTMENT_PARAM_KEYS) {
    if (params[key] !== ADJUSTMENT_PARAM_MAP[key].defaultValue) {
      return false;
    }
  }
  return true;
}

export function areParamsEqual(
  a: AdjustmentParams,
  b: AdjustmentParams,
): boolean {
  for (const key of ADJUSTMENT_PARAM_KEYS) {
    if (a[key] !== b[key]) {
      return false;
    }
  }
  return true;
}

export function countModifiedParams(params: AdjustmentParams): number {
  let count = 0;
  for (const key of ADJUSTMENT_PARAM_KEYS) {
    if (params[key] !== ADJUSTMENT_PARAM_MAP[key].defaultValue) {
      count += 1;
    }
  }
  return count;
}

/**
 * Migrates legacy CA Studio Phase 2 6-parameter ToneAdjustments:
 *   brightness [-50..50] -> exposure [-100..100] (scaled x2)
 *   contrast [-50..50]   -> contrast [-100..100] (scaled x2)
 *   temperature [-50..50]-> temperature [-100..100] (scaled x2)
 *   saturation [-100..100], vignette [0..100], grain [0..100] -> preserved 1:1
 *
 * If the object already contains v2 keys (e.g., `exposure`), it is sanitized directly
 * without rescaling so repeated migrations are strictly idempotent.
 */
export function migrateLegacyAdjustments(
  legacy: Record<string, unknown> | null | undefined,
): AdjustmentParams {
  if (!legacy || typeof legacy !== 'object') {
    return createDefaultAdjustmentParams();
  }

  const isAlreadyV2 =
    'exposure' in legacy ||
    'highlights' in legacy ||
    'shadows' in legacy ||
    'clarity' in legacy ||
    'sharpen' in legacy;

  if (isAlreadyV2) {
    return sanitizeAdjustmentParams(legacy);
  }

  const readFinite = (val: unknown): number =>
    typeof val === 'number' && Number.isFinite(val) ? val : 0;

  return sanitizeAdjustmentParams({
    exposure: readFinite(legacy.brightness) * 2,
    contrast: readFinite(legacy.contrast) * 2,
    temperature: readFinite(legacy.temperature) * 2,
    saturation: readFinite(legacy.saturation),
    vignette: readFinite(legacy.vignette),
    grain: readFinite(legacy.grain),
  });
}

export function formatParamValue(
  key: AdjustmentParamKey,
  value: number,
): string {
  const clamped = clampParam(key, value);
  const meta = ADJUSTMENT_PARAM_MAP[key];
  if (clamped > 0 && meta.min < 0) {
    return `+${clamped}`;
  }
  return `${clamped}`;
}

export function srgbChannelToLinear(c: number): number {
  const v = Math.min(1, Math.max(0, c));
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function linearChannelToSrgb(c: number): number {
  const v = Math.min(1, Math.max(0, c));
  return v <= 0.0031308
    ? v * 12.92
    : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}
