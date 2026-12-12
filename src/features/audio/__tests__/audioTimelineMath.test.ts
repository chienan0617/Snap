import { describe, expect, it } from 'vitest';
import {
  createDefaultAudioTrack,
  MAX_AUDIO_DURATION_MS,
  MAX_AUDIO_TRACKS,
} from '../constants/audioConfig';
import {
  clampClipFades,
  computeAudioProjectDurationMs,
  computeEffectiveTrackGain,
  formatAudioTimecodeMs,
  getAudioClipDurationMs,
  moveAudioClip,
  splitAudioClipAtTime,
  trimAudioClip,
  validateAudioProjectLimits,
} from '../engine/audioTimelineMath';
import type { AudioClip } from '../types/audio.types';

function makeClip(overrides: Partial<AudioClip> = {}): AudioClip {
  return {
    id: overrides.id ?? 'clip_1',
    trackId: overrides.trackId ?? 'track_1',
    mediaAssetId: overrides.mediaAssetId ?? 'asset_1',
    fileName: overrides.fileName ?? 'voice.mp3',
    sourceDurationMs: overrides.sourceDurationMs ?? 10_000,
    trimStartMs: overrides.trimStartMs ?? 0,
    trimEndMs: overrides.trimEndMs ?? 10_000,
    timelineStartMs: overrides.timelineStartMs ?? 0,
    speed: overrides.speed ?? 1.0,
    fadeInMs: overrides.fadeInMs ?? 0,
    fadeOutMs: overrides.fadeOutMs ?? 0,
    normalized: overrides.normalized ?? false,
    peakAmplitude: overrides.peakAmplitude ?? 0.5,
  };
}

