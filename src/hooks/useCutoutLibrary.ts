import { useCallback, useEffect } from 'react';
import { blobToDataUrl } from '../engine/cutoutProcessor';
import { debugLogger, extractErrorInfo } from '../services/debugLogger';
import { fetchCutoutQuota } from '../services/photoStudioApi';
import { cutoutLibraryStore } from '../storage/cutoutLibraryStore';
import { useEditorStore } from '../store/useEditorStore';
import type { CutoutLibraryItem, SavedCutoutRecord } from '../types/cutout';

async function hydrateRecords(records: SavedCutoutRecord[]): Promise<CutoutLibraryItem[]> {
  const hydrated = await Promise.all(
    records.map(async (record) => {
      try {
        const previewDataUrl = await blobToDataUrl(record.outlinedBlob ?? record.pngBlob);
        return { ...record, previewDataUrl };
      } catch (err) {
        const info = extractErrorInfo(err);
        debugLogger.warn(
          'storage.cutoutLibrary',
          'hydrateRecord',
          `去背貼圖縮圖讀取失敗 (${record.id})`,
          `${info.name}: ${info.message}`,
        );
        return null;
      }
    }),
  );
  return hydrated.filter((item): item is CutoutLibraryItem => item !== null);
}

/**
 * Hydrates "我的去背貼圖" from IndexedDB on mount and fetches initial IP cutout quota.
 */
export function useCutoutLibrary() {
  const setCutoutLibrary = useEditorStore((s) => s.setCutoutLibrary);
  const setCutoutQuota = useEditorStore((s) => s.setCutoutQuota);

  const reloadLibrary = useCallback(async () => {
    try {
      const records = await cutoutLibraryStore.listCutouts();
      const hydrated = await hydrateRecords(records);
      setCutoutLibrary(hydrated);
    } catch (err) {
      const info = extractErrorInfo(err);
      debugLogger.error(
        'storage.cutoutLibrary',
        'listCutouts',
        '讀取本機去背貼圖庫失敗',
        `${info.name}: ${info.message}`,
      );
    }
  }, [setCutoutLibrary]);

  const refreshQuota = useCallback(async () => {
    const quota = await fetchCutoutQuota();
    if (quota) {
      setCutoutQuota(quota);
    }
  }, [setCutoutQuota]);

  useEffect(() => {
    void reloadLibrary();
    void refreshQuota();
  }, [reloadLibrary, refreshQuota]);

  const saveCutoutToLibrary = useCallback(
    async (record: SavedCutoutRecord) => {
      const updated = await cutoutLibraryStore.saveCutout(record);
      const hydrated = await hydrateRecords(updated);
      setCutoutLibrary(hydrated);
    },
    [setCutoutLibrary],
  );

  const removeCutoutFromLibrary = useCallback(
    async (id: string) => {
      await cutoutLibraryStore.deleteCutout(id);
      await reloadLibrary();
    },
    [reloadLibrary],
  );

  return {
    reloadLibrary,
    refreshQuota,
    saveCutoutToLibrary,
    removeCutoutFromLibrary,
  };
}
