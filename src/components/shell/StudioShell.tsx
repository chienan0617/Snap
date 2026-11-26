import { useCallback, useEffect, useRef, type ChangeEvent } from 'react';
import { COPY } from '../../constants/copy.zh-TW';
import { loadPhotoFile } from '../../engine/imageLoader';
import { useIsMobile } from '../../hooks/useIsMobile';
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts';
import { useEditorStore } from '../../store/useEditorStore';
import { CanvasViewport } from '../canvas/CanvasViewport';
import { EmptyUploadStage } from '../canvas/EmptyUploadStage';
import { ImeTextOverlay } from '../canvas/ImeTextOverlay';
import { MobileTrashZone } from '../canvas/MobileTrashZone';
import { ExportModal } from '../export/ExportModal';
import { Phase2PreviewModal } from '../panels/Phase2PreviewModal';
import { DesktopInspector } from './DesktopInspector';
import { DesktopToolRail } from './DesktopToolRail';
import { DesktopTopBar } from './DesktopTopBar';
import { MobileChrome } from './MobileChrome';

export function StudioShell() {
  const isMobile = useIsMobile();
  const hasCanvas = useEditorStore((s) => s.doc.hasCanvas);
  const palette = useEditorStore((s) => s.doc.palette);
  const toast = useEditorStore((s) => s.toast);

  const importPhoto = useEditorStore((s) => s.importPhoto);
  const startBlankCanvas = useEditorStore((s) => s.startBlankCanvas);
  const showToast = useEditorStore((s) => s.showToast);
  const clearToast = useEditorStore((s) => s.clearToast);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handlePhotoFile = useCallback(
    async (file: File) => {
      try {
        const hadCanvasBefore = useEditorStore.getState().doc.hasCanvas;
        const loaded = await loadPhotoFile(file);
        importPhoto({
          src: loaded.src,
          width: loaded.width,
          height: loaded.height,
          name: loaded.name,
          palette: loaded.palette,
          preserveLayout: hadCanvasBefore,
        });
        showToast(
          hadCanvasBefore ? COPY.toasts.photoReplaced : COPY.toasts.photoLoaded,
          'success',
        );
      } catch {
        showToast(COPY.emptyStage.invalidFile, 'error');
      }
    },
    [importPhoto, showToast],
  );

  useKeyboardShortcuts({ onPasteImageFile: handlePhotoFile });

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => clearToast(), 2600);
    return () => window.clearTimeout(timer);
  }, [toast, clearToast]);

  const triggerFilePicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handlePhotoFile(file);
    }
    e.target.value = '';
  };

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#0B0C10] text-[#F4F5F7] flex flex-col">
      {/* Hidden shared file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/avif,image/*"
        onChange={handleFileInputChange}
        className="sr-only"
        aria-label={COPY.emptyStage.uploadButton}
      />

      {/* Signature Visual Move: Photo-reactive subtle ambient darkroom glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden z-0"
      >
        <div
          style={{
            background: `radial-gradient(circle at 30% 24%, ${palette.ambientPrimary} 0%, transparent 56%)`,
            opacity: hasCanvas ? 0.16 : 0.08,
          }}
          className="absolute -inset-24 blur-[96px] transition-all duration-700"
        />
        <div
          style={{
            background: `radial-gradient(circle at 74% 78%, ${palette.ambientSecondary} 0%, transparent 54%)`,
            opacity: hasCanvas ? 0.14 : 0.06,
          }}
          className="absolute -inset-24 blur-[96px] transition-all duration-700"
        />
      </div>

      {/* Desktop workbench layout (>= 768px) */}
      {!isMobile ? (
        <div className="relative z-10 flex flex-col h-full w-full">
          <DesktopTopBar />
          <div className="flex-1 min-h-0 flex">
            <DesktopToolRail />
            <main className="flex-1 min-w-0 h-full relative">
              {hasCanvas ? (
                <CanvasViewport isMobile={false} onDropImageFile={handlePhotoFile} />
              ) : (
                <EmptyUploadStage
                  onSelectFile={handlePhotoFile}
                  onRequestFileDialog={triggerFilePicker}
                  onStartBlank={() => {
                    startBlankCanvas();
                    showToast(COPY.toasts.blankCreated);
                  }}
                />
              )}
            </main>
            <DesktopInspector onRequestUpload={triggerFilePicker} />
          </div>
        </div>
      ) : (
        /* Mobile full-bleed IG-style layout (< 768px) */
        <div className="relative z-10 h-full w-full">
          <main className="h-full w-full relative">
            {hasCanvas ? (
              <CanvasViewport isMobile={true} onDropImageFile={handlePhotoFile} />
            ) : (
              <EmptyUploadStage
                onSelectFile={handlePhotoFile}
                onRequestFileDialog={triggerFilePicker}
                onStartBlank={() => {
                  startBlankCanvas();
                  showToast(COPY.toasts.blankCreated);
                }}
              />
            )}
          </main>
          <MobileChrome onRequestUpload={triggerFilePicker} />
          <MobileTrashZone />
        </div>
      )}

      {/* Synchronized Traditional Chinese IME Text Overlay */}
      <ImeTextOverlay isMobile={isMobile} />

      {/* Export Modal with live watermarked preview */}
      <ExportModal />

      {/* Honest Phase 2 Preview Modal */}
      <Phase2PreviewModal />

      {/* Subtle glass status toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed top-16 md:top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full glass-bar text-xs font-medium text-[#F4F5F7] whitespace-nowrap"
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
