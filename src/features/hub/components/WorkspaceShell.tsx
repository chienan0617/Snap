import { lazy, Suspense, useCallback, useEffect, type JSX } from 'react';
import { Loader2 } from 'lucide-react';
import { StudioShell } from '../../../components/shell/StudioShell';
import { getCurrentStudioHash } from '../routing/hashRouter';
import {
  registerAudioProjectCleaner,
  registerSlidesProjectCleaner,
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

const LazyCreatorProfilePage = lazy(() =>
  import('../../profile/components/CreatorProfilePage').then((mod) => ({
    default: mod.CreatorProfilePage,
  })),
);

const LazySlidesStudioPage = lazy(() =>
  import('../../slides').then((mod) => ({ default: mod.SlidesStudioPage })),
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
  const syncFromHash = useHubStore((s) => s.syncFromHash);
  const syncActiveProjectUrl = useHubStore((s) => s.syncActiveProjectUrl);
  const openNewVideoWithSharedBgm = useHubStore((s) => s.openNewVideoWithSharedBgm);
  const consumePendingVideoEntryHint = useHubStore((s) => s.consumePendingVideoEntryHint);

  // Sync URL hash <-> active workspace on initial load & browser/Android back/forward
  useEffect(() => {
    syncFromHash(getCurrentStudioHash());
    const onHashChange = () => {
      syncFromHash(getCurrentStudioHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [syncFromHash]);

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
    registerSlidesProjectCleaner(async (projectId) => {
      const mod = await import('../../slides');
      await mod.deleteSlidesProjectMedia(projectId);
    });
    return () => {
      registerVideoProjectCleaner(null);
      registerAudioProjectCleaner(null);
      registerSlidesProjectCleaner(null);
    };
  }, []);

  const handleBackToHub = useCallback(() => {
    void returnToHub();
  }, [returnToHub]);

  const handlePhotoDraftSynced = useCallback(
    (draftId: string) => {
      syncActiveProjectUrl('photo', draftId);
    },
    [syncActiveProjectUrl],
  );

  const handleNavigateToVideoBgm = useCallback(() => {
    openNewVideoWithSharedBgm();
  }, [openNewVideoWithSharedBgm]);

  if (activeWorkspace === 'photo') {
    return (
      <StudioShell
        key={`photo-${sessionNonce}`}
        initialDraftId={photoEntryMode === 'draft' ? activeProjectId : null}
        startFresh={photoEntryMode === 'new'}
        onBackToHub={handleBackToHub}
        onDraftIdAssigned={handlePhotoDraftSynced}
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

  if (activeWorkspace === 'slides' && activeProjectId) {
    return (
      <Suspense fallback={<WorkspaceLoadingFallback label="正在載入簡報設計工作台…" />}>
        <LazySlidesStudioPage
          key={`slides-${sessionNonce}-${activeProjectId}`}
          projectId={activeProjectId}
          onBackToHub={handleBackToHub}
        />
      </Suspense>
    );
  }

  if (activeWorkspace === 'profile') {
    return (
      <Suspense fallback={<WorkspaceLoadingFallback label="正在載入個人主頁…" />}>
        <LazyCreatorProfilePage onBackToHub={handleBackToHub} />
      </Suspense>
    );
  }

  return <StudioHubPage />;
}
