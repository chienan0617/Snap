import { useEffect } from 'react';
import { DEFAULT_ELEMENT_ANIMATION } from '../constants/slideConfig';
import { getSlideLogicalSize } from '../engine/slideGeometry';
import { imageFileToDataUrl } from '../engine/slidesMediaStorage';
import { useSlidesStore } from '../store/useSlidesStore';
import type { ImageSlideElement } from '../types/slides.types';

function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
}

/**
 * Registers Slides Studio keyboard shortcuts & clipboard image paste,
 * strictly respecting Traditional Chinese IME composition (EC-03) and Present Mode isolation.
 */
export function useSlidesShortcuts(isEditingText: boolean): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // EC-03: Never fire canvas shortcuts while IME is composing
      if (e.isComposing || e.keyCode === 229) return;

      const state = useSlidesStore.getState();
      if (state.isPresenting) return;

      if (e.key === 'Escape') {
        if (state.editingElementId) {
          state.setEditingElementId(null);
        } else if (state.selectedElementIds.length > 0) {
          state.clearSelection();
        }
        return;
      }

      if (isEditingText || isEditableEventTarget(e.target)) {
        return;
      }

      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          state.redo();
        } else {
          state.undo();
        }
        return;
      }

      if (mod && key === 'y') {
        e.preventDefault();
        state.redo();
        return;
      }

      if (mod && key === 'c' && state.selectedElementIds.length > 0) {
        e.preventDefault();
        state.copySelectedElements();
        return;
      }

      if (mod && key === 'v' && state.clipboard.length > 0) {
        e.preventDefault();
        state.pasteClipboardElements();
        return;
      }

      if (mod && key === 'd' && state.selectedElementIds.length > 0) {
        e.preventDefault();
        state.duplicateSelectedElements();
        return;
      }

      if (mod && key === 'g' && state.selectedElementIds.length > 0) {
        e.preventDefault();
        if (e.shiftKey) {
          state.ungroupSelectedElements();
        } else if (state.selectedElementIds.length >= 2) {
          state.groupSelectedElements();
        }
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && state.selectedElementIds.length > 0) {
        e.preventDefault();
        state.deleteSelectedElements();
        return;
      }

      // Arrow-key logical pixel nudging (1px / Shift 10px)
      if (
        state.selectedElementIds.length > 0 &&
        (e.key === 'ArrowUp' ||
          e.key === 'ArrowDown' ||
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight')
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;

        const slide = state.slides.find((s) => s.id === state.activeSlideId);
        if (!slide) return;
        const unlockedTargets = slide.elements.filter(
          (el) => state.selectedElementIds.includes(el.id) && !el.locked,
        );
        if (unlockedTargets.length === 0) return;

        state.updateElementsBatch(
          unlockedTargets.map((el) => ({
            id: el.id,
            patch: { x: Math.round(el.x + dx), y: Math.round(el.y + dy) },
          })),
          { recordHistory: true },
        );
      }
    };

    // Clipboard image paste (Ctrl/Cmd+V with image from OS clipboard)
    const onPaste = (e: ClipboardEvent) => {
      const state = useSlidesStore.getState();
      if (state.isPresenting || isEditingText || isEditableEventTarget(e.target)) return;

      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (!blob) continue;
          e.preventDefault();
          void (async () => {
            const converted = await imageFileToDataUrl(blob);
            if (!converted.ok) {
              useSlidesStore.getState().setError(converted.error);
              return;
            }
            const cur = useSlidesStore.getState();
            const size = getSlideLogicalSize(cur.aspectRatio);
            const maxW = Math.round(size.width * 0.45);
            const maxH = Math.round(size.height * 0.55);
            const ratio = Math.min(
              maxW / Math.max(1, converted.value.width),
              maxH / Math.max(1, converted.value.height),
              1,
            );
            const w = Math.max(160, Math.round(converted.value.width * ratio));
            const h = Math.max(120, Math.round(converted.value.height * ratio));
            const imgEl: ImageSlideElement = {
              id: `el_img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
              name: '貼上圖片',
              type: 'image',
              groupId: null,
              x: Math.round((size.width - w) / 2),
              y: Math.round((size.height - h) / 2),
              width: w,
              height: h,
              rotationDeg: 0,
              opacity: 1,
              zIndex: 1,
              locked: false,
              hidden: false,
              animation: { ...DEFAULT_ELEMENT_ANIMATION },
              src: converted.value.dataUrl,
              mediaOrigin: 'inline',
              isSticker: false,
              fit: 'contain',
              borderRadius: 12,
            };
            useSlidesStore.getState().addElement(imgEl);
          })();
          return;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
    };
  }, [isEditingText]);
}
