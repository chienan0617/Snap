import { cutoutLibraryStore } from '../../../storage/cutoutLibraryStore';
import { idbStorageAdapter } from '../../../storage/idbStorageAdapter';
import {
  MEDIA_FALLBACK_STORE_NAME,
  openProjectsDatabase,
  projectRepository,
} from './projectRepository';
import { sharedBgmRepository } from './sharedBgmRepository';

export type StudioAssetCategory = 'stickers' | 'photos' | 'videos' | 'audio';

export interface StudioAssetItem {
  id: string;
  category: StudioAssetCategory;
  title: string;
  thumbnailUrl: string | null;
  mimeType: string;
  durationMs?: number;
  /** Underlying OPFS / vault media identifier for persistence across reloads */
  mediaAssetId: string;
  /** Owning project ID when referencing OPFS media from a Video Studio project */
  sourceProjectId?: string;
  resolveMediaUrl: () => Promise<string | null>;
}

export interface StudioAssetVault {
  listByCategory(category: StudioAssetCategory): Promise<StudioAssetItem[]>;
}

const OPFS_ROOT_DIR = 'ca_studio_media';

interface FallbackBlobRecord {
  assetId: string;
  projectId: string;
  name: string;
  type: string;
  blob: Blob;
}

interface VideoClipRef {
  mediaAssetId?: unknown;
  fileName?: unknown;
  sourceDurationMs?: unknown;
  thumbnails?: unknown;
}

function blobToDataUrl(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    } catch {
      resolve(null);
    }
  });
}

