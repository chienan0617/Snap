import { describe, expect, it } from 'vitest';
import { MAX_PROJECT_DURATION_MS } from '../constants/videoConfig';
import type { TimelineOverlayItem, VideoClip } from '../types/video.types';
import {
  computeAnchoredScrollLeft,
  computeAudioFadeGain,
  computeFitTimelineZoomPxPerSec,
  computeOverlayAnimationState,
  computeTotalDurationMs,
  computeWheelZoomPxPerSec,
  duplicateClipInList,
  findNearestSnapTimeMs,
  formatTimecodeMs,
  getActiveClipAtTime,
  getActiveOverlaysAtTime,
  getActiveTransitionAtTime,
  getClipEffectiveDurationMs,
  recalculateClipOffsets,
  reorderClips,
  sanitizeClipTransform,
  splitClipAtTime,
  trimClip,
  trimClipToPlayhead,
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
    ...(overrides.transitionOut ? { transitionOut: overrides.transitionOut } : {}),
    ...(overrides.transform ? { transform: overrides.transform } : {}),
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

  it('computes exponential wheel zoom and cursor-anchored scrollLeft accurately', () => {
    const zoomedIn = computeWheelZoomPxPerSec(64, -120);
    const zoomedOut = computeWheelZoomPxPerSec(64, 120);
    expect(zoomedIn).toBeGreaterThan(64);
    expect(zoomedOut).toBeLessThan(64);
    expect(computeWheelZoomPxPerSec(400, -500)).toBe(400);
    expect(computeWheelZoomPxPerSec(10, 500)).toBe(10);

    // At 64px/s with scrollLeft=100 and cursor at offset 220px -> time under cursor is 320/64 = 5.0s
    // At 128px/s, 5.0s is at 640px -> new scrollLeft must be 640 - 220 = 420px
    expect(computeAnchoredScrollLeft(64, 128, 100, 220)).toBe(420);

    // Fit 10s timeline into 664px viewport with 64px right padding -> 600 / 10 = 60px/s
    expect(computeFitTimelineZoomPxPerSec(10_000, 664, 64)).toBe(60);
  });

  it('snaps magnetically to nearest target within threshold', () => {
    const snap = findNearestSnapTimeMs(4940, [0, 5000, 10000], 100);
    expect(snap.timeMs).toBe(5000);
    expect(snap.snappedToMs).toBe(5000);

    const noSnap = findNearestSnapTimeMs(4500, [0, 5000, 10000], 100);
    expect(noSnap.timeMs).toBe(4500);
    expect(noSnap.snappedToMs).toBeNull();
  });

  it('resolves active transitions, audio fade ramps, overlay animations, duplicate & quick trim', () => {
    const c1 = makeClip({
      id: 'c1',
      trimEndMs: 4000,
      transitionOut: { type: 'crossfade', durationMs: 600 },
    });
    const c2 = makeClip({ id: 'c2', trimEndMs: 4000 });
    const arranged = recalculateClipOffsets([c1, c2]);

    // Cut is at 4000ms, transition window is [3700, 4300]
    expect(getActiveTransitionAtTime(arranged, 3500)).toBeNull();
    const mid = getActiveTransitionAtTime(arranged, 4000);
    expect(mid).not.toBeNull();
    expect(mid?.transition.type).toBe('crossfade');
    expect(mid?.progress).toBeCloseTo(0.5, 2);

    // Audio fade gain envelope
    expect(computeAudioFadeGain(0, 4000, 1000, 1000)).toBe(0);
    expect(computeAudioFadeGain(500, 4000, 1000, 1000)).toBeCloseTo(0.5, 2);
    expect(computeAudioFadeGain(2000, 4000, 1000, 1000)).toBe(1);
    expect(computeAudioFadeGain(3500, 4000, 1000, 1000)).toBeCloseTo(0.5, 2);

    // Overlay animations
    const fadeStart = computeOverlayAnimationState(
      { startMs: 1000, endMs: 4000, enterAnimation: 'fade', exitAnimation: 'fade' },
      1000,
    );
    expect(fadeStart.opacityMultiplier).toBe(0);
    const typewriterMid = computeOverlayAnimationState(
      { startMs: 0, endMs: 4000, enterAnimation: 'typewriter', exitAnimation: 'none' },
      450,
    );
    expect(typewriterMid.visibleCharRatio).toBeCloseTo(0.5, 2);

    // Clip transform sanitization
    const tf = sanitizeClipTransform({ fitMode: 'cover', rotationDeg: 270, flipH: true, scale: 9 });
    expect(tf.fitMode).toBe('cover');
    expect(tf.rotationDeg).toBe(270);
    expect(tf.flipH).toBe(true);
    expect(tf.scale).toBe(2.5);

    // Duplicate & trim to playhead
    const dup = duplicateClipInList(arranged, 'c1', () => 'c1-copy');
    expect(dup.ok).toBe(true);
    if (dup.ok) {
      expect(dup.value.clips.map((c) => c.id)).toEqual(['c1', 'c1-copy', 'c2']);
    }

    const trimmedStart = trimClipToPlayhead(arranged, 'c1', 1500, 'start');
    expect(trimmedStart.ok).toBe(true);
    if (trimmedStart.ok) {
      expect(trimmedStart.value[0].trimStartMs).toBe(1500);
    }
  });
});
