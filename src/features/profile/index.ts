export { CreatorProfilePage, type CreatorProfilePageProps } from './components/CreatorProfilePage';
export {
  createDefaultCreatorProfile,
  formatSocialDisplayUrl,
  formatStorageBytes,
  getCreatorInitials,
  getSocialPlatformMeta,
  normalizeSocialUrl,
  sanitizeCreatorProfile,
  sanitizeHandle,
  sanitizeTags,
  SOCIAL_PLATFORM_OPTIONS,
} from './engine/profileSanitizer';
export { processProfileImageFile } from './engine/imageProcessor';
export {
  createProfileRepository,
  PROFILE_DB_NAME,
  PROFILE_RECORD_KEY,
  PROFILE_STORE_NAME,
  profileRepository,
  type ProfileRepository,
} from './storage/profileRepository';
export {
  configureProfileAssetVault,
  configureProfileRepository,
  useProfileStore,
  type ProfileStore,
  type ProfileStoreActions,
  type ProfileStoreState,
} from './store/useProfileStore';
export type {
  AssetVaultTab,
  CreatorAssetSnapshot,
  CreatorProfile,
  CreatorStorageStats,
  PortfolioFilterTab,
  ProfileError,
  ProfileErrorCode,
  ProfileResult,
  ProfileSaveStatus,
  ProfileSocialLink,
  SocialPlatform,
} from './types/profile.types';
