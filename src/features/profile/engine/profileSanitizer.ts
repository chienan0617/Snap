import type {
  CreatorProfile,
  ProfileSocialLink,
  SocialPlatform,
} from '../types/profile.types';

export const MAX_DISPLAY_NAME_LENGTH = 36;
export const MAX_HANDLE_LENGTH = 24;
export const MAX_ROLE_TITLE_LENGTH = 48;
export const MAX_LOCATION_LENGTH = 40;
export const MAX_BIO_LENGTH = 280;
export const MAX_TAGS_COUNT = 6;
export const MAX_TAG_LENGTH = 18;
export const MAX_SOCIAL_LINKS = 6;
export const MAX_PINNED_PROJECTS = 8;

const VALID_PLATFORMS = new Set<SocialPlatform>([
  'website',
  'instagram',
  'youtube',
  'x',
  'github',
  'email',
]);

export interface SocialPlatformMeta {
  platform: SocialPlatform;
  label: string;
  placeholder: string;
}

export const SOCIAL_PLATFORM_OPTIONS: readonly SocialPlatformMeta[] = [
  { platform: 'website', label: '個人網站', placeholder: 'https://your-site.com' },
  { platform: 'instagram', label: 'Instagram', placeholder: 'https://instagram.com/username' },
  { platform: 'youtube', label: 'YouTube', placeholder: 'https://youtube.com/@channel' },
  { platform: 'x', label: 'X', placeholder: 'https://x.com/username' },
  { platform: 'github', label: 'GitHub', placeholder: 'https://github.com/username' },
  { platform: 'email', label: 'Email', placeholder: 'hello@example.com' },
];

export function getSocialPlatformMeta(platform: SocialPlatform): SocialPlatformMeta {
  return (
    SOCIAL_PLATFORM_OPTIONS.find((item) => item.platform === platform) ??
    SOCIAL_PLATFORM_OPTIONS[0]
  );
}

export function createDefaultCreatorProfile(now: number = Date.now()): CreatorProfile {
  return {
    displayName: 'CA 創作者',
    handle: 'ca_creator',
    roleTitle: '視覺與影音創作者',
    location: '台北, 台灣',
    bio: '在暗房裡打磨光影、節奏與聲音細節，記錄每一次本機創作的靈感與成品。',
    avatarDataUrl: null,
    coverDataUrl: null,
    coverAmbientHex: null,
    tags: ['照片調色', '短影音剪輯', '多軌混音'],
    socialLinks: [],
    pinnedProjectIds: [],
    updatedAt: now,
    schemaVersion: 1,
  };
}

export function sanitizeHandle(raw: string): string {
  const stripped = raw.trim().replace(/^@+/, '');
  const cleaned = stripped.replace(/[^a-zA-Z0-9._-]/g, '');
  return cleaned.slice(0, MAX_HANDLE_LENGTH);
}

export function sanitizeTags(tags: readonly string[]): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  for (const raw of tags) {
    if (typeof raw !== 'string') continue;
    const cleaned = raw.trim().replace(/^#+/, '').slice(0, MAX_TAG_LENGTH);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
    if (result.length >= MAX_TAGS_COUNT) break;
  }

  return result;
}

export function normalizeSocialUrl(
  platform: SocialPlatform,
  rawInput: string,
): { valid: boolean; normalizedUrl: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { valid: false, normalizedUrl: '' };
  }

  if (platform === 'email') {
    const emailCandidate = trimmed.replace(/^mailto:/i, '').trim();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailPattern.test(emailCandidate)) {
      return { valid: false, normalizedUrl: '' };
    }
    return { valid: true, normalizedUrl: `mailto:${emailCandidate}` };
  }

  // Reject dangerous or unsupported schemes upfront
  const schemeMatch = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    if (scheme !== 'http' && scheme !== 'https') {
      return { valid: false, normalizedUrl: '' };
    }
  }

  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, normalizedUrl: '' };
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return { valid: false, normalizedUrl: '' };
    }
    return { valid: true, normalizedUrl: parsed.toString() };
  } catch {
    return { valid: false, normalizedUrl: '' };
  }
}

export function formatSocialDisplayUrl(link: ProfileSocialLink): string {
  if (link.platform === 'email') {
    return link.url.replace(/^mailto:/i, '');
  }
  try {
    const parsed = new URL(link.url);
    const path = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/$/, '');
    return `${parsed.hostname.replace(/^www\./, '')}${path}`;
  } catch {
    return link.url;
  }
}

function sanitizeDataUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^data:image\/(png|jpeg|jpg|webp|avif);base64,/i.test(trimmed)) {
    return null;
  }
  return trimmed;
}

function sanitizeHexColor(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(trimmed)) return null;
  return trimmed;
}

function sanitizeSocialLinks(raw: unknown): ProfileSocialLink[] {
  if (!Array.isArray(raw)) return [];
  const result: ProfileSocialLink[] = [];
  const seenIds = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const platform: SocialPlatform =
      typeof obj.platform === 'string' && VALID_PLATFORMS.has(obj.platform as SocialPlatform)
        ? (obj.platform as SocialPlatform)
        : 'website';
    const rawUrl = typeof obj.url === 'string' ? obj.url : '';
    const { valid, normalizedUrl } = normalizeSocialUrl(platform, rawUrl);
    if (!valid) continue;

    const rawId = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `link_${result.length + 1}`;
    const id = seenIds.has(rawId) ? `${rawId}_${result.length + 1}` : rawId;
    seenIds.add(id);

    const defaultLabel = getSocialPlatformMeta(platform).label;
    const label =
      typeof obj.label === 'string' && obj.label.trim()
        ? obj.label.trim().slice(0, 24)
        : defaultLabel;

    result.push({ id, platform, label, url: normalizedUrl });
    if (result.length >= MAX_SOCIAL_LINKS) break;
  }

  return result;
}

function sanitizePinnedIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
    if (result.length >= MAX_PINNED_PROJECTS) break;
  }
  return result;
}

export function sanitizeCreatorProfile(raw: unknown): CreatorProfile {
  const defaults = createDefaultCreatorProfile();
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }

  const obj = raw as Record<string, unknown>;
  const displayName =
    typeof obj.displayName === 'string' && obj.displayName.trim().length > 0
      ? obj.displayName.trim().slice(0, MAX_DISPLAY_NAME_LENGTH)
      : defaults.displayName;

  const handle =
    typeof obj.handle === 'string' ? sanitizeHandle(obj.handle) : defaults.handle;

  const roleTitle =
    typeof obj.roleTitle === 'string'
      ? obj.roleTitle.trim().slice(0, MAX_ROLE_TITLE_LENGTH)
      : defaults.roleTitle;

  const location =
    typeof obj.location === 'string'
      ? obj.location.trim().slice(0, MAX_LOCATION_LENGTH)
      : defaults.location;

  const bio =
    typeof obj.bio === 'string' ? obj.bio.trim().slice(0, MAX_BIO_LENGTH) : defaults.bio;

  const avatarDataUrl = sanitizeDataUrl(obj.avatarDataUrl);
  const coverDataUrl = sanitizeDataUrl(obj.coverDataUrl);
  const coverAmbientHex = coverDataUrl ? sanitizeHexColor(obj.coverAmbientHex) : null;

  const tags = Array.isArray(obj.tags)
    ? sanitizeTags(obj.tags.filter((t): t is string => typeof t === 'string'))
    : defaults.tags;

  const socialLinks = sanitizeSocialLinks(obj.socialLinks);
  const pinnedProjectIds = sanitizePinnedIds(obj.pinnedProjectIds);
  const updatedAt =
    typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
      ? obj.updatedAt
      : defaults.updatedAt;

  return {
    displayName,
    handle,
    roleTitle,
    location,
    bio,
    avatarDataUrl,
    coverDataUrl,
    coverAmbientHex,
    tags,
    socialLinks,
    pinnedProjectIds,
    updatedAt,
    schemaVersion: 1,
  };
}

export function getCreatorInitials(displayName: string): string {
  const trimmed = displayName.trim();
  if (!trimmed) return 'CA';

  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    const first = Array.from(words[0])[0] ?? '';
    const second = Array.from(words[1])[0] ?? '';
    return `${first}${second}`.toUpperCase();
  }

  const chars = Array.from(trimmed);
  if (chars.length === 1) return chars[0].toUpperCase();
  // For CJK single token, return first character cleanly; for Latin, return first 2 chars
  const firstCode = chars[0].codePointAt(0) ?? 0;
  const isCjk = firstCode >= 0x4e00 && firstCode <= 0x9fff;
  if (isCjk) {
    return chars[0];
  }
  return `${chars[0]}${chars[1]}`.toUpperCase();
}

export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}