async function readOpfsOrFallbackBlob(
  projectId: string,
  assetId: string,
): Promise<Blob | null> {
  // 1. Try OPFS primary path: ca_studio_media/<projectId>/<assetId>.bin
  if (
    typeof navigator !== 'undefined' &&
    navigator.storage &&
    typeof navigator.storage.getDirectory === 'function'
  ) {
    try {
      const root = await navigator.storage.getDirectory();
      const mediaDir = await root.getDirectoryHandle(OPFS_ROOT_DIR, { create: false });
      const projectDir = await mediaDir.getDirectoryHandle(projectId, { create: false });
      const fileHandle = await projectDir.getFileHandle(`${assetId}.bin`, { create: false });
      return await fileHandle.getFile();
    } catch {
      // Fall through to IndexedDB fallback
    }
  }

  // 2. Try IndexedDB fallback store
  const db = await openProjectsDatabase();
  if (db && db.objectStoreNames.contains(MEDIA_FALLBACK_STORE_NAME)) {
    try {
      const rec = await new Promise<FallbackBlobRecord | null>((resolve, reject) => {
        const tx = db.transaction(MEDIA_FALLBACK_STORE_NAME, 'readonly');
        const req = tx.objectStore(MEDIA_FALLBACK_STORE_NAME).get(assetId);
        req.onsuccess = () => resolve((req.result as FallbackBlobRecord | undefined) ?? null);
        req.onerror = () => reject(req.error ?? new Error('Failed to read fallback blob'));
      });
      if (rec?.blob) return rec.blob;
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Resolves a persisted cross-studio or slide-local media reference back to a playable/renderable URL.
 * Returns null cleanly when the original media was removed (EC-06).
 */
export async function resolveStudioMediaUrl(params: {
  origin: 'vault-sticker' | 'vault-photo' | 'vault-video' | 'vault-audio' | 'slides-opfs';
  mediaAssetId: string;
  sourceProjectId?: string;
}): Promise<string | null> {
  const { origin, mediaAssetId, sourceProjectId } = params;

  if (origin === 'vault-sticker') {
    try {
      const cutouts = await cutoutLibraryStore.listCutouts();
      const found = cutouts.find((c) => c.id === mediaAssetId);
      if (!found) return null;
      const blob = found.outlineEnabled ? found.outlinedBlob : found.pngBlob;
      return await blobToDataUrl(blob);
    } catch {
      return null;
    }
  }

  if (origin === 'vault-photo') {
    try {
      const draft = await idbStorageAdapter.getDraft(mediaAssetId);
      if (!draft) return null;
      return draft.thumbnailDataUrl;
    } catch {
      return null;
    }
  }

  if (origin === 'vault-audio') {
    try {
      const list = await sharedBgmRepository.list();
      const found = list.find((item) => item.id === mediaAssetId);
      if (!found) return null;
      const blob = await sharedBgmRepository.readBlob(found);
      if (!blob) return null;
      return URL.createObjectURL(blob);
    } catch {
      return null;
    }
  }

  if ((origin === 'vault-video' || origin === 'slides-opfs') && sourceProjectId) {
    const blob = await readOpfsOrFallbackBlob(sourceProjectId, mediaAssetId);
    if (!blob) return null;
    return URL.createObjectURL(blob);
  }

  return null;
}

export function createStudioAssetVault(): StudioAssetVault {
  return {
    async listByCategory(category: StudioAssetCategory): Promise<StudioAssetItem[]> {
      if (category === 'stickers') {
        try {
          const cutouts = await cutoutLibraryStore.listCutouts();
          const items = await Promise.all(
            cutouts.map(async (cutout, idx): Promise<StudioAssetItem> => {
              const targetBlob = cutout.outlineEnabled ? cutout.outlinedBlob : cutout.pngBlob;
              const dataUrl = await blobToDataUrl(targetBlob);
              return {
                id: `sticker_${cutout.id}`,
                mediaAssetId: cutout.id,
                category: 'stickers',
                title: `去背貼圖 #${cutouts.length - idx}`,
                thumbnailUrl: dataUrl,
                mimeType: 'image/png',
                resolveMediaUrl: async () => dataUrl ?? (await blobToDataUrl(targetBlob)),
              };
            }),
          );
          return items;
        } catch {
          return [];
        }
      }

      if (category === 'photos') {
        try {
          const drafts = await idbStorageAdapter.listDrafts();
          return drafts
            .filter((d) => Boolean(d.thumbnailDataUrl))
            .map((draft): StudioAssetItem => ({
              id: `photo_${draft.id}`,
              mediaAssetId: draft.id,
              category: 'photos',
              title: draft.title || '修圖作品',
              thumbnailUrl: draft.thumbnailDataUrl,
              mimeType: 'image/jpeg',
              resolveMediaUrl: async () => draft.thumbnailDataUrl,
            }));
        } catch {
          return [];
        }
      }

      if (category === 'videos') {
        try {
          const recent = await projectRepository.listRecent();
          const videoProjects = recent.filter((p) => p.kind === 'video');
          const seenKeys = new Set<string>();
          const items: StudioAssetItem[] = [];

          for (const meta of videoProjects) {
            const full = await projectRepository.getById(meta.id);
            if (!full || !full.payload || typeof full.payload !== 'object') continue;
            const clipsRaw = (full.payload as { clips?: unknown }).clips;
            if (!Array.isArray(clipsRaw)) continue;

            for (const rawClip of clipsRaw as VideoClipRef[]) {
              if (typeof rawClip?.mediaAssetId !== 'string' || !rawClip.mediaAssetId.trim()) {
                continue;
              }
              const dedupeKey = `${meta.id}:${rawClip.mediaAssetId}`;
              if (seenKeys.has(dedupeKey)) continue;
              seenKeys.add(dedupeKey);

              const thumbs = Array.isArray(rawClip.thumbnails)
                ? rawClip.thumbnails.filter((t): t is string => typeof t === 'string')
                : [];
              const durationMs =
                typeof rawClip.sourceDurationMs === 'number' && Number.isFinite(rawClip.sourceDurationMs)
                  ? rawClip.sourceDurationMs
                  : meta.durationMs ?? undefined;
              const assetId = rawClip.mediaAssetId;

              items.push({
                id: `video_${meta.id}_${assetId}`,
                mediaAssetId: assetId,
                sourceProjectId: meta.id,
                category: 'videos',
                title:
                  typeof rawClip.fileName === 'string' && rawClip.fileName.trim()
                    ? rawClip.fileName.trim()
                    : meta.title || '影片素材',
                thumbnailUrl: thumbs[0] ?? meta.thumbnailDataUrl,
                mimeType: 'video/mp4',
                durationMs,
                resolveMediaUrl: async () => {
                  const blob = await readOpfsOrFallbackBlob(meta.id, assetId);
                  return blob ? URL.createObjectURL(blob) : null;
                },
              });
            }
          }

          return items;
        } catch {
          return [];
        }
      }

      // category === 'audio'
      try {
        const records = await sharedBgmRepository.list();
        return records.map((rec): StudioAssetItem => ({
          id: `audio_${rec.id}`,
          mediaAssetId: rec.id,
          category: 'audio',
          title: rec.title,
          thumbnailUrl: null,
          mimeType: rec.mimeType,
          durationMs: rec.durationMs,
          resolveMediaUrl: async () => {
            const blob = await sharedBgmRepository.readBlob(rec);
            return blob ? URL.createObjectURL(blob) : null;
          },
        }));
      } catch {
        return [];
      }
    },
  };
}

export const studioAssetVault = createStudioAssetVault();
