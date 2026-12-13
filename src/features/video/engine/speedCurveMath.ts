import {
  MAX_CLIP_SPEED,
  MAX_SPEED_CURVE_POINTS,
  MIN_CLIP_SPEED,
  MIN_SPEED_CURVE_NODE_GAP,
  MIN_SPEED_CURVE_POINTS,
  SPEED_CURVE_PRESETS,
} from '../constants/videoConfig';
import type {
  Result,
  SpeedCurveConfig,
  SpeedCurvePoint,
  SpeedCurvePresetId,
  VideoClip,
  VideoError,
} from '../types/video.types';

const INTEGRAL_SUBINTERVALS = 256;
const LOG2_MIN_SPEED = Math.log2(MIN_CLIP_SPEED); // -2
const LOG2_MAX_SPEED = Math.log2(MAX_CLIP_SPEED); // +2

let fallbackNodeSeq = 0;

function makeError(
  code: VideoError['code'],
  message: string,
  recoverable = true,
): Result<never, VideoError> {
  return { ok: false, error: { code, message, recoverable } };
}

export function createSpeedCurvePointId(): string {
  fallbackNodeSeq += 1;
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `sp_${crypto.randomUUID()}`;
  }
  return `sp_${Date.now().toString(36)}_${fallbackNodeSeq.toString(36)}`;
}

export function clampCurveSpeed(speed: number): number {
  if (!Number.isFinite(speed) || speed <= 0) return 1;
  return Math.min(MAX_CLIP_SPEED, Math.max(MIN_CLIP_SPEED, Math.round(speed * 100) / 100));
}

export function clampCurvePosition(position: number): number {
  if (!Number.isFinite(position)) return 0;
  return Math.min(1, Math.max(0, Math.round(position * 1000) / 1000));
}

/**
 * Maps speed in [0.25, 4.0] to normalized vertical coordinate yNorm in [0, 1]
 * using a symmetric log2 scale so 0.25x, 0.5x, 1x, 2x, 4x sit at 0%, 25%, 50%, 75%, 100%.
 */
export function speedToLogNormalizedY(speed: number): number {
  const clamped = clampCurveSpeed(speed);
  const logVal = Math.log2(clamped);
  return Math.min(1, Math.max(0, (logVal - LOG2_MIN_SPEED) / (LOG2_MAX_SPEED - LOG2_MIN_SPEED)));
}

/**
 * Inverse of speedToLogNormalizedY: maps normalized Y in [0, 1] to speed in [0.25, 4.0].
 */
export function logNormalizedYToSpeed(yNorm: number): number {
  const clampedY = Math.min(1, Math.max(0, Number.isFinite(yNorm) ? yNorm : 0.5));
  const logVal = LOG2_MIN_SPEED + clampedY * (LOG2_MAX_SPEED - LOG2_MIN_SPEED);
  return clampCurveSpeed(Math.pow(2, logVal));
}

export function hasActiveSpeedCurve(
  clip: Pick<VideoClip, 'speedCurve'>,
): clip is Pick<VideoClip, 'speedCurve'> & { speedCurve: SpeedCurveConfig } {
  return Boolean(
    clip.speedCurve &&
      clip.speedCurve.enabled &&
      Array.isArray(clip.speedCurve.points) &&
      clip.speedCurve.points.length >= MIN_SPEED_CURVE_POINTS,
  );
}

/**
 * Normalizes speed curve points: sorts by position, enforces strict [0, 1] endpoints,
 * clamps speeds, deduplicates overly tight positions, and caps total count at MAX_SPEED_CURVE_POINTS.
 */
