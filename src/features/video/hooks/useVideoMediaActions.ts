import { useCallback, useEffect, useRef, useState } from 'react';
import type { StickerResult } from '../../../addons/sticker-cutout';
import {
  formatExportFileNameWithHex,
  generateHexSuffix,
} from '../../../platform/exportFileName';
import { cutoutLibraryStore } from '../../../storage/cutoutLibraryStore';
import type { SavedCutoutRecord } from '../../../types/cutout';
import { projectRepository } from '../../hub/storage/projectRepository';
import { sharedBgmRepository } from '../../hub/storage/sharedBgmRepository';
import { studioAssetVault, type StudioAssetItem } from '../../hub/storage/studioAssetVault';
import type { SharedBgmRecord } from '../../hub/types/project.types';
import { generateBuiltinAudioWavFile } from '../engine/builtinAudioSynth';
import { mediaStorage } from '../engine/mediaStorage';
import { videoExportEngine, VideoExportEngine } from '../engine/videoExportEngine';
import { useVideoStore } from '../store/useVideoStore';
import type { ExportFps, ExportResolution, VideoExportResult } from '../types/video.types';

export interface VideoCutoutStickerItem {
  id: string;
  previewUrl: string;
  width: number;
  height: number;
}

function makeUuid(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read sticker blob'));
    reader.readAsDataURL(blob);
  });
}

function readImageDimensions(url: string): Promise<{ width: number; height: number } | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () =>
      resolve({
        width: img.naturalWidth || 720,
        height: img.naturalHeight || 720,
      });
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

async function dataUrlToFile(dataUrl: string, fileName: string): Promise<File | null> {
  try {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    return new File([blob], fileName, { type: blob.type || 'image/jpeg' });
  } catch {
    return null;
  }
}

/**
 * Encapsulates all OPFS/IndexedDB media IO, cutout library access, and VideoExportEngine
 * execution so React components stay strictly decoupled from low-level storage & codecs.
 */
