import { describe, expect, it } from 'vitest';
import { MAX_PROJECT_DURATION_MS } from '../constants/videoConfig';
import type { TimelineOverlayItem, VideoClip } from '../types/video.types';
import {
  computeTotalDurationMs,
  formatTimecodeMs,
  getActiveClipAtTime,
  getActiveOverlaysAtTime,
  getClipEffectiveDurationMs,
  recalculateClipOffsets,
  reorderClips,
  splitClipAtTime,
  trimClip,
  validateTimelineDuration,
} from '../engine/timelineMath';

function makeClip(overrides: Partial<VideoClip> = {}): VideoClip {
  return {
    id: overrides.id ?? 'c1',
    mediaAssetId: overrides.mediaAssetId ?? 'asset-1',
    fileName: overrides.fileName ?? 'clip.mp4',
    sourceWidth: overrides.sourceWidth ?? 1080,
    sourceHeight: overrides.sourceHeight ?? 1920,
    sourceDurationMs: overrides.sourceDurationMs ?? 10_000,
    trimStartMs: overrides.trimStartMs ?? 0,
    trimEndMs: overrides.trimEndMs ?? 10_000,
    timelineStartMs: overrides.timelineStartMs ?? 0,
    speed: overrides.speed ?? 1,
    volume: overrides.volume ?? 1,
    muted: overrides.muted ?? false,
    thumbnails: overrides.thumbnails ?? ['t1', 't2', 't3', 't4'],
  };
}

