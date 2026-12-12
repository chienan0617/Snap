import { sanitizeAdjustmentParams } from '../engine/mathUtils';
import type {
  AdjustmentError,
  AdjustmentParams,
  AdjustmentPreset,
  Result,
} from '../types/adjustment.types';

export const PRESET_DB_NAME = 'ca_studio_adjustments_db';
export const PRESET_DB_VERSION = 1;
export const PRESET_STORE_NAME = 'presets';
export const PRESET_LS_KEY = 'ca_studio:adjustment_presets:v1';
export const MAX_ADJUSTMENT_PRESETS = 50;
export const MAX_PRESET_NAME_LENGTH = 32;

export interface PresetRepository {
  list(): Promise<Result<AdjustmentPreset[]>>;
  save(name: string, params: AdjustmentParams): Promise<Result<AdjustmentPreset>>;
  remove(id: string): Promise<Result<void>>;
}

export interface PresetRepositoryOptions {
  /** Force LocalStorage fallback (used when IndexedDB is unavailable or for deterministic tests) */
  indexedDbFactory?: IDBFactory | null;
  localStorageRef?: Storage | null;
}

function makeError(
  code: AdjustmentError['code'],
  message: string,
  recoverable = true,
): Result<never> {
  return { ok: false, error: { code, message, recoverable } };
}

