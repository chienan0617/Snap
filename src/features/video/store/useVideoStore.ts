import { create } from 'zustand';
import { DEFAULT_ADJUSTMENT_PARAMS, sanitizeAdjustmentParams, type AdjustmentParams } from '../../adjustment';
import { projectRepository, type ProjectRepository } from '../../hub/storage/projectRepository';
import type { AutoSaveStatus, StudioProjectRecord } from '../../hub/types/project.types';
import {
  createEmptyVideoProjectPayload,
  DEFAULT_CLIP_TRANSFORM,
  DEFAULT_SUBTITLE_STYLE,
  DEFAULT_TIMELINE_ZOOM_PX_PER_SEC,
  MAX_TRANSITION_DURATION_MS,
  MAX_VIDEO_UNDO_STEPS,
  MIN_OVERLAY_DURATION_MS,
  MIN_TRANSITION_DURATION_MS,
} from '../constants/videoConfig';
import {
  createFlatSpeedCurve,
  createSpeedCurveFromPreset,
  insertSpeedCurvePoint,
  removeSpeedCurvePoint,
  updateSpeedCurvePoint,
} from '../engine/speedCurveMath';
import { sanitizeSubtitleStyle } from '../engine/subtitleEngine';
import {
  clampFadeMs,
  clampOverlayRange,
  clampSpeed,
  clampTimelineZoomPxPerSec,
  clampVolume,
  computeTotalDurationMs,
  duplicateClipInList,
  recalculateClipOffsets,
  reorderClips,
  sanitizeClipTransform,
  splitClipAtTime,
  trimClip,
  trimClipToPlayhead,
  validateTimelineDuration,
} from '../engine/timelineMath';
import type {
  AspectRatioId,
  AudioTrackClip,
  ClipTransform,
  ExportBackend,
  ExportStage,
  PipOverlayClip,
  Result,
  SelectedTimelineItem,
  SpeedCurvePoint,
  SpeedCurvePresetId,
  SubtitleCue,
  SubtitleStyleConfig,
  TimelineMarker,
  TimelineOverlayItem,
  TransitionSpec,
  VideoClip,
  VideoEffectClip,
  VideoError,
  VideoExportResult,
  VideoExportUiState,
  VideoProjectPayload,
} from '../types/video.types';

export interface VideoToastNotice {
  id: number;
  message: string;
  tone: 'neutral' | 'success' | 'error';
}

export interface VideoStoreState {
  projectId: string;
  title: string;
  createdAt: number;
  thumbnailDataUrl: string | null;
  payload: VideoProjectPayload;
  currentTimeMs: number;
  totalDurationMs: number;
  isPlaying: boolean;
  loopEnabled: boolean;
  snapEnabled: boolean;
  comparingOriginal: boolean;
  activeSnapLineMs: number | null;
  timelineZoomPxPerSec: number;
  selectedItem: SelectedTimelineItem | null;
  undoStack: VideoProjectPayload[];
  redoStack: VideoProjectPayload[];
  autoSaveStatus: AutoSaveStatus;
  exportState: VideoExportUiState;
  toast: VideoToastNotice | null;
  missingAssetIds: string[];
}

export interface VideoStoreActions {
  initProject: (projectId: string, title?: string) => void;
  loadProject: (record: StudioProjectRecord) => void;
  setTitle: (title: string) => void;
  setThumbnailDataUrl: (dataUrl: string | null) => void;
  setCurrentTimeMs: (timeMs: number) => void;
  setIsPlaying: (playing: boolean) => void;
  setLoopEnabled: (enabled: boolean) => void;
  setSnapEnabled: (enabled: boolean) => void;
  setComparingOriginal: (comparing: boolean) => void;
  setActiveSnapLineMs: (timeMs: number | null) => void;
  setTimelineZoomPxPerSec: (pxPerSec: number) => void;
  setSelectedItem: (item: SelectedTimelineItem | null) => void;
  setMissingAssetIds: (ids: string[]) => void;

  // Timeline structural & attribute actions (recorded in Undo/Redo)
  addVideoClip: (clip: Omit<VideoClip, 'timelineStartMs'>) => Result<VideoClip, VideoError>;
  removeClip: (clipId: string) => void;
  duplicateClip: (clipId: string) => Result<string, VideoError>;
  splitSelectedClip: (playheadMs?: number) => Result<void, VideoError>;
  trimClipAction: (
    clipId: string,
    nextTrimStartMs: number,
    nextTrimEndMs: number,
    recordHistory?: boolean,
  ) => Result<void, VideoError>;
  trimClipToPlayheadAction: (
    clipId: string,
    edge: 'start' | 'end',
    playheadMs?: number,
  ) => Result<void, VideoError>;
  resetClipTrim: (clipId: string) => Result<void, VideoError>;
  reorderClipsAction: (fromIndex: number, toIndex: number) => void;
  setClipSpeed: (clipId: string, speed: number) => Result<void, VideoError>;
  setClipSpeedCurveEnabled: (clipId: string, enabled: boolean) => Result<void, VideoError>;
  applyClipSpeedCurvePreset: (
    clipId: string,
    presetId: SpeedCurvePresetId,
  ) => Result<void, VideoError>;
  addClipSpeedCurvePoint: (
    clipId: string,
    options?: { position?: number; speed?: number },
  ) => Result<SpeedCurvePoint, VideoError>;
  updateClipSpeedCurvePoint: (
    clipId: string,
    pointId: string,
    patch: { position?: number; speed?: number },
    recordHistory?: boolean,
  ) => Result<void, VideoError>;
  removeClipSpeedCurvePoint: (clipId: string, pointId: string) => Result<void, VideoError>;
  resetClipSpeedCurve: (clipId: string) => Result<void, VideoError>;
  setClipAudio: (
    clipId: string,
    patch: { volume?: number; muted?: boolean; fadeInMs?: number; fadeOutMs?: number },
  ) => void;
  setClipTransform: (
    clipId: string,
    patch: Partial<ClipTransform>,
    recordHistory?: boolean,
  ) => void;
  resetClipTransform: (clipId: string) => void;
  setClipTransition: (clipId: string, transition: TransitionSpec | undefined) => void;
  applyTransitionToAllClips: (transition: TransitionSpec | undefined) => void;

  addAudioClip: (clip: AudioTrackClip) => void;
  updateAudioClip: (
    clipId: string,
    patch: Partial<AudioTrackClip>,
    recordHistory?: boolean,
  ) => void;
  duplicateAudioClip: (clipId: string) => void;
  removeAudioClip: (clipId: string) => void;

  addOverlay: (overlay: TimelineOverlayItem) => void;
  updateOverlay: (
    overlayId: string,
    patch: Partial<TimelineOverlayItem>,
    recordHistory?: boolean,
  ) => void;
  duplicateOverlay: (overlayId: string) => void;
  removeOverlay: (overlayId: string) => void;

  // PiP Overlays (重疊)
  addPipClip: (clip: PipOverlayClip) => void;
  updatePipClip: (
    pipId: string,
    patch: Partial<PipOverlayClip>,
    recordHistory?: boolean,
  ) => void;
  duplicatePipClip: (pipId: string) => void;
  removePipClip: (pipId: string) => void;

  // Visual Effects (特效)
  addEffectClip: (effect: VideoEffectClip) => void;
  updateEffectClip: (
    effectId: string,
    patch: Partial<VideoEffectClip>,
    recordHistory?: boolean,
  ) => void;
  duplicateEffectClip: (effectId: string) => void;
  removeEffectClip: (effectId: string) => void;