export function useVideoMediaActions() {
  const [isImporting, setIsImporting] = useState(false);
  const [cutoutStickers, setCutoutStickers] = useState<VideoCutoutStickerItem[]>([]);
  const [sharedBgmList, setSharedBgmList] = useState<SharedBgmRecord[]>([]);
  const [vaultPhotos, setVaultPhotos] = useState<StudioAssetItem[]>([]);
  const abortControllerRef = useRef<AbortController | null>(null);

  const fetchCutoutStickers = useCallback(async (): Promise<VideoCutoutStickerItem[]> => {
    try {
      const records = await cutoutLibraryStore.listCutouts();
      const items: VideoCutoutStickerItem[] = [];
      for (const rec of records) {
        const blob = rec.outlineEnabled ? rec.outlinedBlob : rec.pngBlob;
        const previewUrl = await blobToDataUrl(blob);
        if (previewUrl) {
          items.push({
            id: rec.id,
            previewUrl,
            width: rec.width,
            height: rec.height,
          });
        }
      }
      return items;
    } catch {
      return [];
    }
  }, []);

  const loadCutoutStickers = useCallback(async () => {
    const items = await fetchCutoutStickers();
    setCutoutStickers(items);
  }, [fetchCutoutStickers]);

  const reloadSharedBgm = useCallback(async () => {
    try {
      const list = await sharedBgmRepository.list();
      setSharedBgmList(list);
    } catch {
      setSharedBgmList([]);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchCutoutStickers().then((items) => {
      if (!cancelled) setCutoutStickers(items);
    });
    void sharedBgmRepository
      .list()
      .then((list) => {
        if (!cancelled) setSharedBgmList(list);
      })
      .catch(() => undefined);
    void studioAssetVault
      .listByCategory('photos')
      .then((items) => {
        if (!cancelled) setVaultPhotos(items);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [fetchCutoutStickers]);

  const importVideoFiles = useCallback(async (files: FileList | File[]) => {
    const fileArr = Array.from(files);
    if (fileArr.length === 0) return;

    const projectId = useVideoStore.getState().projectId;
    if (!projectId) return;

    setIsImporting(true);
    let addedCount = 0;

    try {
      for (const file of fileArr) {
        const saveRes = await mediaStorage.saveMediaFile(projectId, file);
        if (!saveRes.ok) {
          useVideoStore.getState().showToast(saveRes.error.message, 'error');
          continue;
        }

        const urlRes = await mediaStorage.getMediaObjectUrl(projectId, saveRes.value.assetId);
        if (!urlRes.ok) {
          useVideoStore.getState().showToast(urlRes.error.message, 'error');
          continue;
        }

        const tempUrl = urlRes.value;
        try {
          const metaRes = await mediaStorage.extractVideoMetadata(tempUrl);
          if (!metaRes.ok) {
            useVideoStore.getState().showToast(metaRes.error.message, 'error');
            continue;
          }

          const thumbs = await mediaStorage.extractThumbnailsStrip(
            tempUrl,
            metaRes.value.durationMs,
            6,
          );

          const addRes = useVideoStore.getState().addVideoClip({
            id: makeUuid('clip'),
            mediaAssetId: saveRes.value.assetId,
            fileName: file.name,
            sourceWidth: metaRes.value.width,
            sourceHeight: metaRes.value.height,
            sourceDurationMs: metaRes.value.durationMs,
            trimStartMs: 0,
            trimEndMs: metaRes.value.durationMs,
            speed: 1,
            volume: 1,
            muted: false,
            thumbnails: thumbs,
          });

          if (!addRes.ok) {
            useVideoStore.getState().showToast(addRes.error.message, 'error');
            continue;
          }

          // Update default project title on first imported video
          const st = useVideoStore.getState();
          if (st.title === '未命名影片' && file.name) {
            const cleanTitle = file.name.replace(/\.[^/.]+$/, '').slice(0, 48);
            if (cleanTitle) st.setTitle(cleanTitle);
          }
          addedCount += 1;
        } finally {
          URL.revokeObjectURL(tempUrl);
        }
      }

      if (addedCount > 0) {
        useVideoStore
          .getState()
          .showToast(`已匯入 ${addedCount} 段影片至時間軸`, 'success');
      }
    } finally {
      setIsImporting(false);
    }
  }, []);

  const importAudioFile = useCallback(async (file: File) => {
    const projectId = useVideoStore.getState().projectId;
    if (!projectId) return;

    setIsImporting(true);
    try {
      const saveRes = await mediaStorage.saveMediaFile(projectId, file);
      if (!saveRes.ok) {
        useVideoStore.getState().showToast(saveRes.error.message, 'error');
        return;
      }

      const urlRes = await mediaStorage.getMediaObjectUrl(projectId, saveRes.value.assetId);
      if (!urlRes.ok) {
        useVideoStore.getState().showToast(urlRes.error.message, 'error');
        return;
      }

      const tempUrl = urlRes.value;
      try {
        const metaRes = await mediaStorage.extractAudioMetadata(tempUrl);
        if (!metaRes.ok) {
          useVideoStore.getState().showToast(metaRes.error.message, 'error');
          return;
        }

        const st = useVideoStore.getState();
        const title = file.name.replace(/\.[^/.]+$/, '') || '背景音樂';
        const timelineStart = st.totalDurationMs > 0 ? Math.min(st.currentTimeMs, st.totalDurationMs) : 0;

        st.addAudioClip({
          id: makeUuid('bgm'),
          mediaAssetId: saveRes.value.assetId,
          title,
          sourceType: 'local',
          sourceDurationMs: metaRes.value.durationMs,
          trimStartMs: 0,
          trimEndMs: metaRes.value.durationMs,
          timelineStartMs: timelineStart,
          volume: 0.7,
          muted: false,
        });

        st.showToast(`已加入背景音樂「${title}」`, 'success');
      } finally {
        URL.revokeObjectURL(tempUrl);
      }
    } finally {
      setIsImporting(false);
    }
  }, []);

  const importSharedBgm = useCallback(
    async (record: SharedBgmRecord) => {
      const blob = await sharedBgmRepository.readBlob(record);
      if (!blob) {
        useVideoStore
          .getState()
          .showToast('找不到此共享配樂音檔，可能已被瀏覽器清除。', 'error');
        return;
      }
      const ext = record.mimeType === 'audio/wav' ? 'wav' : 'mp3';
      const file = new File([blob], `${record.title}.${ext}`, { type: record.mimeType });
      await importAudioFile(file);
    },
    [importAudioFile],
  );

  const deleteSharedBgm = useCallback(async (id: string) => {
    try {
      await sharedBgmRepository.remove(id);
      setSharedBgmList((prev) => prev.filter((item) => item.id !== id));
      useVideoStore.getState().showToast('已從共享配樂庫移除');
    } catch {
      useVideoStore.getState().showToast('移除共享配樂失敗', 'error');
    }
  }, []);

  const readSharedBgmBlobUrl = useCallback(async (record: SharedBgmRecord): Promise<string | null> => {
    const blob = await sharedBgmRepository.readBlob(record);
    if (!blob) return null;
    return URL.createObjectURL(blob);
  }, []);

  const startExport = useCallback(
    async (params: {
      resolution: ExportResolution;
      fps: ExportFps;
      watermarkEnabled: boolean;
      useStreamSave?: boolean;
    }): Promise<VideoExportResult | null> => {
      const store = useVideoStore.getState();
      if (!store.projectId || store.payload.clips.length === 0) {
        store.showToast('請先匯入至少一段影片再匯出。', 'error');
        return null;
      }

      // Pause live playback so decoder resources are free for export
      store.setIsPlaying(false);

      // Optional File System Access streaming handle (for long videos on supported Chromium)
      const watermarkHexId = generateHexSuffix();
      let writableStream: FileSystemWritableFileStream | null = null;
      let streamSavedFileName: string | null = null;
      if (params.useStreamSave && VideoExportEngine.isStreamSavePickerSupported()) {
        try {
          const picker = (
            window as unknown as {
              showSaveFilePicker: (opts: {
                suggestedName: string;
                types: Array<{ description: string; accept: Record<string, string[]> }>;
              }) => Promise<FileSystemFileHandle>;
            }
          ).showSaveFilePicker;
          const cleanTitle = store.title
            .trim()
            .replace(/[\\/:*?"<>|]+/g, '_')
            .slice(0, 48);
          const suggestedName = formatExportFileNameWithHex(
            cleanTitle || 'ca-studio-video',
            'mp4',
            watermarkHexId,
          );
          const handle = await picker({
            suggestedName,
            types: [{ description: 'MP4 Video', accept: { 'video/mp4': ['.mp4'] } }],
          });
          streamSavedFileName = handle.name || suggestedName;
          writableStream = await handle.createWritable();
        } catch (err) {
          // User dismissed file picker -> abort cleanly without error
          const name = err instanceof Error ? err.name : '';
          if (name === 'AbortError') {
            return null;
          }
          streamSavedFileName = null;
          writableStream = null;
        }
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;

      const resolvedBackend = videoExportEngine.resolveBackend();
      store.setExportRunning(resolvedBackend);

      const res = await videoExportEngine.exportProject(store.projectId, store.payload, {
        resolution: params.resolution,
        fps: params.fps,
        watermarkEnabled: params.watermarkEnabled,
        watermarkHexId,
        writableStream,
        signal: controller.signal,
        onProgress: (percent, stage) => {
          useVideoStore.getState().setExportProgress(percent, stage);
        },
      });

      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }

      if (res.ok) {
        const finalResult: VideoExportResult = streamSavedFileName
          ? { ...res.value, fileName: streamSavedFileName }
          : res.value;
        useVideoStore.getState().setExportDone(finalResult);
        return finalResult;
      }

      if (res.error.code === 'EXPORT_ABORTED') {
        useVideoStore.getState().setExportCancelled();
      } else {
        useVideoStore.getState().setExportError(res.error);
      }
      return null;
    },
    [],
  );

  const cancelExport = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const resolvePreferredExportBackend = useCallback(() => {
    return videoExportEngine.resolveBackend();
  }, []);

  const isStreamSaveSupported = VideoExportEngine.isStreamSavePickerSupported();

  const loadOrInitVideoProject = useCallback(async (projectId: string) => {
    const existing = await projectRepository.getById(projectId);
    if (existing && existing.kind === 'video') {
      useVideoStore.getState().loadProject(existing);
    } else {
      useVideoStore.getState().initProject(projectId);
    }
  }, []);

  const readStickerImageFileAsDataUrl = useCallback(async (file: File): Promise<string | null> => {
    try {
      return await blobToDataUrl(file);
    } catch {
      return null;
    }
  }, []);

  const importPipVideoFile = useCallback(async (file: File) => {
    const projectId = useVideoStore.getState().projectId;
    if (!projectId) return;

    setIsImporting(true);
    try {
      const saveRes = await mediaStorage.saveMediaFile(projectId, file);
      if (!saveRes.ok) {
        useVideoStore.getState().showToast(saveRes.error.message, 'error');
        return;
      }
      const urlRes = await mediaStorage.getMediaObjectUrl(projectId, saveRes.value.assetId);
      if (!urlRes.ok) {
        useVideoStore.getState().showToast(urlRes.error.message, 'error');
        return;
      }
      const tempUrl = urlRes.value;
      try {
        const metaRes = await mediaStorage.extractVideoMetadata(tempUrl);
        if (!metaRes.ok) {
          useVideoStore.getState().showToast(metaRes.error.message, 'error');
          return;
        }
        const thumbs = await mediaStorage.extractThumbnailsStrip(tempUrl, metaRes.value.durationMs, 1);
        const st = useVideoStore.getState();
        const startMs = Math.min(st.currentTimeMs, Math.max(0, st.totalDurationMs - 300));
        const maxEnd = Math.max(st.totalDurationMs, startMs + metaRes.value.durationMs);
        const endMs = Math.min(maxEnd, startMs + Math.min(metaRes.value.durationMs, 6000));

        st.addPipClip({
          id: makeUuid('pip'),
          mediaAssetId: saveRes.value.assetId,
          mediaKind: 'video',
          fileName: file.name,
          sourceWidth: metaRes.value.width,
          sourceHeight: metaRes.value.height,
          sourceDurationMs: metaRes.value.durationMs,
          trimStartMs: 0,
          startMs,
          endMs: Math.max(startMs + 300, endMs),
          x: 0.5,
          y: 0.5,
          scale: 0.45,
          rotationDeg: 0,
          opacity: 1,
          maskShape: 'rounded',
          blendMode: 'source-over',
          volume: 0.7,
          muted: false,
          borderEnabled: true,
          shadowEnabled: true,
          thumbnailUrl: thumbs[0],
        });
        st.showToast(`已加入重疊影片「${file.name}」`, 'success');
      } finally {
        URL.revokeObjectURL(tempUrl);
      }
    } finally {
      setIsImporting(false);
    }
  }, []);

  const importPipImageFile = useCallback(async (file: File) => {
    const projectId = useVideoStore.getState().projectId;
    if (!projectId) return;

    setIsImporting(true);
    try {
      const saveRes = await mediaStorage.saveMediaFile(projectId, file);
      if (!saveRes.ok) {
        useVideoStore.getState().showToast(saveRes.error.message, 'error');
        return;
      }
      const urlRes = await mediaStorage.getMediaObjectUrl(projectId, saveRes.value.assetId);
      if (!urlRes.ok) {
        useVideoStore.getState().showToast(urlRes.error.message, 'error');
        return;
      }
      const tempUrl = urlRes.value;
      try {
        const dims = (await readImageDimensions(tempUrl)) ?? { width: 720, height: 720 };
        const thumbDataUrl = await blobToDataUrl(file).catch(() => undefined);
        const st = useVideoStore.getState();
        const startMs = Math.min(st.currentTimeMs, Math.max(0, st.totalDurationMs - 300));
        const endMs = Math.min(Math.max(st.totalDurationMs, 3000), startMs + 3000);

        st.addPipClip({
          id: makeUuid('pip'),
          mediaAssetId: saveRes.value.assetId,
          mediaKind: 'image',
          fileName: file.name,
          sourceWidth: dims.width,
          sourceHeight: dims.height,
          sourceDurationMs: 0,
          trimStartMs: 0,
          startMs,
          endMs: Math.max(startMs + 300, endMs),
          x: 0.5,
          y: 0.5,
          scale: 0.42,
          rotationDeg: 0,
          opacity: 1,
          maskShape: 'rounded',
          blendMode: 'source-over',
          volume: 0,
          muted: true,
          borderEnabled: true,
          shadowEnabled: true,
          thumbnailUrl: thumbDataUrl,
        });
        st.showToast(`已加入重疊圖片「${file.name}」`, 'success');
      } finally {
        URL.revokeObjectURL(tempUrl);
      }
    } finally {
      setIsImporting(false);
    }
  }, []);

  const importPipFromVaultPhoto = useCallback(
    async (item: StudioAssetItem) => {
      const url = await item.resolveMediaUrl();
      if (!url) {
        useVideoStore.getState().showToast('無法讀取修圖成品，請重新匯入圖片。', 'error');
        return;
      }
      const file = await dataUrlToFile(url, `${item.title || '修圖作品'}.jpg`);
      if (!file) {
        useVideoStore.getState().showToast('轉換修圖作品失敗。', 'error');
        return;
      }
      await importPipImageFile(file);
    },
    [importPipImageFile],
  );

  const saveCutoutToSharedLibrary = useCallback(
    async (result: StickerResult) => {
      const outlineWidth = result.postProcessOptions?.outlineWidthPx ?? 8;
      const outlineColor = result.postProcessOptions?.outlineColor ?? '#FFFFFF';
      const record: SavedCutoutRecord = {
        id: `cut_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        createdAt: Date.now(),
        pngBlob: result.rawPngBlob ?? result.blob,
        outlinedBlob: result.blob,
        width: result.width,
        height: result.height,
        outlineEnabled: outlineWidth > 0,
        outlineWidth,
        outlineColor,
      };
      try {
        await cutoutLibraryStore.saveCutout(record);
        await loadCutoutStickers();
      } catch {
        useVideoStore.getState().showToast('儲存至共用貼圖庫失敗，仍已加入時間軸', 'error');
      }
    },
    [loadCutoutStickers],
  );

  const deleteCutoutFromSharedLibrary = useCallback(
    async (id: string) => {
      try {
        await cutoutLibraryStore.deleteCutout(id);
        setCutoutStickers((prev) => prev.filter((item) => item.id !== id));
        useVideoStore.getState().showToast('已從共用去背貼圖庫移除');
      } catch {
        useVideoStore.getState().showToast('移除貼圖失敗', 'error');
      }
    },
    [],
  );

  const importBuiltinAudioPreset = useCallback(
    async (presetId: string) => {
      const file = generateBuiltinAudioWavFile(presetId);
      await importAudioFile(file);
    },
    [importAudioFile],
  );

  return {
    isImporting,
    cutoutStickers,
    sharedBgmList,
    vaultPhotos,
    reloadCutoutStickers: loadCutoutStickers,
    reloadSharedBgm,
    importSharedBgm,
    deleteSharedBgm,
    readSharedBgmBlobUrl,
    importBuiltinAudioPreset,
    importPipVideoFile,
    importPipImageFile,
    importPipFromVaultPhoto,
    saveCutoutToSharedLibrary,
    deleteCutoutFromSharedLibrary,
    loadOrInitVideoProject,
    readStickerImageFileAsDataUrl,
    importVideoFiles,
    importAudioFile,
    startExport,
    cancelExport,
    resolvePreferredExportBackend,
    isStreamSaveSupported,
  };
}