function generatePresetId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `preset_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function validatePresetName(rawName: string): Result<string> {
  const trimmed = rawName.trim();
  if (trimmed.length === 0) {
    return makeError('PRESET_VALIDATION_FAILED', '請輸入配方名稱（不可為空白）');
  }
  if (trimmed.length > MAX_PRESET_NAME_LENGTH) {
    return makeError(
      'PRESET_VALIDATION_FAILED',
      `配方名稱上限為 ${MAX_PRESET_NAME_LENGTH} 字元`,
    );
  }
  return { ok: true, value: trimmed };
}

function parseStoredPreset(raw: unknown): AdjustmentPreset | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  if (typeof record.id !== 'string' || record.id.trim() === '') return null;
  if (typeof record.name !== 'string') return null;
  const trimmedName = record.name.trim();
  if (trimmedName.length === 0 || trimmedName.length > MAX_PRESET_NAME_LENGTH) return null;

  const createdAt =
    typeof record.createdAt === 'number' && Number.isFinite(record.createdAt)
      ? record.createdAt
      : Date.now();
  const updatedAt =
    typeof record.updatedAt === 'number' && Number.isFinite(record.updatedAt)
      ? record.updatedAt
      : createdAt;

  const params = sanitizeAdjustmentParams(
    (record.params && typeof record.params === 'object'
      ? (record.params as Record<string, unknown>)
      : null) ?? {},
  );

  return {
    id: record.id,
    name: trimmedName,
    params,
    createdAt,
    updatedAt,
    schemaVersion: 1,
  };
}

function sortPresetsDescending(list: AdjustmentPreset[]): AdjustmentPreset[] {
  return [...list].sort((a, b) => b.updatedAt - a.updatedAt);
}

function openPresetDatabase(idbFactory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = idbFactory.open(PRESET_DB_NAME, PRESET_DB_VERSION);
    } catch (err) {
      reject(err);
      return;
    }

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PRESET_STORE_NAME)) {
        const store = db.createObjectStore(PRESET_STORE_NAME, { keyPath: 'id' });
        store.createIndex('by_updatedAt', 'updatedAt', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
    request.onblocked = () => reject(new Error('IndexedDB open blocked'));
  });
}

function idbGetAllPresets(db: IDBDatabase): Promise<AdjustmentPreset[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PRESET_STORE_NAME, 'readonly');
    const store = tx.objectStore(PRESET_STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const rawItems = Array.isArray(req.result) ? req.result : [];
      const parsed: AdjustmentPreset[] = [];
      for (const item of rawItems) {
        const valid = parseStoredPreset(item);
        if (valid) parsed.push(valid);
      }
      resolve(sortPresetsDescending(parsed));
    };
    req.onerror = () => reject(req.error ?? new Error('IndexedDB read failed'));
  });
}

function idbPutPreset(db: IDBDatabase, preset: AdjustmentPreset): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PRESET_STORE_NAME, 'readwrite');
    tx.objectStore(PRESET_STORE_NAME).put(preset);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write aborted'));
  });
}

function idbDeletePreset(db: IDBDatabase, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PRESET_STORE_NAME, 'readwrite');
    tx.objectStore(PRESET_STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB delete failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB delete aborted'));
  });
}

function readLocalStoragePresets(storage: Storage | null): Result<AdjustmentPreset[]> {
  if (!storage) {
    return makeError('STORAGE_UNAVAILABLE', '目前瀏覽器封鎖了本地儲存空間');
  }
  try {
    const raw = storage.getItem(PRESET_LS_KEY);
    if (!raw) return { ok: true, value: [] };
    const parsedJson: unknown = JSON.parse(raw);
    if (!Array.isArray(parsedJson)) {
      storage.setItem(PRESET_LS_KEY, '[]');
      return { ok: true, value: [] };
    }
    const valid: AdjustmentPreset[] = [];
    for (const item of parsedJson) {
      const preset = parseStoredPreset(item);
      if (preset) valid.push(preset);
    }
    return { ok: true, value: sortPresetsDescending(valid) };
  } catch {
    // Recover cleanly from corrupt JSON instead of throwing
    try {
      storage.setItem(PRESET_LS_KEY, '[]');
    } catch {
      return makeError('STORAGE_UNAVAILABLE', '無法重設損壞的本地配方儲存空間');
    }
    return { ok: true, value: [] };
  }
}

function writeLocalStoragePresets(
  storage: Storage | null,
  presets: AdjustmentPreset[],
): Result<void> {
  if (!storage) {
    return makeError('STORAGE_UNAVAILABLE', '目前瀏覽器封鎖了本地儲存空間');
  }
  try {
    storage.setItem(PRESET_LS_KEY, JSON.stringify(presets));
    return { ok: true, value: undefined };
  } catch {
    return makeError('STORAGE_UNAVAILABLE', '本地儲存空間已滿或受瀏覽器限制');
  }
}

export function createPresetRepository(
  options?: PresetRepositoryOptions,
): PresetRepository {
  const resolveIdbFactory = (): IDBFactory | null => {
    if (options && 'indexedDbFactory' in options) {
      return options.indexedDbFactory ?? null;
    }
    return typeof indexedDB !== 'undefined' ? indexedDB : null;
  };

  const resolveLocalStorage = (): Storage | null => {
    if (options && 'localStorageRef' in options) {
      return options.localStorageRef ?? null;
    }
    try {
      return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
    } catch {
      return null;
    }
  };

  let useFallbackOnly = false;

  const tryOpenDb = async (): Promise<IDBDatabase | null> => {
    if (useFallbackOnly) return null;
    const factory = resolveIdbFactory();
    if (!factory) {
      useFallbackOnly = true;
      return null;
    }
    try {
      return await openPresetDatabase(factory);
    } catch {
      useFallbackOnly = true;
      return null;
    }
  };

  const list = async (): Promise<Result<AdjustmentPreset[]>> => {
    const db = await tryOpenDb();
    if (db) {
      try {
        const items = await idbGetAllPresets(db);
        return { ok: true, value: items };
      } catch {
        useFallbackOnly = true;
      } finally {
        db.close();
      }
    }
    return readLocalStoragePresets(resolveLocalStorage());
  };

  const save = async (
    name: string,
    params: AdjustmentParams,
  ): Promise<Result<AdjustmentPreset>> => {
    const nameRes = validatePresetName(name);
    if (!nameRes.ok) return nameRes;

    const existingRes = await list();
    if (!existingRes.ok) return existingRes;

    if (existingRes.value.length >= MAX_ADJUSTMENT_PRESETS) {
      return makeError(
        'PRESET_QUOTA_EXCEEDED',
        `自訂配方已達上限（${MAX_ADJUSTMENT_PRESETS} 組），請先刪除舊配方再儲存`,
      );
    }

    const now = Date.now();
    const preset: AdjustmentPreset = {
      id: generatePresetId(),
      name: nameRes.value,
      params: sanitizeAdjustmentParams(params),
      createdAt: now,
      updatedAt: now,
      schemaVersion: 1,
    };

    const db = await tryOpenDb();
    if (db) {
      try {
        await idbPutPreset(db, preset);
        return { ok: true, value: preset };
      } catch {
        useFallbackOnly = true;
      } finally {
        db.close();
      }
    }

    const storage = resolveLocalStorage();
    const nextList = sortPresetsDescending([preset, ...existingRes.value]);
    const writeRes = writeLocalStoragePresets(storage, nextList);
    if (!writeRes.ok) return writeRes;

    return { ok: true, value: preset };
  };

  const remove = async (id: string): Promise<Result<void>> => {
    const db = await tryOpenDb();
    if (db) {
      try {
        await idbDeletePreset(db, id);
        return { ok: true, value: undefined };
      } catch {
        useFallbackOnly = true;
      } finally {
        db.close();
      }
    }

    const storage = resolveLocalStorage();
    const existingRes = readLocalStoragePresets(storage);
    if (!existingRes.ok) return existingRes;

    const filtered = existingRes.value.filter((item) => item.id !== id);
    return writeLocalStoragePresets(storage, filtered);
  };

  return { list, save, remove };
}
