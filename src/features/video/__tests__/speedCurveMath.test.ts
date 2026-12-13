import { describe, expect, it } from 'vitest';
import { MAX_CLIP_SPEED, MAX_SPEED_CURVE_POINTS, MIN_CLIP_SPEED } from '../constants/videoConfig';
import {
  computeSpeedCurveEffectiveDurationMs,
  createFlatSpeedCurve,
  createSpeedCurveFromPreset,
  evaluateSpeedCurveAtProgress,
  insertSpeedCurvePoint,
  logNormalizedYToSpeed,
  mapLocalTimelineToSourceWithCurve,
  mapSourceProgressToLocalTimelineMs,
  removeSpeedCurvePoint,
  sampleSpeedCurveOverTimeline,
  speedToLogNormalizedY,
  updateSpeedCurvePoint,
} from '../engine/speedCurveMath';
import {
  computeTotalDurationMs,
  getActiveClipAtTime,
  getClipEffectiveDurationMs,
  splitClipAtTime,
} from '../engine/timelineMath';
import type { SpeedCurvePoint, VideoClip } from '../types/video.types';

function makeCurveClip(overrides: Partial<VideoClip> = {}): VideoClip {
  return {
    id: overrides.id ?? 'c1',
    mediaAssetId: overrides.mediaAssetId ?? 'asset-1',
    fileName: overrides.fileName ?? 'ramp.mp4',
    sourceWidth: overrides.sourceWidth ?? 1080,
    sourceHeight: overrides.sourceHeight ?? 1920,
    sourceDurationMs: overrides.sourceDurationMs ?? 10_000,
    trimStartMs: overrides.trimStartMs ?? 0,
    trimEndMs: overrides.trimEndMs ?? 10_000,
    timelineStartMs: overrides.timelineStartMs ?? 0,
    speed: overrides.speed ?? 1,
    speedCurve: overrides.speedCurve,
    volume: overrides.volume ?? 1,
    muted: overrides.muted ?? false,
    thumbnails: overrides.thumbnails ?? ['t1', 't2', 't3', 't4'],
  };
}

