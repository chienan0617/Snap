import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type JSX,
} from 'react';
import { LazyStickerCutoutModal, type StickerResult } from '../../../addons/sticker-cutout';
import { triggerBlobDownload } from '../../../engine/exportPipeline';
import { buildStyleFilterPassParams } from '../../../engine/filterPipeline';
import {
  AdjustmentOverlay,
  useAdjustmentStore,
  type AdjustmentHostAdapter,
  type AdjustmentParams,
} from '../../adjustment';
import { VideoPlaybackEngine } from '../engine/videoPlaybackEngine';
import { useVideoMediaActions } from '../hooks/useVideoMediaActions';
import { useVideoPlayback } from '../hooks/useVideoPlayback';
import { cancelPendingVideoAutoSave, useVideoStore } from '../store/useVideoStore';
import type { VideoToolTab } from '../types/video.types';
import { VideoExportModal } from './VideoExportModal';
import { VideoPreviewStage } from './VideoPreviewStage';
import { VideoTimeline } from './VideoTimeline';
import { VideoDesktopToolRail, VideoToolDock } from './VideoToolDock';
import { VideoTopBar } from './VideoTopBar';

interface VideoStudioPageProps {
  projectId: string;
  initialToolHint?: 'bgm-shared' | null;
  onConsumeToolHint?: () => void;
  onBackToHub: () => void;
}

function useIsCompactVideoLayout(): boolean {
  const [compact, setCompact] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 1023px)');
    const onChange = (e: MediaQueryListEvent) => setCompact(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return compact;
}

