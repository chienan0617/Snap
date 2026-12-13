import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type JSX,
} from 'react';
import { AlertCircle } from 'lucide-react';
import { ACCEPTED_AUDIO_AND_VIDEO_MIME } from '../constants/audioConfig';
import { useAudioPlayback } from '../hooks/useAudioPlayback';
import { useAudioStudioActions } from '../hooks/useAudioStudioActions';
import { useAudioStore } from '../store/useAudioStore';
import { AudioExportModal } from './AudioExportModal';
import { AudioInspectorDock } from './AudioInspectorDock';
import { AudioMultiTrackTimeline } from './AudioMultiTrackTimeline';
import { AudioTopBar } from './AudioTopBar';
import { AudioTransportBar } from './AudioTransportBar';

export interface AudioStudioPageProps {
  projectId: string;
  onBackToHub: () => void;
  onNavigateToVideoBgm: () => void;
}

function useIsCompactAudioLayout(): boolean {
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

export function AudioStudioPage({
  projectId,
  onBackToHub,
  onNavigateToVideoBgm,
}: AudioStudioPageProps): JSX.Element {
  const isCompact = useIsCompactAudioLayout();
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [mobileSheetTab, setMobileSheetTab] = useState<'clip' | 'fade' | 'mixer'>('clip');

  const toast = useAudioStore((s) => s.toast);
  const clearToast = useAudioStore((s) => s.clearToast);
  const missingAssetIds = useAudioStore((s) => s.missingAssetIds);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const {
    isImporting,
    mediaVersion,
    playbackEngineRef,
    getPeaks,
    getBuffer,
    loadOrInitAudioProject,
    importFiles,
    startExport,
    cancelExport,
    flushAndDispose,
  } = useAudioStudioActions(isCompact);

  // Initialize or restore audio project and OPFS assets
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      if (!cancelled) {
        await loadOrInitAudioProject(projectId);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [loadOrInitAudioProject, projectId]);

  const { vuLevels, togglePlay, pausePlayback, seekTo, rewind } = useAudioPlayback({
    playbackEngineRef,
    getBuffer,
    disabled: exportModalOpen,
  });

  // Auto-dismiss toasts
  useEffect(() => {
    if (!toast) return;
    const ms = toast.tone === 'error' ? 4800 : 2600;
    const timer = window.setTimeout(() => clearToast(), ms);
    return () => window.clearTimeout(timer);
  }, [toast, clearToast]);

  const handleBackToHub = useCallback(async () => {
    pausePlayback();
    await flushAndDispose();
    onBackToHub();
  }, [flushAndDispose, onBackToHub, pausePlayback]);

  const handleNavigateToVideoBgm = useCallback(async () => {
    pausePlayback();
    await flushAndDispose();
    onNavigateToVideoBgm();
  }, [flushAndDispose, onNavigateToVideoBgm, pausePlayback]);

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void importFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleOpenTrackEq = useCallback(() => {
    if (isCompact) {
      setMobileSheetTab('mixer');
      setMobileSheetOpen(true);
    }
  }, [isCompact]);

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#0B0C10] text-[#F4F5F7] flex flex-col">
      {/* Hidden multi-file audio + MP4/MOV video audio-extraction input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={ACCEPTED_AUDIO_AND_VIDEO_MIME}
        onChange={handleFileInputChange}
        className="sr-only"
        aria-label="選擇音訊檔案或含音軌之影片"
      />

      {/* Top Glass Control Bar + Master VU Meter */}
      <AudioTopBar
        onBackToHub={() => void handleBackToHub()}
        onOpenExport={() => {
          pausePlayback();
          setExportModalOpen(true);
        }}
        vuLevels={vuLevels}
      />

      {/* Transport Controls + Timecode + Import + Zoom + Mobile Perf Banner */}
      <AudioTransportBar
        isImporting={isImporting}
        onTogglePlay={togglePlay}
        onRewind={rewind}
        onRequestImportFiles={() => fileInputRef.current?.click()}
      />

      {/* Missing local OPFS asset alert (non-blocking) */}
      {missingAssetIds.length > 0 && (
        <div
          role="alert"
          className="mx-3 mt-2 rounded-xl bg-[#EF4444]/12 border border-[#EF4444]/35 px-3.5 py-2 flex items-center gap-2 text-xs text-[#FECACA] shrink-0"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            此專案有 {missingAssetIds.length} 個本地音訊素材已遺失，可能已被瀏覽器清除。你仍可刪除遺失片段或匯入新音檔繼續編輯。
          </span>
        </div>
      )}

      {/* Full-Width 12-Track Virtualized Waveform Stage */}
      <AudioMultiTrackTimeline
        isCompact={isCompact}
        isImporting={isImporting}
        mediaVersion={mediaVersion}
        getPeaks={getPeaks}
        onSeek={seekTo}
        onImportFiles={(files, tid) => void importFiles(files, tid)}
        onRequestFilePicker={() => fileInputRef.current?.click()}
        onOpenTrackEq={handleOpenTrackEq}
      />

      {/* Collapsible Bottom Inspector Dock (Desktop) / Slide-up Glass Sheet (Mobile) */}
      <AudioInspectorDock
        isCompact={isCompact}
        mobileSheetOpen={mobileSheetOpen}
        mobileActiveTab={mobileSheetTab}
        onChangeMobileSheet={(open, tab) => {
          setMobileSheetOpen(open);
          if (tab) setMobileSheetTab(tab);
        }}
      />

      {/* Dual-Format WAV / MP3 Worker Export & Video BGM Bridge Modal */}
      {exportModalOpen && (
        <AudioExportModal
          isOpen={exportModalOpen}
          onClose={() => setExportModalOpen(false)}
          onStartExport={startExport}
          onCancelExport={cancelExport}
          onNavigateToVideoBgm={() => void handleNavigateToVideoBgm()}
        />
      )}

      {/* Floating Status Toast */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className={`fixed top-[108px] left-1/2 z-50 px-4 py-2 rounded-full glass-bar text-xs font-medium text-[#F4F5F7] max-w-[92vw] animate-toast-in pointer-events-none ${
            toast.tone === 'error' ? 'border-[#EF4444]/45 text-[#FECACA]' : ''
          }`}
        >
          <span className="truncate block">{toast.message}</span>
        </div>
      )}
    </div>
  );
}
