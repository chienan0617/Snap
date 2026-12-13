import { describe, expect, it } from 'vitest';
import {
  buildBarChartGeometry,
  buildLineChartPath,
  buildPieChartSlices,
  sanitizeChartValues,
} from '../engine/chartSvgBuilder';

describe('chartSvgBuilder', () => {
  it('sanitizes NaN, Infinity, and negative values safely', () => {
    expect(sanitizeChartValues([10, Number.NaN, -5, Number.POSITIVE_INFINITY, 25])).toEqual([
      10, 0, 0, 0, 25,
    ]);
  });

  it('builds bar chart geometry with proportional heights and handles all-zero datasets', () => {
    const bars = buildBarChartGeometry(['Q1', 'Q2', 'Q3'], [25, 50, 100], 600, 360);
    expect(bars).toHaveLength(3);
    expect(bars[2].height).toBeGreaterThan(bars[1].height);
    expect(bars[1].height).toBeGreaterThan(bars[0].height);

    const zeroBars = buildBarChartGeometry(['A', 'B'], [0, 0], 600, 360);
    expect(zeroBars).toHaveLength(2);
    expect(zeroBars.every((b) => b.height === 0 && Number.isFinite(b.y))).toBe(true);
  });

  it('builds line chart polyline points and handles single-datum datasets cleanly', () => {
    const line = buildLineChartPath([10, 40, 20, 80], 600, 360);
    expect(line.dots).toHaveLength(4);
    expect(line.polylinePoints.split(' ')).toHaveLength(4);
    expect(line.areaPoints.length).toBeGreaterThan(0);

    const single = buildLineChartPath([42], 600, 360);
    expect(single.dots).toHaveLength(1);
    expect(Number.isFinite(single.dots[0].cx)).toBe(true);
    expect(single.areaPoints).toBe('');
  });

  it('builds pie chart slices safely for normal, single-datum, and all-zero datasets (EC-05)', () => {
    // EC-05: All-zero values must return empty slices with zero NaN
    expect(buildPieChartSlices([0, 0, 0], 200, 200, 120)).toEqual([]);
    expect(buildPieChartSlices([-10, Number.NaN], 200, 200, 120)).toEqual([]);

    // Single positive datum produces a valid full-circle double-arc path
    const single = buildPieChartSlices([0, 75, 0], 200, 200, 120);
    expect(single).toHaveLength(1);
    expect(single[0].percentage).toBe(100);
    expect(single[0].d).not.toContain('NaN');

    // Multi-slice sums to ~100%
    const multi = buildPieChartSlices([25, 25, 50], 200, 200, 120);
    expect(multi).toHaveLength(3);
    const totalPct = multi.reduce((sum, s) => sum + s.percentage, 0);
    expect(totalPct).toBeCloseTo(100, 0);
    expect(multi.every((s) => !s.d.includes('NaN'))).toBe(true);
  });
});