export function normalizeSpeedCurvePoints(
  rawPoints: readonly SpeedCurvePoint[],
  fallbackSpeed = 1,
): SpeedCurvePoint[] {
  const safeFallback = clampCurveSpeed(fallbackSpeed);
  if (!Array.isArray(rawPoints) || rawPoints.length === 0) {
    return [
      { id: createSpeedCurvePointId(), position: 0, speed: safeFallback },
      { id: createSpeedCurvePointId(), position: 1, speed: safeFallback },
    ];
  }

  const sanitized = rawPoints
    .filter((p) => p && typeof p === 'object')
    .map((p) => ({
      id: typeof p.id === 'string' && p.id.length > 0 ? p.id : createSpeedCurvePointId(),
      position: clampCurvePosition(p.position),
      speed: clampCurveSpeed(p.speed),
    }))
    .sort((a, b) => a.position - b.position);

  if (sanitized.length === 1) {
    return [
      { id: sanitized[0].id, position: 0, speed: sanitized[0].speed },
      { id: createSpeedCurvePointId(), position: 1, speed: sanitized[0].speed },
    ];
  }

  const first = { ...sanitized[0], position: 0 };
  const last = { ...sanitized[sanitized.length - 1], position: 1 };
  const middleCandidates = sanitized.slice(1, -1);

  const interior: SpeedCurvePoint[] = [];
  let prevPos = 0;
  for (const pt of middleCandidates) {
    if (interior.length >= MAX_SPEED_CURVE_POINTS - 2) break;
    const clampedPos = Math.min(1 - MIN_SPEED_CURVE_NODE_GAP, Math.max(prevPos + MIN_SPEED_CURVE_NODE_GAP, pt.position));
    if (clampedPos <= 1 - MIN_SPEED_CURVE_NODE_GAP && clampedPos - prevPos >= MIN_SPEED_CURVE_NODE_GAP - 1e-6) {
      interior.push({ ...pt, position: clampCurvePosition(clampedPos) });
      prevPos = clampedPos;
    }
  }

  return [first, ...interior, last];
}

export function normalizeSpeedCurveConfig(
  curve: SpeedCurveConfig | undefined,
  fallbackSpeed = 1,
): SpeedCurveConfig | undefined {
  if (!curve) return undefined;
  return {
    enabled: Boolean(curve.enabled),
    presetId: curve.presetId ?? 'custom',
    points: normalizeSpeedCurvePoints(curve.points, fallbackSpeed),
  };
}

export function createFlatSpeedCurve(speed = 1, enabled = true): SpeedCurveConfig {
  const safe = clampCurveSpeed(speed);
  return {
    enabled,
    presetId: 'custom',
    points: [
      { id: createSpeedCurvePointId(), position: 0, speed: safe },
      { id: createSpeedCurvePointId(), position: 1, speed: safe },
    ],
  };
}

export function createSpeedCurveFromPreset(
  presetId: SpeedCurvePresetId,
  enabled = true,
): SpeedCurveConfig {
  const preset =
    SPEED_CURVE_PRESETS.find((p) => p.id === presetId) ?? SPEED_CURVE_PRESETS[0];
  return {
    enabled,
    presetId: preset.id,
    points: preset.points.map((pt) => ({
      id: createSpeedCurvePointId(),
      position: clampCurvePosition(pt.position),
      speed: clampCurveSpeed(pt.speed),
    })),
  };
}

interface HermiteSplineData {
  xs: number[];
  ys: number[]; // log2(speed)
  ms: number[]; // monotone tangents
}

