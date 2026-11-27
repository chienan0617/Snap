import { useCallback, useEffect } from 'react';
import { blobToDataUrl } from '../engine/cutoutProcessor';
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
      } catch {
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
    } catch {
      // Ignore storage read failures gracefully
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
