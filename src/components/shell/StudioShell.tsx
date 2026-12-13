import { Suspense, useCallback, useEffect, useMemo, useRef, type ChangeEvent } from 'react';
import { LazyStickerCutoutModal, type StickerResult } from '../../addons/sticker-cutout';
import { COPY } from '../../constants/copy.zh-TW';
import { buildStyleFilterPassParams } from '../../engine/filterPipeline';
import { getCachedImage, loadImageElement, loadPhotoFile } from '../../engine/imageLoader';
import {
  AdjustmentOverlay,
  createCanvasHostAdapter,
  useAdjustmentStore,
} from '../../features/adjustment';
import { useAutoSaveDrafts } from '../../hooks/useAutoSaveDrafts';
import { useCutoutLibrary } from '../../hooks/useCutoutLibrary';
import { useIsMobile } from '../../hooks/useIsMobile';
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts';
import { debugLogger, extractErrorInfo } from '../../services/debugLogger';
import { idbStorageAdapter } from '../../storage/idbStorageAdapter';
import { useEditorStore } from '../../store/useEditorStore';
import type { SavedCutoutRecord } from '../../types/cutout';
import { CanvasViewport } from '../canvas/CanvasViewport';
import { EmptyUploadStage } from '../canvas/EmptyUploadStage';
import { ImeTextOverlay } from '../canvas/ImeTextOverlay';
import { MobileTrashZone } from '../canvas/MobileTrashZone';
import { DebugLogDrawer } from '../debug/DebugLogDrawer';
import { DraftsModal } from '../drafts/DraftsModal';
import { ExportModal } from '../export/ExportModal';
import { DesktopInspector } from './DesktopInspector';
import { DesktopToolRail } from './DesktopToolRail';
import { DesktopTopBar } from './DesktopTopBar';
import { MobileChrome } from './MobileChrome';

export interface StudioShellProps {
  initialDraftId?: string | null;
  startFresh?: boolean;
  onBackToHub?: () => void;
  onDraftIdAssigned?: (draftId: string) => void;
}