function buildMonotoneSpline(points: readonly SpeedCurvePoint[]): HermiteSplineData {
  const pts = normalizeSpeedCurvePoints(points);
  const n = pts.length;
  const xs = pts.map((p) => p.position);
  const ys = pts.map((p) => Math.log2(p.speed));
  const ms = new Array<number>(n).fill(0);

  if (n === 2) {
    const slope = (ys[1] - ys[0]) / Math.max(1e-6, xs[1] - xs[0]);
    ms[0] = slope;
    ms[1] = slope;
    return { xs, ys, ms };
  }

  const hs = new Array<number>(n - 1);
  const ds = new Array<number>(n - 1);
  for (let i = 0; i < n - 1; i += 1) {
    hs[i] = Math.max(1e-6, xs[i + 1] - xs[i]);
    ds[i] = (ys[i + 1] - ys[i]) / hs[i];
  }

  // PCHIP / Fritsch-Carlson monotone tangents (C1 smooth, zero overshoot)
  ms[0] = ds[0];
  ms[n - 1] = ds[n - 2];

  for (let i = 1; i < n - 1; i += 1) {
    if (ds[i - 1] * ds[i] <= 0) {
      ms[i] = 0;
    } else {
      const w1 = 2 * hs[i] + hs[i - 1];
      const w2 = hs[i] + 2 * hs[i - 1];
      ms[i] = (w1 + w2) / (w1 / ds[i - 1] + w2 / ds[i]);
    }
  }

  // Monotonicity radius clamp (alpha^2 + beta^2 <= 9)
  for (let i = 0; i < n - 1; i += 1) {
    if (Math.abs(ds[i]) < 1e-9) {
      ms[i] = 0;
      ms[i + 1] = 0;
    } else {
      const alpha = ms[i] / ds[i];
      const beta = ms[i + 1] / ds[i];
      const magSq = alpha * alpha + beta * beta;
      if (magSq > 9) {
        const tau = 3 / Math.sqrt(magSq);
        ms[i] = tau * alpha * ds[i];
        ms[i + 1] = tau * beta * ds[i];
      }
    }
  }

  return { xs, ys, ms };
}

function evaluateSplineLog2(spline: HermiteSplineData, u: number): number {
  const { xs, ys, ms } = spline;
  const n = xs.length;
  if (u <= xs[0]) return ys[0];
  if (u >= xs[n - 1]) return ys[n - 1];

  // Binary search segment [xs[lo], xs[lo + 1]]
  let lo = 0;
  let hi = n - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (xs[mid] <= u) lo = mid;
    else hi = mid - 1;
  }

  const h = Math.max(1e-6, xs[lo + 1] - xs[lo]);
  const t = Math.min(1, Math.max(0, (u - xs[lo]) / h));
  const t2 = t * t;
  const t3 = t2 * t;

  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;

  const logVal = h00 * ys[lo] + h10 * h * ms[lo] + h01 * ys[lo + 1] + h11 * h * ms[lo + 1];
  return Math.min(LOG2_MAX_SPEED, Math.max(LOG2_MIN_SPEED, logVal));
}

/**
 * Evaluates instantaneous playback speed at normalized source progress u in [0, 1].
 */
export function evaluateSpeedCurveAtProgress(
  points: readonly SpeedCurvePoint[],
  progress: number,
): number {
  const u = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  const spline = buildMonotoneSpline(points);
  const logVal = evaluateSplineLog2(spline, u);
  return Math.min(MAX_CLIP_SPEED, Math.max(MIN_CLIP_SPEED, Math.pow(2, logVal)));
}

export interface SpeedCurveIntegralTable {
  readonly steps: number;
  /** cumUnitTime[k] = integral_0^(k/steps) (1 / v(u)) du */
  readonly cumUnitTime: Float64Array;
  readonly totalUnitTime: number;
  readonly spline: HermiteSplineData;
}

/**
 * Builds a deterministic Simpson-integrated lookup table mapping normalized source
 * progress u <-> normalized timeline elapsed time.
 */
export function buildSpeedCurveIntegralTable(
  points: readonly SpeedCurvePoint[],
  steps = INTEGRAL_SUBINTERVALS,
): SpeedCurveIntegralTable {
  const spline = buildMonotoneSpline(points);
  const cumUnitTime = new Float64Array(steps + 1);
  const du = 1 / steps;

  const invSpeedAt = (u: number): number => {
    const logVal = evaluateSplineLog2(spline, u);
    const speed = Math.min(MAX_CLIP_SPEED, Math.max(MIN_CLIP_SPEED, Math.pow(2, logVal)));
    return 1 / speed;
  };

  let acc = 0;
  cumUnitTime[0] = 0;
  for (let i = 0; i < steps; i += 1) {
    const u0 = i * du;
    const uMid = (i + 0.5) * du;
    const u1 = (i + 1) * du;
    // Simpson's rule: O(du^4) accuracy (< 0.001ms drift over 10 minutes)
    acc += (du / 6) * (invSpeedAt(u0) + 4 * invSpeedAt(uMid) + invSpeedAt(u1));
    cumUnitTime[i + 1] = acc;
  }

  return {
    steps,
    cumUnitTime,
    totalUnitTime: acc,
    spline,
  };
}

