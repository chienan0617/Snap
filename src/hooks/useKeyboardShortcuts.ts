import { useEffect } from 'react';
import { COPY } from '../constants/copy.zh-TW';
import { useEditorStore } from '../store/useEditorStore';

interface UseKeyboardShortcutsOptions {
  onPasteImageFile: (file: File) => void;
}

export function useKeyboardShortcuts({ onPasteImageFile }: UseKeyboardShortcutsOptions): void {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Never intercept Traditional Chinese / CJK IME composition events
      if (e.isComposing || e.keyCode === 229) return;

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
        if (state.phase2Feature) {
          e.preventDefault();
          state.setPhase2Feature(null);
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

      // Delete selected text layer
      if ((e.key === 'Delete' || e.key === 'Backspace') && state.selectedTextId) {
        e.preventDefault();
        state.deleteTextLayer(state.selectedTextId);
        return;
      }

      // Arrow key nudging for selected text layer (Shift = 5x larger nudge)
      if (
        state.selectedTextId &&
        (e.key === 'ArrowUp' ||
          e.key === 'ArrowDown' ||
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight')
      ) {
        const layer = state.doc.textLayers.find((l) => l.id === state.selectedTextId);
        if (!layer) return;
        e.preventDefault();
        const step = e.shiftKey ? 0.015 : 0.003;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        state.updateTextLayer(layer.id, {
          x: Math.min(0.96, Math.max(0.04, layer.x + dx)),
          y: Math.min(0.96, Math.max(0.04, layer.y + dy)),
        });
      }
    };

    const handlePaste = (e: ClipboardEvent) => {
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
  }, [onPasteImageFile]);
}