export function VideoStudioPage({
  projectId,
  initialToolHint = null,
  onConsumeToolHint,
  onBackToHub,
}: VideoStudioPageProps): JSX.Element {
  const isMobile = useIsCompactVideoLayout();
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [adjustmentChromeHidden, setAdjustmentChromeHidden] = useState(false);
  const [activeTab, setActiveTab] = useState<VideoToolTab>(
    initialToolHint === 'bgm-shared' ? 'music' : 'edit',
  );
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(
    initialToolHint === 'bgm-shared',
  );
  const [mobileSheetHeightPx, setMobileSheetHeightPx] = useState(248);
  const [cutoutSourceBlob, setCutoutSourceBlob] = useState<Blob | null>(null);

  const toast = useVideoStore((s) => s.toast);
  const clearToast = useVideoStore((s) => s.clearToast);
  const showToast = useVideoStore((s) => s.showToast);

  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const stickerInputRef = useRef<HTMLInputElement | null>(null);
  const cutoutPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const pipVideoInputRef = useRef<HTMLInputElement | null>(null);
  const pipImageInputRef = useRef<HTMLInputElement | null>(null);

  const engine = useMemo(() => {
    void projectId;
    return new VideoPlaybackEngine();
  }, [projectId]);
  const engineRef = useRef<VideoPlaybackEngine | null>(null);

  // StrictMode-safe VideoPlaybackEngine lifecycle: activate on mount, dispose cleanly on unmount
  useEffect(() => {
    engine.activate();
    engineRef.current = engine;

    return () => {
      if (engineRef.current === engine) {
        engineRef.current = null;
      }
      engine.dispose();
    };
  }, [engine]);

  useEffect(() => {
    if (initialToolHint === 'bgm-shared') {
      onConsumeToolHint?.();
    }
  }, [initialToolHint, onConsumeToolHint]);

  const {
    isImporting,
    cutoutStickers,
    sharedBgmList,
    vaultPhotos,
    importSharedBgm,
    deleteSharedBgm,
    readSharedBgmBlobUrl,
    importBuiltinAudioPreset,
    importPipVideoFile,
    importPipImageFile,
    importPipFromVaultPhoto,
    saveCutoutToSharedLibrary,
    deleteCutoutFromSharedLibrary,
    loadOrInitVideoProject,
    readStickerImageFileAsDataUrl,
    importVideoFiles,
    importAudioFile,
    startExport,
    cancelExport,
    resolvePreferredExportBackend,
    isStreamSaveSupported,
  } = useVideoMediaActions();

  // Initialize or restore video project record
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      if (!cancelled) {
        await loadOrInitVideoProject(projectId);
      }
    };
    void run();

    return () => {
      cancelled = true;
      cancelPendingVideoAutoSave();
    };
  }, [loadOrInitVideoProject, projectId]);

  // On desktop, automatically follow timeline selection changes to the relevant inspector tab
  useEffect(() => {
    if (isMobile) return;
    let lastKey = '';
    return useVideoStore.subscribe((state) => {
      const sel = state.selectedItem;
      if (!sel) return;
      const key = `${sel.kind}:${sel.id}`;
      if (key === lastKey) return;
      lastKey = key;

      if (sel.kind === 'audio') {
        setActiveTab('music');
      } else if (sel.kind === 'pip') {
        setActiveTab('pip');
      } else if (sel.kind === 'effect') {
        setActiveTab('effects');
      } else if (sel.kind === 'subtitle') {
        setActiveTab('subtitles');
      } else if (sel.kind === 'overlay') {
        const ov = state.payload.overlays.find((o) => o.id === sel.id);
        if (ov) {
          setActiveTab(ov.kind === 'text' ? 'text' : 'sticker');
        }
      }
    });
  }, [isMobile]);

  const { seekTo, togglePlay, stepFrame, jumpToAdjacentCutOrMarker } = useVideoPlayback({
    engine,
    disabled: exportModalOpen || adjustmentChromeHidden || Boolean(cutoutSourceBlob),
  });

  // Auto-dismiss toasts
  useEffect(() => {
    if (!toast) return;
    const duration = toast.tone === 'error' ? 4800 : 2600;
    const timer = window.setTimeout(() => clearToast(), duration);
    return () => window.clearTimeout(timer);
  }, [toast, clearToast]);

  // Shared 15-Parameter WebGL2 AdjustmentOverlay host adapter for Video
  const videoAdjustmentAdapter = useMemo<AdjustmentHostAdapter>(
    () => ({
      getBasePhotoSource: () => engineRef.current?.captureCurrentBaseFrameCanvas() ?? null,
      getExistingParams: () => useVideoStore.getState().payload.adjustments,
      getActiveStyleFilter: () => {
        const { styleFilterId, styleFilterIntensity } = useVideoStore.getState().payload;
        if (!styleFilterId) return null;
        return buildStyleFilterPassParams(styleFilterId, styleFilterIntensity);
      },
      commitAdjustment: async (params: AdjustmentParams) => {
        useVideoStore.getState().setAdjustments(params, true);
      },
      syncBasePhotoPreview: (params: AdjustmentParams) => {
        useVideoStore.getState().setAdjustments(params, false);
      },
      setMainChromeHidden: (hidden: boolean) => {
        setAdjustmentChromeHidden(hidden);
      },
      notify: (message: string, tone = 'neutral') => {
        useVideoStore.getState().showToast(message, tone);
      },
    }),
    [],
  );

  const handleOpenAdjustDarkroom = useCallback(() => {
    const st = useVideoStore.getState();
    if (st.payload.clips.length === 0) {
      showToast('請先匯入影片片段再進行 15 項調色', 'error');
      return;
    }
    st.setIsPlaying(false);
    const stylePass = st.payload.styleFilterId
      ? buildStyleFilterPassParams(st.payload.styleFilterId, st.payload.styleFilterIntensity)
      : null;

    useAdjustmentStore.getState().openSession(st.payload.adjustments, {
      defaultHistogramVisible: !isMobile,
      activeStyleFilterLabel: stylePass
        ? `${stylePass.label} ${stylePass.intensity}%`
        : null,
    });
  }, [isMobile, showToast]);

  const handleCaptureSnapshot = useCallback(async () => {
    const eng = engineRef.current;
    if (!eng) return;
    const dataUrl = eng.captureCurrentFramePngDataUrl();
    if (!dataUrl) {
      showToast('目前無法擷取畫面影格。', 'error');
      return;
    }
    try {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      triggerBlobDownload(blob, `ca-studio-frame-${stamp}.png`);
      showToast('已下載目前影格 PNG', 'success');
    } catch {
      showToast('擷取影格失敗。', 'error');
    }
  }, [showToast]);

  const handleBackToHub = useCallback(async () => {
    useVideoStore.getState().setIsPlaying(false);
    const eng = engineRef.current;
    const thumb = eng ? eng.capturePreviewThumbnail() : null;
    await useVideoStore.getState().flushAutoSave(thumb);
    if (eng) {
      eng.dispose();
      engineRef.current = null;
    }
    onBackToHub();
  }, [onBackToHub]);

  const handleVideoInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void importVideoFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleAudioInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void importAudioFile(file);
    e.target.value = '';
  };

  const handlePipVideoInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void importPipVideoFile(file);
    e.target.value = '';
  };

  const handlePipImageInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void importPipImageFile(file);
    e.target.value = '';
  };

  const handleCutoutPhotoInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    useVideoStore.getState().setIsPlaying(false);
    setCutoutSourceBlob(file);
  };

  const handleCutoutStickerCreated = useCallback(
    async (result: StickerResult) => {
      await saveCutoutToSharedLibrary(result);
      const st = useVideoStore.getState();
      const startMs = Math.min(st.currentTimeMs, Math.max(0, st.totalDurationMs - 500));
      const endMs = Math.min(Math.max(st.totalDurationMs, 3000), startMs + 2500);
      st.addOverlay({
        id: `stk_${Date.now().toString(36)}`,
        kind: 'sticker',
        startMs,
        endMs,
        x: 0.5,
        y: 0.5,
        scale: 1,
        rotationDeg: 0,
        opacity: 1,
        enterAnimation: 'pop',
        exitAnimation: 'fade',
        payload: {
          type: 'sticker',
          imageUrl: result.dataUrl,
          label: '去背貼圖',
        },
      });
      setCutoutSourceBlob(null);
      showToast('已收藏至共用貼圖庫並加入影片時間軸', 'success');
    },
    [saveCutoutToSharedLibrary, showToast],
  );

  const handleCutoutSaveOnly = useCallback(
    async (result: StickerResult) => {
      await saveCutoutToSharedLibrary(result);
      setCutoutSourceBlob(null);
      showToast('已收藏至修圖／影片共用去背貼圖庫', 'success');
    },
    [saveCutoutToSharedLibrary, showToast],
  );

  const handleStickerInputChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const dataUrl = await readStickerImageFileAsDataUrl(file);
    if (!dataUrl) {
      showToast('無法讀取貼圖檔案，請選擇 PNG 或 WebP 圖片。', 'error');
      return;
    }
    const st = useVideoStore.getState();
    const startMs = Math.min(st.currentTimeMs, Math.max(0, st.totalDurationMs - 500));
    const endMs = Math.min(Math.max(st.totalDurationMs, 3000), startMs + 2500);
    st.addOverlay({
      id: `stk_${Date.now().toString(36)}`,
      kind: 'sticker',
      startMs,
      endMs,
      x: 0.5,
      y: 0.5,
      scale: 1,
      rotationDeg: 0,
      opacity: 1,
      enterAnimation: 'pop',
      exitAnimation: 'fade',
      payload: {
        type: 'sticker',
        imageUrl: dataUrl,
        label: file.name.replace(/\.[^/.]+$/, '') || '自訂貼圖',
      },
    });
    showToast('已加入貼圖至時間軸', 'success');
  };

  const dockCommonProps = {
    activeTab,
    mobileDrawerOpen,
    onChangeActiveTab: setActiveTab,
    onChangeMobileDrawerOpen: setMobileDrawerOpen,
    mobileSheetHeightPx,
    mobileSheetMinHeightPx: 176,
    mobileSheetMaxHeightPx: 360,
    onChangeMobileSheetHeightPx: setMobileSheetHeightPx,
    musicInitialSubTab:
      initialToolHint === 'bgm-shared' ? ('shared' as const) : ('local' as const),
    isImporting,
    cutoutStickers,
    sharedBgmList,
    vaultPhotos,
    onSelectSharedBgm: (rec: (typeof sharedBgmList)[number]) => void importSharedBgm(rec),
    onDeleteSharedBgm: (id: string) => void deleteSharedBgm(id),
    onReadSharedBgmUrl: readSharedBgmBlobUrl,
    onImportBuiltinPreset: (presetId: string) => void importBuiltinAudioPreset(presetId),
    onRequestImportVideo: () => videoInputRef.current?.click(),
    onRequestImportAudio: () => audioInputRef.current?.click(),
    onRequestImportPipVideo: () => pipVideoInputRef.current?.click(),
    onRequestImportPipImage: () => pipImageInputRef.current?.click(),
    onSelectVaultPhoto: (item: (typeof vaultPhotos)[number]) => void importPipFromVaultPhoto(item),
    onRequestCreateCutout: () => cutoutPhotoInputRef.current?.click(),
    onRequestImportStickerImage: () => stickerInputRef.current?.click(),
    onDeleteCutoutFromLibrary: (id: string) => void deleteCutoutFromSharedLibrary(id),
    onReadImageAsDataUrl: readStickerImageFileAsDataUrl,
    onOpenAdjustDarkroom: handleOpenAdjustDarkroom,
    onSeek: seekTo,
  };

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#0B0C10] text-[#F4F5F7] flex flex-col">
      {/* Hidden file inputs */}
      <input
        ref={videoInputRef}
        type="file"
        multiple
        accept="video/mp4,video/webm,video/quicktime,video/*"
        onChange={handleVideoInputChange}
        className="sr-only"
        aria-label="選擇影片片段"
      />
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/mpeg,audio/wav,audio/mp4,audio/x-m4a,audio/*"
        onChange={handleAudioInputChange}
        className="sr-only"
        aria-label="選擇背景音樂檔"
      />
      <input
        ref={stickerInputRef}
        type="file"
        accept="image/png,image/webp,image/*"
        onChange={(e) => void handleStickerInputChange(e)}
        className="sr-only"
        aria-label="選擇貼圖圖片"
      />
      <input
        ref={cutoutPhotoInputRef}
        type="file"
        accept="image/*"
        onChange={handleCutoutPhotoInputChange}
        className="sr-only"
        aria-label="選擇照片製作去背貼圖"
      />
      <input
        ref={pipVideoInputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime,video/*"
        onChange={handlePipVideoInputChange}
        className="sr-only"
        aria-label="選擇重疊影片"
      />
      <input
        ref={pipImageInputRef}
        type="file"
        accept="image/*"
        onChange={handlePipImageInputChange}
        className="sr-only"
        aria-label="選擇重疊圖片"
      />

      {!adjustmentChromeHidden && (
        <VideoTopBar
          onBackToHub={() => void handleBackToHub()}
          onOpenExport={() => {
            useVideoStore.getState().setIsPlaying(false);
            setExportModalOpen(true);
          }}
        />
      )}

      {/* Middle Area: Desktop Left 9-Tool Rail + Preview Stage & Multi-Track Timeline + Right Inspector */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {!isMobile && !adjustmentChromeHidden && (
          <VideoDesktopToolRail activeTab={activeTab} onSelectTab={setActiveTab} />
        )}

        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          <VideoPreviewStage
            engine={engine}
            isImporting={isImporting}
            compact={isMobile && mobileDrawerOpen}
            onImportFiles={(files) => void importVideoFiles(files)}
            onRequestFilePicker={() => videoInputRef.current?.click()}
            onTogglePlay={togglePlay}
            onStepFrame={stepFrame}
            onJumpAdjacentCut={jumpToAdjacentCutOrMarker}
            onCaptureSnapshot={() => void handleCaptureSnapshot()}
          />

          <VideoTimeline
            compact={isMobile && mobileDrawerOpen}
            onSeek={seekTo}
            onRequestImportVideo={() => videoInputRef.current?.click()}
            onOpenTransitions={() => {
              setActiveTab('edit');
              if (isMobile) setMobileDrawerOpen(true);
            }}
          />
        </div>

        {/* Desktop Right Inspector */}
        {!isMobile && !adjustmentChromeHidden && (
          <VideoToolDock isMobile={false} {...dockCommonProps} />
        )}
      </div>

      {/* Mobile Bottom 9-Tool Glass Dock + Slide-up Sheet */}
      {isMobile && !adjustmentChromeHidden && (
        <VideoToolDock isMobile={true} {...dockCommonProps} />
      )}

      {/* Shared Photo Editor AI Cutout Sticker Modal */}
      {cutoutSourceBlob && (
        <Suspense fallback={null}>
          <LazyStickerCutoutModal
            isOpen={true}
            sourceImage={cutoutSourceBlob}
            onClose={() => setCutoutSourceBlob(null)}
            onStickerCreated={(res) => void handleCutoutStickerCreated(res)}
            onSaveOnly={(res) => void handleCutoutSaveOnly(res)}
          />
        </Suspense>
      )}

      {/* Shared 15-Parameter WebGL2 Darkroom Adjustment Overlay */}
      <AdjustmentOverlay adapter={videoAdjustmentAdapter} />

      {/* Video Export Settings & Progress Modal */}
      <VideoExportModal
        isOpen={exportModalOpen}
        preferredBackend={resolvePreferredExportBackend()}
        isStreamSaveSupported={isStreamSaveSupported}
        onClose={() => setExportModalOpen(false)}
        onStartExport={startExport}
        onCancelExport={cancelExport}
      />

      {/* Status Toast */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className={`fixed top-16 left-1/2 z-50 px-4 py-2 rounded-full glass-bar text-xs font-medium text-[#F4F5F7] max-w-[92vw] animate-toast-in pointer-events-none ${
            toast.tone === 'error' ? 'border-[#EF4444]/45 text-[#FECACA]' : ''
          }`}
        >
          <span className="truncate block">{toast.message}</span>
        </div>
      )}
    </div>
  );
}
