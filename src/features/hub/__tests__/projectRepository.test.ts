import { describe, expect, it, vi } from 'vitest';
import type { DraftMetadata } from '../../../types/storage';
import type { StudioProjectRecord } from '../types/project.types';
import {
  createProjectRepository,
  isValidProjectMeta,
  type PhotoDraftsBridge,
} from '../storage/projectRepository';

function makeRecord(overrides: Partial<StudioProjectRecord> = {}): StudioProjectRecord {
  const now = Date.now();
  return {
    id: overrides.id ?? 'proj-1',
    kind: overrides.kind ?? 'video',
    title: overrides.title ?? '台北街拍短片',
    thumbnailDataUrl: overrides.thumbnailDataUrl ?? null,
    durationMs: overrides.durationMs !== undefined ? overrides.durationMs : 12_500,
    aspectRatio: overrides.aspectRatio ?? '9:16',
    ...(overrides.trackCount !== undefined ? { trackCount: overrides.trackCount } : {}),
    ...(overrides.slideCount !== undefined ? { slideCount: overrides.slideCount } : {}),
    createdAt: overrides.createdAt ?? now - 10_000,
    updatedAt: overrides.updatedAt ?? now,
    schemaVersion: 1,
    payload: overrides.payload ?? { clips: [] },
  };
}

describe('projectRepository', () => {
  it('upserts, lists sorted by updatedAt desc without payload, gets by id, and removes records', async () => {
    const repo = createProjectRepository({ photoDraftsBridge: null, forceMemory: true });

    await repo.upsert(makeRecord({ id: 'v1', title: '舊專案', updatedAt: 1000 }));
    await repo.upsert(makeRecord({ id: 'v2', title: '最新專案', updatedAt: 3000 }));
    await repo.upsert(makeRecord({ id: 'v3', title: '中間專案', updatedAt: 2000 }));

    const list = await repo.listRecent();
    expect(list.map((p) => p.id)).toEqual(['v2', 'v3', 'v1']);
    expect('payload' in list[0]).toBe(false);

    const loaded = await repo.getById('v2');
    expect(loaded).not.toBeNull();
    expect(loaded?.title).toBe('最新專案');
    expect(loaded?.payload).toEqual({ clips: [] });

    await repo.remove('v3', 'video');
    const afterDelete = await repo.listRecent();
    expect(afterDelete.map((p) => p.id)).toEqual(['v2', 'v1']);
    expect(await repo.getById('v3')).toBeNull();
  });

  it('enforces durationMs === null for photo records', async () => {
    const repo = createProjectRepository({ photoDraftsBridge: null, forceMemory: true });
    await repo.upsert(makeRecord({ id: 'p1', kind: 'photo', durationMs: 5000 }));

    const list = await repo.listRecent();
    expect(list).toHaveLength(1);
    expect(list[0].durationMs).toBeNull();
  });

  it('merges photo drafts from PhotoDraftsBridge and propagates deletes bidirectionally', async () => {
    const photoDrafts: DraftMetadata[] = [
      {
        id: 'draft_photo_1',
        title: '咖啡館人像',
        createdAt: 1500,
        updatedAt: 5000,
        ratioId: '4:5',
        thumbnailDataUrl: 'data:image/jpeg;base64,abc',
      },
    ];
    const deleteDraft = vi.fn(async (id: string) => {
      const idx = photoDrafts.findIndex((d) => d.id === id);
      if (idx >= 0) photoDrafts.splice(idx, 1);
    });
    const bridge: PhotoDraftsBridge = {
      listDrafts: async () => [...photoDrafts],
      deleteDraft,
    };

    const repo = createProjectRepository({ photoDraftsBridge: bridge, forceMemory: true });
    await repo.upsert(makeRecord({ id: 'vid_1', kind: 'video', updatedAt: 4000, durationMs: 8000 }));

    const merged = await repo.listRecent();
    expect(merged.map((m) => `${m.kind}:${m.id}`)).toEqual([
      'photo:draft_photo_1',
      'video:vid_1',
    ]);
    expect(merged[0].durationMs).toBeNull();
    expect(merged[1].durationMs).toBe(8000);

    await repo.remove('draft_photo_1', 'photo');
    expect(deleteDraft).toHaveBeenCalledWith('draft_photo_1');
    const afterRemove = await repo.listRecent();
    expect(afterRemove.map((m) => m.id)).toEqual(['vid_1']);
  });

  it('preserves audio project records with durationMs and trackCount', async () => {
    const repo = createProjectRepository({ photoDraftsBridge: null, forceMemory: true });
    await repo.upsert(
      makeRecord({
        id: 'aud_1',
        kind: 'audio',
        title: 'Podcast 第 12 集',
        durationMs: 125_000,
        aspectRatio: 'original',
        trackCount: 4,
      }),
    );

    const list = await repo.listRecent();
    expect(list).toHaveLength(1);
    expect(list[0].kind).toBe('audio');
    expect(list[0].durationMs).toBe(125_000);
    expect(list[0].trackCount).toBe(4);
  });

  it('preserves slides project records with slideCount, 4:3 ratio, and null durationMs', async () => {
    const repo = createProjectRepository({ photoDraftsBridge: null, forceMemory: true });
    await repo.upsert(
      makeRecord({
        id: 'sld_1',
        kind: 'slides',
        title: '年度產品簡報',
        durationMs: 9999,
        aspectRatio: '4:3',
        slideCount: 8,
      }),
    );

    const list = await repo.listRecent();
    expect(list).toHaveLength(1);
    expect(list[0].kind).toBe('slides');
    expect(list[0].aspectRatio).toBe('4:3');
    expect(list[0].durationMs).toBeNull();
    expect(list[0].slideCount).toBe(8);
  });

  it('rejects malformed project metadata safely', () => {
    expect(isValidProjectMeta(null)).toBe(false);
    expect(isValidProjectMeta({})).toBe(false);
    expect(isValidProjectMeta({ id: '', kind: 'video' })).toBe(false);
    expect(
      isValidProjectMeta({
        id: 'ok',
        kind: 'unknown',
        title: 'Bad',
        thumbnailDataUrl: null,
        durationMs: null,
        aspectRatio: '9:16',
        createdAt: 1,
        updatedAt: 2,
        schemaVersion: 1,
      }),
    ).toBe(false);
  });
});
