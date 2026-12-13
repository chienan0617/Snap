import type { StudioAssetItem } from '../../hub/storage/studioAssetVault';

export type SocialPlatform =
  | 'website'
  | 'instagram'
  | 'youtube'
  | 'x'
  | 'github'
  | 'email';

export interface ProfileSocialLink {
  id: string;
  platform: SocialPlatform;
  label: string;
  url: string;
}

export interface CreatorProfile {
  displayName: string;
  handle: string;
  roleTitle: string;
  location: string;
  bio: string;
  avatarDataUrl: string | null;
  coverDataUrl: string | null;
  coverAmbientHex: string | null;
  tags: string[];
  socialLinks: ProfileSocialLink[];
  pinnedProjectIds: string[];
  updatedAt: number;
  schemaVersion: 1;
}

export type ProfileErrorCode =
  | 'INVALID_IMAGE'
  | 'IMAGE_TOO_LARGE'
  | 'IMAGE_PROCESS_FAILED'
  | 'STORAGE_FAILED'
  | 'INVALID_URL';

export interface ProfileError {
  code: ProfileErrorCode;
  message: string;
}

export type ProfileResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: ProfileError };

export interface CreatorStorageStats {
  totalBytesUsed: number | null;
  quotaBytes: number | null;
}

export interface CreatorAssetSnapshot {
  stickers: StudioAssetItem[];
  photos: StudioAssetItem[];
  videos: StudioAssetItem[];
  audio: StudioAssetItem[];
}

export type ProfileSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export type PortfolioFilterTab = 'all' | 'pinned' | 'photo' | 'video' | 'audio' | 'slides';

export type AssetVaultTab = 'stickers' | 'audio' | 'photos';
