import { lazy, Suspense, useCallback, useEffect, type JSX } from 'react';
import { Loader2 } from 'lucide-react';
import { StudioShell } from '../../../components/shell/StudioShell';
import {
  registerAudioProjectCleaner,
  registerVideoProjectCleaner,
  useHubStore,
} from '../store/useHubStore';
import { StudioHubPage } from './StudioHubPage';

const LazyVideoStudioPage = lazy(() =>
  import('../../video').then((mod) => ({ default: mod.VideoStudioPage })),
);

const LazyAudioStudioPage = lazy(() =>
  import('../../audio').then((mod) => ({ default: mod.AudioStudioPage })),
);

function WorkspaceLoadingFallback({ label }: { label: string }): JSX.Element {
  return (
    <div className="h-dvh w-screen bg-[#0B0C10] text-[#F4F5F7] flex flex-col items-center justify-center gap-3 p-6">
      <div className="rounded-2xl glass-panel px-6 py-5 flex items-center gap-3">
        <Loader2 className="w-4 h-4 animate-spin text-[#F4F5F7]" aria-hidden="true" />
        <span className="text-sm font-medium text-[#F4F5F7]">{label}</span>
      </div>
    </div>
  );
}

export function WorkspaceShell(): JSX.Element {
  const activeWorkspace = useHubStore((s) => s.activeWorkspace);
  const activeProjectId = useHubStore((s) => s.activeProjectId);
  const photoEntryMode = useHubStore((s) => s.photoEntryMode);
  const pendingVideoEntryHint = useHubStore((s) => s.pendingVideoEntryHint);
  const sessionNonce = useHubStore((s) => s.sessionNonce);
  const returnToHub = useHubStore((s) => s.returnToHub);
  const openNewVideoWithSharedBgm = useHubStore((s) => s.openNewVideoWithSharedBgm);
  const consumePendingVideoEntryHint = useHubStore((s) => s.consumePendingVideoEntryHint);

  // Wire OPFS/IDB media cleaners via dynamic import so Hub & Photo stay zero-overhead
  useEffect(() => {
    registerVideoProjectCleaner(async (projectId) => {
      const mod = await import('../../video');
      await mod.deleteVideoProjectMedia(projectId);
    });
    registerAudioProjectCleaner(async (projectId) => {
      const mod = await import('../../audio');
      await mod.deleteAudioProjectMedia(projectId);
    });
    return () => {
      registerVideoProjectCleaner(null);
      registerAudioProjectCleaner(null);
    };
  }, []);

  const handleBackToHub = useCallback(() => {
    void returnToHub();
  }, [returnToHub]);

  const handleNavigateToVideoBgm = useCallback(() => {
    openNewVideoWithSharedBgm();
  }, [openNewVideoWithSharedBgm]);

  if (activeWorkspace === 'photo') {
    return (
      <StudioShell
        key={`photo-${sessionNonce}-${activeProjectId ?? 'new'}`}
        initialDraftId={photoEntryMode === 'draft' ? activeProjectId : null}
        startFresh={photoEntryMode === 'new'}
        onBackToHub={handleBackToHub}
      />
    );
  }

  if (activeWorkspace === 'video' && activeProjectId) {
    return (
      <Suspense fallback={<WorkspaceLoadingFallback label="正在載入影片剪輯工作台…" />}>
        <LazyVideoStudioPage
          key={`video-${sessionNonce}-${activeProjectId}`}
          projectId={activeProjectId}
          initialToolHint={pendingVideoEntryHint}
          onConsumeToolHint={consumePendingVideoEntryHint}
          onBackToHub={handleBackToHub}
        />
      </Suspense>
    );
  }

  if (activeWorkspace === 'audio' && activeProjectId) {
    return (
      <Suspense fallback={<WorkspaceLoadingFallback label="正在載入音樂剪輯工作台…" />}>
        <LazyAudioStudioPage
          key={`audio-${sessionNonce}-${activeProjectId}`}
          projectId={activeProjectId}
          onBackToHub={handleBackToHub}
          onNavigateToVideoBgm={handleNavigateToVideoBgm}
        />
      </Suspense>
    );
  }

  return <StudioHubPage />;
}
