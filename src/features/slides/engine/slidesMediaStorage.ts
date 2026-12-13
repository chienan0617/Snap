import {
  MEDIA_FALLBACK_STORE_NAME,
  openProjectsDatabase,
} from '../../hub/storage/projectRepository';
import type { Result, SlidesError } from '../types/slides.types';

const OPFS_ROOT_DIR = 'ca_studio_media';
const MAX_SLIDE_MEDIA_BYTES = 250 * 1024 * 1024; // 250 MB guard for slide-local video/audio

interface FallbackMediaRecord {
  assetId: string;
  projectId: string;
  name: string;
  type: string;
  sizeBytes: number;
  blob: Blob;
}

export interface SavedSlideMedia {
  assetId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

const memoryMediaStore = new Map<string, { projectId: string; file: File }>();

function generateAssetId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `sm_${crypto.randomUUID()}`;
  }
  return `sm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

async function getOpfsRoot(): Promise<FileSystemDirectoryHandle | null> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.getDirectory !== 'function'
  ) {
    return null;
  }
  try {
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(OPFS_ROOT_DIR, { create: true });
  } catch {
    return null;
  }
}

function idbPutMedia(db: IDBDatabase, record: FallbackMediaRecord): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_FALLBACK_STORE_NAME, 'readwrite');
    tx.objectStore(MEDIA_FALLBACK_STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to store slide media fallback'));
  });
}

function idbDeleteProjectMedia(db: IDBDatabase, projectId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_FALLBACK_STORE_NAME, 'readwrite');
    const store = tx.objectStore(MEDIA_FALLBACK_STORE_NAME);
    const index = store.index('by_projectId');
    const req = index.openKeyCursor(IDBKeyRange.only(projectId));
    req.onsuccess = () => {
      const cursor = req.result;
      if (cursor) {
        store.delete(cursor.primaryKey);
        cursor.continue();
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete slide project media'));
  });
}

export async function saveSlideMediaFile(
  projectId: string,
  file: File,
): Promise<Result<SavedSlideMedia, SlidesError>> {
  if (file.size <= 0) {
    return {
      ok: false,
      error: {
        code: 'INVALID_ELEMENT_DATA',
        message: '選取的媒體檔案為空，無法插入投影片。',
        recoverable: true,
      },
    };
  }
  if (file.size > MAX_SLIDE_MEDIA_BYTES) {
    return {
      ok: false,
      error: {
        code: 'STORAGE_FAILED',
        message: '單一媒體檔案不可超過 250MB，請壓縮後再插入。',
        recoverable: true,
      },
    };
  }

  const assetId = generateAssetId();
  const opfsRoot = await getOpfsRoot();

  if (opfsRoot) {
    try {
      const projectDir = await opfsRoot.getDirectoryHandle(projectId, { create: true });
      const fileHandle = await projectDir.getFileHandle(`${assetId}.bin`, { create: true });
      const writable = await fileHandle.createWritable();
      if (typeof file.stream === 'function') {
        await file.stream().pipeTo(writable);
      } else {
        await writable.write(file);
        await writable.close();
      }
      return {
        ok: true,
        value: {
          assetId,
          fileName: file.name || '未命名媒體',
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
        },
      };
    } catch {
      // Fall through to IndexedDB / memory fallback
    }
  }

  const db = await openProjectsDatabase();
  if (db && db.objectStoreNames.contains(MEDIA_FALLBACK_STORE_NAME)) {
    try {
      await idbPutMedia(db, {
        assetId,
        projectId,
        name: file.name || '未命名媒體',
        type: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        blob: file,
      });
      return {
        ok: true,
        value: {
          assetId,
          fileName: file.name || '未命名媒體',
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
        },
      };
    } catch {
      // Fall through to memory fallback
    }
  }

  memoryMediaStore.set(assetId, { projectId, file });
  return {
    ok: true,
    value: {
      assetId,
      fileName: file.name || '未命名媒體',
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
    },
  };
}

export async function readSlideMediaBlob(
  projectId: string,
  assetId: string,
): Promise<Blob | null> {
  const opfsRoot = await getOpfsRoot();
  if (opfsRoot) {
    try {
      const projectDir = await opfsRoot.getDirectoryHandle(projectId, { create: false });
      const fileHandle = await projectDir.getFileHandle(`${assetId}.bin`, { create: false });
      return await fileHandle.getFile();
    } catch {
      // Fall through
    }
  }

  const db = await openProjectsDatabase();
  if (db && db.objectStoreNames.contains(MEDIA_FALLBACK_STORE_NAME)) {
    try {
      const rec = await new Promise<FallbackMediaRecord | null>((resolve, reject) => {
        const tx = db.transaction(MEDIA_FALLBACK_STORE_NAME, 'readonly');
        const req = tx.objectStore(MEDIA_FALLBACK_STORE_NAME).get(assetId);
        req.onsuccess = () => resolve((req.result as FallbackMediaRecord | undefined) ?? null);
        req.onerror = () => reject(req.error ?? new Error('Failed to read slide media'));
      });
      if (rec?.blob) return rec.blob;
    } catch {
      // Fall through
    }
  }

  const mem = memoryMediaStore.get(assetId);
  return mem ? mem.file : null;
}

export async function deleteSlidesProjectMedia(projectId: string): Promise<void> {
  const opfsRoot = await getOpfsRoot();
  if (opfsRoot) {
    try {
      await opfsRoot.removeEntry(projectId, { recursive: true });
    } catch {
      // Directory may not exist
    }
  }

  const db = await openProjectsDatabase();
  if (db && db.objectStoreNames.contains(MEDIA_FALLBACK_STORE_NAME)) {
    try {
      await idbDeleteProjectMedia(db, projectId);
    } catch {
      // Best-effort cleanup
    }
  }

  for (const [assetId, entry] of memoryMediaStore.entries()) {
    if (entry.projectId === projectId) {
      memoryMediaStore.delete(assetId);
    }
  }
}

/**
 * Converts a local or pasted image file to a clean DataURL (downscaling oversized images
 * above maxEdge px to protect IndexedDB quota while keeping PNG alpha when transparent).
 */
export function imageFileToDataUrl(
  file: Blob,
  maxEdge = 1600,
): Promise<Result<{ dataUrl: string; width: number; height: number }, SlidesError>> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () =>
      resolve({
        ok: false,
        error: {
          code: 'INVALID_ELEMENT_DATA',
          message: '無法讀取圖片檔案，請確認格式為 PNG、JPG 或 WebP。',
          recoverable: true,
        },
      });
    reader.onload = () => {
      const rawUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawUrl) {
        resolve({
          ok: false,
          error: {
            code: 'INVALID_ELEMENT_DATA',
            message: '圖片資料解析失敗。',
            recoverable: true,
          },
        });
        return;
      }

      if (typeof Image === 'undefined' || typeof document === 'undefined') {
        resolve({ ok: true, value: { dataUrl: rawUrl, width: 800, height: 600 } });
        return;
      }

      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || 800;
        const h = img.naturalHeight || 600;
        const longest = Math.max(w, h);
        if (longest <= maxEdge) {
          resolve({ ok: true, value: { dataUrl: rawUrl, width: w, height: h } });
          return;
        }
        const scale = maxEdge / longest;
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));
        try {
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve({ ok: true, value: { dataUrl: rawUrl, width: w, height: h } });
            return;
          }
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const isPngLike = file.type === 'image/png' || file.type === 'image/webp';
          const outUrl = isPngLike
            ? canvas.toDataURL('image/png')
            : canvas.toDataURL('image/jpeg', 0.88);
          resolve({ ok: true, value: { dataUrl: outUrl, width: targetW, height: targetH } });
        } catch {
          resolve({ ok: true, value: { dataUrl: rawUrl, width: w, height: h } });
        }
      };
      img.onerror = () =>
        resolve({
          ok: false,
          error: {
            code: 'INVALID_ELEMENT_DATA',
            message: '瀏覽器無法解碼此圖片，請更換 PNG 或 JPEG 格式。',
            recoverable: true,
          },
        });
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Extracts a single lightweight JPEG poster frame & duration from a video ObjectURL.
 */
export function extractVideoPosterAndDuration(
  objectUrl: string,
): Promise<{ posterDataUrl: string | null; durationMs?: number }> {
  if (typeof document === 'undefined') {
    return Promise.resolve({ posterDataUrl: null });
  }
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    let settled = false;

    const finish = (res: { posterDataUrl: string | null; durationMs?: number }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.pause();
      video.removeAttribute('src');
      video.load();
      resolve(res);
    };

    const timer = setTimeout(() => finish({ posterDataUrl: null }), 4000);

    video.onloadeddata = () => {
      const durationMs =
        Number.isFinite(video.duration) && video.duration > 0
          ? Math.round(video.duration * 1000)
          : undefined;
      try {
        const w = Math.min(480, video.videoWidth || 480);
        const h = Math.max(
          120,
          Math.round((w * (video.videoHeight || 270)) / Math.max(1, video.videoWidth || 480)),
        );
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, w, h);
          finish({ posterDataUrl: canvas.toDataURL('image/jpeg', 0.72), durationMs });
          return;
        }
      } catch {
        // Ignore poster failure
      }
      finish({ posterDataUrl: null, durationMs });
    };

    video.onerror = () => finish({ posterDataUrl: null });
    video.src = objectUrl;
  });
}
