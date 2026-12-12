import { useEffect } from 'react';
import { COPY } from '../constants/copy.zh-TW';
import { useAdjustmentStore } from '../features/adjustment';
import { useEditorStore } from '../store/useEditorStore';

interface UseKeyboardShortcutsOptions {
  onPasteImageFile: (file: File) => void;
  onSaveNow: () => void;
}

export function useKeyboardShortcuts({
  onPasteImageFile,
  onSaveNow,
}: UseKeyboardShortcutsOptions): void {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Never intercept Traditional Chinese / CJK IME composition events
      if (e.isComposing || e.keyCode === 229) return;
      // Yield completely while full-screen Adjustment Mode handles its own darkroom shortcuts
      if (useAdjustmentStore.getState().isOpen) return;

      const state = useEditorStore.getState();
      const activeEl = document.activeElement;
      const isTypingField =
        activeEl instanceof HTMLInputElement ||
        activeEl instanceof HTMLTextAreaElement ||
        (activeEl instanceof HTMLElement && activeEl.isContentEditable);

      if (e.key === 'Escape') {
        if (state.eyedropperTarget) {
          e.preventDefault();
          state.setEyedropperTarget(null);
          return;
        }
        if (state.exportModalOpen) {
          e.preventDefault();
          state.setExportModalOpen(false);
          return;
        }
        if (state.draftsModalOpen) {
          e.preventDefault();
          state.setDraftsModalOpen(false);
          return;
        }
        if (state.editingTextId) {
          e.preventDefault();
          state.setEditingTextId(null);
          return;
        }
      }

      if (isTypingField || state.editingTextId) return;

      const mod = e.metaKey || e.ctrlKey;

      // Save progress: Ctrl/Cmd + S
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (state.doc.hasCanvas) {
          onSaveNow();
        }
        return;
      }

      // Undo: Ctrl/Cmd + Z
      if (mod && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        const temporal = useEditorStore.temporal.getState();
        if (temporal.pastStates.length > 0) {
          temporal.undo();
          state.showToast(COPY.toasts.undone);
        }
        return;
      }

      // Redo: Ctrl/Cmd + Shift + Z or Ctrl + Y
      if (
        (mod && e.shiftKey && e.key.toLowerCase() === 'z') ||
        (mod && e.key.toLowerCase() === 'y')
      ) {
        e.preventDefault();
        const temporal = useEditorStore.temporal.getState();
        if (temporal.futureStates.length > 0) {
          temporal.redo();
          state.showToast(COPY.toasts.redone);
        }
        return;
      }

      // Delete selected foreground layer (text, sticker, or PiP)
      if ((e.key === 'Delete' || e.key === 'Backspace') && state.selectedLayer) {
        e.preventDefault();
        state.deleteLayerByRef(state.selectedLayer);
        return;
      }

      // Arrow key nudging for any unlocked selected foreground layer
      if (
        state.selectedLayer &&
        (e.key === 'ArrowUp' ||
          e.key === 'ArrowDown' ||
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight')
      ) {
        const step = e.shiftKey ? 0.015 : 0.003;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        const clamp = (v: number) => Math.min(0.96, Math.max(0.04, v));

        const { id, kind } = state.selectedLayer;
        if (kind === 'text') {
          const item = state.doc.textLayers.find((l) => l.id === id);
          if (!item || item.locked) return;
          e.preventDefault();
          state.updateTextLayer(id, { x: clamp(item.x + dx), y: clamp(item.y + dy) });
        } else if (kind === 'sticker') {
          const item = state.doc.stickerLayers.find((l) => l.id === id);
          if (!item || item.locked) return;
          e.preventDefault();
          state.updateStickerLayer(id, { x: clamp(item.x + dx), y: clamp(item.y + dy) });
        } else {
          const item = state.doc.pipLayers.find((l) => l.id === id);
          if (!item || item.locked) return;
          e.preventDefault();
          state.updatePipLayer(id, { x: clamp(item.x + dx), y: clamp(item.y + dy) });
        }
      }
    };

    const handlePaste = (e: ClipboardEvent) => {
      if (useAdjustmentStore.getState().isOpen) return;
      const state = useEditorStore.getState();
      if (state.editingTextId) return;

      const items = e.clipboardData?.items;
      if (!items) return;

      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            onPasteImageFile(file);
            return;
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('paste', handlePaste);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('paste', handlePaste);
    };
  }, [onPasteImageFile, onSaveNow]);
}