describe('speedCurveMath', () => {
  it('maps speeds symmetrically in log2 space (0.25x..4x -> 0..1 with 1x at center)', () => {
    expect(speedToLogNormalizedY(0.25)).toBeCloseTo(0, 6);
    expect(speedToLogNormalizedY(0.5)).toBeCloseTo(0.25, 6);
    expect(speedToLogNormalizedY(1)).toBeCloseTo(0.5, 6);
    expect(speedToLogNormalizedY(2)).toBeCloseTo(0.75, 6);
    expect(speedToLogNormalizedY(4)).toBeCloseTo(1, 6);

    for (const s of [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4]) {
      expect(logNormalizedYToSpeed(speedToLogNormalizedY(s))).toBeCloseTo(s, 2);
    }
  });

  it('interpolates nodes exactly without overshoot on monotone cubic Hermite spline', () => {
    const points: SpeedCurvePoint[] = [
      { id: 'p0', position: 0, speed: 1 },
      { id: 'p1', position: 0.3, speed: 1 },
      { id: 'p2', position: 0.5, speed: 4 },
      { id: 'p3', position: 0.7, speed: 1 },
      { id: 'p4', position: 1, speed: 1 },
    ];

    for (const pt of points) {
      expect(evaluateSpeedCurveAtProgress(points, pt.position)).toBeCloseTo(pt.speed, 3);
    }

    // Check 200 dense samples for zero overshoot outside [1, 4]
    for (let i = 0; i <= 200; i += 1) {
      const u = i / 200;
      const v = evaluateSpeedCurveAtProgress(points, u);
      expect(v).toBeGreaterThanOrEqual(1 - 1e-6);
      expect(v).toBeLessThanOrEqual(4 + 1e-6);
    }
  });

  it('matches constant speed duration exactly for flat curves and round-trips time mapping', () => {
    const flat2x = createFlatSpeedCurve(2, true);
    expect(computeSpeedCurveEffectiveDurationMs(10_000, flat2x.points)).toBe(5000);

    const flatHalf = createFlatSpeedCurve(0.5, true);
    expect(computeSpeedCurveEffectiveDurationMs(10_000, flatHalf.points)).toBe(20_000);

    const hero = createSpeedCurveFromPreset('hero', true);
    const sourceSpan = 12_000;
    for (const u of [0, 0.15, 0.4, 0.65, 0.85, 1]) {
      const localMs = mapSourceProgressToLocalTimelineMs(sourceSpan, hero.points, u);
      const back = mapLocalTimelineToSourceWithCurve(1000, 1000 + sourceSpan, hero.points, localMs);
      expect(back.normalizedProgress).toBeCloseTo(u, 2);
    }
  });

  it('supports manually adding, updating, and deleting nodes with boundary guards', () => {
    const base = createFlatSpeedCurve(1, true).points;

    // 1. Insert at explicit position & speed
    const ins1 = insertSpeedCurvePoint(base, { position: 0.4, speed: 2.5, id: 'mid-1' });
    expect(ins1.ok).toBe(true);
    if (!ins1.ok) return;
    expect(ins1.value.points).toHaveLength(3);
    expect(ins1.value.addedPoint).toEqual({ id: 'mid-1', position: 0.4, speed: 2.5 });

    // 2. Insert colliding near 0.4 falls back cleanly to widest gap midpoint (0.4..1.0 -> 0.7)
    const ins2 = insertSpeedCurvePoint(ins1.value.points, { position: 0.41 });
    expect(ins2.ok).toBe(true);
    if (!ins2.ok) return;
    expect(ins2.value.points).toHaveLength(4);
    expect(ins2.value.addedPoint.position).toBeCloseTo(0.7, 2);

    // 3. Updating start endpoint keeps position pinned at 0 while updating speed
    const updStart = updateSpeedCurvePoint(ins2.value.points, ins2.value.points[0].id, {
      position: 0.25,
      speed: 0.5,
    });
    expect(updStart.ok).toBe(true);
    if (!updStart.ok) return;
    expect(updStart.value[0].position).toBe(0);
    expect(updStart.value[0].speed).toBe(0.5);

    // 4. Updating interior node clamps so it cannot cross neighbors
    const updMid = updateSpeedCurvePoint(updStart.value, 'mid-1', { position: 0.95, speed: 3.0 });
    expect(updMid.ok).toBe(true);
    if (!updMid.ok) return;
    const midAfter = updMid.value.find((p) => p.id === 'mid-1');
    expect(midAfter).toBeDefined();
    expect(midAfter!.position).toBeLessThan(0.7);
    expect(midAfter!.speed).toBe(3.0);

    // 5. Cannot remove anchored endpoints, can remove interior nodes
    expect(removeSpeedCurvePoint(updMid.value, updMid.value[0].id).ok).toBe(false);
    expect(removeSpeedCurvePoint(updMid.value, updMid.value[updMid.value.length - 1].id).ok).toBe(
      false,
    );
    const removed = removeSpeedCurvePoint(updMid.value, 'mid-1');
    expect(removed.ok).toBe(true);
    if (removed.ok) {
      expect(removed.value).toHaveLength(3);
    }

    // 6. Enforces MAX_SPEED_CURVE_POINTS limit
    let current = base;
    for (let i = 0; i < MAX_SPEED_CURVE_POINTS - 2; i += 1) {
      const r = insertSpeedCurvePoint(current);
      expect(r.ok).toBe(true);
      if (r.ok) current = r.value.points;
    }
    expect(current).toHaveLength(MAX_SPEED_CURVE_POINTS);
    expect(insertSpeedCurvePoint(current).ok).toBe(false);
  });

  it('splits a speed-curved clip seamlessly while preserving total duration and boundary speed', () => {
    const heroCurve = createSpeedCurveFromPreset('hero', true);
    const clip = makeCurveClip({
      sourceDurationMs: 10_000,
      trimStartMs: 0,
      trimEndMs: 10_000,
      speedCurve: heroCurve,
    });

    const originalDur = getClipEffectiveDurationMs(clip);
    const splitAtMs = Math.round(originalDur * 0.45);
    const activeBeforeSplit = getActiveClipAtTime([clip], splitAtMs);
    expect(activeBeforeSplit).not.toBeNull();

    const splitRes = splitClipAtTime([clip], clip.id, splitAtMs, () => 'c1-right');
    expect(splitRes.ok).toBe(true);
    if (!splitRes.ok) return;

    const [left, right] = splitRes.value;
    expect(left.speedCurve?.enabled).toBe(true);
    expect(right.speedCurve?.enabled).toBe(true);

    // Combined duration stays tightly preserved (within 4% for steep tangent-less spline split)
    const combinedDur = computeTotalDurationMs(splitRes.value);
    expect(Math.abs(combinedDur - originalDur) / originalDur).toBeLessThan(0.04);

    // Boundary speed matches continuously across cut
    const leftEndSpeed = left.speedCurve!.points[left.speedCurve!.points.length - 1].speed;
    const rightStartSpeed = right.speedCurve!.points[0].speed;
    expect(leftEndSpeed).toBeCloseTo(rightStartSpeed, 2);
    expect(leftEndSpeed).toBeCloseTo(activeBeforeSplit!.instantaneousSpeed, 1);

    // Flat curve split preserves duration within 2ms
    const flatClip = makeCurveClip({
      id: 'flat-1',
      sourceDurationMs: 10_000,
      trimEndMs: 10_000,
      speedCurve: createFlatSpeedCurve(1.5, true),
    });
    const flatOrig = getClipEffectiveDurationMs(flatClip);
    const flatSplit = splitClipAtTime([flatClip], 'flat-1', 3000, () => 'flat-right');
    expect(flatSplit.ok).toBe(true);
    if (flatSplit.ok) {
      expect(Math.abs(computeTotalDurationMs(flatSplit.value) - flatOrig)).toBeLessThanOrEqual(2);
    }
  });

  it('samples timeline-uniform speed curve for Web Audio export within valid bounds', () => {
    const clip = makeCurveClip({
      speedCurve: createSpeedCurveFromPreset('montage', true),
    });
    const curveSamples = sampleSpeedCurveOverTimeline(clip, 64);
    expect(curveSamples).toHaveLength(64);
    for (let i = 0; i < curveSamples.length; i += 1) {
      expect(curveSamples[i]).toBeGreaterThanOrEqual(MIN_CLIP_SPEED);
      expect(curveSamples[i]).toBeLessThanOrEqual(MAX_CLIP_SPEED);
    }
    expect(curveSamples[0]).toBeCloseTo(2.2, 1);
    expect(curveSamples[curveSamples.length - 1]).toBeCloseTo(2.4, 1);
  });
});