/**
 * Computes effective timeline duration (ms) for a source span under a speed curve.
 */
export function computeSpeedCurveEffectiveDurationMs(
  sourceSpanMs: number,
  points: readonly SpeedCurvePoint[],
): number {
  const safeSpan = Math.max(0, Math.round(sourceSpanMs));
  if (safeSpan <= 0) return 100;
  const table = buildSpeedCurveIntegralTable(points);
  return Math.max(100, Math.round(safeSpan * table.totalUnitTime));
}

/**
 * Maps local timeline time within a clip [0, effectiveDurationMs] to:
 * - normalized source progress u in [0, 1]
 * - exact sourceTimeMs in [trimStartMs, trimEndMs]
 * - instantaneous playback speed at that moment
 */
export function mapLocalTimelineToSourceWithCurve(
  trimStartMs: number,
  trimEndMs: number,
  points: readonly SpeedCurvePoint[],
  localTimelineMs: number,
): {
  sourceTimeMs: number;
  normalizedProgress: number;
  instantaneousSpeed: number;
  effectiveDurationMs: number;
} {
  const sourceSpanMs = Math.max(0, Math.round(trimEndMs - trimStartMs));
  const table = buildSpeedCurveIntegralTable(points);
  const effectiveDurationMs = Math.max(100, Math.round(sourceSpanMs * table.totalUnitTime));

  if (sourceSpanMs <= 0 || table.totalUnitTime <= 0) {
    return {
      sourceTimeMs: Math.round(trimStartMs),
      normalizedProgress: 0,
      instantaneousSpeed: evaluateSpeedCurveAtProgress(points, 0),
      effectiveDurationMs,
    };
  }

  const clampedLocal = Math.min(effectiveDurationMs, Math.max(0, localTimelineMs));
  const targetUnit = (clampedLocal / effectiveDurationMs) * table.totalUnitTime;

  // Binary search interval in cumulative table
  let lo = 0;
  let hi = table.steps;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (table.cumUnitTime[mid] <= targetUnit) lo = mid;
    else hi = mid;
  }

  const t0 = table.cumUnitTime[lo];
  const t1 = table.cumUnitTime[lo + 1];
  const frac = t1 > t0 ? Math.min(1, Math.max(0, (targetUnit - t0) / (t1 - t0))) : 0;
  const u = Math.min(1, Math.max(0, (lo + frac) / table.steps));

  const logSpeed = evaluateSplineLog2(table.spline, u);
  const instantaneousSpeed = Math.min(
    MAX_CLIP_SPEED,
    Math.max(MIN_CLIP_SPEED, Math.pow(2, logSpeed)),
  );
  const rawSourceMs = trimStartMs + Math.round(u * sourceSpanMs);
  const sourceTimeMs = Math.min(trimEndMs, Math.max(trimStartMs, rawSourceMs));

  return {
    sourceTimeMs,
    normalizedProgress: u,
    instantaneousSpeed,
    effectiveDurationMs,
  };
}

/**
 * Forward mapping: given normalized source progress u in [0, 1], returns the corresponding
 * local timeline offset in ms within [0, effectiveDurationMs].
 */
