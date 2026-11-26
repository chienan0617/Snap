import type { CanvasDocumentState } from './editor';

export interface DraftMetadata {
  id: string;
  title: string;
  updatedAt: number;
  createdAt: number;
  ratioId: CanvasDocumentState['ratioId'];
  thumbnailDataUrl: string | null;
}

export interface StoredDraft extends DraftMetadata {
  document: CanvasDocumentState;
}

/**
 * Storage abstraction layer prepared for Phase 2 (IndexedDB via idb-keyval)
 * and Phase 4 (Cloud sync via Cloudflare R2 / Supabase).
 */
export interface StorageAdapter {
  listDrafts(): Promise<DraftMetadata[]>;
  getDraft(id: string): Promise<StoredDraft | null>;
  saveDraft(draft: StoredDraft): Promise<void>;
  duplicateDraft(id: string): Promise<StoredDraft | null>;
  deleteDraft(id: string): Promise<void>;
}
