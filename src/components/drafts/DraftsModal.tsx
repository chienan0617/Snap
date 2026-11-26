import { Copy, FolderOpen, Plus, Save, Trash2, X } from 'lucide-react';
import { COPY } from '../../constants/copy.zh-TW';
import { idbStorageAdapter, normalizeLoadedDocument } from '../../storage/idbStorageAdapter';
import { INITIAL_DOCUMENT, useEditorStore } from '../../store/useEditorStore';

interface DraftsModalProps {
  onSaveCurrentNow: () => Promise<void>;
}

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return COPY.drafts.justNow;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分鐘前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} 小時前`;
  const d = new Date(timestamp);
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}

export function DraftsModal({ onSaveCurrentNow }: DraftsModalProps) {
  const open = useEditorStore((s) => s.draftsModalOpen);
  const draftsList = useEditorStore((s) => s.draftsList);
  const activeDraftId = useEditorStore((s) => s.activeDraftId);
  const hasCanvas = useEditorStore((s) => s.doc.hasCanvas);

  const setDraftsModalOpen = useEditorStore((s) => s.setDraftsModalOpen);
  const setDraftsList = useEditorStore((s) => s.setDraftsList);
  const loadDraftDocument = useEditorStore((s) => s.loadDraftDocument);
  const createNewEmptyStudio = useEditorStore((s) => s.createNewEmptyStudio);
  const showToast = useEditorStore((s) => s.showToast);

  if (!open) return null;

  const handleOpenDraft = async (id: string) => {
    const stored = await idbStorageAdapter.getDraft(id);
    if (!stored) return;
    const normalized = normalizeLoadedDocument(stored.document, INITIAL_DOCUMENT);
    await idbStorageAdapter.setActiveDraftId(stored.id);
    loadDraftDocument(stored.id, stored.title, normalized);
    showToast(COPY.toasts.draftLoaded, 'success');
  };

  const handleDuplicate = async (id: string) => {
    const copy = await idbStorageAdapter.duplicateDraft(id);
    if (!copy) return;
    const updated = await idbStorageAdapter.listDrafts();
    setDraftsList(updated);
    showToast(COPY.toasts.draftDuplicated, 'success');
  };

  const handleDelete = async (id: string) => {
    await idbStorageAdapter.deleteDraft(id);
    const updated = await idbStorageAdapter.listDrafts();
    setDraftsList(updated);
    if (activeDraftId === id) {
      createNewEmptyStudio();
    }
    showToast(COPY.toasts.draftDeleted);
  };

  const handleNewProject = async () => {
    if (hasCanvas) {
      await onSaveCurrentNow();
    }
    await idbStorageAdapter.setActiveDraftId(null);
    createNewEmptyStudio();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="drafts-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-6 bg-[#050609]/72 backdrop-blur-md animate-backdrop-in"
      onClick={() => setDraftsModalOpen(false)}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-3xl glass-panel safe-bottom overflow-hidden animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 sm:px-6 border-b border-white/10 flex items-start justify-between gap-4 shrink-0">
          <div>
            <h2 id="drafts-modal-title" className="text-base font-semibold text-[#F4F5F7]">
              {COPY.drafts.title}
            </h2>
            <p className="mt-1 text-xs text-[#B4B8C2]">{COPY.drafts.subtitle}</p>
          </div>
          <button
            type="button"
            aria-label={COPY.exportModal.close}
            onClick={() => setDraftsModalOpen(false)}
            className="w-10 h-10 rounded-full glass-capsule flex items-center justify-center text-[#B4B8C2] hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="px-5 py-3 sm:px-6 border-b border-white/10 flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleNewProject()}
            className="min-h-[40px] px-4 rounded-full btn-primary-ivory text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
            <span>{COPY.drafts.newCanvas}</span>
          </button>

          {hasCanvas && (
            <button
              type="button"
              onClick={() => void onSaveCurrentNow()}
              className="min-h-[40px] px-4 rounded-full glass-capsule text-xs font-medium text-[#F4F5F7] flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>{COPY.drafts.saveNow}</span>
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto studio-scroll p-5 sm:p-6">
          {draftsList.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <FolderOpen
                className="w-8 h-8 text-[#A6ABB8] mx-auto"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <p className="text-xs leading-relaxed text-[#A6ABB8] max-w-[32ch] mx-auto">
                {COPY.drafts.empty}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {draftsList.map((draft) => {
                const isCurrent = draft.id === activeDraftId;
                return (
                  <div
                    key={draft.id}
                    className={`rounded-2xl p-3 border flex gap-3 items-center transition-colors ${
                      isCurrent
                        ? 'bg-white/10 border-white/30'
                        : 'bg-white/[0.04] border-white/10'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void handleOpenDraft(draft.id)}
                      className="w-16 h-20 rounded-xl overflow-hidden bg-[#13151B] border border-white/10 shrink-0 cursor-pointer"
                    >
                      {draft.thumbnailDataUrl ? (
                        <img
                          src={draft.thumbnailDataUrl}
                          alt={draft.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full bg-[#1C2029]" />
                      )}
                    </button>

                    <div className="flex-1 min-w-0 space-y-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-[#F4F5F7] truncate">
                            {draft.title || COPY.drafts.untitled}
                          </span>
                          {isCurrent && (
                            <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-white/15 text-[11px] font-medium text-white">
                              {COPY.drafts.activeBadge}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[#A6ABB8]">
                          <span className="font-numeric">{draft.ratioId}</span>
                          <span>{formatRelativeTime(draft.updatedAt)}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleOpenDraft(draft.id)}
                          className="min-h-[32px] px-3 rounded-lg glass-capsule text-xs font-medium text-[#F4F5F7] cursor-pointer"
                        >
                          {COPY.drafts.continueEdit}
                        </button>
                        <button
                          type="button"
                          aria-label={COPY.drafts.duplicate}
                          onClick={() => void handleDuplicate(draft.id)}
                          className="w-8 h-8 rounded-lg glass-capsule flex items-center justify-center text-[#B4B8C2] cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={COPY.drafts.delete}
                          onClick={() => void handleDelete(draft.id)}
                          className="w-8 h-8 rounded-lg glass-capsule flex items-center justify-center text-[#EF4444] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