export function mapSourceProgressToLocalTimelineMs(
  sourceSpanMs: number,
  points: readonly SpeedCurvePoint[],
  progress: number,
): number {
  const safeSpan = Math.max(0, Math.round(sourceSpanMs));
  if (safeSpan <= 0) return 0;
  const u = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  const table = buildSpeedCurveIntegralTable(points);
  const scaled = u * table.steps;
  const idx = Math.min(table.steps - 1, Math.floor(scaled));
  const frac = scaled - idx;
  const unitTime =
    table.cumUnitTime[idx] + frac * (table.cumUnitTime[idx + 1] - table.cumUnitTime[idx]);
  return Math.round(safeSpan * unitTime);
}

/**
 * Samples instantaneous speed uniformly across the clip's TIMELINE duration (for Web Audio
 * AudioParam.setValueCurveAtTime during export).
 */
export function sampleSpeedCurveOverTimeline(
  clip: Pick<VideoClip, 'trimStartMs' | 'trimEndMs' | 'speed' | 'speedCurve'>,
  sampleCount = 128,
): Float32Array {
  const count = Math.max(2, Math.round(sampleCount));
  const values = new Float32Array(count);

  if (!hasActiveSpeedCurve(clip)) {
    const constant = clampCurveSpeed(clip.speed);
    values.fill(constant);
    return values;
  }

  const sourceSpanMs = Math.max(1, Math.round(clip.trimEndMs - clip.trimStartMs));
  const table = buildSpeedCurveIntegralTable(clip.speedCurve.points);
  const totalUnit = table.totalUnitTime;

  for (let i = 0; i < count; i += 1) {
    const targetUnit = (i / (count - 1)) * totalUnit;
    let lo = 0;
    let hi = table.steps;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (table.cumUnitTime[mid] <= targetUnit) lo = mid;
      else hi = mid;
    }
    const t0 = table.cumUnitTime[lo];
    const t1 = table.cumUnitTime[lo + 1];
    const frac = t1 > t0 ? Math.min(1, Math.max(0, (targetUnit - t0) / (t1 - t0))) : 0;
    const u = Math.min(1, Math.max(0, (lo + frac) / table.steps));
    const logVal = evaluateSplineLog2(table.spline, u);
    values[i] = Math.min(MAX_CLIP_SPEED, Math.max(MIN_CLIP_SPEED, Math.pow(2, logVal)));
  }

  // Defensive safeguard against zero-span clips
  if (sourceSpanMs <= 0) {
    values.fill(1);
  }
  return values;
}

/**
 * Adds a new control point manually at `preferredPosition` (or in the largest gap if
 * `preferredPosition` is omitted or collides with an existing node).
 * If `preferredSpeed` is omitted, interpolates the current curve speed so the curve doesn't jump.
 */
export function insertSpeedCurvePoint(
  points: readonly SpeedCurvePoint[],
  options: {
    position?: number;
    speed?: number;
    id?: string;
  } = {},
): Result<{ points: SpeedCurvePoint[]; addedPoint: SpeedCurvePoint }, VideoError> {
  const normalized = normalizeSpeedCurvePoints(points);
  if (normalized.length >= MAX_SPEED_CURVE_POINTS) {
    return makeError(
      'INVALID_OPERATION',
      `每段影片最多支援 ${MAX_SPEED_CURVE_POINTS} 個變速節點，請先刪除既有節點再新增。`,
    );
  }

  const hasCollision = (pos: number): boolean =>
    normalized.some((p) => Math.abs(p.position - pos) < MIN_SPEED_CURVE_NODE_GAP);

  let targetPos: number | null = null;
  if (options.position !== undefined && Number.isFinite(options.position)) {
    const candidate = clampCurvePosition(
      Math.min(1 - MIN_SPEED_CURVE_NODE_GAP, Math.max(MIN_SPEED_CURVE_NODE_GAP, options.position)),
    );
    if (!hasCollision(candidate)) {
      targetPos = candidate;
    }
  }

  // Fallback: place in the midpoint of the widest available gap
  if (targetPos === null) {
    let bestGap = 0;
    let bestMid = 0.5;
    for (let i = 0; i < normalized.length - 1; i += 1) {
      const gap = normalized[i + 1].position - normalized[i].position;
      if (gap > bestGap) {
        bestGap = gap;
        bestMid = (normalized[i].position + normalized[i + 1].position) / 2;
      }
    }
    if (bestGap < MIN_SPEED_CURVE_NODE_GAP * 2) {
      return makeError('INVALID_OPERATION', '目前節點過於密集，無法再插入新節點。');
    }
    targetPos = clampCurvePosition(bestMid);
  }

  const targetSpeed =
    options.speed !== undefined && Number.isFinite(options.speed)
      ? clampCurveSpeed(options.speed)
      : clampCurveSpeed(evaluateSpeedCurveAtProgress(normalized, targetPos));

  const addedPoint: SpeedCurvePoint = {
    id: options.id ?? createSpeedCurvePointId(),
    position: targetPos,
    speed: targetSpeed,
  };

  const nextPoints = [...normalized, addedPoint].sort((a, b) => a.position - b.position);
  return { ok: true, value: { points: nextPoints, addedPoint } };
}