describe('audioTimelineMath', () => {
  it('computes speed-adjusted clip duration and project total duration', () => {
    const fast = makeClip({ trimStartMs: 1000, trimEndMs: 7000, speed: 2.0, timelineStartMs: 500 });
    expect(getAudioClipDurationMs(fast)).toBe(3000);
    expect(computeAudioProjectDurationMs([fast])).toBe(3500);

    const slow = makeClip({ id: 'clip_2', trimStartMs: 0, trimEndMs: 5000, speed: 0.5, timelineStartMs: 1000 });
    expect(getAudioClipDurationMs(slow)).toBe(10_000);
    expect(computeAudioProjectDurationMs([fast, slow])).toBe(11_000);
  });

  it('splits clip accurately respecting playback speed, shared mediaAssetId, and fade bounds', () => {
    const clip = makeClip({
      id: 'c1',
      trimStartMs: 0,
      trimEndMs: 10_000,
      timelineStartMs: 2_000,
      speed: 2.0, // effective 5000ms -> [2000, 7000]
      fadeInMs: 1500,
      fadeOutMs: 1500,
    });

    const res = splitAudioClipAtTime([clip], 'c1', 4_000); // 2000ms into clip -> 4000ms in source
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.value).toHaveLength(2);
    const [left, right] = res.value;
    expect(left.mediaAssetId).toBe(clip.mediaAssetId);
    expect(right.mediaAssetId).toBe(clip.mediaAssetId);
    expect(left.trimStartMs).toBe(0);
    expect(left.trimEndMs).toBe(4_000);
    expect(left.timelineStartMs).toBe(2_000);
    expect(getAudioClipDurationMs(left)).toBe(2_000);
    // Left fadeIn clamped to <= leftDuration / 2 (1000ms)
    expect(left.fadeInMs).toBe(1_000);
    expect(left.fadeOutMs).toBe(0);

    expect(right.trimStartMs).toBe(4_000);
    expect(right.trimEndMs).toBe(10_000);
    expect(right.timelineStartMs).toBe(4_000);
    expect(getAudioClipDurationMs(right)).toBe(3_000);
    expect(right.fadeInMs).toBe(0);
    expect(right.fadeOutMs).toBe(1_500);
  });

  it('rejects splits that leave either side shorter than 100ms', () => {
    const clip = makeClip({ trimStartMs: 0, trimEndMs: 1000, timelineStartMs: 0 });
    const tooCloseLeft = splitAudioClipAtTime([clip], 'clip_1', 50);
    expect(tooCloseLeft.ok).toBe(false);

    const tooCloseRight = splitAudioClipAtTime([clip], 'clip_1', 950);
    expect(tooCloseRight.ok).toBe(false);
  });

  it('enforces 100ms minimum duration on trim and re-clamps fades', () => {
    const clip = makeClip({ trimStartMs: 0, trimEndMs: 4000, fadeInMs: 1000, fadeOutMs: 1000 });
    const bad = trimAudioClip([clip], 'clip_1', 1000, 1050);
    expect(bad.ok).toBe(false);

    const ok = trimAudioClip([clip], 'clip_1', 1000, 2000);
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(ok.value[0].fadeInMs).toBe(500);
    expect(ok.value[0].fadeOutMs).toBe(500);
  });

  it('snaps overlapping clips on the same track to the nearest non-overlapping boundary (EC-06)', () => {
    const a = makeClip({ id: 'a', trackId: 't1', timelineStartMs: 0, trimStartMs: 0, trimEndMs: 4000 });
    const b = makeClip({ id: 'b', trackId: 't1', timelineStartMs: 6000, trimStartMs: 0, trimEndMs: 2000 });

    // Moving b onto 3000ms overlaps a [0..4000], should snap cleanly to 4000ms
    const moved = moveAudioClip([a, b], 'b', 't1', 3000);
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    const movedB = moved.value.find((c) => c.id === 'b');
    expect(movedB?.timelineStartMs).toBe(4000);
  });

  it('allows moving a clip freely to another track', () => {
    const a = makeClip({ id: 'a', trackId: 't1', timelineStartMs: 0, trimStartMs: 0, trimEndMs: 4000 });
    const b = makeClip({ id: 'b', trackId: 't1', timelineStartMs: 5000, trimStartMs: 0, trimEndMs: 2000 });

    const moved = moveAudioClip([a, b], 'b', 't2', 1000);
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    const movedB = moved.value.find((c) => c.id === 'b');
    expect(movedB?.trackId).toBe('t2');
    expect(movedB?.timelineStartMs).toBe(1000);
  });

  it('enforces 12-track and 30-minute hard limits (EC-02 & EC-03)', () => {
    const tooManyTracks = Array.from({ length: MAX_AUDIO_TRACKS + 1 }, (_, i) =>
      createDefaultAudioTrack(i),
    );
    const trackErr = validateAudioProjectLimits(tooManyTracks, []);
    expect(trackErr.ok).toBe(false);
    if (!trackErr.ok) expect(trackErr.error.code).toBe('TRACK_LIMIT_EXCEEDED');

    const okTracks = [createDefaultAudioTrack(0)];
    const tooLongClip = makeClip({
      sourceDurationMs: MAX_AUDIO_DURATION_MS + 1000,
      trimEndMs: MAX_AUDIO_DURATION_MS + 1000,
    });
    const durErr = validateAudioProjectLimits(okTracks, [tooLongClip]);
    expect(durErr.ok).toBe(false);
    if (!durErr.ok) expect(durErr.error.code).toBe('DURATION_EXCEEDED');

    const moveBeyondLimit = moveAudioClip(
      [makeClip({ sourceDurationMs: 10_000, trimEndMs: 10_000 })],
      'clip_1',
      'track_1',
      MAX_AUDIO_DURATION_MS - 5_000,
    );
    expect(moveBeyondLimit.ok).toBe(false);
    if (!moveBeyondLimit.ok) expect(moveBeyondLimit.error.code).toBe('DURATION_EXCEEDED');
  });

  it('implements Solo exclusivity over Mute correctly', () => {
    const t1 = { volume: 1.2, muted: false, solo: true };
    const t2 = { volume: 0.8, muted: false, solo: false };
    const t3 = { volume: 1.0, muted: true, solo: false };

    // No track soloed
    expect(computeEffectiveTrackGain(t1, false)).toBe(1.2);
    expect(computeEffectiveTrackGain(t2, false)).toBe(0.8);
    expect(computeEffectiveTrackGain(t3, false)).toBe(0);

    // Track 1 soloed -> non-solo tracks muted regardless of their mute flag
    expect(computeEffectiveTrackGain(t1, true)).toBe(1.2);
    expect(computeEffectiveTrackGain(t2, true)).toBe(0);
    expect(computeEffectiveTrackGain(t3, true)).toBe(0);
  });

  it('clamps fades proportionally and formats timecodes accurately', () => {
    expect(clampClipFades(900, 900, 1000)).toEqual({ fadeInMs: 500, fadeOutMs: 500 });
    expect(formatAudioTimecodeMs(65_430, true)).toBe('01:05.4');
    expect(formatAudioTimecodeMs(1_800_000, false)).toBe('30:00');
  });
});
