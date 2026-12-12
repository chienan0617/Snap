import { describe, expect, it } from 'vitest';
import {
  ADJUSTMENT_GROUPS,
  ADJUSTMENT_PARAM_LIST,
  ADJUSTMENT_PARAM_MAP,
  DEFAULT_ADJUSTMENT_PARAMS,
  getParamsByGroup,
} from '../constants/adjustmentParams';
import {
  areParamsEqual,
  clampParam,
  countModifiedParams,
  formatParamValue,
  isDefaultParams,
  linearChannelToSrgb,
  migrateLegacyAdjustments,
  sanitizeAdjustmentParams,
  srgbChannelToLinear,
} from '../engine/mathUtils';

describe('adjustmentParams metadata & mathUtils', () => {
  it('defines exactly 15 parameters across 3 groups with complete lookup map', () => {
    expect(ADJUSTMENT_GROUPS.map((g) => g.id)).toEqual(['light', 'color', 'detail']);
    expect(ADJUSTMENT_PARAM_LIST).toHaveLength(15);
    expect(getParamsByGroup('light')).toHaveLength(6);
    expect(getParamsByGroup('color')).toHaveLength(4);
    expect(getParamsByGroup('detail')).toHaveLength(5);

    for (const meta of ADJUSTMENT_PARAM_LIST) {
      expect(ADJUSTMENT_PARAM_MAP[meta.key]).toBe(meta);
      expect(DEFAULT_ADJUSTMENT_PARAMS[meta.key]).toBe(0);
    }
  });

  it('clamps out-of-range, negative unidirectional, NaN, and Infinity values safely', () => {
    expect(clampParam('exposure', 999)).toBe(100);
    expect(clampParam('exposure', -999)).toBe(-100);
    expect(clampParam('sharpen', -50)).toBe(0);
    expect(clampParam('vignette', -12)).toBe(0);
    expect(clampParam('grain', 142.7)).toBe(100);
    expect(clampParam('fade', -0)).toBe(0);
    expect(clampParam('clarity', Number.NaN)).toBe(0);
    expect(clampParam('contrast', Number.POSITIVE_INFINITY)).toBe(0);
    expect(clampParam('highlights', Number.NEGATIVE_INFINITY)).toBe(0);
    expect(clampParam('temperature', 24.6)).toBe(25);
  });

  it('sanitizes partial/corrupt objects, strips unknown fields, and fills defaults', () => {
    const clean = sanitizeAdjustmentParams({
      exposure: 999,
      sharpen: -50,
      clarity: Number.NaN,
      temperature: '35',
      unknownMaliciousField: 42,
    });

    expect(clean.exposure).toBe(100);
    expect(clean.sharpen).toBe(0);
    expect(clean.clarity).toBe(0);
    expect(clean.temperature).toBe(35);
    expect(clean.fade).toBe(0);
    expect('unknownMaliciousField' in clean).toBe(false);

    expect(sanitizeAdjustmentParams(null)).toEqual(DEFAULT_ADJUSTMENT_PARAMS);
    expect(sanitizeAdjustmentParams(undefined)).toEqual(DEFAULT_ADJUSTMENT_PARAMS);
  });

  it('checks default equality, param equality, and counts modified parameters', () => {
    const base = sanitizeAdjustmentParams({});
    expect(isDefaultParams(base)).toBe(true);
    expect(countModifiedParams(base)).toBe(0);

    const edited = { ...base, exposure: 18, vignette: 24 };
    expect(isDefaultParams(edited)).toBe(false);
    expect(countModifiedParams(edited)).toBe(2);
    expect(areParamsEqual(base, edited)).toBe(false);
    expect(areParamsEqual(edited, { ...edited })).toBe(true);
  });

  it('migrates legacy 6-param CA Studio ToneAdjustments and stays idempotent on v2', () => {
    const migrated = migrateLegacyAdjustments({
      brightness: 20,
      contrast: -15,
      saturation: 35,
      temperature: 10,
      vignette: 40,
      grain: 22,
    });

    expect(migrated).toEqual({
      ...DEFAULT_ADJUSTMENT_PARAMS,
      exposure: 40,
      contrast: -30,
      saturation: 35,
      temperature: 20,
      vignette: 40,
      grain: 22,
    });

    // Idempotent on already-migrated v2 params (does NOT rescale contrast/temperature again)
    const secondPass = migrateLegacyAdjustments(
      migrated as unknown as Record<string, unknown>,
    );
    expect(secondPass).toEqual(migrated);

    expect(migrateLegacyAdjustments(null)).toEqual(DEFAULT_ADJUSTMENT_PARAMS);
    expect(migrateLegacyAdjustments(undefined)).toEqual(DEFAULT_ADJUSTMENT_PARAMS);
  });

  it('formats signed bidirectional vs unsigned unidirectional display strings', () => {
    expect(formatParamValue('exposure', 18)).toBe('+18');
    expect(formatParamValue('exposure', -12)).toBe('-12');
    expect(formatParamValue('exposure', 0)).toBe('0');
    expect(formatParamValue('vignette', 35)).toBe('35');
  });

  it('round-trips sRGB <-> linear color channel conversion cleanly', () => {
    for (const v of [0, 0.02, 0.18, 0.5, 0.82, 1]) {
      expect(linearChannelToSrgb(srgbChannelToLinear(v))).toBeCloseTo(v, 5);
    }
  });
});