/**
 * Updates a node's speed and/or horizontal position while keeping endpoints anchored at 0 & 1
 * and preventing interior nodes from crossing neighbors.
 */
export function updateSpeedCurvePoint(
  points: readonly SpeedCurvePoint[],
  pointId: string,
  patch: { position?: number; speed?: number },
): Result<SpeedCurvePoint[], VideoError> {
  const normalized = normalizeSpeedCurvePoints(points);
  const idx = normalized.findIndex((p) => p.id === pointId);
  if (idx < 0) {
    return makeError('INVALID_OPERATION', '找不到要調整的曲線節點。');
  }

  const isStart = idx === 0;
  const isEnd = idx === normalized.length - 1;
  const current = normalized[idx];

  let nextPosition = current.position;
  if (!isStart && !isEnd && patch.position !== undefined && Number.isFinite(patch.position)) {
    const minPos = normalized[idx - 1].position + MIN_SPEED_CURVE_NODE_GAP;
    const maxPos = normalized[idx + 1].position - MIN_SPEED_CURVE_NODE_GAP;
    nextPosition = clampCurvePosition(Math.min(maxPos, Math.max(minPos, patch.position)));
  }

  const nextSpeed =
    patch.speed !== undefined && Number.isFinite(patch.speed)
      ? clampCurveSpeed(patch.speed)
      : current.speed;

  const next = normalized.map((p, i) =>
    i === idx ? { ...p, position: nextPosition, speed: nextSpeed } : p,
  );
  return { ok: true, value: next };
}

/**
 * Removes an interior control point (anchored start & end nodes cannot be deleted).
 */
export function removeSpeedCurvePoint(
  points: readonly SpeedCurvePoint[],
  pointId: string,
): Result<SpeedCurvePoint[], VideoError> {
  const normalized = normalizeSpeedCurvePoints(points);
  const idx = normalized.findIndex((p) => p.id === pointId);
  if (idx < 0) {
    return makeError('INVALID_OPERATION', '找不到要刪除的曲線節點。');
  }
  if (idx === 0 || idx === normalized.length - 1) {
    return makeError('INVALID_OPERATION', '起點與終點節點為錨點，無法刪除。');
  }
  const next = normalized.filter((p) => p.id !== pointId);
  return { ok: true, value: next };
}

/**
 * Splits a speed curve cleanly at normalized source progress `uSplit in (0, 1)` into
 * left and right sub-curves with continuous boundary speed.
 */
