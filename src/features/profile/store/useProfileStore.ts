import { create } from 'zustand';
import {
  studioAssetVault,
  type StudioAssetVault,
} from '../../hub/storage/studioAssetVault';
import {
  createDefaultCreatorProfile,
  MAX_PINNED_PROJECTS,
  sanitizeCreatorProfile,
} from '../engine/profileSanitizer';
import {
  profileRepository,
  type ProfileRepository,
} from '../storage/profileRepository';
import type {
  CreatorAssetSnapshot,
  CreatorProfile,
  CreatorStorageStats,
  ProfileSaveStatus,
} from '../types/profile.types';

export interface ProfileStoreState {
  profile: CreatorProfile;
  hasLoaded: boolean;
  isLoading: boolean;
  saveStatus: ProfileSaveStatus;
  lastError: string | null;
  assets: CreatorAssetSnapshot;
  isLoadingAssets: boolean;
  storageStats: CreatorStorageStats;
}

export interface ProfileStoreActions {
  loadProfile: () => Promise<void>;
  saveProfile: (patch: Partial<CreatorProfile>) => Promise<boolean>;
  togglePinProject: (projectId: string) => Promise<void>;
  resetProfile: () => Promise<boolean>;
  loadAssetsAndStorage: () => Promise<void>;
  clearError: () => void;
}

export type ProfileStore = ProfileStoreState & ProfileStoreActions;

let activeProfileRepo: ProfileRepository = profileRepository;
let activeAssetVault: StudioAssetVault = studioAssetVault;

export function configureProfileRepository(repo: ProfileRepository): void {
  activeProfileRepo = repo;
}

export function configureProfileAssetVault(vault: StudioAssetVault): void {
  activeAssetVault = vault;
}

const EMPTY_ASSETS: CreatorAssetSnapshot = {
  stickers: [],
  photos: [],
  videos: [],
  audio: [],
};

async function readBrowserStorageStats(): Promise<CreatorStorageStats> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.estimate !== 'function'
  ) {
    return { totalBytesUsed: null, quotaBytes: null };
  }
  try {
    const estimate = await navigator.storage.estimate();
    const usage =
      typeof estimate.usage === 'number' && Number.isFinite(estimate.usage)
        ? estimate.usage
        : null;
    const quota =
      typeof estimate.quota === 'number' && Number.isFinite(estimate.quota)
        ? estimate.quota
        : null;
    return { totalBytesUsed: usage, quotaBytes: quota };
  } catch {
    return { totalBytesUsed: null, quotaBytes: null };
  }
}

export const useProfileStore = create<ProfileStore>((set, get) => ({
  profile: createDefaultCreatorProfile(),
  hasLoaded: false,
  isLoading: false,
  saveStatus: 'idle',
  lastError: null,
  assets: EMPTY_ASSETS,
  isLoadingAssets: false,
  storageStats: { totalBytesUsed: null, quotaBytes: null },

  loadProfile: async () => {
    set({ isLoading: true, lastError: null });
    try {
      const loaded = await activeProfileRepo.load();
      set({
        profile: loaded,
        hasLoaded: true,
        isLoading: false,
      });
    } catch {
      set({
        hasLoaded: true,
        isLoading: false,
        lastError: '無法讀取個人檔案，已暫時使用預設創作者資料。',
      });
    }
  },

  saveProfile: async (patch) => {
    const nextProfile = sanitizeCreatorProfile({
      ...get().profile,
      ...patch,
      updatedAt: Date.now(),
      schemaVersion: 1,
    });

    set({
      profile: nextProfile,
      saveStatus: 'saving',
      lastError: null,
    });

    const result = await activeProfileRepo.save(nextProfile);
    if (!result.ok) {
      set({
        saveStatus: 'error',
        lastError: result.error.message,
      });
      return false;
    }

    set({
      profile: result.value,
      hasLoaded: true,
      saveStatus: 'saved',
      lastError: null,
    });
    return true;
  },

  togglePinProject: async (projectId) => {
    const trimmed = projectId.trim();
    if (!trimmed) return;

    const currentIds = get().profile.pinnedProjectIds;
    const exists = currentIds.includes(trimmed);
    const nextIds = exists
      ? currentIds.filter((id) => id !== trimmed)
      : [trimmed, ...currentIds].slice(0, MAX_PINNED_PROJECTS);

    await get().saveProfile({ pinnedProjectIds: nextIds });
  },

  resetProfile: async () => {
    set({ saveStatus: 'saving', lastError: null });
    const result = await activeProfileRepo.reset();
    if (!result.ok) {
      set({
        saveStatus: 'error',
        lastError: result.error.message,
      });
      return false;
    }
    set({
      profile: result.value,
      hasLoaded: true,
      saveStatus: 'saved',
      lastError: null,
    });
    return true;
  },

  loadAssetsAndStorage: async () => {
    set({ isLoadingAssets: true });
    try {
      const [stickers, photos, videos, audio, storageStats] = await Promise.all([
        activeAssetVault.listByCategory('stickers').catch(() => []),
        activeAssetVault.listByCategory('photos').catch(() => []),
        activeAssetVault.listByCategory('videos').catch(() => []),
        activeAssetVault.listByCategory('audio').catch(() => []),
        readBrowserStorageStats(),
      ]);
      set({
        assets: { stickers, photos, videos, audio },
        storageStats,
        isLoadingAssets: false,
      });
    } catch {
      set({ isLoadingAssets: false });
    }
  },

  clearError: () => set({ lastError: null }),
}));
