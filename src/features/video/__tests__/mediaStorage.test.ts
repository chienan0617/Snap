import { describe, expect, it } from 'vitest';
import { MAX_SINGLE_FILE_BYTES } from '../constants/videoConfig';
import { createMediaStorage } from '../engine/mediaStorage';

describe('mediaStorage', () => {
  it('blocks files larger than 500MB immediately with FILE_TOO_LARGE (EC-01)', async () => {
    const storage = createMediaStorage();
    const fakeOversizedFile = {
      name: 'huge-4k-raw.mp4',
      size: MAX_SINGLE_FILE_BYTES + 1,
      type: 'video/mp4',
    } as unknown as File;

    const res = await storage.saveMediaFile('proj-oversize', fakeOversizedFile);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('FILE_TOO_LARGE');
      expect(res.error.message).toContain('500MB');
    }
  });

  it('degrades gracefully when OPFS is unavailable and cleans up on deleteProjectMedia (EC-07)', async () => {
    const storage = createMediaStorage();
    const sampleBlob = new File([new Uint8Array([0, 1, 2, 3, 4, 5])], 'clip.mp4', {
      type: 'video/mp4',
    });

    const saveRes = await storage.saveMediaFile('proj-fallback', sampleBlob);
    expect(saveRes.ok).toBe(true);
    if (!saveRes.ok) return;

    const readRes = await storage.readMediaFile('proj-fallback', saveRes.value.assetId);
    expect(readRes.ok).toBe(true);
    if (readRes.ok) {
      expect(readRes.value.size).toBe(6);
    }

    await storage.deleteProjectMedia('proj-fallback');
    const afterDelete = await storage.readMediaFile('proj-fallback', saveRes.value.assetId);
    expect(afterDelete.ok).toBe(false);
    if (!afterDelete.ok) {
      expect(afterDelete.error.code).toBe('STORAGE_FAILED');
    }
  });
});
