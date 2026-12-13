import { useCallback, useEffect, useRef, useState } from 'react';
import { isNativePlatform, saveBlobNatively } from '../../../platform/nativeBridge';
import { projectRepository } from '../../hub/storage/projectRepository';
import { sharedBgmRepository } from '../../hub/storage/sharedBgmRepository';
import { MAX_AUDIO_TRACKS } from '../constants/audioConfig';
import { AudioExportEngine } from '../engine/audioExportEngine';
import { AudioMediaPool } from '../engine/audioMediaPool';
import { AudioPlaybackEngine } from '../engine/audioPlaybackEngine';
import { computeAudioProjectDurationMs, getAudioClipDurationMs } from '../engine/audioTimelineMath';
import {
  cancelPendingAudioAutoSave,
  configureAudioStorePersistence,
  getActiveMediaAssetIds,
  useAudioStore,
} from '../store/useAudioStore';
import type {
  AudioExportFormat,
  AudioExportResult,
  Mp3BitrateKbps,
  WaveformPeaks,
} from '../types/audio.types';

function makeClipId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `aclip_${crypto.randomUUID()}`;
  }
  return `aclip_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Renders a crisp Editorial Obsidian static multi-track waveform thumbnail (JPEG DataURL)
 * for Studio Hub Recent Projects cards.
 */
function renderMultiTrackThumbnail(
  getPeaks: (assetId: string) => WaveformPeaks | null,
): string | null {
  if (typeof document === 'undefined') return null;
  const st = useAudioStore.getState();
  const { tracks, clips } = st.payload;
  const totalDurationMs = computeAudioProjectDurationMs(clips);
  if (clips.length === 0 || totalDurationMs <= 0) return null;

  const width = 320;
  const height = 240;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Obsidian darkroom stage background
  ctx.fillStyle = '#0D0F14';
  ctx.fillRect(0, 0, width, height);

  // Subtle horizontal grid lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.lineWidth = 1;

  const visibleTracks = tracks.slice(0, 6);
  const padX = 16;
  const padY = 26;
  const drawW = width - padX * 2;
  const drawH = height - padY * 2;
  const rowGap = 8;
  const rowH = Math.max(
    18,
    Math.floor((drawH - rowGap * Math.max(0, visibleTracks.length - 1)) / Math.max(1, visibleTracks.length)),
  );

  visibleTracks.forEach((track, idx) => {
    const y = padY + idx * (rowH + rowGap);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.fillRect(padX, y, drawW, rowH);
    ctx.strokeRect(padX + 0.5, y + 0.5, drawW - 1, rowH - 1);

    const trackClips = clips.filter((c) => c.trackId === track.id);
    for (const clip of trackClips) {
      const clipDur = getAudioClipDurationMs(clip);
      if (clipDur <= 0) continue;
      const cx = padX + (clip.timelineStartMs / totalDurationMs) * drawW;
      const cw = Math.max(4, (clipDur / totalDurationMs) * drawW);
      const midY = y + rowH / 2;

      // Subtle track-tinted clip body
      ctx.fillStyle = `${track.colorHex}26`;
      ctx.fillRect(cx, y + 1, cw, rowH - 2);

      const peaks = getPeaks(clip.mediaAssetId);
      ctx.fillStyle = track.colorHex;

      if (peaks && peaks.maxPeaks.length > 0) {
        const bars = Math.max(3, Math.floor(cw / 2));
        const startIdx = Math.floor((clip.trimStartMs / 1000) * peaks.peaksPerSecond);
        const endIdx = Math.max(
          startIdx + 1,
          Math.min(peaks.maxPeaks.length, Math.ceil((clip.trimEndMs / 1000) * peaks.peaksPerSecond)),
        );
        const span = Math.max(1, endIdx - startIdx);

        for (let b = 0; b < bars; b += 1) {
          const pIdx = Math.min(
            peaks.maxPeaks.length - 1,
            startIdx + Math.floor((b / bars) * span),
          );
          const amp = Math.max(Math.abs(peaks.maxPeaks[pIdx] ?? 0), Math.abs(peaks.minPeaks[pIdx] ?? 0));
          const barH = Math.max(2, amp * (rowH - 6));
          ctx.fillRect(cx + (b / bars) * cw, midY - barH / 2, 1.4, barH);
        }
      } else {
        ctx.fillRect(cx + 2, midY - 1, Math.max(2, cw - 4), 2);
      }
    }
  });

  // Signature slender crimson playhead marker
  ctx.fillStyle = '#EF4444';
  ctx.fillRect(padX + Math.round(drawW * 0.34), padY - 8, 1.5, drawH + 16);

  try {
    return canvas.toDataURL('image/jpeg', 0.78);
  } catch {
    return null;
  }
}

export function triggerAudioBlobDownload(blob: Blob, fileName: string): void {
  if (isNativePlatform()) {
    void saveBlobNatively(blob, fileName).catch(() => undefined);
    return;
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Encapsulates AudioMediaPool, AudioPlaybackEngine, AudioExportEngine, OPFS/IndexedDB persistence,
 * and SharedBgmRepository writes so Audio Studio React components strictly follow AGENTS.md boundaries.
 */
export function useAudioStudioActions(isMobile: boolean) {
  const [isImporting, setIsImporting] = useState(false);
  const [mediaVersion, setMediaVersion] = useState(0);

  const [mediaPool] = useState(() => new AudioMediaPool());
  const [playbackEngine] = useState(() => new AudioPlaybackEngine());
  const [exportEngine] = useState(
    () =>
      new AudioExportEngine({
        sharedBgmSaver: {
          save: async (title, durationMs, blob) => {
            const res = await sharedBgmRepository.save(title, durationMs, blob);
            if (!res.ok) return res;
            return { ok: true, value: { id: res.value.id } };
          },
        },
      }),
  );

  const mediaPoolRef = useRef(mediaPool);
  const playbackEngineRef = useRef(playbackEngine);
  const exportAbortRef = useRef<AbortController | null>(null);

  const getPeaks = useCallback((assetId: string): WaveformPeaks | null => {
    return mediaPoolRef.current.getPeaks(assetId);
  }, []);

  const getBuffer = useCallback((assetId: string): AudioBuffer | null => {
    return mediaPoolRef.current.getBuffer(assetId);
  }, []);

  // Keep viewport & cache bytes synced with store for mobile 10-min / 250MB guard
  useEffect(() => {
    useAudioStore
      .getState()
      .setViewportContext(isMobile, mediaPoolRef.current.getEstimatedMemoryBytes());
  }, [isMobile, mediaVersion]);

  // Bind store auto-save to shared Hub projectRepository
  useEffect(() => {
    configureAudioStorePersistence({
      autoSaveEnabled: true,
      adapter: {
        save: async (snapshot) => {
          const thumb = snapshot.thumbnailDataUrl ?? renderMultiTrackThumbnail(getPeaks);
          await projectRepository.upsert({
            id: snapshot.id,
            kind: 'audio',
            title: snapshot.title,
            thumbnailDataUrl: thumb,
            durationMs: snapshot.durationMs,
            aspectRatio: 'original',
            trackCount: snapshot.trackCount,
            createdAt: snapshot.createdAt,
            updatedAt: snapshot.updatedAt,
            schemaVersion: 1,
            payload: snapshot.payload,
          });
          if (thumb && !useAudioStore.getState().thumbnailDataUrl) {
            useAudioStore.getState().setThumbnailDataUrl(thumb);
          }
        },
      },
    });
    return () => {
      cancelPendingAudioAutoSave();
    };
  }, [getPeaks]);

  // Release unreferenced AudioBuffers whenever clip set changes (no leak on delete/undo)
  const clips = useAudioStore((s) => s.payload.clips);
  useEffect(() => {
    const activeIds = getActiveMediaAssetIds(clips);
    mediaPoolRef.current.releaseUnusedAssets(activeIds);
    useAudioStore
      .getState()
      .setViewportContext(isMobile, mediaPoolRef.current.getEstimatedMemoryBytes());
  }, [clips, isMobile]);

  const loadOrInitAudioProject = useCallback(
    async (projectId: string) => {
      const existing = await projectRepository.getById(projectId);
      if (existing && existing.kind === 'audio') {
        useAudioStore.getState().loadProject(existing);
        const loadedClips = useAudioStore.getState().payload.clips;
        const uniqueAssetIds = Array.from(getActiveMediaAssetIds(loadedClips));
        const missing: string[] = [];

        for (const assetId of uniqueAssetIds) {
          const res = await mediaPoolRef.current.loadExistingAsset(projectId, assetId, isMobile);
          if (!res.ok) {
            missing.push(assetId);
          }
        }
        useAudioStore.getState().setMissingAssetIds(missing);
        setMediaVersion((v) => v + 1);
      } else {
        useAudioStore.getState().initProject(projectId);
      }
    },
    [isMobile],
  );

  const importFiles = useCallback(
    async (files: FileList | File[], preferredTrackId?: string) => {
      const fileList = Array.from(files);
      if (fileList.length === 0) return;

      const projectId = useAudioStore.getState().projectId;
      if (!projectId) return;

      setIsImporting(true);
      let importedAudioCount = 0;
      let extractedVideoCount = 0;

      try {
        for (let i = 0; i < fileList.length; i += 1) {
          const file = fileList[i];
          const ingestRes = await mediaPoolRef.current.ingestFile(projectId, file, isMobile);
          if (!ingestRes.ok) {
            useAudioStore.getState().showToast(ingestRes.error.message, 'error');
            continue;
          }

          const asset = ingestRes.value;
          const st = useAudioStore.getState();

          // Determine target track: first file uses preferredTrackId (or selected/first empty track);
          // multi-file drops distribute cleanly across empty/new tracks up to 12 tracks
          let targetTrackId = preferredTrackId ?? st.selectedTrackId ?? st.payload.tracks[0]?.id;

          const trackHasClips = (tid: string | undefined) =>
            Boolean(tid && st.payload.clips.some((c) => c.trackId === tid));

          if (i > 0 || (preferredTrackId === undefined && trackHasClips(targetTrackId))) {
            const emptyTrack = st.payload.tracks.find(
              (t) => !st.payload.clips.some((c) => c.trackId === t.id),
            );
            if (emptyTrack) {
              targetTrackId = emptyTrack.id;
            } else if (st.payload.tracks.length < MAX_AUDIO_TRACKS) {
              const created = st.addTrack();
              if (created.ok) {
                targetTrackId = created.value.id;
              }
            }
          }

          if (!targetTrackId) {
            targetTrackId = useAudioStore.getState().payload.tracks[0].id;
          }

          const addRes = useAudioStore.getState().addClip({
            id: makeClipId(),
            trackId: targetTrackId,
            mediaAssetId: asset.mediaAssetId,
            fileName: asset.fileName,
            sourceDurationMs: asset.durationMs,
            trimStartMs: 0,
            trimEndMs: asset.durationMs,
            timelineStartMs: preferredTrackId ? st.currentTimeMs : 0,
            speed: 1.0,
            fadeInMs: 0,
            fadeOutMs: 0,
            normalized: false,
            peakAmplitude: asset.peakAmplitude,
          });

          if (!addRes.ok) {
            useAudioStore.getState().showToast(addRes.error.message, 'error');
            continue;
          }

          // Update default project title on first imported asset
          const latest = useAudioStore.getState();
          if (latest.title === '未命名音訊專案' && asset.fileName) {
            const clean = asset.fileName.replace(/\.[^/.]+$/, '').slice(0, 48);
            if (clean) latest.setTitle(clean);
          }

          if (asset.extractedFromVideo) {
            extractedVideoCount += 1;
          } else {
            importedAudioCount += 1;
          }
        }

        setMediaVersion((v) => v + 1);
        useAudioStore
          .getState()
          .setViewportContext(isMobile, mediaPoolRef.current.getEstimatedMemoryBytes());

        const totalAdded = importedAudioCount + extractedVideoCount;
        if (totalAdded > 0) {
          if (extractedVideoCount > 0 && importedAudioCount > 0) {
            useAudioStore
              .getState()
              .showToast(
                `已匯入 ${importedAudioCount} 段音訊並從 ${extractedVideoCount} 部影片抽出音軌`,
                'success',
              );
          } else if (extractedVideoCount > 0) {
            useAudioStore
              .getState()
              .showToast(`已從 ${extractedVideoCount} 部影片抽出音軌並加入時間軸`, 'success');
          } else {
            useAudioStore
              .getState()
              .showToast(`已匯入 ${importedAudioCount} 段音訊至時間軸`, 'success');
          }
        }
      } finally {
        setIsImporting(false);
      }
    },
    [isMobile],
  );

  const startExport = useCallback(
    async (params: {
      format: AudioExportFormat;
      mp3BitrateKbps: Mp3BitrateKbps;
      sampleRate: 44100 | 48000;
      fileName: string;
      saveToVideoBgmLibrary: boolean;
    }): Promise<AudioExportResult | null> => {
      const st = useAudioStore.getState();
      if (st.payload.clips.length === 0) {
        st.showToast('請先匯入至少一段音訊再匯出。', 'error');
        return null;
      }

      // Pause real-time playback cleanly before offline rendering
      playbackEngineRef.current.pause();
      st.setIsPlaying(false);

      const controller = new AbortController();
      exportAbortRef.current = controller;
      st.setExportRunning();

      const res = await exportEngine.exportMixdown(st.payload, getBuffer, {
        format: params.format,
        mp3BitrateKbps: params.mp3BitrateKbps,
        sampleRate: params.sampleRate,
        fileName: params.fileName,
        saveToVideoBgmLibrary: params.saveToVideoBgmLibrary,
        signal: controller.signal,
        onProgress: (percent, stage) => {
          useAudioStore.getState().setExportProgress(percent, stage);
        },
      });

      if (exportAbortRef.current === controller) {
        exportAbortRef.current = null;
      }

      if (res.ok) {
        useAudioStore.getState().setExportDone(res.value);
        triggerAudioBlobDownload(res.value.blob, res.value.fileName);
        return res.value;
      }

      if (res.error.code === 'EXPORT_ABORTED') {
        useAudioStore.getState().setExportCancelled();
      } else {
        useAudioStore.getState().setExportError(res.error);
      }
      return null;
    },
    [exportEngine, getBuffer],
  );

  const cancelExport = useCallback(() => {
    exportAbortRef.current?.abort();
  }, []);

  const flushAndDispose = useCallback(async () => {
    exportAbortRef.current?.abort();
    playbackEngineRef.current.pause();
    useAudioStore.getState().setIsPlaying(false);
    const thumb = renderMultiTrackThumbnail(getPeaks);
    await useAudioStore.getState().flushAutoSave(thumb);
    playbackEngineRef.current.dispose();
    mediaPoolRef.current.dispose();
  }, [getPeaks]);

  // Guarantee cleanup on unmount (EC-10) while safely reviving across React 19 StrictMode remounts
  useEffect(() => {
    const pool = mediaPoolRef.current;
    const player = playbackEngineRef.current;
    pool.revive();
    player.revive();
    return () => {
      exportAbortRef.current?.abort();
      cancelPendingAudioAutoSave();
      player.dispose();
      pool.dispose();
    };
  }, []);

  return {
    isImporting,
    mediaVersion,
    playbackEngineRef,
    getPeaks,
    getBuffer,
    loadOrInitAudioProject,
    importFiles,
    startExport,
    cancelExport,
    flushAndDispose,
  };
}
