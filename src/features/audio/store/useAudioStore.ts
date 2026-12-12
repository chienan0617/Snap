import { create } from 'zustand';
import {
  createDefaultAudioTrack,
  createDefaultEq,
  createEmptyAudioProjectPayload,
  DEFAULT_ZOOM_PX_PER_SEC,
  MAX_AUDIO_DURATION_MS,
  MAX_AUDIO_TRACKS,
  MAX_AUDIO_UNDO_STEPS,
  MAX_ZOOM_PX_PER_SEC,
  MIN_ZOOM_PX_PER_SEC,
  MOBILE_WARN_CACHE_BYTES,
  MOBILE_WARN_DURATION_MS,
} from '../constants/audioConfig';
import {
  clampAudioPan,
  clampAudioSpeed,
  clampAudioVolume,
  clampClipFades,
  clampEqDb,
  clampMasterVolume,
  computeAudioProjectDurationMs,
  findNearestAvailableStartMs,
  getAudioClipDurationMs,
  moveAudioClip,
  splitAudioClipAtTime,
  trimAudioClip,
  validateAudioProjectLimits,
  type TrimAudioClipOptions,
} from '../engine/audioTimelineMath';
import type {
  AudioClip,
  AudioError,
  AudioExportResult,
  AudioExportStage,
  AudioExportUiState,
  AudioProjectPayload,
  AudioTrack,
  Result,
  ThreeBandEq,
} from '../types/audio.types';

export type AudioAutoSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface AudioToastNotice {
  id: number;
  message: string;
  tone: 'neutral' | 'success' | 'error';
}

export interface AudioProjectSnapshotForSave {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  durationMs: number;
  trackCount: number;
  thumbnailDataUrl: string | null;
  payload: AudioProjectPayload;
}

export interface AudioPersistenceAdapter {
  save(snapshot: AudioProjectSnapshotForSave): Promise<void>;
}

export interface AudioStoreState {
  projectId: string;
  title: string;
  createdAt: number;
  thumbnailDataUrl: string | null;
  payload: AudioProjectPayload;
  currentTimeMs: number;
  totalDurationMs: number;
  isPlaying: boolean;
  zoomPxPerSec: number;
  selectedTrackId: string | null;
  selectedClipId: string | null;
  isMobileViewport: boolean;
  estimatedCacheBytes: number;
  mobilePerfWarningVisible: boolean;
  mobilePerfWarningDismissed: boolean;
  undoStack: AudioProjectPayload[];
  redoStack: AudioProjectPayload[];
  autoSaveStatus: AudioAutoSaveStatus;
  exportState: AudioExportUiState;
  toast: AudioToastNotice | null;
  missingAssetIds: string[];
}

export interface AudioStoreActions {
  initProject: (projectId: string, title?: string) => void;
  loadProject: (record: {
    id: string;
    title: string;
    createdAt: number;
    thumbnailDataUrl: string | null;
    payload: unknown;
  }) => void;
  setTitle: (title: string) => void;
  setThumbnailDataUrl: (dataUrl: string | null) => void;
  setCurrentTimeMs: (timeMs: number) => void;
  setIsPlaying: (playing: boolean) => void;
  setZoomPxPerSec: (pxPerSec: number) => void;
  setSelectedTrackId: (trackId: string | null) => void;
  setSelectedClipId: (clipId: string | null) => void;
  setViewportContext: (isMobile: boolean, estimatedCacheBytes?: number) => void;
  dismissMobilePerfWarning: () => void;
  setMissingAssetIds: (ids: string[]) => void;

  // Track actions
  addTrack: (nameOverride?: string) => Result<AudioTrack, AudioError>;
  removeTrack: (trackId: string) => void;
  renameTrack: (trackId: string, name: string) => void;
  updateTrackMixer: (
    trackId: string,
    patch: { volume?: number; pan?: number; muted?: boolean; solo?: boolean },
    recordHistory?: boolean,
  ) => void;
  toggleTrackMute: (trackId: string) => void;
  toggleTrackSolo: (trackId: string) => void;
  updateTrackEq: (
    trackId: string,
    patch: Partial<ThreeBandEq>,
    recordHistory?: boolean,
  ) => void;
  resetTrackEq: (trackId: string) => void;
  setMasterVolume: (volume: number, recordHistory?: boolean) => void;

