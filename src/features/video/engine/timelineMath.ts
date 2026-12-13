import {
  DEFAULT_CLIP_TRANSFORM,
  DEFAULT_TIMELINE_ZOOM_PX_PER_SEC,
  MAX_AUDIO_FADE_MS,
  MAX_CLIP_SPEED,
  MAX_PROJECT_DURATION_MS,
  MAX_TIMELINE_ZOOM_PX_PER_SEC,
  MAX_TRANSITION_DURATION_MS,
  MIN_CLIP_DURATION_MS,
  MIN_CLIP_SPEED,
  MIN_OVERLAY_DURATION_MS,
  MIN_TIMELINE_ZOOM_PX_PER_SEC,
  MIN_TRANSITION_DURATION_MS,
  SPLIT_BOUNDARY_GUARD_MS,
} from '../constants/videoConfig';
import {
  buildSpeedCurveIntegralTable,
  computeSpeedCurveEffectiveDurationMs,
  evaluateSpeedCurveAtProgress,
  hasActiveSpeedCurve,
  mapLocalTimelineToSourceWithCurve,
  normalizeSpeedCurveConfig,
  splitSpeedCurveAtProgress,
} from './speedCurveMath';
import type {
  AudioTrackClip,
  ClipTransform,
  PipOverlayClip,
  Result,
  TimelineOverlayItem,
  TransitionSpec,
  VideoClip,
  VideoEffectClip,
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

export function clampFadeMs(ms: number | undefined): number {
  if (ms === undefined || !Number.isFinite(ms)) return 0;
  return Math.min(MAX_AUDIO_FADE_MS, Math.max(0, Math.round(ms)));
}

export function sanitizeClipTransform(raw?: Partial<ClipTransform>): ClipTransform {
  const base = DEFAULT_CLIP_TRANSFORM;
  if (!raw || typeof raw !== 'object') return { ...base };
  const fitMode = raw.fitMode === 'cover' ? 'cover' : 'contain';
  const rawRot = typeof raw.rotationDeg === 'number' && Number.isFinite(raw.rotationDeg)
    ? ((Math.round(raw.rotationDeg / 90) * 90) % 360 + 360) % 360
    : 0;
  const scale = typeof raw.scale === 'number' && Number.isFinite(raw.scale)
    ? Math.min(2.5, Math.max(1, Math.round(raw.scale * 100) / 100))
    : 1;
  const offsetX = typeof raw.offsetX === 'number' && Number.isFinite(raw.offsetX)
    ? Math.min(0.5, Math.max(-0.5, Math.round(raw.offsetX * 1000) / 1000))
    : 0;
  const offsetY = typeof raw.offsetY === 'number' && Number.isFinite(raw.offsetY)
    ? Math.min(0.5, Math.max(-0.5, Math.round(raw.offsetY * 1000) / 1000))
    : 0;

  return {
    fitMode,
    rotationDeg: rawRot,
    flipH: Boolean(raw.flipH),
    flipV: Boolean(raw.flipV),
    scale,
    offsetX,
    offsetY,
  };
}

export function clampTimelineZoomPxPerSec(pxPerSec: number): number {
  if (!Number.isFinite(pxPerSec)) return DEFAULT_TIMELINE_ZOOM_PX_PER_SEC;
  return Math.min(
    MAX_TIMELINE_ZOOM_PX_PER_SEC,
    Math.max(MIN_TIMELINE_ZOOM_PX_PER_SEC, Math.round(pxPerSec)),
  );
}

/**
 * Computes exponential mouse-wheel / trackpad-pinch zoom in px/sec so zooming feels
 * perceptually uniform across the entire [10, 400] px/sec range.
 */
export function computeWheelZoomPxPerSec(
  currentPxPerSec: number,
  deltaY: number,
  options: { deltaMode?: number; isPinch?: boolean } = {},
): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) {
    return clampTimelineZoomPxPerSec(currentPxPerSec);
  }
  const modeScale = options.deltaMode === 1 ? 28 : options.deltaMode === 2 ? 240 : 1;
  const normalizedDelta = Math.max(-320, Math.min(320, deltaY * modeScale));
  const sensitivity = options.isPinch ? 0.0085 : 0.0022;
  const factor = Math.exp(-normalizedDelta * sensitivity);
  const rawNext = currentPxPerSec * factor;

  // Guarantee at least +/-1 px/sec movement per intentional wheel tick
  if (Math.round(rawNext) === Math.round(currentPxPerSec)) {
    return clampTimelineZoomPxPerSec(currentPxPerSec + (deltaY < 0 ? 2 : -2));
  }
  return clampTimelineZoomPxPerSec(rawNext);
}

