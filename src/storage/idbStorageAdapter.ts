import { createStore, del, get, set, type UseStore } from 'idb-keyval';
import {
  DEFAULT_ADJUSTMENT_PARAMS,
  migrateLegacyAdjustments,
} from '../features/adjustment';
import type { CanvasDocumentState } from '../types/editor';
import type { DraftMetadata, StorageAdapter, StoredDraft } from '../types/storage';

const DRAFTS_INDEX_KEY = 'ca_studio_drafts_index_v1';
const DRAFT_PREFIX = 'ca_studio_draft_doc_v1:';
const ACTIVE_DRAFT_KEY = 'ca_studio_active_draft_v1';

export const DEFAULT_ADJUSTMENTS = DEFAULT_ADJUSTMENT_PARAMS;

let cachedStore: UseStore | null = null;
const memoryFallback = new Map<string, unknown>();

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function getIdbStore(): UseStore | null {
  if (!hasIndexedDb()) return null;
  if (!cachedStore) {
    cachedStore = createStore('ca-studio-platform-db', 'drafts');
  }
  return cachedStore;
}

async function kvGet<T>(key: string): Promise<T | undefined> {
  const store = getIdbStore();
  if (!store) return memoryFallback.get(key) as T | undefined;
  try {
    return await get<T>(key, store);
  } catch {
    return memoryFallback.get(key) as T | undefined;
  }
}

async function kvSet(key: string, value: unknown): Promise<void> {
  const store = getIdbStore();
  if (!store) {
    memoryFallback.set(key, value);
    return;
  }
  try {
    await set(key, value, store);
  } catch {
    memoryFallback.set(key, value);
  }
}

async function kvDel(key: string): Promise<void> {
  const store = getIdbStore();
  if (!store) {
    memoryFallback.delete(key);
    return;
  }
  try {
    await del(key, store);
  } catch {
    memoryFallback.delete(key);
  }
}

/**
 * Safely upgrades any stored Phase 1 draft to include Phase 2 defaults.
 */
export function normalizeLoadedDocument(
  raw: Partial<CanvasDocumentState>,
  fallback: CanvasDocumentState,
): CanvasDocumentState {
  const textLayers = (raw.textLayers ?? []).map((layer) => ({
    ...layer,
    visible: layer.visible ?? true,
    locked: layer.locked ?? false,
  }));
  const stickerLayers = (raw.stickerLayers ?? []).map((layer) => ({
    ...layer,
    visible: layer.visible ?? true,
    locked: layer.locked ?? false,
  }));
  const pipLayers = (raw.pipLayers ?? []).map((layer) => ({
    ...layer,
    visible: layer.visible ?? true,
    locked: layer.locked ?? false,
  }));

  const existingOrder = raw.layerOrder ?? [];
  const validIds = new Set([
    ...textLayers.map((l) => `text:${l.id}`),
    ...stickerLayers.map((l) => `sticker:${l.id}`),
    ...pipLayers.map((l) => `pip:${l.id}`),
  ]);

  const cleanedOrder = existingOrder.filter((ref) => validIds.has(`${ref.kind}:${ref.id}`));
  const seen = new Set(cleanedOrder.map((ref) => `${ref.kind}:${ref.id}`));

  for (const l of pipLayers) {
    if (!seen.has(`pip:${l.id}`)) cleanedOrder.push({ id: l.id, kind: 'pip' });
  }
  for (const l of stickerLayers) {
    if (!seen.has(`sticker:${l.id}`)) cleanedOrder.push({ id: l.id, kind: 'sticker' });
  }
  for (const l of textLayers) {
    if (!seen.has(`text:${l.id}`)) cleanedOrder.push({ id: l.id, kind: 'text' });
  }

  return {
    ...fallback,
    ...raw,
    photoTransform: { ...fallback.photoTransform, ...(raw.photoTransform ?? {}) },
    background: { ...fallback.background, ...(raw.background ?? {}) },
    filter: { ...fallback.filter, ...(raw.filter ?? {}) },
    adjustments: migrateLegacyAdjustments(
      raw.adjustments as Record<string, unknown> | null | undefined,
    ),
    palette: { ...fallback.palette, ...(raw.palette ?? {}) },
    textLayers,
    stickerLayers,
    pipLayers,
    brushStrokes: raw.brushStrokes ?? [],
    drawingVisible: raw.drawingVisible ?? true,
    layerOrder: cleanedOrder,
  };
}

export class IdbStorageAdapter implements StorageAdapter {
  async listDrafts(): Promise<DraftMetadata[]> {
    const list = (await kvGet<DraftMetadata[]>(DRAFTS_INDEX_KEY)) ?? [];
    return [...list].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async getDraft(id: string): Promise<StoredDraft | null> {
    const draft = await kvGet<StoredDraft>(`${DRAFT_PREFIX}${id}`);
    return draft ?? null;
  }

  async saveDraft(draft: StoredDraft): Promise<void> {
    await kvSet(`${DRAFT_PREFIX}${draft.id}`, draft);
    const current = (await kvGet<DraftMetadata[]>(DRAFTS_INDEX_KEY)) ?? [];
    const meta: DraftMetadata = {
      id: draft.id,
      title: draft.title,
      createdAt: draft.createdAt,
      updatedAt: draft.updatedAt,
      ratioId: draft.ratioId,
      thumbnailDataUrl: draft.thumbnailDataUrl,
    };
    const next = [meta, ...current.filter((item) => item.id !== draft.id)].slice(0, 30);
    await kvSet(DRAFTS_INDEX_KEY, next);
  }

  async duplicateDraft(id: string): Promise<StoredDraft | null> {
    const source = await this.getDraft(id);
    if (!source) return null;
    const now = Date.now();
    const copyId = `draft_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const duplicated: StoredDraft = {
      ...source,
      id: copyId,
      title: `${source.title} (副本)`,
      createdAt: now,
      updatedAt: now,
      document: structuredClone(source.document),
    };
    await this.saveDraft(duplicated);
    return duplicated;
  }

  async deleteDraft(id: string): Promise<void> {
    await kvDel(`${DRAFT_PREFIX}${id}`);
    const current = (await kvGet<DraftMetadata[]>(DRAFTS_INDEX_KEY)) ?? [];
    await kvSet(
      DRAFTS_INDEX_KEY,
      current.filter((item) => item.id !== id),
    );
    const activeId = await this.getActiveDraftId();
    if (activeId === id) {
      await this.setActiveDraftId(null);
    }
  }

  async getActiveDraftId(): Promise<string | null> {
    return (await kvGet<string | null>(ACTIVE_DRAFT_KEY)) ?? null;
  }

  async setActiveDraftId(id: string | null): Promise<void> {
    if (!id) {
      await kvDel(ACTIVE_DRAFT_KEY);
    } else {
      await kvSet(ACTIVE_DRAFT_KEY, id);
    }
  }
}

export const idbStorageAdapter = new IdbStorageAdapter();
