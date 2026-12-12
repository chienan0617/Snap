import {
  MAX_CLIP_SPEED,
  MAX_PROJECT_DURATION_MS,
  MIN_CLIP_DURATION_MS,
  MIN_CLIP_SPEED,
  MIN_OVERLAY_DURATION_MS,
  SPLIT_BOUNDARY_GUARD_MS,
} from '../constants/videoConfig';
import type {
  AudioTrackClip,
  Result,
  TimelineOverlayItem,
  VideoClip,
  VideoError,
} from '../types/video.types';

function makeError(
  code: VideoError['code'],
  message: string,
  recoverable = true,
): Result<never, VideoError> {
  return { ok: false, error: { code, message, recoverable } };
}

export function clampSpeed(speed: number): number {
  if (!Number.isFinite(speed) || speed <= 0) return 1;
  return Math.min(MAX_CLIP_SPEED, Math.max(MIN_CLIP_SPEED, Math.round(speed * 100) / 100));
}

export function clampVolume(volume: number): number {
  if (!Number.isFinite(volume)) return 1;
  return Math.min(2, Math.max(0, Math.round(volume * 100) / 100));
}

/**
 * Computes the effective timeline duration (integer ms) of a clip after trim & speed.
 */
export function getClipEffectiveDurationMs(
  clip: Pick<VideoClip, 'trimStartMs' | 'trimEndMs' | 'speed'>,
): number {
  const safeSpeed = clampSpeed(clip.speed);
  const sourceSpan = Math.max(0, Math.round(clip.trimEndMs - clip.trimStartMs));
  return Math.max(100, Math.round(sourceSpan / safeSpeed));
}

/**
 * Linearly recalculates timelineStartMs across all clips to guarantee zero-gap sequential playback.
 */
export function recalculateClipOffsets(clips: readonly VideoClip[]): VideoClip[] {
  let cursorMs = 0;
  return clips.map((clip) => {
    const normalized: VideoClip = {
      ...clip,
      trimStartMs: Math.max(0, Math.round(clip.trimStartMs)),
      trimEndMs: Math.max(0, Math.round(clip.trimEndMs)),
      speed: clampSpeed(clip.speed),
      volume: clampVolume(clip.volume),
      timelineStartMs: cursorMs,
    };
    cursorMs += getClipEffectiveDurationMs(normalized);
    return normalized;
  });
}

/**
 * Returns total timeline duration in integer ms.
 */
export function computeTotalDurationMs(clips: readonly VideoClip[]): number {
  let total = 0;
  for (const clip of clips) {
    total += getClipEffectiveDurationMs(clip);
  }
  return total;
}

/**
 * Validates that total project duration does not exceed the 10-minute (600,000 ms) guardrail.
 */
export function validateTimelineDuration(
  clips: readonly VideoClip[],
  maxDurationMs = MAX_PROJECT_DURATION_MS,
): Result<number, VideoError> {
  const totalMs = computeTotalDurationMs(clips);
  if (totalMs > maxDurationMs) {
    const overSec = Math.ceil((totalMs - maxDurationMs) / 1000);
    return makeError(
      'DURATION_EXCEEDED',
      `影片總長度超過 10 分鐘上限（超出約 ${overSec} 秒），請先修剪或刪除部分片段。`,
      true,
    );
  }
  return { ok: true, value: totalMs };
}

