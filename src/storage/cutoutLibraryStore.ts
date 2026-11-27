import { del, get, keys, set } from 'idb-keyval';
import type { SavedCutoutRecord } from '../types/cutout';

export const CUTOUT_KEY_PREFIX = 'ca_studio_cutout_v1:';
export const MAX_SAVED_CUTOUTS = 30;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

export class CutoutLibraryStore {
  private memory = new Map<string, SavedCutoutRecord>();

  private keyFor(id: string): string {
    return `${CUTOUT_KEY_PREFIX}${id}`;
  }

  public async listCutouts(): Promise<SavedCutoutRecord[]> {
    let items: SavedCutoutRecord[] = [];
    if (!hasIndexedDb()) {
      items = Array.from(this.memory.values());
    } else {
      const allKeys = await keys();
      const cutoutKeys = allKeys.filter(
        (k): k is string => typeof k === 'string' && k.startsWith(CUTOUT_KEY_PREFIX),
      );
      const records = await Promise.all(
        cutoutKeys.map((k) => get<SavedCutoutRecord>(k).catch(() => undefined)),
      );
      items = records.filter((r): r is SavedCutoutRecord => Boolean(r && r.id));
    }
    return items.sort((a, b) => b.createdAt - a.createdAt);
  }

  public async saveCutout(record: SavedCutoutRecord): Promise<SavedCutoutRecord[]> {
    if (!hasIndexedDb()) {
      this.memory.set(record.id, record);
    } else {
      await set(this.keyFor(record.id), record);
    }

    const sorted = await this.listCutouts();
    if (sorted.length > MAX_SAVED_CUTOUTS) {
      const overflow = sorted.slice(MAX_SAVED_CUTOUTS);
      await Promise.all(overflow.map((old) => this.deleteCutout(old.id)));
      return sorted.slice(0, MAX_SAVED_CUTOUTS);
    }
    return sorted;
  }

  public async deleteCutout(id: string): Promise<void> {
    if (!hasIndexedDb()) {
      this.memory.delete(id);
      return;
    }
    await del(this.keyFor(id));
  }
}

export const cutoutLibraryStore = new CutoutLibraryStore();