  // Clip actions
  addClip: (
    clip: Omit<AudioClip, 'timelineStartMs'> & { timelineStartMs?: number },
  ) => Result<AudioClip, AudioError>;
  removeClip: (clipId: string) => void;
  splitSelectedClip: (playheadMs?: number) => Result<void, AudioError>;
  trimClipAction: (
    clipId: string,
    nextTrimStartMs: number,
    nextTrimEndMs: number,
    options?: TrimAudioClipOptions & { recordHistory?: boolean },
  ) => Result<void, AudioError>;
  moveClipAction: (
    clipId: string,
    targetTrackId: string,
    targetStartMs: number,
    recordHistory?: boolean,
  ) => Result<void, AudioError>;
  setClipSpeed: (clipId: string, speed: number) => Result<void, AudioError>;
  setClipFades: (
    clipId: string,
    patch: { fadeInMs?: number; fadeOutMs?: number },
    recordHistory?: boolean,
  ) => void;
  toggleClipNormalized: (clipId: string) => void;

  // History & persistence
  undo: () => boolean;
  redo: () => boolean;
  flushAutoSave: (overrideThumbnail?: string | null) => Promise<void>;

  // Export UI state
  setExportRunning: () => void;
  setExportProgress: (progress: number, stage: AudioExportStage) => void;
  setExportDone: (result: AudioExportResult) => void;
  setExportError: (error: AudioError) => void;
  setExportCancelled: () => void;
  resetExportState: () => void;

  // Toast feedback
  showToast: (message: string, tone?: 'neutral' | 'success' | 'error') => void;
  clearToast: () => void;
}

export type AudioStore = AudioStoreState & AudioStoreActions;

const AUTO_SAVE_DEBOUNCE_MS = 800;

let persistenceAdapter: AudioPersistenceAdapter | null = null;
let autoSaveEnabled = true;
let autoSaveTimer: ReturnType<typeof setTimeout> | null = null;
let toastSeq = 0;

export function configureAudioStorePersistence(options: {
  adapter?: AudioPersistenceAdapter | null;
  autoSaveEnabled?: boolean;
}): void {
  if (options.adapter !== undefined) persistenceAdapter = options.adapter;
  if (options.autoSaveEnabled !== undefined) autoSaveEnabled = options.autoSaveEnabled;
}

export function cancelPendingAudioAutoSave(): void {
  if (autoSaveTimer !== null) {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
  }
}

function clonePayload(payload: AudioProjectPayload): AudioProjectPayload {
  return structuredClone(payload);
}

function createInitialExportState(): AudioExportUiState {
  return {
    status: 'idle',
    progress: 0,
    stage: 'mixing',
    error: null,
    result: null,
  };
}

function computeShouldWarnMobile(
  isMobile: boolean,
  totalDurationMs: number,
  estimatedCacheBytes: number,
  dismissed: boolean,
): boolean {
  if (!isMobile || dismissed) return false;
  return totalDurationMs > MOBILE_WARN_DURATION_MS || estimatedCacheBytes > MOBILE_WARN_CACHE_BYTES;
}

export function getActiveMediaAssetIds(clips: readonly AudioClip[]): Set<string> {
  const ids = new Set<string>();
  for (const clip of clips) {
    if (clip.mediaAssetId) ids.add(clip.mediaAssetId);
  }
  return ids;
}

