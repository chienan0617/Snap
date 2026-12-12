import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_ADJUSTMENT_PARAMS } from '../constants/adjustmentParams';
import {
  createPresetRepository,
  MAX_ADJUSTMENT_PRESETS,
  PRESET_LS_KEY,
} from '../storage/presetRepository';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('presetRepository (IndexedDB + LocalStorage fallback)', () => {
  it('saves, lists newest-first, sanitizes params, and removes presets via LocalStorage fallback', async () => {
    const storage = createMemoryStorage();
    const repo = createPresetRepository({
      indexedDbFactory: null,
      localStorageRef: storage,
    });

    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
      const first = await repo.save('  富士底片感  ', {
        ...DEFAULT_ADJUSTMENT_PARAMS,
        exposure: 25,
        temperature: 18,
        sharpen: -20, // should clamp to 0
      });
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      expect(first.value.name).toBe('富士底片感');
      expect(first.value.params.sharpen).toBe(0);
      expect(first.value.params.exposure).toBe(25);

      vi.setSystemTime(new Date('2026-01-01T10:05:00Z'));
      const second = await repo.save('冷調夜拍', {
        ...DEFAULT_ADJUSTMENT_PARAMS,
        temperature: -32,
        clarity: 28,
      });
      expect(second.ok).toBe(true);
      if (!second.ok) return;

      const listed = await repo.list();
      expect(listed.ok).toBe(true);
      if (!listed.ok) return;
      expect(listed.value.map((p) => p.name)).toEqual(['冷調夜拍', '富士底片感']);

      const removed = await repo.remove(first.value.id);
      expect(removed.ok).toBe(true);

      const afterRemove = await repo.list();
      expect(afterRemove.ok).toBe(true);
      if (!afterRemove.ok) return;
      expect(afterRemove.value.map((p) => p.name)).toEqual(['冷調夜拍']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects blank names and names exceeding 32 characters', async () => {
    const storage = createMemoryStorage();
    const repo = createPresetRepository({
      indexedDbFactory: null,
      localStorageRef: storage,
    });

    const blankRes = await repo.save('    ', { ...DEFAULT_ADJUSTMENT_PARAMS });
    expect(blankRes.ok).toBe(false);
    if (!blankRes.ok) {
      expect(blankRes.error.code).toBe('PRESET_VALIDATION_FAILED');
    }

    const longName = '這是一段超過三十二個字元的非常長的自訂調色配方名稱測試字串檢查上限';
    const longRes = await repo.save(longName, { ...DEFAULT_ADJUSTMENT_PARAMS });
    expect(longRes.ok).toBe(false);
    if (!longRes.ok) {
      expect(longRes.error.code).toBe('PRESET_VALIDATION_FAILED');
    }
  });

  it('enforces 50-preset quota and returns PRESET_QUOTA_EXCEEDED on the 51st save', async () => {
    const storage = createMemoryStorage();
    const repo = createPresetRepository({
      indexedDbFactory: null,
      localStorageRef: storage,
    });

    for (let i = 1; i <= MAX_ADJUSTMENT_PRESETS; i += 1) {
      const res = await repo.save(`配方 ${i}`, { ...DEFAULT_ADJUSTMENT_PARAMS, exposure: i % 50 });
      expect(res.ok).toBe(true);
    }

    const overflow = await repo.save('第 51 組', { ...DEFAULT_ADJUSTMENT_PARAMS });
    expect(overflow.ok).toBe(false);
    if (!overflow.ok) {
      expect(overflow.error.code).toBe('PRESET_QUOTA_EXCEEDED');
    }
  });

  it('falls back seamlessly to LocalStorage when IndexedDB open throws (private mode)', async () => {
    const storage = createMemoryStorage();
    const blockedIdb = {
      open: () => {
        throw new Error('SecurityError: IndexedDB blocked');
      },
    } as unknown as IDBFactory;

    const repo = createPresetRepository({
      indexedDbFactory: blockedIdb,
      localStorageRef: storage,
    });

    const saved = await repo.save('隱私模式配方', { ...DEFAULT_ADJUSTMENT_PARAMS, fade: 20 });
    expect(saved.ok).toBe(true);

    const listed = await repo.list();
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    expect(listed.value).toHaveLength(1);
    expect(listed.value[0].params.fade).toBe(20);
  });

  it('recovers safely from corrupt JSON in LocalStorage without throwing', async () => {
    const storage = createMemoryStorage();
    storage.setItem(PRESET_LS_KEY, '{corrupt json[[[');

    const repo = createPresetRepository({
      indexedDbFactory: null,
      localStorageRef: storage,
    });

    const listed = await repo.list();
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    expect(listed.value).toEqual([]);
  });
});