export function StudioShell({
  initialDraftId = null,
  startFresh = false,
  onBackToHub,
  onDraftIdAssigned,
}: StudioShellProps = {}) {
  const isMobile = useIsMobile();
  const hasCanvas = useEditorStore((s) => s.doc.hasCanvas);
  const hasPhoto = useEditorStore((s) => Boolean(s.doc.photoSrc));
  const adjustmentChromeHidden = useEditorStore((s) => s.adjustmentChromeHidden);
  const palette = useEditorStore((s) => s.doc.palette);
  const toast = useEditorStore((s) => s.toast);

  const importPhoto = useEditorStore((s) => s.importPhoto);
  const addPipLayer = useEditorStore((s) => s.addPipLayer);
  const addCutoutLayer = useEditorStore((s) => s.addCutoutLayer);
  const replacePipWithCutout = useEditorStore((s) => s.replacePipWithCutout);
  const cutoutModalSession = useEditorStore((s) => s.cutoutModalSession);
  const openCutoutModal = useEditorStore((s) => s.openCutoutModal);
  const closeCutoutModal = useEditorStore((s) => s.closeCutoutModal);
  const setMobileSheetOpen = useEditorStore((s) => s.setMobileSheetOpen);
  const startBlankCanvas = useEditorStore((s) => s.startBlankCanvas);
  const createNewEmptyStudio = useEditorStore((s) => s.createNewEmptyStudio);
  const setDebugDrawerOpen = useEditorStore((s) => s.setDebugDrawerOpen);
  const setAdjustmentChromeHidden = useEditorStore((s) => s.setAdjustmentChromeHidden);
  const commitAdjustments = useEditorStore((s) => s.commitAdjustments);
  const showToast = useEditorStore((s) => s.showToast);
  const clearToast = useEditorStore((s) => s.clearToast);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pipInputRef = useRef<HTMLInputElement | null>(null);
  const cutoutInputRef = useRef<HTMLInputElement | null>(null);
  const thumbnailCaptureRef = useRef<(() => string | null) | null>(null);

  const captureThumbnail = useCallback(() => {
    return thumbnailCaptureRef.current ? thumbnailCaptureRef.current() : null;
  }, []);

  const { saveCurrentNow, saveCurrentSilent } = useAutoSaveDrafts({
    captureThumbnail,
    initialDraftId,
    startFresh,
    onDraftIdAssigned,
  });
  const { saveCutoutToLibrary, removeCutoutFromLibrary } = useCutoutLibrary();

  const buildSavedCutoutRecord = useCallback((result: StickerResult): SavedCutoutRecord => {
    const outlineWidth = result.postProcessOptions?.outlineWidthPx ?? 8;
    const outlineColor = result.postProcessOptions?.outlineColor ?? '#FFFFFF';
    return {
      id: `cut_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: Date.now(),
      pngBlob: result.rawPngBlob ?? result.blob,
      outlinedBlob: result.blob,
      width: result.width,
      height: result.height,
      outlineEnabled: outlineWidth > 0,
      outlineWidth,
      outlineColor,
    };
  }, []);

  const persistCutoutSafely = useCallback(
    async (result: StickerResult) => {
      try {
        await saveCutoutToLibrary(buildSavedCutoutRecord(result));
      } catch (err) {
        const info = extractErrorInfo(err);
        debugLogger.warn(
          'storage.cutoutLibrary',
          'saveCutout',
          '去背貼圖存入本機貼圖庫失敗',
          `${info.name}: ${info.message}`,
        );
      }
    },
    [buildSavedCutoutRecord, saveCutoutToLibrary],
  );

  const handleStickerCreated = useCallback(
    async (result: StickerResult) => {
      await persistCutoutSafely(result);
      const session = useEditorStore.getState().cutoutModalSession;
      if (session?.replacePipId) {
        replacePipWithCutout(session.replacePipId, {
          src: result.dataUrl,
          width: result.width,
          height: result.height,
        });
        showToast(COPY.cutout.replacedOnCanvas, 'success');
      } else {
        addCutoutLayer({
          src: result.dataUrl,
          width: result.width,
          height: result.height,
        });
        showToast(COPY.cutout.addedToCanvas, 'success');
      }
      setMobileSheetOpen(false);
    },
    [addCutoutLayer, persistCutoutSafely, replacePipWithCutout, setMobileSheetOpen, showToast],
  );

  const handleSaveCutoutOnly = useCallback(
    async (result: StickerResult) => {
      try {
        await saveCutoutToLibrary(buildSavedCutoutRecord(result));
        showToast(COPY.cutout.savedToLibrary, 'success');
      } catch (err) {
        const info = extractErrorInfo(err);
        debugLogger.error(
          'storage.cutoutLibrary',
          'saveCutout',
          '儲存去背貼圖至本機失敗',
          `${info.name}: ${info.message}`,
        );
        showToast('儲存去背貼圖失敗，請檢查瀏覽器儲存空間。', 'error');
      }
    },
    [buildSavedCutoutRecord, saveCutoutToLibrary, showToast],
  );

  const handleOpenAdjustmentMode = useCallback(() => {
    const state = useEditorStore.getState();
    const photoSrc = state.doc.photoSrc;
    if (!photoSrc) {
      showToast('請先匯入照片再進行參數調整', 'error');
      return;
    }

    const launch = () => {
      const latest = useEditorStore.getState();
      const stylePass = buildStyleFilterPassParams(
        latest.doc.filter.filterId,
        latest.doc.filter.intensity,
      );
      useAdjustmentStore.getState().openSession(latest.doc.adjustments, {
        defaultHistogramVisible: !isMobile,
        activeStyleFilterLabel: stylePass
          ? `${stylePass.label} ${stylePass.intensity}%`
          : null,
      });
    };

    if (getCachedImage(photoSrc)) {
      launch();
    } else {
      void loadImageElement(photoSrc)
        .then(() => launch())
        .catch(() => showToast('無法讀取主照片來源，請重新匯入照片。', 'error'));
    }
  }, [isMobile, showToast]);

  const adjustmentAdapter = useMemo(
    () =>
      createCanvasHostAdapter({
        getBasePhotoSource: () => {
          const src = useEditorStore.getState().doc.photoSrc;
          return src ? getCachedImage(src) : null;
        },
        getRawAdjustments: () => useEditorStore.getState().doc.adjustments,
        getActiveStyleFilter: () => {
          const { filterId, intensity } = useEditorStore.getState().doc.filter;
          return buildStyleFilterPassParams(filterId, intensity);
        },
        onCommitParams: async (params) => {
          commitAdjustments(params);
          showToast('已套用暗房調色參數', 'success');
        },
        onSetMainChromeHidden: (hidden) => {
          setAdjustmentChromeHidden(hidden);
        },
        onNotify: (message, tone) => {
          showToast(message, tone);
        },
      }),
    [commitAdjustments, setAdjustmentChromeHidden, showToast],
  );

  const handleGoHome = useCallback(async () => {
    const state = useEditorStore.getState();
    if (state.doc.hasCanvas) {
      await saveCurrentSilent();
    }
    await idbStorageAdapter.setActiveDraftId(null);
    if (onBackToHub) {
      onBackToHub();
      return;
    }
    if (!state.doc.hasCanvas) return;
    createNewEmptyStudio();
    showToast(COPY.toasts.returnedHome);
  }, [createNewEmptyStudio, onBackToHub, saveCurrentSilent, showToast]);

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
      } catch (err) {
        const info = extractErrorInfo(err);
        debugLogger.error(
          'upload.photo',
          'handlePhotoFile',
          '匯入主圖照片失敗',
          `${info.name}: ${info.message}`,
          { fileName: file.name, fileSize: file.size, fileType: file.type },
        );
        showToast(COPY.emptyStage.invalidFile, 'error');
      }
    },
    [importPhoto, showToast],
  );

  const handlePipFile = useCallback(
    async (file: File) => {
      try {
        const loaded = await loadPhotoFile(file);
        addPipLayer({ src: loaded.src, width: loaded.width, height: loaded.height });
        if (isMobile) {
          useEditorStore.getState().setActiveTool('pip', true);
        }
        showToast(COPY.toasts.pipAdded, 'success');
      } catch (err) {
        const info = extractErrorInfo(err);
        debugLogger.error(
          'upload.pip',
          'handlePipFile',
          '匯入疊加照片失敗',
          `${info.name}: ${info.message}`,
          { fileName: file.name, fileSize: file.size, fileType: file.type },
        );
        showToast(COPY.emptyStage.invalidFile, 'error');
      }
    },
    [addPipLayer, isMobile, showToast],
  );

  useKeyboardShortcuts({
    onPasteImageFile: handlePhotoFile,
    onSaveNow: () => {
      void saveCurrentNow();
    },
  });

  // Support ?debug=1 URL query to open diagnostic drawer immediately on load
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('debug') === '1') {
        setDebugDrawerOpen(true);
      }
    } catch {
      // ignore
    }
  }, [setDebugDrawerOpen]);

  useEffect(() => {
    if (!toast) return;
    const duration = toast.tone === 'error' ? 4800 : 2600;
    const timer = window.setTimeout(() => clearToast(), duration);
    return () => window.clearTimeout(timer);
  }, [toast, clearToast]);

  const triggerFilePicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const triggerPipPicker = useCallback(() => {
    pipInputRef.current?.click();
  }, []);

  const triggerCutoutPicker = useCallback(() => {
    cutoutInputRef.current?.click();
  }, []);

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void handlePhotoFile(file);
    e.target.value = '';
  };

  const handlePipInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void handlePipFile(file);
    e.target.value = '';
  };

  const handleCutoutInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      openCutoutModal(file, null);
    }
    e.target.value = '';
  };

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#0B0C10] text-[#F4F5F7] flex flex-col">
      {/* Hidden base photo file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/avif,image/*"
        onChange={handleFileInputChange}
        className="sr-only"
        aria-label={COPY.emptyStage.uploadButton}
      />

      {/* Hidden PiP overlay photo input */}
      <input
        ref={pipInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/avif,image/*"
        onChange={handlePipInputChange}
        className="sr-only"
        aria-label={COPY.sticker.addPipButton}
      />

      {/* Hidden AI cutout photo input */}
      <input
        ref={cutoutInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/avif,image/*"
        onChange={handleCutoutInputChange}
        className="sr-only"
        aria-label={COPY.cutout.buttonLabel}
      />

      {/* Signature Visual Move: Photo-reactive subtle ambient darkroom glow */}
      {hasCanvas && hasPhoto && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden z-0">
          <div
            style={{
              background: `radial-gradient(circle at 30% 24%, ${palette.ambientPrimary} 0%, transparent 56%)`,
              opacity: 0.16,
            }}
            className="absolute -inset-24 blur-[96px] transition-all duration-700"
          />
          <div
            style={{
              background: `radial-gradient(circle at 74% 78%, ${palette.ambientSecondary} 0%, transparent 54%)`,
              opacity: 0.14,
            }}
            className="absolute -inset-24 blur-[96px] transition-all duration-700"
          />
        </div>
      )}

      {/* Desktop workbench layout (>= 768px) */}
      {!isMobile ? (
        <div className="relative z-10 flex flex-col h-full w-full">
          {!adjustmentChromeHidden && (
            <DesktopTopBar onGoHome={handleGoHome} onSaveNow={saveCurrentNow} />
          )}
          <div className="flex-1 min-h-0 flex">
            {!adjustmentChromeHidden && (
              <DesktopToolRail onOpenAdjustmentMode={handleOpenAdjustmentMode} />
            )}
            <main className="flex-1 min-w-0 h-full relative">
              {hasCanvas ? (
                <CanvasViewport
                  isMobile={false}
                  onDropImageFile={handlePhotoFile}
                  thumbnailCaptureRef={thumbnailCaptureRef}
                />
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
            {!adjustmentChromeHidden && (
              <DesktopInspector
                onRequestUpload={triggerFilePicker}
                onRequestPipUpload={triggerPipPicker}
                onRequestCutoutUpload={triggerCutoutPicker}
                onRemoveCutoutFromLibrary={removeCutoutFromLibrary}
                onOpenAdjustmentMode={handleOpenAdjustmentMode}
              />
            )}
          </div>
        </div>
      ) : (
        /* Mobile full-bleed IG-style layout (< 768px) */
        <div className="relative z-10 h-full w-full">
          <main className="h-full w-full relative">
            {hasCanvas ? (
              <CanvasViewport
                isMobile={true}
                onDropImageFile={handlePhotoFile}
                thumbnailCaptureRef={thumbnailCaptureRef}
              />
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
          <MobileChrome
            onRequestUpload={triggerFilePicker}
            onRequestPipUpload={triggerPipPicker}
            onRequestCutoutUpload={triggerCutoutPicker}
            onRemoveCutoutFromLibrary={removeCutoutFromLibrary}
            onGoHome={handleGoHome}
            onSaveNow={saveCurrentNow}
            onOpenAdjustmentMode={handleOpenAdjustmentMode}
          />
          <MobileTrashZone />
        </div>
      )}

      {/* Full-Screen Immersive 15-Parameter Darkroom Adjustment Mode */}
      <AdjustmentOverlay adapter={adjustmentAdapter} />

      {/* Unified Traditional Chinese IME Text Editor Overlay */}
      <ImeTextOverlay isMobile={isMobile} />

      {/* Lazy-loaded Dual-Engine SAM 2.1 + Cloudflare Sticker Cutout Add-on (mounted strictly on demand) */}
      {cutoutModalSession && (
        <Suspense fallback={null}>
          <LazyStickerCutoutModal
            isOpen={true}
            sourceImage={cutoutModalSession.sourceBlob}
            replacePipId={cutoutModalSession.replacePipId}
            onClose={closeCutoutModal}
            onStickerCreated={handleStickerCreated}
            onSaveOnly={handleSaveCutoutOnly}
            onOpenDebugLogs={() => setDebugDrawerOpen(true)}
          />
        </Suspense>
      )}

      {/* Export Modal with live watermarked preview */}
      <ExportModal />

      {/* Drafts Library Modal */}
      <DraftsModal onSaveCurrentNow={saveCurrentNow} />

      {/* Debug Logging & Diagnostics Drawer */}
      <DebugLogDrawer />

      {/* Animated frosted glass status toast (error toasts allow 1-tap inspection) */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className={`fixed top-16 md:top-16 left-1/2 z-50 px-4 py-2 rounded-full glass-bar text-xs font-medium text-[#F4F5F7] max-w-[92vw] flex items-center gap-2 animate-toast-in ${
            toast.tone === 'error' ? 'pointer-events-auto border-red-400/35' : 'pointer-events-none'
          }`}
        >
          <span className="truncate">{toast.message}</span>
          {toast.tone === 'error' && (
            <button
              type="button"
              onClick={() => {
                clearToast();
                setDebugDrawerOpen(true);
              }}
              className="shrink-0 px-2 py-0.5 rounded-full bg-red-500/25 border border-red-400/40 text-[11px] font-semibold text-red-100 hover:bg-red-500/35 cursor-pointer"
            >
              {COPY.debug.inspectError}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