function sanitizeLoadedPayload(raw: unknown): AudioProjectPayload {
  const fallback = createEmptyAudioProjectPayload();
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Partial<AudioProjectPayload>;

  const rawTracks = Array.isArray(obj.tracks) ? obj.tracks.slice(0, MAX_AUDIO_TRACKS) : [];
  const tracks: AudioTrack[] =
    rawTracks.length > 0
      ? rawTracks.map((t, idx) => {
          const def = createDefaultAudioTrack(idx);
          const candidate = (t && typeof t === 'object' ? t : {}) as Partial<AudioTrack>;
          const eqRaw =
            candidate.eq && typeof candidate.eq === 'object'
              ? candidate.eq
              : createDefaultEq();
          return {
            id: typeof candidate.id === 'string' && candidate.id.trim() ? candidate.id : def.id,
            name:
              typeof candidate.name === 'string' && candidate.name.trim()
                ? candidate.name.slice(0, 32)
                : def.name,
            colorHex:
              typeof candidate.colorHex === 'string' && candidate.colorHex.trim()
                ? candidate.colorHex
                : def.colorHex,
            volume: clampAudioVolume(candidate.volume ?? 1.0),
            pan: clampAudioPan(candidate.pan ?? 0),
            muted: Boolean(candidate.muted),
            solo: Boolean(candidate.solo),
            eq: {
              lowDb: clampEqDb(eqRaw.lowDb ?? 0),
              midDb: clampEqDb(eqRaw.midDb ?? 0),
              highDb: clampEqDb(eqRaw.highDb ?? 0),
            },
          };
        })
      : fallback.tracks;

  const validTrackIds = new Set(tracks.map((t) => t.id));
  const rawClips = Array.isArray(obj.clips) ? obj.clips : [];
  const clips: AudioClip[] = [];

  for (const item of rawClips) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Partial<AudioClip>;
    if (typeof c.id !== 'string' || typeof c.mediaAssetId !== 'string') continue;
    const trackId =
      typeof c.trackId === 'string' && validTrackIds.has(c.trackId) ? c.trackId : tracks[0].id;
    const sourceDurationMs =
      typeof c.sourceDurationMs === 'number' && Number.isFinite(c.sourceDurationMs)
        ? Math.max(100, Math.round(c.sourceDurationMs))
        : 1000;
    const trimStartMs = Math.max(0, Math.min(sourceDurationMs - 100, Math.round(c.trimStartMs ?? 0)));
    const trimEndMs = Math.max(
      trimStartMs + 100,
      Math.min(sourceDurationMs, Math.round(c.trimEndMs ?? sourceDurationMs)),
    );
    const speed = clampAudioSpeed(c.speed ?? 1.0);
    const effDur = getAudioClipDurationMs({ trimStartMs, trimEndMs, speed });
    const fades = clampClipFades(c.fadeInMs ?? 0, c.fadeOutMs ?? 0, effDur);
    clips.push({
      id: c.id,
      trackId,
      mediaAssetId: c.mediaAssetId,
      fileName: typeof c.fileName === 'string' && c.fileName.trim() ? c.fileName : '音訊片段',
      sourceDurationMs,
      trimStartMs,
      trimEndMs,
      timelineStartMs: Math.max(0, Math.round(c.timelineStartMs ?? 0)),
      speed,
      fadeInMs: fades.fadeInMs,
      fadeOutMs: fades.fadeOutMs,
      normalized: Boolean(c.normalized),
      peakAmplitude:
        typeof c.peakAmplitude === 'number' && Number.isFinite(c.peakAmplitude)
          ? Math.max(0, Math.min(1, c.peakAmplitude))
          : 0.8,
    });
  }

  return {
    tracks,
    clips,
    masterVolume: clampMasterVolume(obj.masterVolume ?? 1.0),
  };
}

function pushUndoHistory(
  stack: readonly AudioProjectPayload[],
  snapshot: AudioProjectPayload,
): AudioProjectPayload[] {
  const next = [...stack, clonePayload(snapshot)];
  if (next.length > MAX_AUDIO_UNDO_STEPS) {
    return next.slice(next.length - MAX_AUDIO_UNDO_STEPS);
  }
  return next;
}

