import { useCallback, useEffect, useRef } from 'react';
import { COPY } from '../constants/copy.zh-TW';
import { idbStorageAdapter, normalizeLoadedDocument } from '../storage/idbStorageAdapter';
import { createDraftId, INITIAL_DOCUMENT, useEditorStore } from '../store/useEditorStore';

interface UseAutoSaveDraftsOptions {
  captureThumbnail: () => string | null;
  /** When opening a specific photo draft from Studio Hub */
  initialDraftId?: string | null;
  /** When entering Photo Studio for a brand-new canvas from Studio Hub */
  startFresh?: boolean;
  /** Notifies Hub router when a new photo draft gets persisted with an ID */
  onDraftIdAssigned?: (draftId: string) => void;
}

export function useAutoSaveDrafts({
  captureThumbnail,
  initialDraftId,
  startFresh = false,
  onDraftIdAssigned,
}: UseAutoSaveDraftsOptions) {
  const doc = useEditorStore((s) => s.doc);
  const activeDraftId = useEditorStore((s) => s.activeDraftId);
  const activeDraftTitle = useEditorStore((s) => s.activeDraftTitle);
  const setDraftsList = useEditorStore((s) => s.setDraftsList);
  const setActiveDraftMeta = useEditorStore((s) => s.setActiveDraftMeta);
  const setAutoSaveStatus = useEditorStore((s) => s.setAutoSaveStatus);
  const loadDraftDocument = useEditorStore((s) => s.loadDraftDocument);
  const createNewEmptyStudio = useEditorStore((s) => s.createNewEmptyStudio);
  const showToast = useEditorStore((s) => s.showToast);

  const hydratedRef = useRef(false);
  const createdAtMapRef = useRef<Map<string, number>>(new Map());

  // 1. Hydrate drafts list & restore target draft (or start fresh when requested by Studio Hub)
  useEffect(() => {
    let cancelled = false;
    hydratedRef.current = false;

    const init = async () => {
      try {
        const list = await idbStorageAdapter.listDrafts();
        if (cancelled) return;
        for (const item of list) {
          createdAtMapRef.current.set(item.id, item.createdAt);
        }
        setDraftsList(list);

        if (initialDraftId) {
          const stored = await idbStorageAdapter.getDraft(initialDraftId);
          if (!cancelled && stored && stored.document?.hasCanvas) {
            const normalized = normalizeLoadedDocument(stored.document, INITIAL_DOCUMENT);
            await idbStorageAdapter.setActiveDraftId(stored.id);
            loadDraftDocument(stored.id, stored.title, normalized);
            showToast(COPY.toasts.draftLoaded, 'success');
          } else if (!cancelled) {
            createNewEmptyStudio();
          }
          return;
        }

        if (startFresh) {
          await idbStorageAdapter.setActiveDraftId(null);
          if (!cancelled) {
            createNewEmptyStudio();
          }
          return;
        }

        const activeId = await idbStorageAdapter.getActiveDraftId();
        if (!cancelled && activeId) {
          const stored = await idbStorageAdapter.getDraft(activeId);
          if (!cancelled && stored && stored.document?.hasCanvas) {
            const normalized = normalizeLoadedDocument(stored.document, INITIAL_DOCUMENT);
            loadDraftDocument(stored.id, stored.title, normalized);
            showToast(COPY.toasts.restoredSession);
          }
        }
      } finally {
        if (!cancelled) hydratedRef.current = true;
      }
    };

    void init();
    return () => {
      cancelled = true;
    };
  }, [createNewEmptyStudio, initialDraftId, loadDraftDocument, setDraftsList, showToast, startFresh]);

  const persistCurrent = useCallback(
    async (notifyUser = false) => {
      const state = useEditorStore.getState();
      if (!state.doc.hasCanvas) return;

      const draftId = state.activeDraftId ?? createDraftId();
      const title =
        state.activeDraftTitle ||
        state.doc.photoName?.replace(/\.[^/.]+$/, '') ||
        COPY.drafts.untitled;

      if (!state.activeDraftId) {
        setActiveDraftMeta(draftId, title);
      }
      onDraftIdAssigned?.(draftId);

      const now = Date.now();
      const createdAt = createdAtMapRef.current.get(draftId) ?? now;
      createdAtMapRef.current.set(draftId, createdAt);

      setAutoSaveStatus('saving');
      try {
        const thumbnailDataUrl = captureThumbnail();
        await idbStorageAdapter.saveDraft({
          id: draftId,
          title,
          createdAt,
          updatedAt: now,
          ratioId: state.doc.ratioId,
          thumbnailDataUrl,
          document: state.doc,
        });
        await idbStorageAdapter.setActiveDraftId(draftId);
        const list = await idbStorageAdapter.listDrafts();
        setDraftsList(list);
        setAutoSaveStatus('saved');
        if (notifyUser) {
          showToast(COPY.toasts.draftSaved, 'success');
        }
      } catch {
        setAutoSaveStatus('idle');
      }
    },
    [captureThumbnail, onDraftIdAssigned, setActiveDraftMeta, setAutoSaveStatus, setDraftsList, showToast],
  );

  // 2. Debounced auto-save whenever document state changes
  useEffect(() => {
    if (!hydratedRef.current || !doc.hasCanvas) return;
    const timer = window.setTimeout(() => {
      void persistCurrent(false);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [doc, activeDraftId, activeDraftTitle, persistCurrent]);

  return {
    saveCurrentNow: () => persistCurrent(true),
    saveCurrentSilent: () => persistCurrent(false),
  };
}
