import { describe, expect, it } from 'vitest';
import { createSharedBgmRepository } from '../storage/sharedBgmRepository';

describe('sharedBgmRepository', () => {
  it('saves, lists descending by createdAt, reads blob, and deletes shared BGM records', async () => {
    const repo = createSharedBgmRepository({ forceMemory: true });

    const mp3Blob = new Blob([new Uint8Array([0x49, 0x44, 0x33, 0x03])], { type: 'audio/mpeg' });
    const wavBlob = new Blob([new Uint8Array([0x52, 0x49, 0x46, 0x46])], { type: 'audio/wav' });

    const r1 = await repo.save('片頭主題曲', 15_400, mp3Blob);
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    expect(r1.value.mimeType).toBe('audio/mpeg');
    expect(r1.value.opfsPath).toMatch(/^ca_studio_media\/shared_bgm\/.+\.mp3$/);

    // Ensure distinct createdAt timestamp
    await new Promise((resolve) => setTimeout(resolve, 10));
    const r2 = await repo.save('片尾無損配樂', 8_200, wavBlob);
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    expect(r2.value.mimeType).toBe('audio/wav');
    expect(r2.value.opfsPath).toMatch(/^ca_studio_media\/shared_bgm\/.+\.wav$/);

    const list = await repo.list();
    expect(list).toHaveLength(2);
    expect(list[0].id).toBe(r2.value.id);
    expect(list[1].id).toBe(r1.value.id);

    const loadedBlob = await repo.readBlob(r1.value);
    expect(loadedBlob).not.toBeNull();
    expect(loadedBlob?.size).toBe(4);

    await repo.remove(r1.value.id);
    const afterRemove = await repo.list();
    expect(afterRemove).toHaveLength(1);
    expect(afterRemove[0].id).toBe(r2.value.id);
    expect(await repo.readBlob(r1.value)).toBeNull();
  });
});
