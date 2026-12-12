import { create } from 'zustand';
import { DEFAULT_ADJUSTMENT_PARAMS, sanitizeAdjustmentParams, type AdjustmentParams } from '../../adjustment';
import { projectRepository, type ProjectRepository } from '../../hub/storage/projectRepository';
import type { AutoSaveStatus, StudioProjectRecord } from '../../hub/types/project.types';
import {
  createEmptyVideoProjectPayload,
  MAX_VIDEO_UNDO_STEPS,
  MIN_OVERLAY_DURATION_MS,
} from '../constants/videoConfig';
import {
  clampOverlayRange,
  clampSpeed,
  clampVolume,
  computeTotalDurationMs,
  recalculateClipOffsets,
  reorderClips,
  splitClipAtTime,
  trimClip,
  validateTimelineDuration,
} from '../engine/timelineMath';
import type {
  AspectRatioId,
  AudioTrackClip,
  ExportBackend,
  ExportStage,
  Result,
  SelectedTimelineItem,
  TimelineOverlayItem,
  VideoClip,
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
  setTimelineZoomPxPerSec: (pxPerSec: number) => void;
  setSelectedItem: (item: SelectedTimelineItem | null) => void;
  setMissingAssetIds: (ids: string[]) => void;

  // Timeline structural & attribute actions (recorded in Undo/Redo)
  addVideoClip: (clip: Omit<VideoClip, 'timelineStartMs'>) => Result<VideoClip, VideoError>;
  removeClip: (clipId: string) => void;
  splitSelectedClip: (playheadMs?: number) => Result<void, VideoError>;
  trimClipAction: (
    clipId: string,
    nextTrimStartMs: number,
    nextTrimEndMs: number,
    recordHistory?: boolean,
  ) => Result<void, VideoError>;
  reorderClipsAction: (fromIndex: number, toIndex: number) => void;
  setClipSpeed: (clipId: string, speed: number) => Result<void, VideoError>;
  setClipAudio: (clipId: string, patch: { volume?: number; muted?: boolean }) => void;

  addAudioClip: (clip: AudioTrackClip) => void;
  updateAudioClip: (clipId: string, patch: Partial<AudioTrackClip>) => void;
  removeAudioClip: (clipId: string) => void;

  addOverlay: (overlay: TimelineOverlayItem) => void;
  updateOverlay: (
    overlayId: string,
    patch: Partial<TimelineOverlayItem>,
    recordHistory?: boolean,
  ) => void;
  removeOverlay: (overlayId: string) => void;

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
  const pipTracks = Array.isArray(obj.pipTracks) ? obj.pipTracks : [];
  const adjustments = obj.adjustments
    ? sanitizeAdjustmentParams(obj.adjustments as unknown as Record<string, unknown>)
    : { ...DEFAULT_ADJUSTMENT_PARAMS };

  return {
    aspectRatio,
    clips,
    audioClips,
    overlays,
    pipTracks,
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
    timelineZoomPxPerSec: 64,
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
        timelineZoomPxPerSec: 64,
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

    setTimelineZoomPxPerSec: (pxPerSec) => {
      set({ timelineZoomPxPerSec: Math.max(20, Math.min(200, Math.round(pxPerSec))) });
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
        prev.payload.clips.map((c) => (c.id === clipId ? { ...c, speed: clamped } : c)),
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
            }
          : c,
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

    updateAudioClip: (clipId, patch) => {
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
        };
      });
      commitPayload({ ...prev.payload, audioClips: nextAudio }, { recordHistory: true });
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
        state.payload.overlays.length === 0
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
