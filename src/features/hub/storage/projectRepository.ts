import { idbStorageAdapter } from '../../../storage/idbStorageAdapter';
import type { DraftMetadata } from '../../../types/storage';
import type {
  HubAspectRatioId,
  ProjectKind,
  StudioProjectMeta,
  StudioProjectRecord,
} from '../types/project.types';

export const PROJECTS_DB_NAME = 'ca_studio_projects_db';
export const PROJECTS_DB_VERSION = 2;
export const PROJECTS_STORE_NAME = 'projects';
export const MEDIA_FALLBACK_STORE_NAME = 'media_blobs_fallback';
export const SHARED_BGM_STORE_NAME = 'shared_bgm';

const VALID_KINDS = new Set<ProjectKind>(['photo', 'video', 'audio', 'slides']);
const VALID_RATIOS = new Set<HubAspectRatioId>(['9:16', '16:9', '4:5', '4:3', '1:1', 'original']);

export interface PhotoDraftsBridge {
  listDrafts(): Promise<DraftMetadata[]>;
  deleteDraft(id: string): Promise<void>;
}

export interface ProjectRepository {
  listRecent(): Promise<StudioProjectMeta[]>;
  getById(id: string): Promise<StudioProjectRecord | null>;
  upsert(record: StudioProjectRecord): Promise<void>;
  remove(id: string, kind?: ProjectKind): Promise<void>;
}

export interface CreateProjectRepositoryOptions {
  /** Inject custom photo bridge or null to disable bridging in isolated unit tests */
  photoDraftsBridge?: PhotoDraftsBridge | null;
  /** Force in-memory storage (useful for deterministic unit tests) */
  forceMemory?: boolean;
}

let sharedDbPromise: Promise<IDBDatabase | null> | null = null;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

export function openProjectsDatabase(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  if (sharedDbPromise) return sharedDbPromise;

  sharedDbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = indexedDB.open(PROJECTS_DB_NAME, PROJECTS_DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(PROJECTS_STORE_NAME)) {
          const projectStore = db.createObjectStore(PROJECTS_STORE_NAME, { keyPath: 'id' });
          projectStore.createIndex('by_updatedAt', 'updatedAt', { unique: false });
        }
        if (!db.objectStoreNames.contains(MEDIA_FALLBACK_STORE_NAME)) {
          const mediaStore = db.createObjectStore(MEDIA_FALLBACK_STORE_NAME, {
            keyPath: 'assetId',
          });
          mediaStore.createIndex('by_projectId', 'projectId', { unique: false });
        }
        if (!db.objectStoreNames.contains(SHARED_BGM_STORE_NAME)) {
          const bgmStore = db.createObjectStore(SHARED_BGM_STORE_NAME, { keyPath: 'id' });
          bgmStore.createIndex('by_createdAt', 'createdAt', { unique: false });
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          sharedDbPromise = null;
        };
        resolve(db);
      };

      request.onerror = () => {
        sharedDbPromise = null;
        resolve(null);
      };

      request.onblocked = () => {
        sharedDbPromise = null;
        resolve(null);
      };
    } catch {
      sharedDbPromise = null;
      resolve(null);
    }
  });

  return sharedDbPromise;
}

export function isValidProjectMeta(raw: unknown): raw is StudioProjectMeta {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || obj.id.trim().length === 0) return false;
  if (typeof obj.kind !== 'string' || !VALID_KINDS.has(obj.kind as ProjectKind)) return false;
  if (typeof obj.title !== 'string') return false;
  if (obj.thumbnailDataUrl !== null && typeof obj.thumbnailDataUrl !== 'string') return false;
  if (obj.durationMs !== null && (typeof obj.durationMs !== 'number' || !Number.isFinite(obj.durationMs))) {
    return false;
  }
  if (typeof obj.aspectRatio !== 'string' || !VALID_RATIOS.has(obj.aspectRatio as HubAspectRatioId)) {
    return false;
  }
  if (typeof obj.createdAt !== 'number' || !Number.isFinite(obj.createdAt)) return false;
  if (typeof obj.updatedAt !== 'number' || !Number.isFinite(obj.updatedAt)) return false;
  if (obj.schemaVersion !== 1) return false;
  return true;
}

export function isValidProjectRecord(raw: unknown): raw is StudioProjectRecord {
  if (!isValidProjectMeta(raw)) return false;
  return 'payload' in raw;
}

function toMetaOnly(record: StudioProjectMeta): StudioProjectMeta {
  const base: StudioProjectMeta = {
    id: record.id,
    kind: record.kind,
    title: record.title.trim() || '未命名作品',
    thumbnailDataUrl: record.thumbnailDataUrl,
    durationMs: record.kind === 'photo' || record.kind === 'slides' ? null : record.durationMs,
    aspectRatio: record.aspectRatio,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    schemaVersion: 1,
  };
  if (
    record.kind === 'audio' &&
    typeof record.trackCount === 'number' &&
    Number.isFinite(record.trackCount) &&
    record.trackCount > 0
  ) {
    base.trackCount = Math.round(record.trackCount);
  }
  if (
    record.kind === 'slides' &&
    typeof record.slideCount === 'number' &&
    Number.isFinite(record.slideCount) &&
    record.slideCount > 0
  ) {
    base.slideCount = Math.round(record.slideCount);
  }
  return base;
}

