import { describe, expect, it } from 'vitest';
import {
  createDefaultCreatorProfile,
  formatSocialDisplayUrl,
  formatStorageBytes,
  getCreatorInitials,
  normalizeSocialUrl,
  sanitizeCreatorProfile,
  sanitizeHandle,
  sanitizeTags,
} from '../engine/profileSanitizer';

describe('profileSanitizer', () => {
  it('sanitizes handles by stripping @ prefix and unsafe characters', () => {
    expect(sanitizeHandle('@@ca_creator!! ')).toBe('ca_creator');
    expect(sanitizeHandle('studio.lin-99')).toBe('studio.lin-99');
    expect(sanitizeHandle('a'.repeat(40))).toHaveLength(24);
  });

  it('deduplicates, trims, and caps creator tags at 6', () => {
    expect(
      sanitizeTags([' #照片調色 ', '照片調色', 'Film', 'film', '剪輯', '混音', '攝影', '街拍', '多餘標籤']),
    ).toEqual(['照片調色', 'Film', '剪輯', '混音', '攝影', '街拍']);
  });

  it('normalizes valid web and email links while rejecting unsafe URL schemes', () => {
    expect(normalizeSocialUrl('website', 'studio.example.com/works')).toEqual({
      valid: true,
      normalizedUrl: 'https://studio.example.com/works',
    });
    expect(normalizeSocialUrl('email', 'creator@example.com')).toEqual({
      valid: true,
      normalizedUrl: 'mailto:creator@example.com',
    });
    expect(normalizeSocialUrl('website', 'javascript:alert(1)')).toEqual({
      valid: false,
      normalizedUrl: '',
    });
    expect(normalizeSocialUrl('website', 'data:text/html,<script>alert(1)</script>')).toEqual({
      valid: false,
      normalizedUrl: '',
    });
    expect(normalizeSocialUrl('email', 'not-an-email')).toEqual({
      valid: false,
      normalizedUrl: '',
    });
  });

  it('formats social display URLs cleanly', () => {
    expect(
      formatSocialDisplayUrl({
        id: '1',
        platform: 'website',
        label: '個人網站',
        url: 'https://www.example.com/portfolio/',
      }),
    ).toBe('example.com/portfolio');
    expect(
      formatSocialDisplayUrl({
        id: '2',
        platform: 'email',
        label: 'Email',
        url: 'mailto:hi@example.com',
      }),
    ).toBe('hi@example.com');
  });

  it('sanitizes partial or malformed stored profile payloads safely', () => {
    const fallback = createDefaultCreatorProfile(1000);
    const cleaned = sanitizeCreatorProfile({
      displayName: '   ',
      handle: '@valid_user',
      avatarDataUrl: 'javascript:evil()',
      coverDataUrl: 'data:image/webp;base64,AAAA',
      coverAmbientHex: '#1A2B3C',
      socialLinks: [
        { id: 'bad', platform: 'website', label: 'XSS', url: 'javascript:alert(1)' },
        { id: 'good', platform: 'github', label: 'GitHub', url: 'github.com/ca-studio' },
      ],
      pinnedProjectIds: ['p1', 'p1', 'p2'],
    });

    expect(cleaned.displayName).toBe(fallback.displayName);
    expect(cleaned.handle).toBe('valid_user');
    expect(cleaned.avatarDataUrl).toBeNull();
    expect(cleaned.coverDataUrl).toBe('data:image/webp;base64,AAAA');
    expect(cleaned.coverAmbientHex).toBe('#1A2B3C');
    expect(cleaned.socialLinks).toHaveLength(1);
    expect(cleaned.socialLinks[0].url).toBe('https://github.com/ca-studio');
    expect(cleaned.pinnedProjectIds).toEqual(['p1', 'p2']);
  });

  it('computes clean initials for CJK and Latin display names', () => {
    expect(getCreatorInitials('林子軒')).toBe('林');
    expect(getCreatorInitials('Alex Chen')).toBe('AC');
    expect(getCreatorInitials('Obsidian')).toBe('OB');
    expect(getCreatorInitials('  ')).toBe('CA');
  });

  it('formats storage bytes into readable tabular strings', () => {
    expect(formatStorageBytes(512)).toBe('512 B');
    expect(formatStorageBytes(2048)).toBe('2.0 KB');
    expect(formatStorageBytes(5 * 1024 * 1024)).toBe('5.0 MB');
  });
});