  // Subtitles (字幕)
  addSubtitleCue: (cue: SubtitleCue) => void;
  updateSubtitleCue: (
    cueId: string,
    patch: Partial<SubtitleCue>,
    recordHistory?: boolean,
  ) => void;
  removeSubtitleCue: (cueId: string) => void;
  importSubtitleCues: (cues: SubtitleCue[], mode?: 'replace' | 'append') => void;
  clearSubtitles: () => void;
  setSubtitleStyle: (patch: Partial<SubtitleStyleConfig>, recordHistory?: boolean) => void;

  addMarker: (timeMs: number, label?: string) => TimelineMarker;
  updateMarker: (markerId: string, patch: { timeMs?: number; label?: string }) => void;
  removeMarker: (markerId: string) => void;

  setAdjustments: (params: AdjustmentParams, recordHistory?: boolean) => void;
  resetAdjustments: () => void;
  setStyleFilter: (filterId: string | null, intensity?: number) => void;
  setAspectRatio: (ratio: AspectRatioId) => void;
  setWatermarkEnabled: (enabled: boolean) => void;

  undo: () => boolean;
  redo: () => boolean;
  flushAutoSave: (overrideThumbnail?: string | null) => Promise<void>;

  setExportRunning: (backend: ExportBackend) => void;
  setExportProgress: (progress: number, stage: ExportStage, backend?: ExportBackend) => void;
  setExportDone: (result: VideoExportResult) => void;
  setExportError: (error: VideoError) => void;
  setExportCancelled: () => void;
  resetExportState: () => void;

  showToast: (message: string, tone?: 'neutral' | 'success' | 'error') => void;
  clearToast: () => void;
}

export type VideoStore = VideoStoreState & VideoStoreActions;

const AUTO_SAVE_DEBOUNCE_MS = 800;

let activeRepo: ProjectRepository = projectRepository;
let autoSaveEnabled = true;
let autoSaveTimer: ReturnType<typeof setTimeout> | null = null;
let toastSeq = 0;

export function configureVideoStorePersistence(options: {
  repository?: ProjectRepository;
  autoSaveEnabled?: boolean;
}): void {
  if (options.repository) activeRepo = options.repository;
  if (options.autoSaveEnabled !== undefined) autoSaveEnabled = options.autoSaveEnabled;
}

export function cancelPendingVideoAutoSave(): void {
  if (autoSaveTimer !== null) {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
  }
}

function clonePayload(payload: VideoProjectPayload): VideoProjectPayload {
  return structuredClone(payload);
}

function createInitialExportState(): VideoExportUiState {
  return {
    status: 'idle',
    progress: 0,
    stage: 'audio',
    backend: 'webcodecs',
    error: null,
    result: null,
  };
}

function validateLoadedPayload(raw: unknown): VideoProjectPayload {
  const fallback = createEmptyVideoProjectPayload();
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Partial<VideoProjectPayload>;
  const validRatios: AspectRatioId[] = ['9:16', '16:9', '4:5', '1:1'];
  const aspectRatio: AspectRatioId =
    obj.aspectRatio && validRatios.includes(obj.aspectRatio) ? obj.aspectRatio : '9:16';

  const clips = Array.isArray(obj.clips) ? recalculateClipOffsets(obj.clips) : [];
  const audioClips = Array.isArray(obj.audioClips) ? obj.audioClips : [];
  const overlays = Array.isArray(obj.overlays) ? obj.overlays : [];
  const markers = Array.isArray(obj.markers)
    ? obj.markers
        .filter((m): m is TimelineMarker => Boolean(m && typeof m.id === 'string' && Number.isFinite(m.timeMs)))
        .map((m) => ({
          id: m.id,
          timeMs: Math.max(0, Math.round(m.timeMs)),
          label: typeof m.label === 'string' ? m.label.slice(0, 32) : '標記',
        }))
    : [];
  const pipTracks: PipOverlayClip[] = Array.isArray(obj.pipTracks)
    ? obj.pipTracks
        .filter((p): p is PipOverlayClip => Boolean(p && typeof p.id === 'string' && typeof p.mediaAssetId === 'string'))
        .map((p) => ({
          id: p.id,
          mediaAssetId: p.mediaAssetId,
          mediaKind: p.mediaKind === 'image' ? 'image' : 'video',
          fileName: typeof p.fileName === 'string' && p.fileName ? p.fileName : '重疊素材',
          sourceWidth: typeof p.sourceWidth === 'number' && p.sourceWidth > 0 ? p.sourceWidth : 720,
          sourceHeight: typeof p.sourceHeight === 'number' && p.sourceHeight > 0 ? p.sourceHeight : 720,
          sourceDurationMs: typeof p.sourceDurationMs === 'number' ? Math.max(0, Math.round(p.sourceDurationMs)) : 0,
          trimStartMs: typeof p.trimStartMs === 'number' ? Math.max(0, Math.round(p.trimStartMs)) : 0,
          startMs: typeof p.startMs === 'number' ? Math.max(0, Math.round(p.startMs)) : 0,
          endMs: typeof p.endMs === 'number' ? Math.max(MIN_OVERLAY_DURATION_MS, Math.round(p.endMs)) : 3000,
          x: typeof p.x === 'number' && Number.isFinite(p.x) ? Math.max(0.02, Math.min(0.98, p.x)) : 0.5,
          y: typeof p.y === 'number' && Number.isFinite(p.y) ? Math.max(0.02, Math.min(0.98, p.y)) : 0.5,
          scale: typeof p.scale === 'number' && Number.isFinite(p.scale) ? Math.max(0.1, Math.min(2.5, p.scale)) : 0.45,
          rotationDeg: typeof p.rotationDeg === 'number' && Number.isFinite(p.rotationDeg) ? p.rotationDeg : 0,
          opacity: typeof p.opacity === 'number' && Number.isFinite(p.opacity) ? Math.max(0, Math.min(1, p.opacity)) : 1,
          maskShape: p.maskShape ?? 'rounded',
          blendMode: p.blendMode ?? 'source-over',
          volume: clampVolume(p.volume ?? 0.8),
          muted: Boolean(p.muted),
          borderEnabled: Boolean(p.borderEnabled),
          shadowEnabled: p.shadowEnabled !== undefined ? Boolean(p.shadowEnabled) : true,
          thumbnailUrl: typeof p.thumbnailUrl === 'string' ? p.thumbnailUrl : undefined,
        }))
    : [];
  const effects: VideoEffectClip[] = Array.isArray(obj.effects)
    ? obj.effects
        .filter((fx): fx is VideoEffectClip => Boolean(fx && typeof fx.id === 'string' && typeof fx.effectId === 'string'))
        .map((fx) => ({
          id: fx.id,
          effectId: fx.effectId,
          label: typeof fx.label === 'string' ? fx.label : fx.effectId,
          startMs: Math.max(0, Math.round(fx.startMs ?? 0)),
          endMs: Math.max(MIN_OVERLAY_DURATION_MS, Math.round(fx.endMs ?? 2500)),
          intensity: Math.max(0, Math.min(100, Math.round(fx.intensity ?? 70))),
          speed: Math.max(0.25, Math.min(3, Number.isFinite(fx.speed) ? fx.speed : 1)),
        }))
    : [];
  const subtitles: SubtitleCue[] = Array.isArray(obj.subtitles)
    ? obj.subtitles
        .filter((s): s is SubtitleCue => Boolean(s && typeof s.id === 'string' && typeof s.text === 'string'))
        .map((s) => ({
          id: s.id,
          text: s.text,
          startMs: Math.max(0, Math.round(s.startMs ?? 0)),
          endMs: Math.max(Math.round(s.startMs ?? 0) + MIN_OVERLAY_DURATION_MS, Math.round(s.endMs ?? 2500)),
        }))
        .sort((a, b) => a.startMs - b.startMs)
    : [];
  const subtitleStyle = sanitizeSubtitleStyle(obj.subtitleStyle ?? DEFAULT_SUBTITLE_STYLE);
  const adjustments = obj.adjustments
    ? sanitizeAdjustmentParams(obj.adjustments as unknown as Record<string, unknown>)
    : { ...DEFAULT_ADJUSTMENT_PARAMS };

  return {
    aspectRatio,
    clips,
    audioClips,
    overlays,
    markers,
    pipTracks,
    effects,
    subtitles,
    subtitleStyle,
    adjustments,
    styleFilterId: typeof obj.styleFilterId === 'string' ? obj.styleFilterId : null,
    styleFilterIntensity:
      typeof obj.styleFilterIntensity === 'number' && Number.isFinite(obj.styleFilterIntensity)
        ? Math.max(0, Math.min(100, Math.round(obj.styleFilterIntensity)))
        : 100,
    watermarkEnabled: typeof obj.watermarkEnabled === 'boolean' ? obj.watermarkEnabled : false,
  };
}

