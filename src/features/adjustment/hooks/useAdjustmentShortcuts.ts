import { useEffect, useRef } from 'react';

export interface AdjustmentShortcutHandlers {
  enabled: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onCancel: () => void;
  onConfirm: () => void;
  onCompareChange: (active: boolean) => void;
}

function isEditableElement(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLInputElement) {
    // Allow global shortcuts on range inputs? No, Space/Enter should still stay safe,
    // while text inputs MUST fully block Space/Enter/Escape/Undo shortcuts.
    return el.type !== 'range';
  }
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
    return true;
  }
  if (el instanceof HTMLElement && el.isContentEditable) {
    return true;
  }
  return false;
}

/**
 * Desktop darkroom keyboard shortcuts:
 * - Cmd/Ctrl + Z: Undo
 * - Cmd/Ctrl + Shift + Z / Ctrl + Y: Redo
 * - Escape: Cancel (or trigger discard confirmation)
 * - Enter: Confirm (when not focused on text input or button)
 * - Hold Space: Before/After original comparison
 *
 * Strictly yields during CJK/Zhuyin IME composition and inside form text inputs.
 */
export function useAdjustmentShortcuts({
  enabled,
  onUndo,
  onRedo,
  onCancel,
  onConfirm,
  onCompareChange,
}: AdjustmentShortcutHandlers): void {
  const spaceHeldRef = useRef(false);

  useEffect(() => {
    if (!enabled) return;

    const releaseSpace = () => {
      if (spaceHeldRef.current) {
        spaceHeldRef.current = false;
        onCompareChange(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;

      const activeEl = document.activeElement;
      if (isEditableElement(activeEl)) {
        return;
      }

      const mod = e.metaKey || e.ctrlKey;

      if (mod && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.stopPropagation();
        onUndo();
        return;
      }

      if (
        (mod && e.shiftKey && e.key.toLowerCase() === 'z') ||
        (mod && e.key.toLowerCase() === 'y')
      ) {
        e.preventDefault();
        e.stopPropagation();
        onRedo();
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
        return;
      }

      if (e.key === 'Enter' && !mod && !(activeEl instanceof HTMLButtonElement)) {
        e.preventDefault();
        e.stopPropagation();
        onConfirm();
        return;
      }

      if (e.code === 'Space' && !mod && !(activeEl instanceof HTMLButtonElement)) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat && !spaceHeldRef.current) {
          spaceHeldRef.current = true;
          onCompareChange(true);
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        releaseSpace();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('keyup', handleKeyUp, true);
    window.addEventListener('blur', releaseSpace);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('keyup', handleKeyUp, true);
      window.removeEventListener('blur', releaseSpace);
      releaseSpace();
    };
  }, [enabled, onCancel, onCompareChange, onConfirm, onRedo, onUndo]);
}
