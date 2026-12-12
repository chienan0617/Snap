import {
  EQ_MAX_DB,
  EQ_MIN_DB,
  MAX_AUDIO_DURATION_MS,
  MAX_AUDIO_PAN,
  MAX_AUDIO_SPEED,
  MAX_AUDIO_TRACKS,
  MAX_AUDIO_VOLUME,
  MAX_MASTER_VOLUME,
  MIN_AUDIO_CLIP_DURATION_MS,
  MIN_AUDIO_PAN,
  MIN_AUDIO_SPEED,
  MIN_AUDIO_VOLUME,
} from '../constants/audioConfig';
import type {
  AudioClip,
  AudioError,
  AudioErrorCode,
  AudioTrack,
  Result,
} from '../types/audio.types';

function makeAudioError(
  code: AudioErrorCode,
  message: string,
  recoverable = true,
): Result<never, AudioError> {
  return { ok: false, error: { code, message, recoverable } };
}

function generateSplitClipId(baseId: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `aclip_${crypto.randomUUID()}`;
  }
  return `${baseId}_r_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function clampAudioSpeed(speed: number): number {
  if (!Number.isFinite(speed)) return 1.0;
  return Math.max(MIN_AUDIO_SPEED, Math.min(MAX_AUDIO_SPEED, Math.round(speed * 100) / 100));
}

export function clampAudioVolume(volume: number): number {
  if (!Number.isFinite(volume)) return 1.0;
  return Math.max(MIN_AUDIO_VOLUME, Math.min(MAX_AUDIO_VOLUME, Math.round(volume * 100) / 100));
}

export function clampMasterVolume(volume: number): number {
  if (!Number.isFinite(volume)) return 1.0;
  return Math.max(MIN_AUDIO_VOLUME, Math.min(MAX_MASTER_VOLUME, Math.round(volume * 100) / 100));
}

export function clampAudioPan(pan: number): number {
  if (!Number.isFinite(pan)) return 0;
  return Math.max(MIN_AUDIO_PAN, Math.min(MAX_AUDIO_PAN, Math.round(pan * 100) / 100));
}

export function clampEqDb(db: number): number {
  if (!Number.isFinite(db)) return 0;
  return Math.max(EQ_MIN_DB, Math.min(EQ_MAX_DB, Math.round(db * 10) / 10));
}

export function getAudioClipDurationMs(
  clip: Pick<AudioClip, 'trimStartMs' | 'trimEndMs' | 'speed'>,
): number {
  const sourceSpan = Math.max(0, clip.trimEndMs - clip.trimStartMs);
  const speed = clampAudioSpeed(clip.speed);
  return Math.max(0, Math.round(sourceSpan / speed));
}

export function computeAudioProjectDurationMs(clips: readonly AudioClip[]): number {
  let maxEnd = 0;
  for (const clip of clips) {
    const end = Math.max(0, Math.round(clip.timelineStartMs)) + getAudioClipDurationMs(clip);
    if (end > maxEnd) maxEnd = end;
  }
  return maxEnd;
}

/**
 * Ensures fadeInMs and fadeOutMs are non-negative integers, each <= effectiveDurationMs / 2,
 * and their sum never exceeds effectiveDurationMs (proportional reduction when needed).
 */
export function clampClipFades(
  fadeInMs: number,
  fadeOutMs: number,
  effectiveDurationMs: number,
): { fadeInMs: number; fadeOutMs: number } {
  const safeDuration = Math.max(0, Math.round(effectiveDurationMs));
  if (safeDuration <= 0) return { fadeInMs: 0, fadeOutMs: 0 };

  let nextIn = Number.isFinite(fadeInMs) ? Math.max(0, Math.round(fadeInMs)) : 0;
  let nextOut = Number.isFinite(fadeOutMs) ? Math.max(0, Math.round(fadeOutMs)) : 0;

  const half = Math.floor(safeDuration / 2);
  if (nextIn > half) nextIn = half;
  if (nextOut > half) nextOut = half;

  const sum = nextIn + nextOut;
  if (sum > safeDuration && sum > 0) {
    const scale = safeDuration / sum;
    nextIn = Math.floor(nextIn * scale);
    nextOut = Math.floor(nextOut * scale);
  }

  return { fadeInMs: nextIn, fadeOutMs: nextOut };
}

export function validateAudioProjectLimits(
  tracks: readonly AudioTrack[],
  clips: readonly AudioClip[],
): Result<void, AudioError> {
  if (tracks.length > MAX_AUDIO_TRACKS) {
    return makeAudioError(
      'TRACK_LIMIT_EXCEEDED',
      `最多支援 ${MAX_AUDIO_TRACKS} 條獨立音軌，請先移除不需要的音軌。`,
      true,
    );
  }

  const totalDurationMs = computeAudioProjectDurationMs(clips);
  if (totalDurationMs > MAX_AUDIO_DURATION_MS) {
    return makeAudioError(
      'DURATION_EXCEEDED',
      '專案總長度已達 30 分鐘上限，請修剪或調快片段後再試。',
      true,
    );
  }

  return { ok: true, value: undefined };
}

interface TimeInterval {
  startMs: number;
  endMs: number;
}

function getTrackIntervals(
  clips: readonly AudioClip[],
  trackId: string,
  excludeClipId?: string,
): TimeInterval[] {
  const intervals: TimeInterval[] = [];
  for (const clip of clips) {
    if (clip.trackId !== trackId) continue;
    if (excludeClipId && clip.id === excludeClipId) continue;
    const startMs = Math.max(0, Math.round(clip.timelineStartMs));
    const endMs = startMs + getAudioClipDurationMs(clip);
    intervals.push({ startMs, endMs });
  }
  intervals.sort((a, b) => a.startMs - b.startMs);
  return intervals;
}

function hasOverlap(startMs: number, endMs: number, intervals: readonly TimeInterval[]): boolean {
  for (const iv of intervals) {
    if (startMs < iv.endMs && endMs > iv.startMs) {
      return true;
    }
  }
  return false;
}

/**
 * Finds the closest non-overlapping placement on `trackId` for a clip of `durationMs`
 * within [0, MAX_AUDIO_DURATION_MS], or null if no gap can fit the clip.
 */
export function findNearestAvailableStartMs(
  clips: readonly AudioClip[],
  trackId: string,
  durationMs: number,
  preferredStartMs: number,
  excludeClipId?: string,
): number | null {
  const safeDur = Math.max(0, Math.round(durationMs));
  const maxStart = MAX_AUDIO_DURATION_MS - safeDur;
  if (maxStart < 0) return null;

  const clampedPref = Math.max(0, Math.min(maxStart, Math.round(preferredStartMs)));
  const intervals = getTrackIntervals(clips, trackId, excludeClipId);

  if (!hasOverlap(clampedPref, clampedPref + safeDur, intervals)) {
    return clampedPref;
  }

  const candidates: number[] = [];

  // Gap before first clip
  if (intervals.length > 0) {
    const firstStart = intervals[0].startMs;
    if (firstStart >= safeDur) {
      candidates.push(Math.min(maxStart, firstStart - safeDur));
    }
  }

  // Gaps between consecutive clips & immediately after each clip
  for (let i = 0; i < intervals.length; i += 1) {
    const gapStart = intervals[i].endMs;
    const gapEnd = i + 1 < intervals.length ? intervals[i + 1].startMs : MAX_AUDIO_DURATION_MS;
    if (gapEnd - gapStart >= safeDur) {
      const clampedInGap = Math.max(gapStart, Math.min(gapEnd - safeDur, clampedPref));
      candidates.push(clampedInGap);
      candidates.push(gapStart);
      if (gapEnd < MAX_AUDIO_DURATION_MS) {
        candidates.push(gapEnd - safeDur);
      }
    }
  }

  let best: number | null = null;
  let bestDist = Number.POSITIVE_INFINITY;

  for (const cand of candidates) {
    if (cand < 0 || cand > maxStart) continue;
    if (hasOverlap(cand, cand + safeDur, intervals)) continue;
    const dist = Math.abs(cand - clampedPref);
    if (dist < bestDist) {
      bestDist = dist;
      best = cand;
    }
  }

  return best;
}

export function splitAudioClipAtTime(
  clips: readonly AudioClip[],
  clipId: string,
  playheadMs: number,
): Result<AudioClip[], AudioError> {
  const idx = clips.findIndex((c) => c.id === clipId);
  if (idx < 0) {
    return makeAudioError('INVALID_OPERATION', '找不到要分割的音訊片段。');
  }

  const target = clips[idx];
  const speed = clampAudioSpeed(target.speed);
  const clipStartMs = Math.round(target.timelineStartMs);
  const clipDurationMs = getAudioClipDurationMs(target);
  const clipEndMs = clipStartMs + clipDurationMs;
  const safePlayheadMs = Math.round(playheadMs);

  if (safePlayheadMs <= clipStartMs || safePlayheadMs >= clipEndMs) {
    return makeAudioError('INVALID_OPERATION', '請將播放頭移至選取片段內部再執行分割。');
  }

  const leftEffectiveMs = safePlayheadMs - clipStartMs;
  const rightEffectiveMs = clipEndMs - safePlayheadMs;

  if (
    leftEffectiveMs < MIN_AUDIO_CLIP_DURATION_MS ||
    rightEffectiveMs < MIN_AUDIO_CLIP_DURATION_MS
  ) {
    return makeAudioError(
      'INVALID_OPERATION',
      `分割後的每一段音訊長度不得小於 ${MIN_AUDIO_CLIP_DURATION_MS} 毫秒。`,
    );
  }

  const sourceDeltaMs = Math.round(leftEffectiveMs * speed);
  const splitSourceMs = Math.max(
    target.trimStartMs + 1,
    Math.min(target.trimEndMs - 1, target.trimStartMs + sourceDeltaMs),
  );

  const leftDraft: AudioClip = {
    ...target,
    trimEndMs: splitSourceMs,
  };
  const actualLeftDurationMs = getAudioClipDurationMs(leftDraft);

  const rightDraft: AudioClip = {
    ...target,
    id: generateSplitClipId(target.id),
    trimStartMs: splitSourceMs,
    timelineStartMs: clipStartMs + actualLeftDurationMs,
  };
  const actualRightDurationMs = getAudioClipDurationMs(rightDraft);

  if (
    actualLeftDurationMs < MIN_AUDIO_CLIP_DURATION_MS ||
    actualRightDurationMs < MIN_AUDIO_CLIP_DURATION_MS
  ) {
    return makeAudioError(
      'INVALID_OPERATION',
      `分割後的每一段音訊長度不得小於 ${MIN_AUDIO_CLIP_DURATION_MS} 毫秒。`,
    );
  }

  // Proportionally preserve valid fades across both halves without exceeding new bounds
  const leftFades = clampClipFades(target.fadeInMs, 0, actualLeftDurationMs);
  const rightFades = clampClipFades(0, target.fadeOutMs, actualRightDurationMs);

  const leftClip: AudioClip = {
    ...leftDraft,
    fadeInMs: leftFades.fadeInMs,
    fadeOutMs: leftFades.fadeOutMs,
  };

  const rightClip: AudioClip = {
    ...rightDraft,
    fadeInMs: rightFades.fadeInMs,
    fadeOutMs: rightFades.fadeOutMs,
  };

  const nextClips = [...clips];
  nextClips.splice(idx, 1, leftClip, rightClip);
  return { ok: true, value: nextClips };
}

export interface TrimAudioClipOptions {
  /** When true (left-handle drag), shifts timelineStartMs so audio waveform stays anchored */
  anchorRightEdge?: boolean;
}

export function trimAudioClip(
  clips: readonly AudioClip[],
  clipId: string,
  nextTrimStartMs: number,
  nextTrimEndMs: number,
  options: TrimAudioClipOptions = {},
): Result<AudioClip[], AudioError> {
  const idx = clips.findIndex((c) => c.id === clipId);
  if (idx < 0) {
    return makeAudioError('INVALID_OPERATION', '找不到要修剪的音訊片段。');
  }

  const target = clips[idx];
  const speed = clampAudioSpeed(target.speed);
  const clampedStart = Math.max(0, Math.min(target.sourceDurationMs, Math.round(nextTrimStartMs)));
  const clampedEnd = Math.max(0, Math.min(target.sourceDurationMs, Math.round(nextTrimEndMs)));

  if (clampedEnd <= clampedStart) {
    return makeAudioError('INVALID_OPERATION', '片段結束點必須大於起始點。');
  }

  const nextDurationMs = getAudioClipDurationMs({
    trimStartMs: clampedStart,
    trimEndMs: clampedEnd,
    speed,
  });

  if (nextDurationMs < MIN_AUDIO_CLIP_DURATION_MS) {
    return makeAudioError(
      'INVALID_OPERATION',
      `音訊片段長度不得小於 ${MIN_AUDIO_CLIP_DURATION_MS} 毫秒。`,
    );
  }

  let nextTimelineStartMs = target.timelineStartMs;
  if (options.anchorRightEdge) {
    const oldDurationMs = getAudioClipDurationMs(target);
    const oldEndMs = target.timelineStartMs + oldDurationMs;
    nextTimelineStartMs = Math.max(0, oldEndMs - nextDurationMs);
  }

  const nextTimelineEndMs = nextTimelineStartMs + nextDurationMs;
  if (nextTimelineEndMs > MAX_AUDIO_DURATION_MS) {
    return makeAudioError(
      'DURATION_EXCEEDED',
      '修剪後的片段終點超過 30 分鐘專案上限。',
    );
  }

  const intervals = getTrackIntervals(clips, target.trackId, target.id);
  if (hasOverlap(nextTimelineStartMs, nextTimelineEndMs, intervals)) {
    return makeAudioError(
      'CLIP_OVERLAP_CONFLICT',
      '修剪範圍與同音軌其他片段重疊，請先騰出時間空間。',
    );
  }

  const fades = clampClipFades(target.fadeInMs, target.fadeOutMs, nextDurationMs);
  const updated: AudioClip = {
    ...target,
    trimStartMs: clampedStart,
    trimEndMs: clampedEnd,
    timelineStartMs: nextTimelineStartMs,
    fadeInMs: fades.fadeInMs,
    fadeOutMs: fades.fadeOutMs,
  };

  const nextClips = clips.map((c, i) => (i === idx ? updated : c));
  return { ok: true, value: nextClips };
}

export function moveAudioClip(
  clips: readonly AudioClip[],
  clipId: string,
  targetTrackId: string,
  targetStartMs: number,
): Result<AudioClip[], AudioError> {
  const idx = clips.findIndex((c) => c.id === clipId);
  if (idx < 0) {
    return makeAudioError('INVALID_OPERATION', '找不到要移動的音訊片段。');
  }

  const target = clips[idx];
  const clipDurationMs = getAudioClipDurationMs(target);
  const requestedStart = Math.max(0, Math.round(targetStartMs));

  if (requestedStart + clipDurationMs > MAX_AUDIO_DURATION_MS) {
    return makeAudioError(
      'DURATION_EXCEEDED',
      '片段移動後會超過 30 分鐘專案上限。',
    );
  }

  const intervals = getTrackIntervals(clips, targetTrackId, target.id);
  let resolvedStart = requestedStart;

  if (hasOverlap(requestedStart, requestedStart + clipDurationMs, intervals)) {
    const snapped = findNearestAvailableStartMs(
      clips,
      targetTrackId,
      clipDurationMs,
      requestedStart,
      target.id,
    );
    if (snapped === null) {
      return makeAudioError(
        'CLIP_OVERLAP_CONFLICT',
        '目標音軌沒有足夠的連續空間可容納此片段。',
      );
    }
    resolvedStart = snapped;
  }

  const updated: AudioClip = {
    ...target,
    trackId: targetTrackId,
    timelineStartMs: resolvedStart,
  };

  const nextClips = clips.map((c, i) => (i === idx ? updated : c));
  return { ok: true, value: nextClips };
}

/**
 * Computes effective linear gain for a track considering global Solo exclusivity and Mute.
 * When any track has `solo === true`, non-solo tracks strictly output 0.
 */
export function computeEffectiveTrackGain(
  track: Pick<AudioTrack, 'volume' | 'muted' | 'solo'>,
  hasAnySolo: boolean,
): number {
  if (hasAnySolo && !track.solo) {
    return 0;
  }
  if (track.muted) {
    return 0;
  }
  return clampAudioVolume(track.volume);
}

export function formatAudioTimecodeMs(ms: number, showTenths = false): string {
  const safe = Math.max(0, Math.round(Number.isFinite(ms) ? ms : 0));
  const totalSeconds = Math.floor(safe / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const base = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  if (!showTenths) return base;
  const tenths = Math.floor((safe % 1000) / 100);
  return `${base}.${tenths}`;
}