function pushUndoHistory(
  stack: readonly VideoProjectPayload[],
  snapshot: VideoProjectPayload,
): VideoProjectPayload[] {
  const next = [...stack, clonePayload(snapshot)];
  if (next.length > MAX_VIDEO_UNDO_STEPS) {
    return next.slice(next.length - MAX_VIDEO_UNDO_STEPS);
  }
  return next;
}

export const useVideoStore = create<VideoStore>((set, get) => {
  const scheduleAutoSave = () => {
    if (!autoSaveEnabled) return;
    const state = get();
    if (!state.projectId) return;
    cancelPendingVideoAutoSave();
    set({ autoSaveStatus: 'saving' });
    autoSaveTimer = setTimeout(() => {
      autoSaveTimer = null;
      void get().flushAutoSave();
    }, AUTO_SAVE_DEBOUNCE_MS);
  };

  const commitPayload = (
    nextPayload: VideoProjectPayload,
    options: { recordHistory?: boolean; nextSelected?: SelectedTimelineItem | null } = {},
  ) => {
    const prev = get();
    const recordHistory = options.recordHistory ?? true;
    const recalculatedClips = recalculateClipOffsets(nextPayload.clips);
    const totalDurationMs = computeTotalDurationMs(recalculatedClips);
    const normalizedPayload: VideoProjectPayload = {
      ...nextPayload,
      clips: recalculatedClips,
    };

    const nextCurrentTime =
      totalDurationMs === 0 ? 0 : Math.min(prev.currentTimeMs, totalDurationMs);
    const firstThumb =
      prev.thumbnailDataUrl ?? recalculatedClips[0]?.thumbnails[0] ?? null;

    set({
      payload: normalizedPayload,
      totalDurationMs,
      currentTimeMs: nextCurrentTime,
      isPlaying: totalDurationMs === 0 ? false : prev.isPlaying,
      thumbnailDataUrl: firstThumb,
      selectedItem:
        options.nextSelected !== undefined ? options.nextSelected : prev.selectedItem,
      undoStack: recordHistory
        ? pushUndoHistory(prev.undoStack, prev.payload)
        : prev.undoStack,
      redoStack: recordHistory ? [] : prev.redoStack,
    });

    scheduleAutoSave();
  };

  return {
    projectId: '',
    title: '未命名影片',
    createdAt: Date.now(),
    thumbnailDataUrl: null,
    payload: createEmptyVideoProjectPayload(),
    currentTimeMs: 0,
    totalDurationMs: 0,
    isPlaying: false,
    loopEnabled: false,
    snapEnabled: true,
    comparingOriginal: false,
    activeSnapLineMs: null,
    timelineZoomPxPerSec: DEFAULT_TIMELINE_ZOOM_PX_PER_SEC,
    selectedItem: null,
    undoStack: [],
    redoStack: [],
    autoSaveStatus: 'idle',
    exportState: createInitialExportState(),
    toast: null,
    missingAssetIds: [],

    initProject: (projectId, title = '未命名影片') => {
      cancelPendingVideoAutoSave();
      set({
        projectId,
        title,
        createdAt: Date.now(),
        thumbnailDataUrl: null,
        payload: createEmptyVideoProjectPayload(),
        currentTimeMs: 0,
        totalDurationMs: 0,
        isPlaying: false,
        loopEnabled: false,
        snapEnabled: true,
        comparingOriginal: false,
        activeSnapLineMs: null,
        timelineZoomPxPerSec: DEFAULT_TIMELINE_ZOOM_PX_PER_SEC,
        selectedItem: null,
        undoStack: [],
        redoStack: [],
        autoSaveStatus: 'idle',
        exportState: createInitialExportState(),
        missingAssetIds: [],
      });
    },

    loadProject: (record) => {
      cancelPendingVideoAutoSave();
      const payload = validateLoadedPayload(record.payload);
      const totalDurationMs = computeTotalDurationMs(payload.clips);
      set({
        projectId: record.id,
        title: record.title || '未命名影片',
        createdAt: record.createdAt,
        thumbnailDataUrl: record.thumbnailDataUrl ?? payload.clips[0]?.thumbnails[0] ?? null,
        payload,
        currentTimeMs: 0,
        totalDurationMs,
        isPlaying: false,
        selectedItem: payload.clips[0] ? { kind: 'clip', id: payload.clips[0].id } : null,
        undoStack: [],
        redoStack: [],
        autoSaveStatus: 'saved',
        exportState: createInitialExportState(),
        missingAssetIds: [],
      });
    },

    setTitle: (title) => {
      set({ title: title.slice(0, 48) });
      scheduleAutoSave();
    },

    setThumbnailDataUrl: (dataUrl) => set({ thumbnailDataUrl: dataUrl }),

    setCurrentTimeMs: (timeMs) => {
      const total = get().totalDurationMs;
      const clamped = Math.max(0, Math.min(total, Math.round(timeMs)));
      set({ currentTimeMs: clamped });
    },

    setIsPlaying: (playing) => {
      if (playing && get().totalDurationMs <= 0) {
        set({ isPlaying: false });
        return;
      }
      set({ isPlaying: playing });
    },

    setLoopEnabled: (enabled) => set({ loopEnabled: enabled }),

    setSnapEnabled: (enabled) => set({ snapEnabled: enabled, activeSnapLineMs: null }),

    setComparingOriginal: (comparing) => set({ comparingOriginal: comparing }),

    setActiveSnapLineMs: (timeMs) => set({ activeSnapLineMs: timeMs }),

    setTimelineZoomPxPerSec: (pxPerSec) => {
      set({ timelineZoomPxPerSec: clampTimelineZoomPxPerSec(pxPerSec) });
    },

    setSelectedItem: (item) => set({ selectedItem: item }),

    setMissingAssetIds: (ids) => set({ missingAssetIds: ids }),

    addVideoClip: (clipInput) => {
      const prev = get();
      const candidate: VideoClip = {
        ...clipInput,
        timelineStartMs: 0,
        speed: clampSpeed(clipInput.speed),
        volume: clampVolume(clipInput.volume),
      };
      const nextClips = recalculateClipOffsets([...prev.payload.clips, candidate]);
      const check = validateTimelineDuration(nextClips);
      if (!check.ok) {
        return check;
      }

      const added = nextClips[nextClips.length - 1];
      commitPayload(
        {
          ...prev.payload,
          clips: nextClips,
        },
        {
          recordHistory: true,
          nextSelected: { kind: 'clip', id: added.id },
        },
      );
      return { ok: true, value: added };
    },

    removeClip: (clipId) => {
      const prev = get();
      const nextClips = prev.payload.clips.filter((c) => c.id !== clipId);
      if (nextClips.length === prev.payload.clips.length) return;
      const selectedWasRemoved =
        prev.selectedItem?.kind === 'clip' && prev.selectedItem.id === clipId;
      const nextSelected = selectedWasRemoved
        ? nextClips[0]
          ? { kind: 'clip' as const, id: nextClips[0].id }
          : null
        : prev.selectedItem;

      commitPayload(
        {
          ...prev.payload,
          clips: nextClips,
        },
        { recordHistory: true, nextSelected },
      );
    },

    duplicateClip: (clipId) => {
      const prev = get();
      const res = duplicateClipInList(prev.payload.clips, clipId);
      if (!res.ok) return res;
      commitPayload(
        {
          ...prev.payload,
          clips: res.value.clips,
        },
        {
          recordHistory: true,
          nextSelected: { kind: 'clip', id: res.value.duplicatedId },
        },
      );
      return { ok: true, value: res.value.duplicatedId };
    },

    splitSelectedClip: (playheadOverrideMs) => {
      const prev = get();
      const playheadMs = Math.round(playheadOverrideMs ?? prev.currentTimeMs);
      let targetClipId: string | null =
        prev.selectedItem?.kind === 'clip' ? prev.selectedItem.id : null;

      // If no clip selected (or playhead is inside another clip), pick the clip under the playhead
      if (targetClipId) {
        const directRes = splitClipAtTime(prev.payload.clips, targetClipId, playheadMs);
        if (directRes.ok) {
          commitPayload({ ...prev.payload, clips: directRes.value }, { recordHistory: true });
          return { ok: true, value: undefined };
        }
        // Check if another clip contains the playhead
        const under = prev.payload.clips.find((c) => {
          const end = c.timelineStartMs + computeTotalDurationMs([c]);
          return playheadMs > c.timelineStartMs && playheadMs < end;
        });
        if (!under || under.id === targetClipId) {
          return directRes;
        }
        targetClipId = under.id;
      } else {
        const under = prev.payload.clips.find((c) => {
          const end = c.timelineStartMs + computeTotalDurationMs([c]);
          return playheadMs >= c.timelineStartMs && playheadMs <= end;
        });
        targetClipId = under?.id ?? null;
      }

      if (!targetClipId) {
        return {
          ok: false,
          error: {
            code: 'INVALID_OPERATION',
            message: '請先匯入並選擇要分割的影片片段。',
            recoverable: true,
          },
        };
      }

      const res = splitClipAtTime(prev.payload.clips, targetClipId, playheadMs);
      if (!res.ok) return res;
      commitPayload({ ...prev.payload, clips: res.value }, { recordHistory: true });
      return { ok: true, value: undefined };
    },

    trimClipAction: (clipId, nextTrimStartMs, nextTrimEndMs, recordHistory = true) => {
      const prev = get();
      const res = trimClip(prev.payload.clips, clipId, nextTrimStartMs, nextTrimEndMs);
      if (!res.ok) return res;
      commitPayload({ ...prev.payload, clips: res.value }, { recordHistory });
      return { ok: true, value: undefined };
    },

    trimClipToPlayheadAction: (clipId, edge, playheadOverrideMs) => {
      const prev = get();
      const playheadMs = Math.round(playheadOverrideMs ?? prev.currentTimeMs);
      const res = trimClipToPlayhead(prev.payload.clips, clipId, playheadMs, edge);
      if (!res.ok) return res;
      commitPayload({ ...prev.payload, clips: res.value }, { recordHistory: true });
      return { ok: true, value: undefined };
    },

    resetClipTrim: (clipId) => {
      const prev = get();
      const target = prev.payload.clips.find((c) => c.id === clipId);
      if (!target) {
        return {
          ok: false,
          error: {
            code: 'INVALID_OPERATION',
            message: '找不到要重設修剪的影片片段。',
            recoverable: true,
          },
        };
      }
      const res = trimClip(prev.payload.clips, clipId, 0, target.sourceDurationMs);
      if (!res.ok) return res;
      commitPayload({ ...prev.payload, clips: res.value }, { recordHistory: true });
      return { ok: true, value: undefined };
    },

    reorderClipsAction: (fromIndex, toIndex) => {
      const prev = get();
      if (fromIndex === toIndex) return;
      const nextClips = reorderClips(prev.payload.clips, fromIndex, toIndex);
      commitPayload({ ...prev.payload, clips: nextClips }, { recordHistory: true });
    },

    setClipSpeed: (clipId, speed) => {
      const prev = get();
      const clamped = clampSpeed(speed);
      const nextClips = recalculateClipOffsets(
        prev.payload.clips.map((c) =>
          c.id === clipId
            ? {
                ...c,
                speed: clamped,
                ...(c.speedCurve ? { speedCurve: { ...c.speedCurve, enabled: false } } : {}),
              }
            : c,
        ),
      );
      const check = validateTimelineDuration(nextClips);
      if (!check.ok) return check;
      commitPayload({ ...prev.payload, clips: nextClips }, { recordHistory: true });
      return { ok: true, value: undefined };
    },

    setClipSpeedCurveEnabled: (clipId, enabled) => {
      const prev = get();
      const target = prev.payload.clips.find((c) => c.id === clipId);
      if (!target) {
        return {
          ok: false,
          error: {
            code: 'INVALID_OPERATION',
            message: '找不到要調整曲線變速的影片片段。',
            recoverable: true,
          },
        };
      }

      const nextCurve = target.speedCurve
        ? { ...target.speedCurve, enabled }
        : createFlatSpeedCurve(target.speed, enabled);

      const nextClips = recalculateClipOffsets(
        prev.payload.clips.map((c) =>
          c.id === clipId ? { ...c, speedCurve: nextCurve } : c,
        ),
      );
      const check = validateTimelineDuration(nextClips);
      if (!check.ok) return check;
      commitPayload({ ...prev.payload, clips: nextClips }, { recordHistory: true });
      return { ok: true, value: undefined };
    },

    applyClipSpeedCurvePreset: (clipId, presetId) => {
      const prev = get();
      const target = prev.payload.clips.find((c) => c.id === clipId);
      if (!target) {
        return {
          ok: false,
          error: {
            code: 'INVALID_OPERATION',
            message: '找不到要套用變速曲線的影片片段。',
            recoverable: true,
          },
        };
      }

      const nextCurve = createSpeedCurveFromPreset(presetId, true);
      const nextClips = recalculateClipOffsets(
        prev.payload.clips.map((c) =>
          c.id === clipId ? { ...c, speedCurve: nextCurve } : c,
        ),
      );
      const check = validateTimelineDuration(nextClips);
      if (!check.ok) return check;
      commitPayload({ ...prev.payload, clips: nextClips }, { recordHistory: true });
      return { ok: true, value: undefined };
    },

    addClipSpeedCurvePoint: (clipId, options = {}) => {
      const prev = get();
      const target = prev.payload.clips.find((c) => c.id === clipId);
      if (!target) {
        return {
          ok: false,
          error: {
            code: 'INVALID_OPERATION',
            message: '找不到要新增變速節點的影片片段。',
            recoverable: true,
          },
        };
      }

      const baseCurve = target.speedCurve ?? createFlatSpeedCurve(target.speed, true);
      const insertRes = insertSpeedCurvePoint(baseCurve.points, options);
      if (!insertRes.ok) return insertRes;

      const nextCurve = {
        enabled: true,
        presetId: 'custom' as const,
        points: insertRes.value.points,
      };
      const nextClips = recalculateClipOffsets(
        prev.payload.clips.map((c) =>
          c.id === clipId ? { ...c, speedCurve: nextCurve } : c,
        ),
      );
      const check = validateTimelineDuration(nextClips);
      if (!check.ok) return check;

      commitPayload({ ...prev.payload, clips: nextClips }, { recordHistory: true });
      return { ok: true, value: insertRes.value.addedPoint };
    },

    updateClipSpeedCurvePoint: (clipId, pointId, patch, recordHistory = true) => {
      const prev = get();
      const target = prev.payload.clips.find((c) => c.id === clipId);
      if (!target) {
        return {
          ok: false,
          error: {
            code: 'INVALID_OPERATION',
            message: '找不到要調整曲線節點的影片片段。',
            recoverable: true,
          },
        };
      }

      const baseCurve = target.speedCurve ?? createFlatSpeedCurve(target.speed, true);
      const updateRes = updateSpeedCurvePoint(baseCurve.points, pointId, patch);
      if (!updateRes.ok) return updateRes;

      const nextCurve = {
        enabled: true,
        presetId: 'custom' as const,
        points: updateRes.value,
      };
      const nextClips = recalculateClipOffsets(
        prev.payload.clips.map((c) =>
          c.id === clipId ? { ...c, speedCurve: nextCurve } : c,
        ),
      );
      const check = validateTimelineDuration(nextClips);
      if (!check.ok) return check;

      commitPayload({ ...prev.payload, clips: nextClips }, { recordHistory });
      return { ok: true, value: undefined };
    },

    removeClipSpeedCurvePoint: (clipId, pointId) => {
      const prev = get();
      const target = prev.payload.clips.find((c) => c.id === clipId);
      if (!target || !target.speedCurve) {
        return {
          ok: false,
          error: {
            code: 'INVALID_OPERATION',
            message: '找不到要刪除的曲線節點。',
            recoverable: true,
          },
        };
      }

      const removeRes = removeSpeedCurvePoint(target.speedCurve.points, pointId);
      if (!removeRes.ok) return removeRes;

      const nextCurve = {
        enabled: true,
        presetId: 'custom' as const,
        points: removeRes.value,
      };
      const nextClips = recalculateClipOffsets(
        prev.payload.clips.map((c) =>
          c.id === clipId ? { ...c, speedCurve: nextCurve } : c,
        ),
      );
      const check = validateTimelineDuration(nextClips);
      if (!check.ok) return check;

      commitPayload({ ...prev.payload, clips: nextClips }, { recordHistory: true });
      return { ok: true, value: undefined };
    },

    resetClipSpeedCurve: (clipId) => {
      const prev = get();
      const target = prev.payload.clips.find((c) => c.id === clipId);
      if (!target) {
        return {
          ok: false,
          error: {
            code: 'INVALID_OPERATION',
            message: '找不到要重設曲線的影片片段。',
            recoverable: true,
          },
        };
      }

      const nextCurve = createFlatSpeedCurve(1, true);
      const nextClips = recalculateClipOffsets(
        prev.payload.clips.map((c) =>
          c.id === clipId ? { ...c, speedCurve: nextCurve } : c,
        ),
      );
      const check = validateTimelineDuration(nextClips);
      if (!check.ok) return check;

      commitPayload({ ...prev.payload, clips: nextClips }, { recordHistory: true });
      return { ok: true, value: undefined };
    },

    setClipAudio: (clipId, patch) => {
      const prev = get();
      const nextClips = prev.payload.clips.map((c) =>
        c.id === clipId
          ? {
              ...c,
              volume: patch.volume !== undefined ? clampVolume(patch.volume) : c.volume,
              muted: patch.muted !== undefined ? patch.muted : c.muted,
              fadeInMs: patch.fadeInMs !== undefined ? clampFadeMs(patch.fadeInMs) : c.fadeInMs,
              fadeOutMs: patch.fadeOutMs !== undefined ? clampFadeMs(patch.fadeOutMs) : c.fadeOutMs,
            }
          : c,
      );
      commitPayload({ ...prev.payload, clips: nextClips }, { recordHistory: true });
    },

    setClipTransform: (clipId, patch, recordHistory = true) => {
      const prev = get();
      const nextClips = prev.payload.clips.map((c) => {
        if (c.id !== clipId) return c;
        const merged = sanitizeClipTransform({
          ...(c.transform ?? DEFAULT_CLIP_TRANSFORM),
          ...patch,
        });
        return { ...c, transform: merged };
      });
      commitPayload({ ...prev.payload, clips: nextClips }, { recordHistory });
    },

    resetClipTransform: (clipId) => {
      const prev = get();
      const nextClips = prev.payload.clips.map((c) =>
        c.id === clipId ? { ...c, transform: { ...DEFAULT_CLIP_TRANSFORM } } : c,
      );
      commitPayload({ ...prev.payload, clips: nextClips }, { recordHistory: true });
    },

    setClipTransition: (clipId, transition) => {
      const prev = get();
      const sanitized: TransitionSpec | undefined =
        !transition || transition.type === 'none'
          ? undefined
          : {
              type: transition.type,
              durationMs: Math.max(
                MIN_TRANSITION_DURATION_MS,
                Math.min(MAX_TRANSITION_DURATION_MS, Math.round(transition.durationMs)),
              ),
            };
      const nextClips = prev.payload.clips.map((c) =>
        c.id === clipId ? { ...c, transitionOut: sanitized } : c,
      );
      commitPayload({ ...prev.payload, clips: nextClips }, { recordHistory: true });
    },

    applyTransitionToAllClips: (transition) => {
      const prev = get();
      if (prev.payload.clips.length < 2) return;
      const sanitized: TransitionSpec | undefined =
        !transition || transition.type === 'none'
          ? undefined
          : {
              type: transition.type,
              durationMs: Math.max(
                MIN_TRANSITION_DURATION_MS,
                Math.min(MAX_TRANSITION_DURATION_MS, Math.round(transition.durationMs)),
              ),
            };
      const lastIdx = prev.payload.clips.length - 1;
      const nextClips = prev.payload.clips.map((c, idx) =>
        idx < lastIdx ? { ...c, transitionOut: sanitized ? { ...sanitized } : undefined } : c,
      );
      commitPayload({ ...prev.payload, clips: nextClips }, { recordHistory: true });
    },

    addAudioClip: (clip) => {
      const prev = get();
      const sanitized: AudioTrackClip = {
        ...clip,
        trimStartMs: Math.max(0, Math.round(clip.trimStartMs)),
        trimEndMs: Math.max(0, Math.round(clip.trimEndMs)),
        timelineStartMs: Math.max(0, Math.round(clip.timelineStartMs)),
        volume: clampVolume(clip.volume),
      };
      commitPayload(
        {
          ...prev.payload,
          audioClips: [...prev.payload.audioClips, sanitized],
        },
        {
          recordHistory: true,
          nextSelected: { kind: 'audio', id: sanitized.id },
        },
      );
    },

    updateAudioClip: (clipId, patch, recordHistory = true) => {
      const prev = get();
      const nextAudio = prev.payload.audioClips.map((a) => {
        if (a.id !== clipId) return a;
        const merged = { ...a, ...patch };
        return {
          ...merged,
          trimStartMs: Math.max(0, Math.round(merged.trimStartMs)),
          trimEndMs: Math.min(
            merged.sourceDurationMs,
            Math.max(Math.round(merged.trimStartMs) + 200, Math.round(merged.trimEndMs)),
          ),
          timelineStartMs: Math.max(0, Math.round(merged.timelineStartMs)),
          volume: clampVolume(merged.volume),
          fadeInMs: merged.fadeInMs !== undefined ? clampFadeMs(merged.fadeInMs) : undefined,
          fadeOutMs: merged.fadeOutMs !== undefined ? clampFadeMs(merged.fadeOutMs) : undefined,
        };
      });
      commitPayload({ ...prev.payload, audioClips: nextAudio }, { recordHistory });
    },

    duplicateAudioClip: (clipId) => {
      const prev = get();
      const target = prev.payload.audioClips.find((a) => a.id === clipId);
      if (!target) return;
      const dur = Math.max(200, target.trimEndMs - target.trimStartMs);
      const copyId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `bgm_${crypto.randomUUID()}`
          : `bgm_${Date.now().toString(36)}`;
      const copy: AudioTrackClip = {
        ...target,
        id: copyId,
        timelineStartMs: target.timelineStartMs + dur,
      };
      commitPayload(
        { ...prev.payload, audioClips: [...prev.payload.audioClips, copy] },
        { recordHistory: true, nextSelected: { kind: 'audio', id: copyId } },
      );
    },

    removeAudioClip: (clipId) => {
      const prev = get();
      const nextAudio = prev.payload.audioClips.filter((a) => a.id !== clipId);
      const selectedWasRemoved =
        prev.selectedItem?.kind === 'audio' && prev.selectedItem.id === clipId;
      commitPayload(
        { ...prev.payload, audioClips: nextAudio },
        {
          recordHistory: true,
          nextSelected: selectedWasRemoved ? null : prev.selectedItem,
        },
      );
    },

    addOverlay: (overlay) => {
      const prev = get();
      const maxDur = Math.max(prev.totalDurationMs, MIN_OVERLAY_DURATION_MS);
      const clampedRange = clampOverlayRange(overlay.startMs, overlay.endMs, maxDur);
      const sanitized: TimelineOverlayItem = {
        ...overlay,
        startMs: clampedRange.startMs,
        endMs: clampedRange.endMs,
        x: Math.max(0.05, Math.min(0.95, overlay.x)),
        y: Math.max(0.05, Math.min(0.95, overlay.y)),
        scale: Math.max(0.1, Math.min(5.0, overlay.scale)),
        opacity: Math.max(0, Math.min(1, overlay.opacity)),
      };
      commitPayload(
        {
          ...prev.payload,
          overlays: [...prev.payload.overlays, sanitized],
        },
        {
          recordHistory: true,
          nextSelected: { kind: 'overlay', id: sanitized.id },
        },
      );
    },

    updateOverlay: (overlayId, patch, recordHistory = true) => {
      const prev = get();
      const maxDur = Math.max(prev.totalDurationMs, MIN_OVERLAY_DURATION_MS);
      const nextOverlays = prev.payload.overlays.map((o) => {
        if (o.id !== overlayId) return o;
        const merged: TimelineOverlayItem = { ...o, ...patch };
        const clamped = clampOverlayRange(merged.startMs, merged.endMs, maxDur);
        return {
          ...merged,
          startMs: clamped.startMs,
          endMs: clamped.endMs,
          x: Math.max(0.02, Math.min(0.98, merged.x)),
          y: Math.max(0.02, Math.min(0.98, merged.y)),
          scale: Math.max(0.1, Math.min(5.0, merged.scale)),
          opacity: Math.max(0, Math.min(1, merged.opacity)),
        };
      });
      commitPayload({ ...prev.payload, overlays: nextOverlays }, { recordHistory });
    },

    duplicateOverlay: (overlayId) => {
      const prev = get();
      const target = prev.payload.overlays.find((o) => o.id === overlayId);
      if (!target) return;
      const maxDur = Math.max(prev.totalDurationMs, MIN_OVERLAY_DURATION_MS);
      const span = Math.max(MIN_OVERLAY_DURATION_MS, target.endMs - target.startMs);
      const startCandidate = Math.min(target.endMs, Math.max(0, maxDur - span));
      const clamped = clampOverlayRange(startCandidate, startCandidate + span, maxDur);
      const copyId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `${target.kind === 'text' ? 'txt' : 'stk'}_${crypto.randomUUID()}`
          : `${target.kind}_${Date.now().toString(36)}`;
      const copy: TimelineOverlayItem = {
        ...target,
        id: copyId,
        startMs: clamped.startMs,
        endMs: clamped.endMs,
        x: Math.min(0.92, target.x + 0.04),
        y: Math.min(0.92, target.y + 0.04),
        payload: { ...target.payload },
      };
      commitPayload(
        { ...prev.payload, overlays: [...prev.payload.overlays, copy] },
        { recordHistory: true, nextSelected: { kind: 'overlay', id: copyId } },
      );
    },

    removeOverlay: (overlayId) => {
      const prev = get();
      const nextOverlays = prev.payload.overlays.filter((o) => o.id !== overlayId);
      const selectedWasRemoved =
        prev.selectedItem?.kind === 'overlay' && prev.selectedItem.id === overlayId;
      commitPayload(
        { ...prev.payload, overlays: nextOverlays },
        {
          recordHistory: true,
          nextSelected: selectedWasRemoved ? null : prev.selectedItem,
        },
      );
    },

    // --- PiP Overlays (重疊) ---
    addPipClip: (clip) => {
      const prev = get();
      const maxDur = Math.max(prev.totalDurationMs, MIN_OVERLAY_DURATION_MS, clip.endMs);
      const clampedRange = clampOverlayRange(clip.startMs, clip.endMs, maxDur);
      const sanitized: PipOverlayClip = {
        ...clip,
        startMs: clampedRange.startMs,
        endMs: clampedRange.endMs,
        trimStartMs: Math.max(0, Math.round(clip.trimStartMs)),
        x: Math.max(0.05, Math.min(0.95, clip.x)),
        y: Math.max(0.05, Math.min(0.95, clip.y)),
        scale: Math.max(0.1, Math.min(2.5, clip.scale)),
        opacity: Math.max(0, Math.min(1, clip.opacity)),
        volume: clampVolume(clip.volume),
      };
      commitPayload(
        {
          ...prev.payload,
          pipTracks: [...prev.payload.pipTracks, sanitized],
        },
        {
          recordHistory: true,
          nextSelected: { kind: 'pip', id: sanitized.id },
        },
      );
    },

    updatePipClip: (pipId, patch, recordHistory = true) => {
      const prev = get();
      const maxDur = Math.max(prev.totalDurationMs, MIN_OVERLAY_DURATION_MS);
      const nextPips = prev.payload.pipTracks.map((p) => {
        if (p.id !== pipId) return p;
        const merged: PipOverlayClip = { ...p, ...patch };
        const clamped = clampOverlayRange(merged.startMs, merged.endMs, Math.max(maxDur, merged.endMs));
        return {
          ...merged,
          startMs: clamped.startMs,
          endMs: clamped.endMs,
          trimStartMs: Math.max(0, Math.round(merged.trimStartMs)),
          x: Math.max(0.02, Math.min(0.98, merged.x)),
          y: Math.max(0.02, Math.min(0.98, merged.y)),
          scale: Math.max(0.1, Math.min(2.5, merged.scale)),
          opacity: Math.max(0, Math.min(1, merged.opacity)),
          volume: clampVolume(merged.volume),
        };
      });
      commitPayload({ ...prev.payload, pipTracks: nextPips }, { recordHistory });
    },

    duplicatePipClip: (pipId) => {
      const prev = get();
      const target = prev.payload.pipTracks.find((p) => p.id === pipId);
      if (!target) return;
      const maxDur = Math.max(prev.totalDurationMs, MIN_OVERLAY_DURATION_MS, target.endMs);
      const span = Math.max(MIN_OVERLAY_DURATION_MS, target.endMs - target.startMs);
      const startCandidate = Math.min(target.endMs, Math.max(0, maxDur - span));
      const clamped = clampOverlayRange(startCandidate, startCandidate + span, maxDur);
      const copyId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `pip_${crypto.randomUUID()}`
          : `pip_${Date.now().toString(36)}`;
      const copy: PipOverlayClip = {
        ...target,
        id: copyId,
        startMs: clamped.startMs,
        endMs: clamped.endMs,
        x: Math.min(0.9, target.x + 0.05),
        y: Math.min(0.9, target.y + 0.05),
      };
      commitPayload(
        { ...prev.payload, pipTracks: [...prev.payload.pipTracks, copy] },
        { recordHistory: true, nextSelected: { kind: 'pip', id: copyId } },
      );
    },

    removePipClip: (pipId) => {
      const prev = get();
      const nextPips = prev.payload.pipTracks.filter((p) => p.id !== pipId);
      const selectedWasRemoved =
        prev.selectedItem?.kind === 'pip' && prev.selectedItem.id === pipId;
      commitPayload(
        { ...prev.payload, pipTracks: nextPips },
        {
          recordHistory: true,
          nextSelected: selectedWasRemoved ? null : prev.selectedItem,
        },
      );
    },

    // --- Visual Effects (特效) ---
    addEffectClip: (effect) => {
      const prev = get();
      const maxDur = Math.max(prev.totalDurationMs, MIN_OVERLAY_DURATION_MS, effect.endMs);
      const clamped = clampOverlayRange(effect.startMs, effect.endMs, maxDur);
      const sanitized: VideoEffectClip = {
        ...effect,
        startMs: clamped.startMs,
        endMs: clamped.endMs,
        intensity: Math.max(0, Math.min(100, Math.round(effect.intensity))),
        speed: Math.max(0.25, Math.min(3, Number.isFinite(effect.speed) ? effect.speed : 1)),
      };
      commitPayload(
        {
          ...prev.payload,
          effects: [...prev.payload.effects, sanitized],
        },
        {
          recordHistory: true,
          nextSelected: { kind: 'effect', id: sanitized.id },
        },
      );
    },

    updateEffectClip: (effectId, patch, recordHistory = true) => {
      const prev = get();
      const maxDur = Math.max(prev.totalDurationMs, MIN_OVERLAY_DURATION_MS);
      const nextEffects = prev.payload.effects.map((fx) => {
        if (fx.id !== effectId) return fx;
        const merged: VideoEffectClip = { ...fx, ...patch };
        const clamped = clampOverlayRange(merged.startMs, merged.endMs, Math.max(maxDur, merged.endMs));
        return {
          ...merged,
          startMs: clamped.startMs,
          endMs: clamped.endMs,
          intensity: Math.max(0, Math.min(100, Math.round(merged.intensity))),
          speed: Math.max(0.25, Math.min(3, Number.isFinite(merged.speed) ? merged.speed : 1)),
        };
      });
      commitPayload({ ...prev.payload, effects: nextEffects }, { recordHistory });
    },

    duplicateEffectClip: (effectId) => {
      const prev = get();
      const target = prev.payload.effects.find((fx) => fx.id === effectId);
      if (!target) return;
      const maxDur = Math.max(prev.totalDurationMs, MIN_OVERLAY_DURATION_MS, target.endMs);
      const span = Math.max(MIN_OVERLAY_DURATION_MS, target.endMs - target.startMs);
      const startCandidate = Math.min(target.endMs, Math.max(0, maxDur - span));
      const clamped = clampOverlayRange(startCandidate, startCandidate + span, maxDur);
      const copyId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `fx_${crypto.randomUUID()}`
          : `fx_${Date.now().toString(36)}`;
      const copy: VideoEffectClip = {
        ...target,
        id: copyId,
        startMs: clamped.startMs,
        endMs: clamped.endMs,
      };
      commitPayload(
        { ...prev.payload, effects: [...prev.payload.effects, copy] },
        { recordHistory: true, nextSelected: { kind: 'effect', id: copyId } },
      );
    },

    removeEffectClip: (effectId) => {
      const prev = get();
      const nextEffects = prev.payload.effects.filter((fx) => fx.id !== effectId);
      const selectedWasRemoved =
        prev.selectedItem?.kind === 'effect' && prev.selectedItem.id === effectId;
      commitPayload(
        { ...prev.payload, effects: nextEffects },
        {
          recordHistory: true,
          nextSelected: selectedWasRemoved ? null : prev.selectedItem,
        },
      );
    },

    // --- Subtitles (字幕) ---
    addSubtitleCue: (cue) => {
      const prev = get();
      const maxDur = Math.max(prev.totalDurationMs, MIN_OVERLAY_DURATION_MS, cue.endMs);
      const clamped = clampOverlayRange(cue.startMs, cue.endMs, maxDur);
      const sanitized: SubtitleCue = {
        ...cue,
        startMs: clamped.startMs,
        endMs: clamped.endMs,
      };
      const nextSubs = [...prev.payload.subtitles, sanitized].sort(
        (a, b) => a.startMs - b.startMs,
      );
      commitPayload(
        { ...prev.payload, subtitles: nextSubs },
        {
          recordHistory: true,
          nextSelected: { kind: 'subtitle', id: sanitized.id },
        },
      );
    },

    updateSubtitleCue: (cueId, patch, recordHistory = true) => {
      const prev = get();
      const maxDur = Math.max(prev.totalDurationMs, MIN_OVERLAY_DURATION_MS);
      const nextSubs = prev.payload.subtitles
        .map((s) => {
          if (s.id !== cueId) return s;
          const merged: SubtitleCue = { ...s, ...patch };
          const clamped = clampOverlayRange(
            merged.startMs,
            merged.endMs,
            Math.max(maxDur, merged.endMs),
          );
          return {
            ...merged,
            startMs: clamped.startMs,
            endMs: clamped.endMs,
          };
        })
        .sort((a, b) => a.startMs - b.startMs);
      commitPayload({ ...prev.payload, subtitles: nextSubs }, { recordHistory });
    },

    removeSubtitleCue: (cueId) => {
      const prev = get();
      const nextSubs = prev.payload.subtitles.filter((s) => s.id !== cueId);
      const selectedWasRemoved =
        prev.selectedItem?.kind === 'subtitle' && prev.selectedItem.id === cueId;
      commitPayload(
        { ...prev.payload, subtitles: nextSubs },
        {
          recordHistory: true,
          nextSelected: selectedWasRemoved ? null : prev.selectedItem,
        },
      );
    },

    importSubtitleCues: (cues, mode = 'replace') => {
      const prev = get();
      if (cues.length === 0) return;
      const base = mode === 'append' ? prev.payload.subtitles : [];
      const merged = [...base, ...cues].sort((a, b) => a.startMs - b.startMs);
      commitPayload(
        { ...prev.payload, subtitles: merged },
        {
          recordHistory: true,
          nextSelected: merged[0] ? { kind: 'subtitle', id: merged[0].id } : null,
        },
      );
    },

    clearSubtitles: () => {
      const prev = get();
      if (prev.payload.subtitles.length === 0) return;
      const selectedWasSub = prev.selectedItem?.kind === 'subtitle';
      commitPayload(
        { ...prev.payload, subtitles: [] },
        {
          recordHistory: true,
          nextSelected: selectedWasSub ? null : prev.selectedItem,
        },
      );
    },

    setSubtitleStyle: (patch, recordHistory = true) => {
      const prev = get();
      const nextStyle = sanitizeSubtitleStyle({
        ...prev.payload.subtitleStyle,
        ...patch,
      });
      commitPayload({ ...prev.payload, subtitleStyle: nextStyle }, { recordHistory });
    },

    addMarker: (timeMs, label) => {
      const prev = get();
      const existing = prev.payload.markers ?? [];
      const clampedMs = Math.max(0, Math.min(Math.max(prev.totalDurationMs, 0), Math.round(timeMs)));
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `mk_${crypto.randomUUID()}`
          : `mk_${Date.now().toString(36)}_${existing.length + 1}`;
      const marker: TimelineMarker = {
        id,
        timeMs: clampedMs,
        label: (label?.trim() || `標記 ${existing.length + 1}`).slice(0, 32),
      };
      const nextMarkers = [...existing, marker].sort((a, b) => a.timeMs - b.timeMs);
      commitPayload({ ...prev.payload, markers: nextMarkers }, { recordHistory: true });
      return marker;
    },

    updateMarker: (markerId, patch) => {
      const prev = get();
      const existing = prev.payload.markers ?? [];
      const nextMarkers = existing
        .map((m) =>
          m.id === markerId
            ? {
                ...m,
                timeMs:
                  patch.timeMs !== undefined
                    ? Math.max(0, Math.min(Math.max(prev.totalDurationMs, 0), Math.round(patch.timeMs)))
                    : m.timeMs,
                label: patch.label !== undefined ? patch.label.slice(0, 32) : m.label,
              }
            : m,
        )
        .sort((a, b) => a.timeMs - b.timeMs);
      commitPayload({ ...prev.payload, markers: nextMarkers }, { recordHistory: true });
    },

    removeMarker: (markerId) => {
      const prev = get();
      const existing = prev.payload.markers ?? [];
      const nextMarkers = existing.filter((m) => m.id !== markerId);
      if (nextMarkers.length === existing.length) return;
      commitPayload({ ...prev.payload, markers: nextMarkers }, { recordHistory: true });
    },

    setAdjustments: (params, recordHistory = true) => {
      const prev = get();
      commitPayload(
        {
          ...prev.payload,
          adjustments: { ...params },
        },
        { recordHistory },
      );
    },

    resetAdjustments: () => {
      const prev = get();
      commitPayload(
        {
          ...prev.payload,
          adjustments: { ...DEFAULT_ADJUSTMENT_PARAMS },
        },
        { recordHistory: true },
      );
    },

    setStyleFilter: (filterId, intensity) => {
      const prev = get();
      const nextId = filterId === 'original' ? null : filterId;
      const nextIntensity =
        intensity !== undefined
          ? Math.max(0, Math.min(100, Math.round(intensity)))
          : prev.payload.styleFilterIntensity;
      commitPayload(
        {
          ...prev.payload,
          styleFilterId: nextId,
          styleFilterIntensity: nextIntensity,
        },
        { recordHistory: true },
      );
    },

    setAspectRatio: (ratio) => {
      const prev = get();
      if (prev.payload.aspectRatio === ratio) return;
      commitPayload(
        {
          ...prev.payload,
          aspectRatio: ratio,
        },
        { recordHistory: true },
      );
    },

    setWatermarkEnabled: (enabled) => {
      const prev = get();
      if (prev.payload.watermarkEnabled === enabled) return;
      commitPayload(
        {
          ...prev.payload,
          watermarkEnabled: enabled,
        },
        { recordHistory: false },
      );
    },

    undo: () => {
      const prev = get();
      if (prev.undoStack.length === 0) return false;
      const previousPayload = prev.undoStack[prev.undoStack.length - 1];
      const nextUndo = prev.undoStack.slice(0, -1);
      const nextRedo = [...prev.redoStack, clonePayload(prev.payload)].slice(-MAX_VIDEO_UNDO_STEPS);
      const recalculated = recalculateClipOffsets(previousPayload.clips);
      const totalDurationMs = computeTotalDurationMs(recalculated);

      set({
        payload: { ...previousPayload, clips: recalculated },
        totalDurationMs,
        currentTimeMs: Math.min(prev.currentTimeMs, totalDurationMs),
        isPlaying: totalDurationMs === 0 ? false : prev.isPlaying,
        undoStack: nextUndo,
        redoStack: nextRedo,
      });
      scheduleAutoSave();
      return true;
    },

    redo: () => {
      const prev = get();
      if (prev.redoStack.length === 0) return false;
      const nextPayload = prev.redoStack[prev.redoStack.length - 1];
      const nextRedo = prev.redoStack.slice(0, -1);
      const nextUndo = [...prev.undoStack, clonePayload(prev.payload)].slice(-MAX_VIDEO_UNDO_STEPS);
      const recalculated = recalculateClipOffsets(nextPayload.clips);
      const totalDurationMs = computeTotalDurationMs(recalculated);

      set({
        payload: { ...nextPayload, clips: recalculated },
        totalDurationMs,
        currentTimeMs: Math.min(prev.currentTimeMs, totalDurationMs),
        isPlaying: totalDurationMs === 0 ? false : prev.isPlaying,
        undoStack: nextUndo,
        redoStack: nextRedo,
      });
      scheduleAutoSave();
      return true;
    },

    flushAutoSave: async (overrideThumbnail) => {
      cancelPendingVideoAutoSave();
      const state = get();
      if (!state.projectId) return;
      // Avoid creating empty zombie project cards when nothing was added yet
      if (
        state.payload.clips.length === 0 &&
        state.payload.audioClips.length === 0 &&
        state.payload.overlays.length === 0 &&
        state.payload.pipTracks.length === 0 &&
        state.payload.effects.length === 0 &&
        state.payload.subtitles.length === 0
      ) {
        set({ autoSaveStatus: 'idle' });
        return;
      }

      set({ autoSaveStatus: 'saving' });
      try {
        const thumb =
          overrideThumbnail !== undefined
            ? overrideThumbnail
            : (state.thumbnailDataUrl ?? state.payload.clips[0]?.thumbnails[0] ?? null);

        const record: StudioProjectRecord = {
          id: state.projectId,
          kind: 'video',
          title: state.title.trim() || '未命名影片',
          thumbnailDataUrl: thumb,
          durationMs: state.totalDurationMs,
          aspectRatio: state.payload.aspectRatio,
          createdAt: state.createdAt,
          updatedAt: Date.now(),
          schemaVersion: 1,
          payload: clonePayload(state.payload),
        };
        await activeRepo.upsert(record);
        set({
          thumbnailDataUrl: thumb,
          autoSaveStatus: 'saved',
        });
      } catch {
        set({ autoSaveStatus: 'error' });
      }
    },

    setExportRunning: (backend) =>
      set({
        exportState: {
          status: 'running',
          progress: 0,
          stage: 'audio',
          backend,
          error: null,
          result: null,
        },
      }),

    setExportProgress: (progress, stage, backend) =>
      set((state) => ({
        exportState: {
          ...state.exportState,
          status: 'running',
          progress: Math.max(0, Math.min(100, Math.round(progress))),
          stage,
          backend: backend ?? state.exportState.backend,
        },
      })),

    setExportDone: (result) =>
      set({
        exportState: {
          status: 'done',
          progress: 100,
          stage: 'muxing',
          backend: result.backendUsed,
          error: null,
          result,
        },
      }),

    setExportError: (error) =>
      set((state) => ({
        exportState: {
          ...state.exportState,
          status: 'error',
          error,
        },
      })),

    setExportCancelled: () =>
      set((state) => ({
        exportState: {
          ...state.exportState,
          status: 'cancelled',
          error: null,
        },
      })),

    resetExportState: () => set({ exportState: createInitialExportState() }),

    showToast: (message, tone = 'neutral') => {
      toastSeq += 1;
      set({ toast: { id: toastSeq, message, tone } });
    },

    clearToast: () => set({ toast: null }),
  };
});