export function splitSpeedCurveAtProgress(
  curve: SpeedCurveConfig,
  uSplit: number,
): { left: SpeedCurveConfig; right: SpeedCurveConfig } {
  const clampedSplit = Math.min(0.999, Math.max(0.001, uSplit));
  const normalized = normalizeSpeedCurvePoints(curve.points);
  const boundarySpeed = clampCurveSpeed(evaluateSpeedCurveAtProgress(normalized, clampedSplit));

  const leftRaw: SpeedCurvePoint[] = [];
  const rightRaw: SpeedCurvePoint[] = [];

  for (const pt of normalized) {
    if (pt.position < clampedSplit - 1e-4) {
      leftRaw.push({
        id: pt.id,
        position: clampCurvePosition(pt.position / clampedSplit),
        speed: pt.speed,
      });
    } else if (pt.position > clampedSplit + 1e-4) {
      rightRaw.push({
        id: createSpeedCurvePointId(),
        position: clampCurvePosition((pt.position - clampedSplit) / (1 - clampedSplit)),
        speed: pt.speed,
      });
    }
  }

  // Insert sampled sub-knots near the cut boundary when a wide cubic segment was bisected,
  // preserving PCHIP curve curvature and effective clip duration across the split.
  const prevKnot = [...normalized].reverse().find((p) => p.position < clampedSplit - 1e-4);
  if (prevKnot && clampedSplit - prevKnot.position > 0.08 && leftRaw.length < MAX_SPEED_CURVE_POINTS - 2) {
    const sampleU = prevKnot.position + (clampedSplit - prevKnot.position) * 0.65;
    const relPos = clampCurvePosition(sampleU / clampedSplit);
    if (relPos > MIN_SPEED_CURVE_NODE_GAP && relPos < 1 - MIN_SPEED_CURVE_NODE_GAP) {
      leftRaw.push({
        id: createSpeedCurvePointId(),
        position: relPos,
        speed: clampCurveSpeed(evaluateSpeedCurveAtProgress(normalized, sampleU)),
      });
    }
  }

  const nextKnot = normalized.find((p) => p.position > clampedSplit + 1e-4);
  if (nextKnot && nextKnot.position - clampedSplit > 0.08 && rightRaw.length < MAX_SPEED_CURVE_POINTS - 2) {
    const sampleU = clampedSplit + (nextKnot.position - clampedSplit) * 0.35;
    const relPos = clampCurvePosition((sampleU - clampedSplit) / (1 - clampedSplit));
    if (relPos > MIN_SPEED_CURVE_NODE_GAP && relPos < 1 - MIN_SPEED_CURVE_NODE_GAP) {
      rightRaw.unshift({
        id: createSpeedCurvePointId(),
        position: relPos,
        speed: clampCurveSpeed(evaluateSpeedCurveAtProgress(normalized, sampleU)),
      });
    }
  }

  leftRaw.push({
    id: createSpeedCurvePointId(),
    position: 1,
    speed: boundarySpeed,
  });
  rightRaw.unshift({
    id: createSpeedCurvePointId(),
    position: 0,
    speed: boundarySpeed,
  });

  return {
    left: {
      enabled: curve.enabled,
      presetId: 'custom',
      points: normalizeSpeedCurvePoints(leftRaw, boundarySpeed),
    },
    right: {
      enabled: curve.enabled,
      presetId: 'custom',
      points: normalizeSpeedCurvePoints(rightRaw, boundarySpeed),
    },
  };
}

/**
 * Generates sampled (position, speed) points along the smooth curve for crisp SVG rendering.
 */
export function sampleSpeedCurveForPlot(
  points: readonly SpeedCurvePoint[],
  samples = 96,
): Array<{ position: number; speed: number; yNorm: number }> {
  const count = Math.max(8, Math.round(samples));
  const spline = buildMonotoneSpline(points);
  const result: Array<{ position: number; speed: number; yNorm: number }> = [];

  for (let i = 0; i <= count; i += 1) {
    const u = i / count;
    const logVal = evaluateSplineLog2(spline, u);
    const speed = Math.min(MAX_CLIP_SPEED, Math.max(MIN_CLIP_SPEED, Math.pow(2, logVal)));
    const yNorm = Math.min(
      1,
      Math.max(0, (logVal - LOG2_MIN_SPEED) / (LOG2_MAX_SPEED - LOG2_MIN_SPEED)),
    );
    result.push({ position: u, speed, yNorm });
  }
  return result;
}
