import { describe, expect, it } from 'vitest';
import { formatStudioHash, parseStudioHash } from '../routing/hashRouter';

describe('hashRouter', () => {
  it('parses root and empty hashes as Studio Hub', () => {
    expect(parseStudioHash('')).toEqual({ workspace: 'hub', projectId: null });
    expect(parseStudioHash('#')).toEqual({ workspace: 'hub', projectId: null });
    expect(parseStudioHash('#/')).toEqual({ workspace: 'hub', projectId: null });
    expect(parseStudioHash('#/unknown/path')).toEqual({ workspace: 'hub', projectId: null });
  });

  it('parses photo, video, and audio routes with and without project IDs', () => {
    expect(parseStudioHash('#/photo')).toEqual({ workspace: 'photo', projectId: null });
    expect(parseStudioHash('#/photo/draft_abc123')).toEqual({
      workspace: 'photo',
      projectId: 'draft_abc123',
    });
    expect(parseStudioHash('#/video')).toEqual({ workspace: 'video', projectId: null });
    expect(parseStudioHash('#/video/video_xyz-99')).toEqual({
      workspace: 'video',
      projectId: 'video_xyz-99',
    });
    expect(parseStudioHash('#/audio')).toEqual({ workspace: 'audio', projectId: null });
    expect(parseStudioHash('#/audio/audio_track-1')).toEqual({
      workspace: 'audio',
      projectId: 'audio_track-1',
    });
    expect(parseStudioHash('#/slides')).toEqual({ workspace: 'slides', projectId: null });
    expect(parseStudioHash('#/slides/slides_deck-1')).toEqual({
      workspace: 'slides',
      projectId: 'slides_deck-1',
    });
    expect(parseStudioHash('#/profile')).toEqual({ workspace: 'profile', projectId: null });
    expect(parseStudioHash('#/profile/extra')).toEqual({ workspace: 'profile', projectId: null });
  });

  it('handles query strings and URL-encoded IDs safely', () => {
    expect(parseStudioHash('#/photo/my%20draft?debug=1')).toEqual({
      workspace: 'photo',
      projectId: 'my draft',
    });
    expect(parseStudioHash('#/video/%E0%A4%A')).toEqual({
      workspace: 'video',
      projectId: null,
    });
  });

  it('formats routes into canonical hash strings', () => {
    expect(formatStudioHash({ workspace: 'hub', projectId: null })).toBe('#/');
    expect(formatStudioHash({ workspace: 'photo', projectId: null })).toBe('#/photo');
    expect(formatStudioHash({ workspace: 'photo', projectId: 'draft 1' })).toBe(
      '#/photo/draft%201',
    );
    expect(formatStudioHash({ workspace: 'video', projectId: 'video_123' })).toBe(
      '#/video/video_123',
    );
    expect(formatStudioHash({ workspace: 'audio', projectId: 'audio_456' })).toBe(
      '#/audio/audio_456',
    );
    expect(formatStudioHash({ workspace: 'profile', projectId: null })).toBe('#/profile');
  });
});