describe('timelineMath', () => {
  it('calculates effective duration across speeds and recalculates sequential offsets', () => {
    const c1 = makeClip({ id: 'c1', trimStartMs: 1000, trimEndMs: 7000, speed: 2 }); // 3000ms
    const c2 = makeClip({ id: 'c2', trimStartMs: 0, trimEndMs: 2000, speed: 0.5 }); // 4000ms

    expect(getClipEffectiveDurationMs(c1)).toBe(3000);
    expect(getClipEffectiveDurationMs(c2)).toBe(4000);

    const arranged = recalculateClipOffsets([c1, c2]);
    expect(arranged[0].timelineStartMs).toBe(0);
    expect(arranged[1].timelineStartMs).toBe(3000);
    expect(computeTotalDurationMs(arranged)).toBe(7000);
  });

  it('splits a sped-up clip accurately into two contiguous segments', () => {
    // 10s source at 2x speed = 5000ms effective duration
    const clip = makeClip({ id: 'c1', sourceDurationMs: 10_000, trimStartMs: 0, trimEndMs: 10_000, speed: 2 });
    const res = splitClipAtTime([clip], 'c1', 2000, () => 'c1-right');

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value).toHaveLength(2);

    const [left, right] = res.value;
    expect(left.trimStartMs).toBe(0);
    expect(left.trimEndMs).toBe(4000);
    expect(left.timelineStartMs).toBe(0);
    expect(getClipEffectiveDurationMs(left)).toBe(2000);

    expect(right.id).toBe('c1-right');
    expect(right.trimStartMs).toBe(4000);
    expect(right.trimEndMs).toBe(10_000);
    expect(right.timelineStartMs).toBe(2000);
    expect(getClipEffectiveDurationMs(right)).toBe(3000);
    expect(computeTotalDurationMs(res.value)).toBe(5000);
  });

  it('guards split within 100ms of clip start or end (EC-03)', () => {
    const clip = makeClip({ id: 'c1', sourceDurationMs: 5000, trimStartMs: 0, trimEndMs: 5000 });
    expect(splitClipAtTime([clip], 'c1', 50).ok).toBe(false);
    expect(splitClipAtTime([clip], 'c1', 4950).ok).toBe(false);
    expect(splitClipAtTime([clip], 'c1', 0).ok).toBe(false);
    expect(splitClipAtTime([clip], 'c1', 5000).ok).toBe(false);
  });

  it('clamps trim to valid source bounds and >= 200ms effective duration (EC-04)', () => {
    const clip = makeClip({ id: 'c1', sourceDurationMs: 5000, trimStartMs: 1000, trimEndMs: 4000, speed: 1 });

    // Overshoot source bounds
    const clampedBounds = trimClip([clip], 'c1', -500, 9999);
    expect(clampedBounds.ok).toBe(true);
    if (clampedBounds.ok) {
      expect(clampedBounds.value[0].trimStartMs).toBe(0);
      expect(clampedBounds.value[0].trimEndMs).toBe(5000);
    }

    // Attempt sub-200ms trim -> clamped to 200ms
    const minSpan = trimClip([clip], 'c1', 3950, 4000);
    expect(minSpan.ok).toBe(true);
    if (minSpan.ok) {
      expect(getClipEffectiveDurationMs(minSpan.value[0])).toBeGreaterThanOrEqual(200);
      expect(minSpan.value[0].trimEndMs - minSpan.value[0].trimStartMs).toBe(200);
    }
  });

  it('rejects timeline exceeding 10 minutes / 600,000ms (EC-02)', () => {
    const longA = makeClip({ id: 'a', sourceDurationMs: 350_000, trimEndMs: 350_000 });
    const longB = makeClip({ id: 'b', sourceDurationMs: 300_000, trimEndMs: 300_000 });

    const check = validateTimelineDuration([longA, longB]);
    expect(check.ok).toBe(false);
    if (!check.ok) {
      expect(check.error.code).toBe('DURATION_EXCEEDED');
    }

    const exact = makeClip({ id: 'exact', sourceDurationMs: MAX_PROJECT_DURATION_MS, trimEndMs: MAX_PROJECT_DURATION_MS });
    expect(validateTimelineDuration([exact]).ok).toBe(true);
  });

  it('reorders clips cleanly and resolves active clip & overlays at any timestamp', () => {
    const c1 = makeClip({ id: 'c1', trimEndMs: 3000 });
    const c2 = makeClip({ id: 'c2', trimEndMs: 5000, speed: 2 }); // 2500ms
    const swapped = reorderClips([c1, c2], 0, 1);

    expect(swapped.map((c) => c.id)).toEqual(['c2', 'c1']);
    expect(swapped[0].timelineStartMs).toBe(0);
    expect(swapped[1].timelineStartMs).toBe(2500);

    const atMidFirst = getActiveClipAtTime(swapped, 1000);
    expect(atMidFirst?.clip.id).toBe('c2');
    expect(atMidFirst?.sourceTimeMs).toBe(2000);

    const atSecond = getActiveClipAtTime(swapped, 3500);
    expect(atSecond?.clip.id).toBe('c1');
    expect(atSecond?.sourceTimeMs).toBe(1000);

    const overlays: TimelineOverlayItem[] = [
      {
        id: 'o1',
        kind: 'text',
        startMs: 1000,
        endMs: 3000,
        x: 0.5,
        y: 0.5,
        scale: 1,
        rotationDeg: 0,
        opacity: 1,
        payload: {
          type: 'text',
          text: 'Hello',
          fontId: 'sans',
          fontFamily: 'sans-serif',
          fontSize: 48,
          color: '#FFFFFF',
          bgColor: null,
          styleVariant: 'plain',
        },
      },
    ];
    expect(getActiveOverlaysAtTime(overlays, 500)).toHaveLength(0);
    expect(getActiveOverlaysAtTime(overlays, 1500)).toHaveLength(1);
    expect(getActiveOverlaysAtTime(overlays, 3500)).toHaveLength(0);
  });

  it('formats timecodes accurately', () => {
    expect(formatTimecodeMs(0)).toBe('00:00');
    expect(formatTimecodeMs(65_430)).toBe('01:05');
    expect(formatTimecodeMs(65_430, true)).toBe('01:05.4');
  });
});
