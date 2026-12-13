import { beforeEach, describe, expect, it } from 'vitest';
import type { StudioAssetVault } from '../../hub/storage/studioAssetVault';
import { createProfileRepository } from '../storage/profileRepository';
import {
  configureProfileAssetVault,
  configureProfileRepository,
  useProfileStore,
} from '../store/useProfileStore';

describe('useProfileStore', () => {
  beforeEach(() => {
    const memRepo = createProfileRepository({ forceMemory: true });
    configureProfileRepository(memRepo);
    const mockVault: StudioAssetVault = {
      async listByCategory(category) {
        if (category === 'stickers') {
          return [
            {
              id: 'sticker_1',
              mediaAssetId: 'c1',
              category: 'stickers',
              title: '貼圖 #1',
              thumbnailUrl: 'data:image/png;base64,AAAA',
              mimeType: 'image/png',
              resolveMediaUrl: async () => 'data:image/png;base64,AAAA',
            },
          ];
        }
        return [];
      },
    };
    configureProfileAssetVault(mockVault);
  });

  it('loads default profile, persists edits, toggles pinned projects, and resets cleanly', async () => {
    await useProfileStore.getState().loadProfile();
    expect(useProfileStore.getState().hasLoaded).toBe(true);
    expect(useProfileStore.getState().profile.displayName).toBe('CA 創作者');

    const saved = await useProfileStore.getState().saveProfile({
      displayName: '林暗房',
      handle: 'lin_darkroom',
      roleTitle: '攝影與剪輯師',
      bio: '專注黑白街拍與短影音調色。',
      tags: ['黑白街拍', '調色'],
    });
    expect(saved).toBe(true);
    expect(useProfileStore.getState().profile.displayName).toBe('林暗房');
    expect(useProfileStore.getState().profile.handle).toBe('lin_darkroom');
    expect(useProfileStore.getState().saveStatus).toBe('saved');

    await useProfileStore.getState().togglePinProject('photo_01');
    expect(useProfileStore.getState().profile.pinnedProjectIds).toEqual(['photo_01']);

    await useProfileStore.getState().togglePinProject('video_02');
    expect(useProfileStore.getState().profile.pinnedProjectIds).toEqual(['video_02', 'photo_01']);

    await useProfileStore.getState().togglePinProject('photo_01');
    expect(useProfileStore.getState().profile.pinnedProjectIds).toEqual(['video_02']);

    await useProfileStore.getState().loadAssetsAndStorage();
    expect(useProfileStore.getState().assets.stickers).toHaveLength(1);

    const resetOk = await useProfileStore.getState().resetProfile();
    expect(resetOk).toBe(true);
    expect(useProfileStore.getState().profile.displayName).toBe('CA 創作者');
    expect(useProfileStore.getState().profile.pinnedProjectIds).toEqual([]);
  });
});
