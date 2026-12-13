export interface BarGeometry {
  index: number;
  label: string;
  value: number;
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
}

export interface LineChartDot {
  index: number;
  cx: number;
  cy: number;
  value: number;
}

export interface LineChartGeometry {
  polylinePoints: string;
  areaPoints: string;
  dots: LineChartDot[];
}

export interface PieSlicePath {
  index: number;
  value: number;
  percentage: number;
  d: string;
  labelX: number;
  labelY: number;
}

const CHART_PADDING = {
  top: 24,
  right: 24,
  bottom: 44,
  left: 44,
} as const;

export function sanitizeChartValues(values: ReadonlyArray<number>): number[] {
  return values.map((v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0));
}

export function buildBarChartGeometry(
  labels: ReadonlyArray<string>,
  values: ReadonlyArray<number>,
  width: number,
  height: number,
): BarGeometry[] {
  const safeValues = sanitizeChartValues(values);
  const count = safeValues.length;
  if (count === 0 || width <= 0 || height <= 0) return [];

  const plotW = Math.max(16, width - CHART_PADDING.left - CHART_PADDING.right);
  const plotH = Math.max(16, height - CHART_PADDING.top - CHART_PADDING.bottom);
  const maxVal = Math.max(...safeValues, 0);

  const slotW = plotW / count;
  const barW = Math.max(8, Math.min(slotW * 0.58, 96));

  return safeValues.map((val, index) => {
    const ratio = maxVal > 0 ? val / maxVal : 0;
    const barH = Math.max(val > 0 ? 4 : 0, ratio * plotH);
    const x = CHART_PADDING.left + index * slotW + (slotW - barW) / 2;
    const y = CHART_PADDING.top + (plotH - barH);
    return {
      index,
      label: labels[index] ?? `#${index + 1}`,
      value: val,
      x: Number(x.toFixed(2)),
      y: Number(y.toFixed(2)),
      width: Number(barW.toFixed(2)),
      height: Number(barH.toFixed(2)),
      centerX: Number((x + barW / 2).toFixed(2)),
    };
  });
}

export function buildLineChartPath(
  values: ReadonlyArray<number>,
  width: number,
  height: number,
): LineChartGeometry {
  const safeValues = sanitizeChartValues(values);
  const count = safeValues.length;
  if (count === 0 || width <= 0 || height <= 0) {
    return { polylinePoints: '', areaPoints: '', dots: [] };
  }

  const plotW = Math.max(16, width - CHART_PADDING.left - CHART_PADDING.right);
  const plotH = Math.max(16, height - CHART_PADDING.top - CHART_PADDING.bottom);
  const baselineY = CHART_PADDING.top + plotH;
  const maxVal = Math.max(...safeValues, 0);

  const dots: LineChartDot[] = safeValues.map((val, index) => {
    const xFraction = count === 1 ? 0.5 : index / (count - 1);
    const ratio = maxVal > 0 ? val / maxVal : 0;
    const cx = CHART_PADDING.left + xFraction * plotW;
    const cy = CHART_PADDING.top + (1 - ratio) * plotH;
    return {
      index,
      cx: Number(cx.toFixed(2)),
      cy: Number(cy.toFixed(2)),
      value: val,
    };
  });

  const polylinePoints = dots.map((d) => `${d.cx},${d.cy}`).join(' ');
  const first = dots[0];
  const last = dots[dots.length - 1];
  const areaPoints =
    dots.length >= 2
      ? `${first.cx},${baselineY} ${polylinePoints} ${last.cx},${baselineY}`
      : '';

  return { polylinePoints, areaPoints, dots };
}

function polarToCartesian(
  cx: number,
  cy: number,
  radius: number,
  angleDeg: number,
): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: Number((cx + radius * Math.cos(rad)).toFixed(2)),
    y: Number((cy + radius * Math.sin(rad)).toFixed(2)),
  };
}

/**
 * Builds SVG pie chart slice paths safely.
 * Returns an empty array when total value is 0 (preventing NaN paths),
 * and handles single-slice 360° circles using two 180° arcs.
 */
export function buildPieChartSlices(
  values: ReadonlyArray<number>,
  cx: number,
  cy: number,
  radius: number,
): PieSlicePath[] {
  if (!Number.isFinite(radius) || radius <= 0 || !Number.isFinite(cx) || !Number.isFinite(cy)) {
    return [];
  }

  const safeValues = sanitizeChartValues(values);
  const total = safeValues.reduce((sum, v) => sum + v, 0);
  if (total <= 0) {
    return [];
  }

  const positiveIndices = safeValues
    .map((v, i) => ({ v, i }))
    .filter((item) => item.v > 0);

  // Full 360-degree single-datum pie needs two 180° SVG arcs
  if (positiveIndices.length === 1) {
    const only = positiveIndices[0];
    const top = polarToCartesian(cx, cy, radius, 0);
    const bottom = polarToCartesian(cx, cy, radius, 180);
    const d = [
      `M ${top.x} ${top.y}`,
      `A ${radius} ${radius} 0 1 1 ${bottom.x} ${bottom.y}`,
      `A ${radius} ${radius} 0 1 1 ${top.x} ${top.y}`,
      'Z',
    ].join(' ');
    return [
      {
        index: only.i,
        value: only.v,
        percentage: 100,
        d,
        labelX: cx,
        labelY: cy,
      },
    ];
  }

  const slices: PieSlicePath[] = [];
  let cursorAngle = 0;

  for (let index = 0; index < safeValues.length; index += 1) {
    const value = safeValues[index];
    if (value <= 0) continue;

    const fraction = value / total;
    const sweepAngle = fraction * 360;
    const startAngle = cursorAngle;
    const endAngle = cursorAngle + sweepAngle;
    cursorAngle = endAngle;

    const startPt = polarToCartesian(cx, cy, radius, startAngle);
    const endPt = polarToCartesian(cx, cy, radius, endAngle);
    const largeArc = sweepAngle > 180 ? 1 : 0;

    const d = [
      `M ${cx} ${cy}`,
      `L ${startPt.x} ${startPt.y}`,
      `A ${radius} ${radius} 0 ${largeArc} 1 ${endPt.x} ${endPt.y}`,
      'Z',
    ].join(' ');

    const midPt = polarToCartesian(cx, cy, radius * 0.62, startAngle + sweepAngle / 2);

    slices.push({
      index,
      value,
      percentage: Number((fraction * 100).toFixed(1)),
      d,
      labelX: midPt.x,
      labelY: midPt.y,
    });
  }

  return slices;
}
