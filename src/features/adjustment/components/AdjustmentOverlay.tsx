import { useCallback, useEffect, useRef, useState, type JSX } from 'react';
import { DEFAULT_ADJUSTMENT_PARAMS } from '../constants/adjustmentParams';
import { AdjustmentPipeline } from '../engine/adjustmentPipeline';
import { useAdjustmentShortcuts } from '../hooks/useAdjustmentShortcuts';
import {
  hasUnsavedAdjustmentChanges,
  useAdjustmentStore,
} from '../store/useAdjustmentStore';
import type {
  AdjustmentHostAdapter,
  AdjustmentImageSource,
  StyleFilterPassParams,
} from '../types/adjustment.types';
import { AdjustmentCanvasStage } from './AdjustmentCanvasStage';
import { AdjustmentControlPanel } from './AdjustmentControlPanel';
import { AdjustmentTopBar } from './AdjustmentTopBar';

interface AdjustmentOverlayProps {
  adapter: AdjustmentHostAdapter;
}

export function AdjustmentOverlay({
  adapter,
}: AdjustmentOverlayProps): JSX.Element | null {
  const isOpen = useAdjustmentStore((s) => s.isOpen);
  const draftParams = useAdjustmentStore((s) => s.draftParams);
  const committedSnapshot = useAdjustmentStore((s) => s.committedSnapshot);
  const isComparingOriginal = useAdjustmentStore((s) => s.isComparingOriginal);
  const isHistogramVisible = useAdjustmentStore((s) => s.isHistogramVisible);
  const rendererBackend = useAdjustmentStore((s) => s.rendererBackend);

  const setStatus = useAdjustmentStore((s) => s.setStatus);
  const setRendererBackend = useAdjustmentStore((s) => s.setRendererBackend);
  const setHistogramData = useAdjustmentStore((s) => s.setHistogramData);
  const setComparingOriginal = useAdjustmentStore((s) => s.setComparingOriginal);
  const setPendingCancelConfirm = useAdjustmentStore((s) => s.setPendingCancelConfirm);
  const setLastError = useAdjustmentStore((s) => s.setLastError);
  const loadPresets = useAdjustmentStore((s) => s.loadPresets);
  const closeSession = useAdjustmentStore((s) => s.closeSession);
  const undo = useAdjustmentStore((s) => s.undo);
  const redo = useAdjustmentStore((s) => s.redo);

  const pipelineRef = useRef<AdjustmentPipeline | null>(null);
  const sourceRef = useRef<AdjustmentImageSource | null>(null);
  const styleFilterRef = useRef<StyleFilterPassParams | null>(null);
  const adapterRef = useRef(adapter);
  useEffect(() => {
    adapterRef.current = adapter;
  }, [adapter]);

  const [canvasEl, setCanvasEl] = useState<HTMLCanvasElement | null>(null);
  const [mountSeq, setMountSeq] = useState(0);

  const handleCanvasElement = useCallback((el: HTMLCanvasElement | null) => {
    setCanvasEl(el);
  }, []);

  // Session open/close lifecycle: hide main chrome, validate base photo, load local presets
  useEffect(() => {
    if (!isOpen) {
      sourceRef.current = null;
      styleFilterRef.current = null;
      return;
    }

    const host = adapterRef.current;
    const source = host.getBasePhotoSource();
    if (!source) {
      host.notify?.('請先匯入照片再進行參數調整', 'error');
      closeSession();
      return;
    }

    sourceRef.current = source;
    styleFilterRef.current = host.getActiveStyleFilter?.() ?? null;
    host.setMainChromeHidden(true);
    void loadPresets();

    return () => {
      pipelineRef.current?.dispose();
      pipelineRef.current = null;
      host.setMainChromeHidden(false);
    };
  }, [isOpen, closeSession, loadPresets]);

  // Mount/remount AdjustmentPipeline whenever canvasEl mounts (including WebGL2 -> Canvas2D fallback)
  useEffect(() => {
    if (!isOpen || !canvasEl || !sourceRef.current) return;

    const pipeline = new AdjustmentPipeline();
    pipelineRef.current = pipeline;

    const force2d = rendererBackend === 'canvas2d';
    const mountRes = pipeline.mount(canvasEl, sourceRef.current, {
      maxPreviewEdge: 1600,
      forceCanvas2D: force2d,
      onBackendChange: (nextBackend) => {
        setRendererBackend(nextBackend);
      },
    });

    if (!mountRes.ok) {
      setLastError(mountRes.error);
      adapterRef.current.notify?.(mountRes.error.message, 'error');
      pipeline.dispose();
      pipelineRef.current = null;
      closeSession();
      return;
    }

    if (mountRes.value !== rendererBackend) {
      setRendererBackend(mountRes.value);
    }

    const state = useAdjustmentStore.getState();
    const effectiveParams = state.isComparingOriginal
      ? DEFAULT_ADJUSTMENT_PARAMS
      : state.draftParams;
    const effectiveStyle = state.isComparingOriginal ? null : styleFilterRef.current;

    pipeline.renderNow(effectiveParams, {
      styleFilter: effectiveStyle,
      onHistogram: state.isHistogramVisible ? setHistogramData : undefined,
      forceHistogram: state.isHistogramVisible,
    });

    setStatus('editing');
    setMountSeq((n) => n + 1);

    return () => {
      pipeline.dispose();
      if (pipelineRef.current === pipeline) {
        pipelineRef.current = null;
      }
    };
  }, [
    isOpen,
    canvasEl,
    rendererBackend,
    closeSession,
    setHistogramData,
    setLastError,
    setRendererBackend,
    setStatus,
  ]);

  // Schedule 60fps rAF preview render whenever draftParams / compare / histogram toggle changes
  useEffect(() => {
    if (!isOpen || mountSeq === 0) return;
    const pipeline = pipelineRef.current;
    if (!pipeline) return;

    const effectiveParams = isComparingOriginal
      ? DEFAULT_ADJUSTMENT_PARAMS
      : draftParams;
    const effectiveStyle = isComparingOriginal ? null : styleFilterRef.current;

    pipeline.schedulePreviewRender(effectiveParams, {
      styleFilter: effectiveStyle,
      onHistogram: isHistogramVisible ? setHistogramData : undefined,
      forceHistogram: isHistogramVisible && useAdjustmentStore.getState().histogram === null,
    });
  }, [
    isOpen,
    mountSeq,
    draftParams,
    isComparingOriginal,
    isHistogramVisible,
    setHistogramData,
  ]);

  const executeDiscard = useCallback(() => {
    setStatus('cancelling');
    const host = adapterRef.current;
    pipelineRef.current?.dispose();
    pipelineRef.current = null;
    host.syncBasePhotoPreview(committedSnapshot, null);
    host.setMainChromeHidden(false);
    closeSession();
  }, [closeSession, committedSnapshot, setStatus]);

  const handleRequestCancel = useCallback(() => {
    const state = useAdjustmentStore.getState();
    if (state.status === 'committing' || state.status === 'cancelling') return;
    if (hasUnsavedAdjustmentChanges(state) && !state.pendingCancelConfirm) {
      setPendingCancelConfirm(true);
      return;
    }
    executeDiscard();
  }, [executeDiscard, setPendingCancelConfirm]);

  const handleConfirm = useCallback(async () => {
    const state = useAdjustmentStore.getState();
    if (state.status === 'committing' || state.status === 'cancelling') return;

    const source = sourceRef.current;
    const pipeline = pipelineRef.current;
    const host = adapterRef.current;
    if (!source || !pipeline) {
      closeSession();
      return;
    }

    setStatus('committing');
    const finalParams = { ...state.draftParams };

    // Render pure 15-param full-resolution bitmap (without style filter baked in,
    // preserving ADR-02: Base Photo -> 15-Param Adjustment -> Existing Style Filter -> Overlays)
    const renderedRes = pipeline.renderFullResolutionOffscreen(source, finalParams);
    if (!renderedRes.ok) {
      setLastError(renderedRes.error);
      host.notify?.(renderedRes.error.message, 'error');
      setStatus('editing');
      return;
    }

    try {
      await host.commitAdjustment(finalParams, renderedRes.value);
      pipeline.dispose();
      pipelineRef.current = null;
      host.setMainChromeHidden(false);
      closeSession();
    } catch {
      host.notify?.('套用調色參數時發生錯誤，請重試。', 'error');
      setStatus('editing');
    }
  }, [closeSession, setLastError, setStatus]);

  useAdjustmentShortcuts({
    enabled: isOpen,
    onUndo: undo,
    onRedo: redo,
    onCancel: handleRequestCancel,
    onConfirm: () => {
      void handleConfirm();
    },
    onCompareChange: setComparingOriginal,
  });

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="CA Studio 暗房調色模式"
      data-testid="adjustment-overlay"
      className="fixed inset-0 z-50 bg-[#0B0C10] text-[#F4F5F7] flex flex-col overflow-hidden animate-overlay-in"
    >
      <AdjustmentTopBar
        onCancel={handleRequestCancel}
        onForceDiscard={executeDiscard}
        onConfirm={() => {
          void handleConfirm();
        }}
      />

      <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
        <AdjustmentCanvasStage onCanvasElement={handleCanvasElement} />
        <AdjustmentControlPanel />
      </div>
    </div>
  );
}