/**
 * Keeps the exact timeline timestamp under the pointer stationary when zoom changes.
 */
export function computeAnchoredScrollLeft(
  oldPxPerSec: number,
  newPxPerSec: number,
  currentScrollLeft: number,
  anchorOffsetPx: number,
): number {
  if (oldPxPerSec <= 0 || newPxPerSec <= 0) return Math.max(0, currentScrollLeft);
  const timeSecAtAnchor = (Math.max(0, currentScrollLeft) + Math.max(0, anchorOffsetPx)) / oldPxPerSec;
  return Math.max(0, Math.round(timeSecAtAnchor * newPxPerSec - Math.max(0, anchorOffsetPx)));
}

/**
 * Computes the zoom level (px/sec) that fits the entire project comfortably inside the visible lane.
 */
export function computeFitTimelineZoomPxPerSec(
  totalDurationMs: number,
  viewportWidthPx: number,
  rightPaddingPx = 64,
): number {
  if (totalDurationMs <= 0 || viewportWidthPx <= 0) return DEFAULT_TIMELINE_ZOOM_PX_PER_SEC;
  const usableWidth = Math.max(160, viewportWidthPx - rightPaddingPx);
  const durationSec = Math.max(0.5, totalDurationMs / 1000);
  return clampTimelineZoomPxPerSec(usableWidth / durationSec);
}

/**
 * Magnetic snapping helper: snaps `candidateMs` to the closest target within `thresholdMs`.
 */
export function findNearestSnapTimeMs(
  candidateMs: number,
  snapTargetsMs: readonly number[],
  thresholdMs: number,
): { timeMs: number; snappedToMs: number | null } {
  if (thresholdMs <= 0 || snapTargetsMs.length === 0) {
    return { timeMs: Math.round(candidateMs), snappedToMs: null };
  }
  let bestTarget: number | null = null;
  let bestDist = thresholdMs;
  for (const target of snapTargetsMs) {
    if (!Number.isFinite(target)) continue;
    const dist = Math.abs(candidateMs - target);
    if (dist <= bestDist) {
      bestDist = dist;
      bestTarget = Math.round(target);
    }
  }
  return bestTarget !== null
    ? { timeMs: bestTarget, snappedToMs: bestTarget }
    : { timeMs: Math.round(candidateMs), snappedToMs: null };
}

/**
 * Computes the effective timeline duration (integer ms) of a clip after trim & speed (or speed curve).
 */
export function getClipEffectiveDurationMs(
  clip: Pick<VideoClip, 'trimStartMs' | 'trimEndMs' | 'speed' | 'speedCurve'>,
): number {
  const sourceSpan = Math.max(0, Math.round(clip.trimEndMs - clip.trimStartMs));
  if (hasActiveSpeedCurve(clip)) {
    return computeSpeedCurveEffectiveDurationMs(sourceSpan, clip.speedCurve.points);
  }
  const safeSpeed = clampSpeed(clip.speed);
  return Math.max(100, Math.round(sourceSpan / safeSpeed));
}

/**
 * Linearly recalculates timelineStartMs across all clips to guarantee zero-gap sequential playback.
 */