function mapPhotoDraftToMeta(draft: DraftMetadata): StudioProjectMeta | null {
  if (!draft || typeof draft.id !== 'string' || !draft.id.trim()) return null;
  const ratio: HubAspectRatioId = VALID_RATIOS.has(draft.ratioId) ? draft.ratioId : '9:16';
  return {
    id: draft.id,
    kind: 'photo',
    title: (draft.title ?? '').trim() || '未命名作品',
    thumbnailDataUrl: typeof draft.thumbnailDataUrl === 'string' ? draft.thumbnailDataUrl : null,
    durationMs: null,
    aspectRatio: ratio,
    createdAt: Number.isFinite(draft.createdAt) ? draft.createdAt : Date.now(),
    updatedAt: Number.isFinite(draft.updatedAt) ? draft.updatedAt : Date.now(),
    schemaVersion: 1,
  };
}

function readAllFromIdb(db: IDBDatabase): Promise<unknown[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PROJECTS_STORE_NAME, 'readonly');
    const store = tx.objectStore(PROJECTS_STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
    req.onerror = () => reject(req.error ?? new Error('Failed to read projects from IndexedDB'));
  });
}

function getOneFromIdb(db: IDBDatabase, id: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PROJECTS_STORE_NAME, 'readonly');
    const store = tx.objectStore(PROJECTS_STORE_NAME);
    const req = store.get(id);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error ?? new Error('Failed to read project record'));
  });
}

function putOneToIdb(db: IDBDatabase, record: StudioProjectRecord): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PROJECTS_STORE_NAME, 'readwrite');
    const store = tx.objectStore(PROJECTS_STORE_NAME);
    store.put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to write project record'));
    tx.onabort = () => reject(tx.error ?? new Error('Project write transaction aborted'));
  });
}

function deleteOneFromIdb(db: IDBDatabase, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PROJECTS_STORE_NAME, 'readwrite');
    const store = tx.objectStore(PROJECTS_STORE_NAME);
    store.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete project record'));
    tx.onabort = () => reject(tx.error ?? new Error('Project delete transaction aborted'));
  });
}

export function createProjectRepository(
  options: CreateProjectRepositoryOptions = {},
): ProjectRepository {
  const memoryStore = new Map<string, StudioProjectRecord>();
  const forceMemory = options.forceMemory ?? false;
  const photoBridge: PhotoDraftsBridge | null =
    options.photoDraftsBridge === undefined ? idbStorageAdapter : options.photoDraftsBridge;

  const getDb = async (): Promise<IDBDatabase | null> => {
    if (forceMemory) return null;
    return openProjectsDatabase();
  };

  return {
    async listRecent(): Promise<StudioProjectMeta[]> {
      const merged = new Map<string, StudioProjectMeta>();

      // 1. Read native Hub / Video projects from IndexedDB (or memory fallback)
      let rawRecords: unknown[];
      const db = await getDb();
      if (db) {
        try {
          rawRecords = await readAllFromIdb(db);
        } catch {
          rawRecords = Array.from(memoryStore.values());
        }
      } else {
        rawRecords = Array.from(memoryStore.values());
      }

      for (const raw of rawRecords) {
        if (!isValidProjectMeta(raw)) continue;
        const meta = toMetaOnly(raw);
        merged.set(meta.id, meta);
      }

      // 2. Bidirectional bridge: merge existing Photo Studio drafts (zero data loss)
      if (photoBridge) {
        try {
          const photoDrafts = await photoBridge.listDrafts();
          for (const draft of photoDrafts) {
            const meta = mapPhotoDraftToMeta(draft);
            if (!meta) continue;
            const existing = merged.get(meta.id);
            if (!existing || meta.updatedAt >= existing.updatedAt) {
              merged.set(meta.id, meta);
            }
          }
        } catch {
          // Photo bridge unavailable — still return available projects without failing Hub
        }
      }

      return Array.from(merged.values()).sort((a, b) => b.updatedAt - a.updatedAt);
    },

    async getById(id: string): Promise<StudioProjectRecord | null> {
      if (!id.trim()) return null;
      const db = await getDb();
      let raw: unknown;
      if (db) {
        try {
          raw = await getOneFromIdb(db, id);
        } catch {
          raw = memoryStore.get(id) ?? null;
        }
      } else {
        raw = memoryStore.get(id) ?? null;
      }

      if (!isValidProjectRecord(raw)) return null;
      return {
        ...toMetaOnly(raw),
        payload: raw.payload,
      };
    },

    async upsert(record: StudioProjectRecord): Promise<void> {
      const sanitized: StudioProjectRecord = {
        ...toMetaOnly(record),
        title: record.title.trim().slice(0, 48) || '未命名作品',
        payload: record.payload,
      };

      const db = await getDb();
      if (db) {
        try {
          await putOneToIdb(db, sanitized);
          return;
        } catch {
          // Fall through to memory fallback if IDB write fails
        }
      }
      memoryStore.set(sanitized.id, sanitized);
    },

    async remove(id: string, kind?: ProjectKind): Promise<void> {
      if (!id.trim()) return;

      const db = await getDb();
      if (db) {
        try {
          await deleteOneFromIdb(db, id);
        } catch {
          memoryStore.delete(id);
        }
      } else {
        memoryStore.delete(id);
      }

      if (photoBridge && (kind === 'photo' || kind === undefined)) {
        try {
          await photoBridge.deleteDraft(id);
        } catch {
          // Non-fatal if draft did not exist in photo store
        }
      }
    },
  };
}

export const projectRepository = createProjectRepository();
