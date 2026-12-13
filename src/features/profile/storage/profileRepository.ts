import { createStore, del, get, set, type UseStore } from 'idb-keyval';
import {
  createDefaultCreatorProfile,
  sanitizeCreatorProfile,
} from '../engine/profileSanitizer';
import type { CreatorProfile, ProfileResult } from '../types/profile.types';

export const PROFILE_DB_NAME = 'ca-studio-profile-db';
export const PROFILE_STORE_NAME = 'creator_profile';
export const PROFILE_RECORD_KEY = 'ca_studio_creator_profile_v1';

export interface ProfileRepository {
  load(): Promise<CreatorProfile>;
  save(profile: CreatorProfile): Promise<ProfileResult<CreatorProfile>>;
  reset(): Promise<ProfileResult<CreatorProfile>>;
}

export interface CreateProfileRepositoryOptions {
  /** Force deterministic in-memory storage (for unit tests) */
  forceMemory?: boolean;
}

let cachedIdbStore: UseStore | null = null;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function getIdbStore(): UseStore | null {
  if (!hasIndexedDb()) return null;
  if (!cachedIdbStore) {
    cachedIdbStore = createStore(PROFILE_DB_NAME, PROFILE_STORE_NAME);
  }
  return cachedIdbStore;
}

function readFromLocalStorage(): unknown {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(PROFILE_RECORD_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function writeToLocalStorage(profile: CreatorProfile): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(PROFILE_RECORD_KEY, JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}

function removeFromLocalStorage(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(PROFILE_RECORD_KEY);
  } catch {
    // Non-fatal fallback cleanup
  }
}

export function createProfileRepository(
  options: CreateProfileRepositoryOptions = {},
): ProfileRepository {
  const forceMemory = options.forceMemory ?? false;
  let memoryProfile: CreatorProfile | null = null;

  return {
    async load(): Promise<CreatorProfile> {
      if (forceMemory) {
        return memoryProfile ? sanitizeCreatorProfile(memoryProfile) : createDefaultCreatorProfile();
      }

      const store = getIdbStore();
      if (store) {
        try {
          const stored = await get<unknown>(PROFILE_RECORD_KEY, store);
          if (stored) {
            const sanitized = sanitizeCreatorProfile(stored);
            memoryProfile = sanitized;
            return sanitized;
          }
        } catch {
          // Fall through to localStorage/memory fallback
        }
      }

      const fallbackRaw = readFromLocalStorage();
      if (fallbackRaw) {
        const sanitized = sanitizeCreatorProfile(fallbackRaw);
        memoryProfile = sanitized;
        return sanitized;
      }

      if (memoryProfile) {
        return sanitizeCreatorProfile(memoryProfile);
      }

      return createDefaultCreatorProfile();
    },

    async save(profile: CreatorProfile): Promise<ProfileResult<CreatorProfile>> {
      const sanitized = sanitizeCreatorProfile({
        ...profile,
        updatedAt: Date.now(),
        schemaVersion: 1,
      });

      memoryProfile = sanitized;

      if (forceMemory) {
        return { ok: true, value: sanitized };
      }

      const store = getIdbStore();
      if (store) {
        try {
          await set(PROFILE_RECORD_KEY, sanitized, store);
          return { ok: true, value: sanitized };
        } catch {
          // Try localStorage fallback before failing
          if (writeToLocalStorage(sanitized)) {
            return { ok: true, value: sanitized };
          }
          return {
            ok: false,
            error: {
              code: 'STORAGE_FAILED',
              message: '無法將個人檔案寫入本機儲存空間，請確認瀏覽器容量設定。',
            },
          };
        }
      }

      writeToLocalStorage(sanitized);
      return { ok: true, value: sanitized };
    },

    async reset(): Promise<ProfileResult<CreatorProfile>> {
      const defaults = createDefaultCreatorProfile();
      memoryProfile = defaults;

      if (forceMemory) {
        return { ok: true, value: defaults };
      }

      const store = getIdbStore();
      if (store) {
        try {
          await del(PROFILE_RECORD_KEY, store);
        } catch {
          return {
            ok: false,
            error: {
              code: 'STORAGE_FAILED',
              message: '重設個人檔案時發生錯誤，請稍後再試。',
            },
          };
        }
      }

      removeFromLocalStorage();
      return { ok: true, value: defaults };
    },
  };
}

export const profileRepository = createProfileRepository();