function defaultIdFactory(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `clip_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Splits a single VideoClip at the given timeline playhead position (ms), accounting for speed.
 * Guards against splits within 100ms of either boundary (EC-03).
 */
export function splitClipAtTime(
  clips: readonly VideoClip[],
  clipId: string,
  playheadMs: number,
  createId: () => string = defaultIdFactory,
): Result<VideoClip[], VideoError> {
  const normalized = recalculateClipOffsets(clips);
  const index = normalized.findIndex((c) => c.id === clipId);
  if (index < 0) {
    return makeError('INVALID_OPERATION', '找不到要分割的影片片段。');
  }

  const target = normalized[index];
  const effectiveDurationMs = getClipEffectiveDurationMs(target);
  const clipStartMs = target.timelineStartMs;
  const clipEndMs = clipStartMs + effectiveDurationMs;
  const clampedPlayhead = Math.round(playheadMs);

  const leftEffectiveMs = clampedPlayhead - clipStartMs;
  const rightEffectiveMs = clipEndMs - clampedPlayhead;

  if (
    leftEffectiveMs < SPLIT_BOUNDARY_GUARD_MS ||
    rightEffectiveMs < SPLIT_BOUNDARY_GUARD_MS
  ) {
    return makeError(
      'INVALID_OPERATION',
      '播放頭過於接近片段起點或終點，請移至片段中間再分割。',
    );
  }

  const speed = clampSpeed(target.speed);
  const splitSourceMs = Math.round(target.trimStartMs + leftEffectiveMs * speed);
  if (splitSourceMs <= target.trimStartMs || splitSourceMs >= target.trimEndMs) {
    return makeError('INVALID_OPERATION', '無法於此時間點執行分割。');
  }

  const ratio = leftEffectiveMs / effectiveDurationMs;
  const thumbSplitIdx = Math.max(
    1,
    Math.min(target.thumbnails.length, Math.round(target.thumbnails.length * ratio)),
  );
  const leftThumbs =
    target.thumbnails.length > 1 ? target.thumbnails.slice(0, thumbSplitIdx) : [...target.thumbnails];
  const rightThumbs =
    target.thumbnails.length > 1
      ? target.thumbnails.slice(Math.min(thumbSplitIdx, target.thumbnails.length - 1))
      : [...target.thumbnails];

  const leftClip: VideoClip = {
    ...target,
    trimEndMs: splitSourceMs,
    thumbnails: leftThumbs,
  };

  const rightClip: VideoClip = {
    ...target,
    id: createId(),
    trimStartMs: splitSourceMs,
    thumbnails: rightThumbs,
    transitionOut: target.transitionOut ? { ...target.transitionOut } : undefined,
  };

  const next = [
    ...normalized.slice(0, index),
    leftClip,
    rightClip,
    ...normalized.slice(index + 1),
  ];

  return { ok: true, value: recalculateClipOffsets(next) };
}

/**
 * Trims a clip's source in/out points with automatic clamping to [0, sourceDurationMs]
 * and minimum effective duration >= 200ms (EC-04), while enforcing the 10-minute project limit.
 */
export function trimClip(
  clips: readonly VideoClip[],
  clipId: string,
  nextTrimStartMs: number,
  nextTrimEndMs: number,
): Result<VideoClip[], VideoError> {
  const normalized = recalculateClipOffsets(clips);
  const index = normalized.findIndex((c) => c.id === clipId);
  if (index < 0) {
    return makeError('INVALID_OPERATION', '找不到要修剪的影片片段。');
  }

  const target = normalized[index];
  const sourceMax = Math.max(MIN_CLIP_DURATION_MS, Math.round(target.sourceDurationMs));
  const speed = clampSpeed(target.speed);
  const minSourceSpan = Math.min(sourceMax, Math.ceil(MIN_CLIP_DURATION_MS * speed));

  let start = Math.max(0, Math.min(sourceMax, Math.round(nextTrimStartMs)));
  let end = Math.max(0, Math.min(sourceMax, Math.round(nextTrimEndMs)));

  if (end - start < minSourceSpan) {
    // Preserve whichever edge moved less so clamping feels predictable during drag
    const startDelta = Math.abs(start - target.trimStartMs);
    const endDelta = Math.abs(end - target.trimEndMs);
    if (startDelta >= endDelta) {
      start = Math.max(0, end - minSourceSpan);
      if (end - start < minSourceSpan) {
        end = Math.min(sourceMax, start + minSourceSpan);
      }
    } else {
      end = Math.min(sourceMax, start + minSourceSpan);
      if (end - start < minSourceSpan) {
        start = Math.max(0, end - minSourceSpan);
      }
    }
  }

  const updatedClip: VideoClip = {
    ...target,
    trimStartMs: start,
    trimEndMs: end,
  };

  const next = [
    ...normalized.slice(0, index),
    updatedClip,
    ...normalized.slice(index + 1),
  ];

  const durationCheck = validateTimelineDuration(next);
  if (!durationCheck.ok) {
    return durationCheck;
  }

  return { ok: true, value: recalculateClipOffsets(next) };
}

/**
 * Reorders a clip from `fromIndex` to `toIndex` and recalculates all sequential offsets.
 */
export function reorderClips(
  clips: readonly VideoClip[],
  fromIndex: number,
  toIndex: number,
): VideoClip[] {
  if (
    clips.length <= 1 ||
    fromIndex < 0 ||
    fromIndex >= clips.length ||
    toIndex < 0 ||
    toIndex >= clips.length ||
    fromIndex === toIndex
  ) {
    return recalculateClipOffsets(clips);
  }

  const copy = [...clips];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return recalculateClipOffsets(copy);
}

/**
 * Resolves which clip is active at timeline `timeMs` and maps it to exact `sourceTimeMs`.
 */
export function getActiveClipAtTime(
  clips: readonly VideoClip[],
  timeMs: number,
): { clip: VideoClip; clipIndex: number; sourceTimeMs: number } | null {
  if (clips.length === 0) return null;
  const clamped = Math.max(0, Math.round(timeMs));

  for (let i = 0; i < clips.length; i += 1) {
    const clip = clips[i];
    const effDur = getClipEffectiveDurationMs(clip);
    const clipEnd = clip.timelineStartMs + effDur;
    const isLast = i === clips.length - 1;

    if (clamped >= clip.timelineStartMs && (clamped < clipEnd || (isLast && clamped <= clipEnd))) {
      const localMs = Math.min(effDur, Math.max(0, clamped - clip.timelineStartMs));
      const rawSourceMs = clip.trimStartMs + Math.round(localMs * clampSpeed(clip.speed));
      const sourceTimeMs = Math.min(clip.trimEndMs, Math.max(clip.trimStartMs, rawSourceMs));
      return { clip, clipIndex: i, sourceTimeMs };
    }
  }

  // If playhead is slightly past total duration, hold final frame of last clip
  const lastIndex = clips.length - 1;
  const last = clips[lastIndex];
  return { clip: last, clipIndex: lastIndex, sourceTimeMs: last.trimEndMs };
}

/**
 * Returns all text/sticker overlay items visible at `timeMs`.
 */
export function getActiveOverlaysAtTime(
  overlays: readonly TimelineOverlayItem[],
  timeMs: number,
): TimelineOverlayItem[] {
  const t = Math.round(timeMs);
  return overlays.filter((item) => t >= item.startMs && t <= item.endMs);
}

/**
 * Returns all active BGM audio clips at `timeMs` along with their exact source playback offset.
 */
export function getActiveAudioClipsAtTime(
  audioClips: readonly AudioTrackClip[],
  timeMs: number,
): Array<{ clip: AudioTrackClip; sourceTimeMs: number }> {
  const t = Math.round(timeMs);
  const active: Array<{ clip: AudioTrackClip; sourceTimeMs: number }> = [];

  for (const clip of audioClips) {
    const clipDur = Math.max(0, Math.round(clip.trimEndMs - clip.trimStartMs));
    if (clipDur <= 0) continue;
    const endMs = clip.timelineStartMs + clipDur;
    if (t >= clip.timelineStartMs && t < endMs) {
      const offset = t - clip.timelineStartMs;
      active.push({
        clip,
        sourceTimeMs: Math.min(clip.trimEndMs, clip.trimStartMs + offset),
      });
    }
  }

  return active;
}

/**
 * Clamps an overlay's [startMs, endMs] range safely inside [0, maxDurationMs].
 */
export function clampOverlayRange(
  startMs: number,
  endMs: number,
  maxDurationMs: number,
): { startMs: number; endMs: number } {
  const safeMax = Math.max(MIN_OVERLAY_DURATION_MS, Math.round(maxDurationMs));
  let start = Math.max(0, Math.min(safeMax - MIN_OVERLAY_DURATION_MS, Math.round(startMs)));
  const end = Math.max(start + MIN_OVERLAY_DURATION_MS, Math.min(safeMax, Math.round(endMs)));
  if (end - start < MIN_OVERLAY_DURATION_MS) {
    start = Math.max(0, end - MIN_OVERLAY_DURATION_MS);
  }
  return { startMs: start, endMs: end };
}

/**
 * Formats integer milliseconds as MM:SS or MM:SS.d for tabular numeric displays.
 */
export function formatTimecodeMs(ms: number, includeTenths = false): string {
  const safe = Math.max(0, Math.round(ms));
  const totalSec = Math.floor(safe / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const base = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  if (!includeTenths) return base;
  const tenths = Math.floor((safe % 1000) / 100);
  return `${base}.${tenths}`;
}