export function recalculateClipOffsets(clips: readonly VideoClip[]): VideoClip[] {
  let cursorMs = 0;
  return clips.map((clip) => {
    const safeSpeed = clampSpeed(clip.speed);
    const normalizedCurve = normalizeSpeedCurveConfig(clip.speedCurve, safeSpeed);
    const normalized: VideoClip = {
      ...clip,
      trimStartMs: Math.max(0, Math.round(clip.trimStartMs)),
      trimEndMs: Math.max(0, Math.round(clip.trimEndMs)),
      speed: safeSpeed,
      ...(normalizedCurve ? { speedCurve: normalizedCurve } : {}),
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

  let splitSourceMs: number;
  let splitCurves: { left: VideoClip['speedCurve']; right: VideoClip['speedCurve'] } | null = null;

  if (hasActiveSpeedCurve(target)) {
    const mapped = mapLocalTimelineToSourceWithCurve(
      target.trimStartMs,
      target.trimEndMs,
      target.speedCurve.points,
      leftEffectiveMs,
    );
    splitSourceMs = mapped.sourceTimeMs;
    const curves = splitSpeedCurveAtProgress(target.speedCurve, mapped.normalizedProgress);
    splitCurves = { left: curves.left, right: curves.right };
  } else {
    const speed = clampSpeed(target.speed);
    splitSourceMs = Math.round(target.trimStartMs + leftEffectiveMs * speed);
  }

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
    ...(splitCurves ? { speedCurve: splitCurves.left } : {}),
  };

  const rightClip: VideoClip = {
    ...target,
    id: createId(),
    trimStartMs: splitSourceMs,
    thumbnails: rightThumbs,
    ...(splitCurves ? { speedCurve: splitCurves.right } : {}),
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
  const minSourceSpan = hasActiveSpeedCurve(target)
    ? Math.min(
        sourceMax,
        Math.ceil(
          MIN_CLIP_DURATION_MS /
            Math.max(0.05, buildSpeedCurveIntegralTable(target.speedCurve.points).totalUnitTime),
        ),
      )
    : Math.min(sourceMax, Math.ceil(MIN_CLIP_DURATION_MS * clampSpeed(target.speed)));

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
 * Resolves which clip is active at timeline `timeMs` and maps it to exact `sourceTimeMs`,
 * instantaneous speed, and normalized clip progress [0, 1].
 */
export function getActiveClipAtTime(
  clips: readonly VideoClip[],
  timeMs: number,
): {
  clip: VideoClip;
  clipIndex: number;
  sourceTimeMs: number;
  instantaneousSpeed: number;
  normalizedProgress: number;
} | null {
  if (clips.length === 0) return null;
  const clamped = Math.max(0, Math.round(timeMs));

  for (let i = 0; i < clips.length; i += 1) {
    const clip = clips[i];
    const effDur = getClipEffectiveDurationMs(clip);
    const clipEnd = clip.timelineStartMs + effDur;
    const isLast = i === clips.length - 1;

    if (clamped >= clip.timelineStartMs && (clamped < clipEnd || (isLast && clamped <= clipEnd))) {
      const localMs = Math.min(effDur, Math.max(0, clamped - clip.timelineStartMs));
      if (hasActiveSpeedCurve(clip)) {
        const mapped = mapLocalTimelineToSourceWithCurve(
          clip.trimStartMs,
          clip.trimEndMs,
          clip.speedCurve.points,
          localMs,
        );
        return {
          clip,
          clipIndex: i,
          sourceTimeMs: mapped.sourceTimeMs,
          instantaneousSpeed: mapped.instantaneousSpeed,
          normalizedProgress: mapped.normalizedProgress,
        };
      }
      const speed = clampSpeed(clip.speed);
      const rawSourceMs = clip.trimStartMs + Math.round(localMs * speed);
      const sourceTimeMs = Math.min(clip.trimEndMs, Math.max(clip.trimStartMs, rawSourceMs));
      const span = Math.max(1, clip.trimEndMs - clip.trimStartMs);
      return {
        clip,
        clipIndex: i,
        sourceTimeMs,
        instantaneousSpeed: speed,
        normalizedProgress: Math.min(1, Math.max(0, (sourceTimeMs - clip.trimStartMs) / span)),
      };
    }
  }

  // If playhead is slightly past total duration, hold final frame of last clip
  const lastIndex = clips.length - 1;
  const last = clips[lastIndex];
  const endSpeed = hasActiveSpeedCurve(last)
    ? evaluateSpeedCurveAtProgress(last.speedCurve.points, 1)
    : clampSpeed(last.speed);
  return {
    clip: last,
    clipIndex: lastIndex,
    sourceTimeMs: last.trimEndMs,
    instantaneousSpeed: endSpeed,
    normalizedProgress: 1,
  };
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
 * Returns all active PiP (video or image overlay) items visible at `timeMs`,
 * with exact source playback time for video PiP items.
 */
export function getActivePipClipsAtTime(
  pipTracks: readonly PipOverlayClip[],
  timeMs: number,
): Array<{ clip: PipOverlayClip; sourceTimeMs: number }> {
  const t = Math.round(timeMs);
  const active: Array<{ clip: PipOverlayClip; sourceTimeMs: number }> = [];
  for (const clip of pipTracks) {
    if (t >= clip.startMs && t <= clip.endMs) {
      const localOffset = Math.max(0, t - clip.startMs);
      const rawSource = Math.max(0, clip.trimStartMs) + localOffset;
      const sourceTimeMs =
        clip.mediaKind === 'video' && clip.sourceDurationMs > 0
          ? Math.min(Math.max(0, clip.sourceDurationMs - 30), rawSource)
          : 0;
      active.push({ clip, sourceTimeMs });
    }
  }
  return active;
}

/**
 * Returns all active time-ranged visual effects at `timeMs`.
 */
export function getActiveEffectsAtTime(
  effects: readonly VideoEffectClip[],
  timeMs: number,
): VideoEffectClip[] {
  const t = Math.round(timeMs);
  return effects.filter((fx) => t >= fx.startMs && t <= fx.endMs);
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
 * Duplicates a clip immediately after itself while respecting the 10-minute project guardrail.
 */
export function duplicateClipInList(
  clips: readonly VideoClip[],
  clipId: string,
  createId: () => string = defaultIdFactory,
): Result<{ clips: VideoClip[]; duplicatedId: string }, VideoError> {
  const normalized = recalculateClipOffsets(clips);
  const index = normalized.findIndex((c) => c.id === clipId);
  if (index < 0) {
    return makeError('INVALID_OPERATION', '找不到要複製的影片片段。');
  }
  const source = normalized[index];
  const duplicatedId = createId();
  const copy: VideoClip = {
    ...source,
    id: duplicatedId,
    thumbnails: [...source.thumbnails],
    speedCurve: source.speedCurve
      ? {
          ...source.speedCurve,
          points: source.speedCurve.points.map((p) => ({ ...p })),
        }
      : undefined,
    transform: source.transform ? { ...source.transform } : undefined,
    transitionOut: source.transitionOut ? { ...source.transitionOut } : undefined,
  };
  const next = [
    ...normalized.slice(0, index + 1),
    copy,
    ...normalized.slice(index + 1),
  ];
  const durationCheck = validateTimelineDuration(next);
  if (!durationCheck.ok) {
    return durationCheck;
  }
  return {
    ok: true,
    value: {
      clips: recalculateClipOffsets(next),
      duplicatedId,
    },
  };
}

/**
 * Ripple-trims either the start ('start') or end ('end') of a clip to the current playhead time.
 */
export function trimClipToPlayhead(
  clips: readonly VideoClip[],
  clipId: string,
  playheadMs: number,
  edge: 'start' | 'end',
): Result<VideoClip[], VideoError> {
  const normalized = recalculateClipOffsets(clips);
  const target = normalized.find((c) => c.id === clipId);
  if (!target) {
    return makeError('INVALID_OPERATION', '找不到要裁切的影片片段。');
  }
  const effDur = getClipEffectiveDurationMs(target);
  const clipStart = target.timelineStartMs;
  const clipEnd = clipStart + effDur;
  const clampedPlayhead = Math.round(playheadMs);

  if (clampedPlayhead <= clipStart + SPLIT_BOUNDARY_GUARD_MS || clampedPlayhead >= clipEnd - SPLIT_BOUNDARY_GUARD_MS) {
    return makeError(
      'INVALID_OPERATION',
      '請將播放頭移至片段中間再執行快速裁切。',
    );
  }

  const localMs = clampedPlayhead - clipStart;
  let targetSourceMs: number;
  if (hasActiveSpeedCurve(target)) {
    const mapped = mapLocalTimelineToSourceWithCurve(
      target.trimStartMs,
      target.trimEndMs,
      target.speedCurve.points,
      localMs,
    );
    targetSourceMs = mapped.sourceTimeMs;
  } else {
    targetSourceMs = Math.round(target.trimStartMs + localMs * clampSpeed(target.speed));
  }

  return edge === 'start'
    ? trimClip(normalized, clipId, targetSourceMs, target.trimEndMs)
    : trimClip(normalized, clipId, target.trimStartMs, targetSourceMs);
}

export interface ActiveTransitionInfo {
  outgoingClip: VideoClip;
  incomingClip: VideoClip;
  transition: TransitionSpec;
  /** Smooth progress in [0, 1] across the centered cut window */
  progress: number;
  outgoingSourceMs: number;
  incomingSourceMs: number;
}

/**
 * Resolves whether `timeMs` lies inside an active clip-to-clip transition window centered
 * on the boundary between `clips[i]` and `clips[i + 1]`.
 */
export function getActiveTransitionAtTime(
  clips: readonly VideoClip[],
  timeMs: number,
): ActiveTransitionInfo | null {
  if (clips.length < 2) return null;
  const t = Math.max(0, Math.round(timeMs));

  for (let i = 0; i < clips.length - 1; i += 1) {
    const outClip = clips[i];
    const inClip = clips[i + 1];
    const spec = outClip.transitionOut;
    if (!spec || spec.type === 'none' || spec.durationMs <= 0) continue;

    const outEff = getClipEffectiveDurationMs(outClip);
    const inEff = getClipEffectiveDurationMs(inClip);
    const maxSafeDur = Math.floor(Math.min(outEff, inEff) * 0.9);
    const clampedSpecDur = Math.max(
      MIN_TRANSITION_DURATION_MS,
      Math.min(MAX_TRANSITION_DURATION_MS, Math.round(spec.durationMs)),
    );
    const actualDur = Math.min(clampedSpecDur, maxSafeDur);
    if (actualDur < 80) continue;

    const cutMs = outClip.timelineStartMs + outEff;
    const half = actualDur / 2;
    const windowStart = cutMs - half;
    const windowEnd = cutMs + half;

    if (t >= windowStart && t <= windowEnd) {
      const progress = Math.min(1, Math.max(0, (t - windowStart) / actualDur));
      const outLocalMs = Math.min(outEff, Math.max(0, t - outClip.timelineStartMs));
      const inLocalMs = Math.min(inEff, Math.max(0, t - windowStart));

      const mapClipSource = (clip: VideoClip, localMs: number): number => {
        if (hasActiveSpeedCurve(clip)) {
          return mapLocalTimelineToSourceWithCurve(
            clip.trimStartMs,
            clip.trimEndMs,
            clip.speedCurve.points,
            localMs,
          ).sourceTimeMs;
        }
        return Math.min(
          clip.trimEndMs,
          Math.max(clip.trimStartMs, clip.trimStartMs + Math.round(localMs * clampSpeed(clip.speed))),
        );
      };

      return {
        outgoingClip: outClip,
        incomingClip: inClip,
        transition: { type: spec.type, durationMs: actualDur },
        progress,
        outgoingSourceMs: mapClipSource(outClip, outLocalMs),
        incomingSourceMs: mapClipSource(inClip, inLocalMs),
      };
    }
  }

  return null;
}

/**
 * Computes linear audio fade-in / fade-out gain multiplier in [0, 1].
 */
export function computeAudioFadeGain(
  localTimeMs: number,
  clipDurationMs: number,
  fadeInMs = 0,
  fadeOutMs = 0,
): number {
  const dur = Math.max(1, clipDurationMs);
  const t = Math.max(0, Math.min(dur, localTimeMs));
  const safeIn = Math.min(dur * 0.5, clampFadeMs(fadeInMs));
  const safeOut = Math.min(dur * 0.5, clampFadeMs(fadeOutMs));

  let gain = 1;
  if (safeIn > 0 && t < safeIn) {
    gain = Math.min(gain, t / safeIn);
  }
  if (safeOut > 0 && t > dur - safeOut) {
    gain = Math.min(gain, (dur - t) / safeOut);
  }
  return Math.max(0, Math.min(1, gain));
}

export interface OverlayAnimationFrame {
  opacityMultiplier: number;
  offsetYNorm: number;
  scaleMultiplier: number;
  visibleCharRatio: number;
}

/**
 * Evaluates overlay enter/exit animation parameters at timeline `timeMs`.
 */
export function computeOverlayAnimationState(
  item: Pick<TimelineOverlayItem, 'startMs' | 'endMs' | 'enterAnimation' | 'exitAnimation'>,
  timeMs: number,
): OverlayAnimationFrame {
  const dur = Math.max(1, item.endMs - item.startMs);
  const elapsed = Math.max(0, Math.min(dur, timeMs - item.startMs));
  const remaining = Math.max(0, dur - elapsed);
  const enterAnim = item.enterAnimation ?? 'none';
  const exitAnim = item.exitAnimation ?? 'none';

  const enterDur = Math.min(enterAnim === 'typewriter' ? 900 : 380, dur * 0.45);
  const exitDur = Math.min(320, dur * 0.35);

  let opacityMultiplier = 1;
  let offsetYNorm = 0;
  let scaleMultiplier = 1;
  let visibleCharRatio = 1;

  if (enterAnim !== 'none' && enterDur > 0 && elapsed < enterDur) {
    const p = Math.min(1, Math.max(0, elapsed / enterDur));
    // Ease out cubic
    const eased = 1 - Math.pow(1 - p, 3);
    if (enterAnim === 'fade') {
      opacityMultiplier *= eased;
    } else if (enterAnim === 'slide-up') {
      opacityMultiplier *= eased;
      offsetYNorm = (1 - eased) * 0.045;
    } else if (enterAnim === 'pop') {
      // Subtle spring overshoot
      const overshoot = p < 0.7 ? (p / 0.7) * 1.08 : 1.08 - ((p - 0.7) / 0.3) * 0.08;
      opacityMultiplier *= Math.min(1, p * 2.2);
      scaleMultiplier = Math.max(0.2, overshoot);
    } else if (enterAnim === 'typewriter') {
      visibleCharRatio = Math.max(0.05, p);
    }
  }

  if (exitAnim === 'fade' && exitDur > 0 && remaining < exitDur) {
    const p = Math.min(1, Math.max(0, remaining / exitDur));
    opacityMultiplier *= p;
  }

  return {
    opacityMultiplier: Math.max(0, Math.min(1, opacityMultiplier)),
    offsetYNorm,
    scaleMultiplier,
    visibleCharRatio,
  };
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