export const useAudioStore = create<AudioStore>((set, get) => {
  const scheduleAutoSave = () => {
    if (!autoSaveEnabled || !persistenceAdapter) return;
    const st = get();
    if (!st.projectId) return;
    cancelPendingAudioAutoSave();
    set({ autoSaveStatus: 'saving' });
    autoSaveTimer = setTimeout(() => {
      autoSaveTimer = null;
      void get().flushAutoSave();
    }, AUTO_SAVE_DEBOUNCE_MS);
  };

  const commitPayload = (
    nextPayload: AudioProjectPayload,
    options: {
      recordHistory?: boolean;
      nextSelectedTrackId?: string | null;
      nextSelectedClipId?: string | null;
    } = {},
  ) => {
    const prev = get();
    const recordHistory = options.recordHistory ?? true;
    const totalDurationMs = computeAudioProjectDurationMs(nextPayload.clips);
    const nextCurrentTime =
      totalDurationMs === 0 ? 0 : Math.min(prev.currentTimeMs, totalDurationMs);

    const mobilePerfWarningVisible = computeShouldWarnMobile(
      prev.isMobileViewport,
      totalDurationMs,
      prev.estimatedCacheBytes,
      prev.mobilePerfWarningDismissed,
    );

    set({
      payload: nextPayload,
      totalDurationMs,
      currentTimeMs: nextCurrentTime,
      isPlaying: totalDurationMs === 0 ? false : prev.isPlaying,
      selectedTrackId:
        options.nextSelectedTrackId !== undefined
          ? options.nextSelectedTrackId
          : prev.selectedTrackId,
      selectedClipId:
        options.nextSelectedClipId !== undefined ? options.nextSelectedClipId : prev.selectedClipId,
      mobilePerfWarningVisible,
      undoStack: recordHistory ? pushUndoHistory(prev.undoStack, prev.payload) : prev.undoStack,
      redoStack: recordHistory ? [] : prev.redoStack,
    });

    scheduleAutoSave();
  };

  const initialPayload = createEmptyAudioProjectPayload();

  return {
    projectId: '',
    title: '未命名音訊專案',
    createdAt: Date.now(),
    thumbnailDataUrl: null,
    payload: initialPayload,
    currentTimeMs: 0,
    totalDurationMs: 0,
    isPlaying: false,
    zoomPxPerSec: DEFAULT_ZOOM_PX_PER_SEC,
    selectedTrackId: initialPayload.tracks[0]?.id ?? null,
    selectedClipId: null,
    isMobileViewport: false,
    estimatedCacheBytes: 0,
    mobilePerfWarningVisible: false,
    mobilePerfWarningDismissed: false,
    undoStack: [],
    redoStack: [],
    autoSaveStatus: 'idle',
    exportState: createInitialExportState(),
    toast: null,
    missingAssetIds: [],

    initProject: (projectId, title = '未命名音訊專案') => {
      cancelPendingAudioAutoSave();
      const fresh = createEmptyAudioProjectPayload();
      set({
        projectId,
        title,
        createdAt: Date.now(),
        thumbnailDataUrl: null,
        payload: fresh,
        currentTimeMs: 0,
        totalDurationMs: 0,
        isPlaying: false,
        zoomPxPerSec: DEFAULT_ZOOM_PX_PER_SEC,
        selectedTrackId: fresh.tracks[0]?.id ?? null,
        selectedClipId: null,
        estimatedCacheBytes: 0,
        mobilePerfWarningVisible: false,
        mobilePerfWarningDismissed: false,
        undoStack: [],
        redoStack: [],
        autoSaveStatus: 'idle',
        exportState: createInitialExportState(),
        missingAssetIds: [],
      });
    },

    loadProject: (record) => {
      cancelPendingAudioAutoSave();
      const payload = sanitizeLoadedPayload(record.payload);
      const totalDurationMs = computeAudioProjectDurationMs(payload.clips);
      const prev = get();
      const mobilePerfWarningVisible = computeShouldWarnMobile(
        prev.isMobileViewport,
        totalDurationMs,
        prev.estimatedCacheBytes,
        false,
      );
      set({
        projectId: record.id,
        title: record.title.trim() || '未命名音訊專案',
        createdAt: record.createdAt,
        thumbnailDataUrl: record.thumbnailDataUrl,
        payload,
        currentTimeMs: 0,
        totalDurationMs,
        isPlaying: false,
        selectedTrackId: payload.tracks[0]?.id ?? null,
        selectedClipId: payload.clips[0]?.id ?? null,
        mobilePerfWarningVisible,
        mobilePerfWarningDismissed: false,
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
      const total = Math.max(get().totalDurationMs, 0);
      const maxTime = Math.min(MAX_AUDIO_DURATION_MS, Math.max(total, 0));
      const clamped = Math.max(0, Math.min(maxTime, Math.round(timeMs)));
      set({ currentTimeMs: clamped });
    },

    setIsPlaying: (playing) => {
      if (playing && get().totalDurationMs <= 0) {
        set({ isPlaying: false });
        return;
      }
      set({ isPlaying: playing });
    },

    setZoomPxPerSec: (pxPerSec) => {
      const clamped = Math.max(MIN_ZOOM_PX_PER_SEC, Math.min(MAX_ZOOM_PX_PER_SEC, Math.round(pxPerSec)));
      set({ zoomPxPerSec: clamped });
    },

    setSelectedTrackId: (trackId) => set({ selectedTrackId: trackId }),

    setSelectedClipId: (clipId) => {
      if (!clipId) {
        set({ selectedClipId: null });
        return;
      }
      const clip = get().payload.clips.find((c) => c.id === clipId);
      set({
        selectedClipId: clipId,
        selectedTrackId: clip ? clip.trackId : get().selectedTrackId,
      });
    },

    setViewportContext: (isMobile, estimatedCacheBytes) => {
      const prev = get();
      const nextCacheBytes = estimatedCacheBytes ?? prev.estimatedCacheBytes;
      const mobilePerfWarningVisible = computeShouldWarnMobile(
        isMobile,
        prev.totalDurationMs,
        nextCacheBytes,
        prev.mobilePerfWarningDismissed,
      );
      set({
        isMobileViewport: isMobile,
        estimatedCacheBytes: nextCacheBytes,
        mobilePerfWarningVisible,
      });
    },

    dismissMobilePerfWarning: () =>
      set({
        mobilePerfWarningDismissed: true,
        mobilePerfWarningVisible: false,
      }),

    setMissingAssetIds: (ids) => set({ missingAssetIds: ids }),

    addTrack: (nameOverride) => {
      const prev = get();
      if (prev.payload.tracks.length >= MAX_AUDIO_TRACKS) {
        return {
          ok: false,
          error: {
            code: 'TRACK_LIMIT_EXCEEDED',
            message: `已達 ${MAX_AUDIO_TRACKS} 條獨立音軌上限，無法再新增音軌。`,
            recoverable: true,
          },
        };
      }
      const nextTrack = createDefaultAudioTrack(
        prev.payload.tracks.length,
        undefined,
        nameOverride,
      );
      const nextTracks = [...prev.payload.tracks, nextTrack];
      const check = validateAudioProjectLimits(nextTracks, prev.payload.clips);
      if (!check.ok) return check;

      commitPayload(
        {
          ...prev.payload,
          tracks: nextTracks,
        },
        {
          recordHistory: true,
          nextSelectedTrackId: nextTrack.id,
        },
      );
      return { ok: true, value: nextTrack };
    },

    removeTrack: (trackId) => {
      const prev = get();
      if (prev.payload.tracks.length <= 1) {
        // Keep at least one track; clear its clips instead so workspace always stays usable
        const remainingClips = prev.payload.clips.filter((c) => c.trackId !== trackId);
        if (remainingClips.length === prev.payload.clips.length) return;
        const selectedRemoved = prev.payload.clips.some(
          (c) => c.id === prev.selectedClipId && c.trackId === trackId,
        );
        commitPayload(
          {
            ...prev.payload,
            clips: remainingClips,
          },
          {
            recordHistory: true,
            nextSelectedClipId: selectedRemoved ? null : prev.selectedClipId,
          },
        );
        return;
      }

      const nextTracks = prev.payload.tracks.filter((t) => t.id !== trackId);
      if (nextTracks.length === prev.payload.tracks.length) return;
      const nextClips = prev.payload.clips.filter((c) => c.trackId !== trackId);
      const nextSelectedTrackId =
        prev.selectedTrackId === trackId ? (nextTracks[0]?.id ?? null) : prev.selectedTrackId;
      const nextSelectedClipId = nextClips.some((c) => c.id === prev.selectedClipId)
        ? prev.selectedClipId
        : null;

      commitPayload(
        {
          ...prev.payload,
          tracks: nextTracks,
          clips: nextClips,
        },
        {
          recordHistory: true,
          nextSelectedTrackId,
          nextSelectedClipId,
        },
      );
    },

    renameTrack: (trackId, name) => {
      const prev = get();
      const trimmed = name.slice(0, 32);
      const nextTracks = prev.payload.tracks.map((t) =>
        t.id === trackId ? { ...t, name: trimmed || t.name } : t,
      );
      commitPayload({ ...prev.payload, tracks: nextTracks }, { recordHistory: true });
    },

    updateTrackMixer: (trackId, patch, recordHistory = true) => {
      const prev = get();
      const nextTracks = prev.payload.tracks.map((t) =>
        t.id === trackId
          ? {
              ...t,
              volume: patch.volume !== undefined ? clampAudioVolume(patch.volume) : t.volume,
              pan: patch.pan !== undefined ? clampAudioPan(patch.pan) : t.pan,
              muted: patch.muted !== undefined ? patch.muted : t.muted,
              solo: patch.solo !== undefined ? patch.solo : t.solo,
            }
          : t,
      );
      commitPayload({ ...prev.payload, tracks: nextTracks }, { recordHistory });
    },

    toggleTrackMute: (trackId) => {
      const target = get().payload.tracks.find((t) => t.id === trackId);
      if (!target) return;
      get().updateTrackMixer(trackId, { muted: !target.muted }, true);
    },

    toggleTrackSolo: (trackId) => {
      const target = get().payload.tracks.find((t) => t.id === trackId);
      if (!target) return;
      get().updateTrackMixer(trackId, { solo: !target.solo }, true);
    },

    updateTrackEq: (trackId, patch, recordHistory = true) => {
      const prev = get();
      const nextTracks = prev.payload.tracks.map((t) =>
        t.id === trackId
          ? {
              ...t,
              eq: {
                lowDb: patch.lowDb !== undefined ? clampEqDb(patch.lowDb) : t.eq.lowDb,
                midDb: patch.midDb !== undefined ? clampEqDb(patch.midDb) : t.eq.midDb,
                highDb: patch.highDb !== undefined ? clampEqDb(patch.highDb) : t.eq.highDb,
              },
            }
          : t,
      );
      commitPayload({ ...prev.payload, tracks: nextTracks }, { recordHistory });
    },

    resetTrackEq: (trackId) => {
      get().updateTrackEq(trackId, createDefaultEq(), true);
    },

    setMasterVolume: (volume, recordHistory = true) => {
      const prev = get();
      commitPayload(
        {
          ...prev.payload,
          masterVolume: clampMasterVolume(volume),
        },
        { recordHistory },
      );
    },

    addClip: (clipInput) => {
      const prev = get();
      const speed = clampAudioSpeed(clipInput.speed);
      const effDur = getAudioClipDurationMs({
        trimStartMs: clipInput.trimStartMs,
        trimEndMs: clipInput.trimEndMs,
        speed,
      });

      if (effDur > MAX_AUDIO_DURATION_MS) {
        return {
          ok: false,
          error: {
            code: 'DURATION_EXCEEDED',
            message: '音訊片段超過 30 分鐘專案長度上限。',
            recoverable: true,
          },
        };
      }

      const targetTrackExists = prev.payload.tracks.some((t) => t.id === clipInput.trackId);
      const trackId = targetTrackExists
        ? clipInput.trackId
        : (prev.payload.tracks[0]?.id ?? createDefaultAudioTrack(0).id);

      const preferredStart = Math.max(0, Math.round(clipInput.timelineStartMs ?? 0));
      const availableStart = findNearestAvailableStartMs(
        prev.payload.clips,
        trackId,
        effDur,
        preferredStart,
      );

      if (availableStart === null) {
        return {
          ok: false,
          error: {
            code: 'DURATION_EXCEEDED',
            message: '該音軌已無足夠連續空間放置此音訊（30 分鐘上限）。',
            recoverable: true,
          },
        };
      }

      const fades = clampClipFades(clipInput.fadeInMs, clipInput.fadeOutMs, effDur);
      const candidate: AudioClip = {
        ...clipInput,
        trackId,
        timelineStartMs: availableStart,
        speed,
        fadeInMs: fades.fadeInMs,
        fadeOutMs: fades.fadeOutMs,
      };

      const nextClips = [...prev.payload.clips, candidate];
      const limitCheck = validateAudioProjectLimits(prev.payload.tracks, nextClips);
      if (!limitCheck.ok) return limitCheck;

      commitPayload(
        {
          ...prev.payload,
          clips: nextClips,
        },
        {
          recordHistory: true,
          nextSelectedTrackId: trackId,
          nextSelectedClipId: candidate.id,
        },
      );
      return { ok: true, value: candidate };
    },

    removeClip: (clipId) => {
      const prev = get();
      const nextClips = prev.payload.clips.filter((c) => c.id !== clipId);
      if (nextClips.length === prev.payload.clips.length) return;
      const nextSelectedClipId =
        prev.selectedClipId === clipId ? (nextClips[0]?.id ?? null) : prev.selectedClipId;
      commitPayload(
        {
          ...prev.payload,
          clips: nextClips,
        },
        {
          recordHistory: true,
          nextSelectedClipId,
        },
      );
    },

    splitSelectedClip: (playheadOverrideMs) => {
      const prev = get();
      const playheadMs = Math.round(playheadOverrideMs ?? prev.currentTimeMs);

      let targetId = prev.selectedClipId;
      if (targetId) {
        const directRes = splitAudioClipAtTime(prev.payload.clips, targetId, playheadMs);
        if (directRes.ok) {
          commitPayload({ ...prev.payload, clips: directRes.value }, { recordHistory: true });
          return { ok: true, value: undefined };
        }
        // Fallback: try a clip on the selected track (or any track) that actually spans playheadMs
        const under =
          prev.payload.clips.find(
            (c) =>
              c.trackId === prev.selectedTrackId &&
              playheadMs > c.timelineStartMs &&
              playheadMs < c.timelineStartMs + getAudioClipDurationMs(c),
          ) ??
          prev.payload.clips.find(
            (c) =>
              playheadMs > c.timelineStartMs &&
              playheadMs < c.timelineStartMs + getAudioClipDurationMs(c),
          );
        if (!under || under.id === targetId) {
          return directRes;
        }
        targetId = under.id;
      } else {
        const under =
          prev.payload.clips.find(
            (c) =>
              c.trackId === prev.selectedTrackId &&
              playheadMs > c.timelineStartMs &&
              playheadMs < c.timelineStartMs + getAudioClipDurationMs(c),
          ) ??
          prev.payload.clips.find(
            (c) =>
              playheadMs > c.timelineStartMs &&
              playheadMs < c.timelineStartMs + getAudioClipDurationMs(c),
          );
        targetId = under?.id ?? null;
      }

      if (!targetId) {
        return {
          ok: false,
          error: {
            code: 'INVALID_OPERATION',
            message: '請先點選要分割的音訊片段，並將播放頭移至片段內。',
            recoverable: true,
          },
        };
      }

      const res = splitAudioClipAtTime(prev.payload.clips, targetId, playheadMs);
      if (!res.ok) return res;
      commitPayload({ ...prev.payload, clips: res.value }, { recordHistory: true });
      return { ok: true, value: undefined };
    },

    trimClipAction: (clipId, nextTrimStartMs, nextTrimEndMs, options = {}) => {
      const prev = get();
      const res = trimAudioClip(
        prev.payload.clips,
        clipId,
        nextTrimStartMs,
        nextTrimEndMs,
        { anchorRightEdge: options.anchorRightEdge },
      );
      if (!res.ok) return res;
      commitPayload(
        { ...prev.payload, clips: res.value },
        { recordHistory: options.recordHistory ?? true },
      );
      return { ok: true, value: undefined };
    },

    moveClipAction: (clipId, targetTrackId, targetStartMs, recordHistory = true) => {
      const prev = get();
      const res = moveAudioClip(prev.payload.clips, clipId, targetTrackId, targetStartMs);
      if (!res.ok) return res;
      commitPayload(
        { ...prev.payload, clips: res.value },
        {
          recordHistory,
          nextSelectedTrackId: targetTrackId,
          nextSelectedClipId: clipId,
        },
      );
      return { ok: true, value: undefined };
    },

    setClipSpeed: (clipId, speed) => {
      const prev = get();
      const clampedSpeed = clampAudioSpeed(speed);
      const target = prev.payload.clips.find((c) => c.id === clipId);
      if (!target) {
        return {
          ok: false,
          error: {
            code: 'INVALID_OPERATION',
            message: '找不到要調整速度的音訊片段。',
            recoverable: true,
          },
        };
      }

      const nextDur = getAudioClipDurationMs({
        trimStartMs: target.trimStartMs,
        trimEndMs: target.trimEndMs,
        speed: clampedSpeed,
      });

      if (target.timelineStartMs + nextDur > MAX_AUDIO_DURATION_MS) {
        return {
          ok: false,
          error: {
            code: 'DURATION_EXCEEDED',
            message: '調慢後片段超過 30 分鐘專案上限。',
            recoverable: true,
          },
        };
      }

      // Check same-track overlap when slowing down
      const overlaps = prev.payload.clips.some((other) => {
        if (other.id === clipId || other.trackId !== target.trackId) return false;
        const otherStart = other.timelineStartMs;
        const otherEnd = otherStart + getAudioClipDurationMs(other);
        return target.timelineStartMs < otherEnd && target.timelineStartMs + nextDur > otherStart;
      });

      let resolvedStart = target.timelineStartMs;
      if (overlaps) {
        const snapped = findNearestAvailableStartMs(
          prev.payload.clips,
          target.trackId,
          nextDur,
          target.timelineStartMs,
          target.id,
        );
        if (snapped === null) {
          return {
            ok: false,
            error: {
              code: 'CLIP_OVERLAP_CONFLICT',
              message: '調慢後與同音軌鄰近片段重疊，請先騰出空間。',
              recoverable: true,
            },
          };
        }
        resolvedStart = snapped;
      }

      const fades = clampClipFades(target.fadeInMs, target.fadeOutMs, nextDur);
      const nextClips = prev.payload.clips.map((c) =>
        c.id === clipId
          ? {
              ...c,
              speed: clampedSpeed,
              timelineStartMs: resolvedStart,
              fadeInMs: fades.fadeInMs,
              fadeOutMs: fades.fadeOutMs,
            }
          : c,
      );

      const check = validateAudioProjectLimits(prev.payload.tracks, nextClips);
      if (!check.ok) return check;

      commitPayload({ ...prev.payload, clips: nextClips }, { recordHistory: true });
      return { ok: true, value: undefined };
    },

    setClipFades: (clipId, patch, recordHistory = true) => {
      const prev = get();
      const nextClips = prev.payload.clips.map((c) => {
        if (c.id !== clipId) return c;
        const effDur = getAudioClipDurationMs(c);
        const fades = clampClipFades(
          patch.fadeInMs !== undefined ? patch.fadeInMs : c.fadeInMs,
          patch.fadeOutMs !== undefined ? patch.fadeOutMs : c.fadeOutMs,
          effDur,
        );
        return {
          ...c,
          fadeInMs: fades.fadeInMs,
          fadeOutMs: fades.fadeOutMs,
        };
      });
      commitPayload({ ...prev.payload, clips: nextClips }, { recordHistory });
    },

    toggleClipNormalized: (clipId) => {
      const prev = get();
      const nextClips = prev.payload.clips.map((c) =>
        c.id === clipId ? { ...c, normalized: !c.normalized } : c,
      );
      commitPayload({ ...prev.payload, clips: nextClips }, { recordHistory: true });
    },

    undo: () => {
      const prev = get();
      if (prev.undoStack.length === 0) return false;
      const previousPayload = prev.undoStack[prev.undoStack.length - 1];
      const nextUndo = prev.undoStack.slice(0, -1);
      const nextRedo = [...prev.redoStack, clonePayload(prev.payload)].slice(-MAX_AUDIO_UNDO_STEPS);
      const totalDurationMs = computeAudioProjectDurationMs(previousPayload.clips);
      const mobilePerfWarningVisible = computeShouldWarnMobile(
        prev.isMobileViewport,
        totalDurationMs,
        prev.estimatedCacheBytes,
        prev.mobilePerfWarningDismissed,
      );

      set({
        payload: clonePayload(previousPayload),
        totalDurationMs,
        currentTimeMs: Math.min(prev.currentTimeMs, totalDurationMs),
        isPlaying: totalDurationMs === 0 ? false : prev.isPlaying,
        selectedTrackId: previousPayload.tracks.some((t) => t.id === prev.selectedTrackId)
          ? prev.selectedTrackId
          : (previousPayload.tracks[0]?.id ?? null),
        selectedClipId: previousPayload.clips.some((c) => c.id === prev.selectedClipId)
          ? prev.selectedClipId
          : null,
        mobilePerfWarningVisible,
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
      const nextUndo = [...prev.undoStack, clonePayload(prev.payload)].slice(-MAX_AUDIO_UNDO_STEPS);
      const totalDurationMs = computeAudioProjectDurationMs(nextPayload.clips);
      const mobilePerfWarningVisible = computeShouldWarnMobile(
        prev.isMobileViewport,
        totalDurationMs,
        prev.estimatedCacheBytes,
        prev.mobilePerfWarningDismissed,
      );

      set({
        payload: clonePayload(nextPayload),
        totalDurationMs,
        currentTimeMs: Math.min(prev.currentTimeMs, totalDurationMs),
        isPlaying: totalDurationMs === 0 ? false : prev.isPlaying,
        selectedTrackId: nextPayload.tracks.some((t) => t.id === prev.selectedTrackId)
          ? prev.selectedTrackId
          : (nextPayload.tracks[0]?.id ?? null),
        selectedClipId: nextPayload.clips.some((c) => c.id === prev.selectedClipId)
          ? prev.selectedClipId
          : null,
        mobilePerfWarningVisible,
        undoStack: nextUndo,
        redoStack: nextRedo,
      });
      scheduleAutoSave();
      return true;
    },

    flushAutoSave: async (overrideThumbnail) => {
      cancelPendingAudioAutoSave();
      const state = get();
      if (!state.projectId || !persistenceAdapter) return;
      // Avoid creating empty zombie project cards before any audio has been added
      if (state.payload.clips.length === 0) {
        set({ autoSaveStatus: 'idle' });
        return;
      }

      set({ autoSaveStatus: 'saving' });
      try {
        const thumb =
          overrideThumbnail !== undefined ? overrideThumbnail : state.thumbnailDataUrl;
        await persistenceAdapter.save({
          id: state.projectId,
          title: state.title.trim() || '未命名音訊專案',
          createdAt: state.createdAt,
          updatedAt: Date.now(),
          durationMs: state.totalDurationMs,
          trackCount: state.payload.tracks.length,
          thumbnailDataUrl: thumb,
          payload: clonePayload(state.payload),
        });
        set({
          thumbnailDataUrl: thumb,
          autoSaveStatus: 'saved',
        });
      } catch {
        set({ autoSaveStatus: 'error' });
      }
    },

    setExportRunning: () =>
      set({
        exportState: {
          status: 'running',
          progress: 0,
          stage: 'mixing',
          error: null,
          result: null,
        },
      }),

    setExportProgress: (progress, stage) =>
      set((state) => ({
        exportState: {
          ...state.exportState,
          status: 'running',
          progress: Math.max(0, Math.min(100, Math.round(progress))),
          stage,
        },
      })),

    setExportDone: (result) =>
      set({
        exportState: {
          status: 'done',
          progress: 100,
          stage: 'saving',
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
