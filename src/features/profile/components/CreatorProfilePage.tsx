import { useCallback, useEffect, useState, type JSX } from 'react';
import { ArrowLeft, CheckCircle2, HardDrive } from 'lucide-react';
import caLogoUrl from '../../../assets/ca-logo.svg';
import { useHubStore } from '../../hub/store/useHubStore';
import { processProfileImageFile } from '../engine/imageProcessor';
import { useProfileStore } from '../store/useProfileStore';
import type { CreatorProfile } from '../types/profile.types';
import { CreatorAssetShelf } from './CreatorAssetShelf';
import { CreatorHeroStage } from './CreatorHeroStage';
import { CreatorPortfolioSection } from './CreatorPortfolioSection';
import { ProfileEditDrawer } from './ProfileEditDrawer';

export interface CreatorProfilePageProps {
  onBackToHub: () => void;
}

export function CreatorProfilePage({ onBackToHub }: CreatorProfilePageProps): JSX.Element {
  const profile = useProfileStore((s) => s.profile);
  const saveStatus = useProfileStore((s) => s.saveStatus);
  const profileError = useProfileStore((s) => s.lastError);
  const assets = useProfileStore((s) => s.assets);
  const isLoadingAssets = useProfileStore((s) => s.isLoadingAssets);
  const storageStats = useProfileStore((s) => s.storageStats);

  const loadProfile = useProfileStore((s) => s.loadProfile);
  const saveProfile = useProfileStore((s) => s.saveProfile);
  const togglePinProject = useProfileStore((s) => s.togglePinProject);
  const resetProfile = useProfileStore((s) => s.resetProfile);
  const loadAssetsAndStorage = useProfileStore((s) => s.loadAssetsAndStorage);
  const clearProfileError = useProfileStore((s) => s.clearError);

  const recentProjects = useHubStore((s) => s.recentProjects);
  const isLoadingProjects = useHubStore((s) => s.isLoadingProjects);
  const loadRecentProjects = useHubStore((s) => s.loadRecentProjects);
  const openProject = useHubStore((s) => s.openProject);
  const createNewProject = useHubStore((s) => s.createNewProject);

  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [liveDraftPreview, setLiveDraftPreview] = useState<CreatorProfile | null>(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [quickUploadError, setQuickUploadError] = useState<string | null>(null);

  useEffect(() => {
    void loadProfile();
    void loadRecentProjects();
    void loadAssetsAndStorage();
  }, [loadProfile, loadRecentProjects, loadAssetsAndStorage]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => {
      setToastMessage(null);
    }, 2600);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
  }, []);

  const handleOpenEditor = useCallback(() => {
    setQuickUploadError(null);
    setLiveDraftPreview(profile);
    setIsEditorOpen(true);
  }, [profile]);

  const handleCloseEditor = useCallback(() => {
    setIsEditorOpen(false);
    setLiveDraftPreview(null);
  }, []);

  const handleSaveProfile = useCallback(
    async (nextDraft: CreatorProfile) => {
      const ok = await saveProfile(nextDraft);
      if (ok) {
        setIsEditorOpen(false);
        setLiveDraftPreview(null);
        showToast('個人檔案已儲存於本機');
      }
    },
    [saveProfile, showToast],
  );

  const handleResetProfile = useCallback(async () => {
    const ok = await resetProfile();
    if (ok) {
      setIsEditorOpen(false);
      setLiveDraftPreview(null);
      showToast('已恢復預設個人檔案');
    }
  }, [resetProfile, showToast]);

  const handleQuickUploadImage = useCallback(
    async (kind: 'avatar' | 'cover', file: File) => {
      setQuickUploadError(null);
      setIsUploadingImage(true);
      const result = await processProfileImageFile(file, kind);
      setIsUploadingImage(false);

      if (!result.ok) {
        setQuickUploadError(result.error.message);
        return;
      }

      const ok =
        kind === 'avatar'
          ? await saveProfile({ avatarDataUrl: result.value.dataUrl })
          : await saveProfile({
              coverDataUrl: result.value.dataUrl,
              coverAmbientHex: result.value.ambientHex,
            });

      if (ok) {
        showToast(kind === 'avatar' ? '個人頭像已更新' : '個人封面已更新');
        void loadAssetsAndStorage();
      }
    },
    [saveProfile, showToast, loadAssetsAndStorage],
  );

  const handleTogglePin = useCallback(
    (projectId: string) => {
      const wasPinned = profile.pinnedProjectIds.includes(projectId);
      void togglePinProject(projectId).then(() => {
        showToast(wasPinned ? '已取消精選置頂' : '已加入精選作品');
      });
    },
    [profile.pinnedProjectIds, togglePinProject, showToast],
  );

  const displayedProfile = isEditorOpen && liveDraftPreview ? liveDraftPreview : profile;
  const activeError = quickUploadError ?? profileError;

  return (
    <div
      className={`h-dvh w-screen overflow-y-auto overflow-x-hidden studio-scroll bg-[#0B0C10] text-[#F4F5F7] transition-[padding] duration-200 ${
        isEditorOpen ? 'lg:pr-[416px]' : ''
      }`}
    >
      {/* Sticky Minimal Darkroom Header */}
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0B0C10]/88 backdrop-blur-xl safe-top">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToHub}
              aria-label="返回 Studio Hub 工作台"
              className="min-h-[44px] sm:min-h-[38px] px-3 rounded-full glass-capsule inline-flex items-center gap-1.5 text-xs font-medium text-[#F4F5F7] shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
              <span>工作台</span>
            </button>

            <div className="hidden sm:flex items-center gap-2.5 min-w-0 pl-1">
              <div className="w-7 h-7 rounded-lg overflow-hidden border border-white/20 shrink-0">
                <img
                  src={caLogoUrl}
                  alt="CA Studio"
                  draggable={false}
                  className="w-full h-full object-cover"
                />
              </div>
              <span className="text-sm font-semibold tracking-tight text-[#F4F5F7] truncate">
                創作者個人主頁
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.05] border border-white/12 text-xs text-[#C5C9D4]">
              <HardDrive className="w-3.5 h-3.5 text-[#F4F5F7]" strokeWidth={1.75} aria-hidden="true" />
              <span>純本機檔案 · 離線保存</span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Editorial Container */}
      <main className="max-w-6xl mx-auto px-5 sm:px-8 pt-6 sm:pt-10 pb-20 safe-bottom space-y-12">
        {activeError && (
          <div
            role="alert"
            className="rounded-xl bg-[#EF4444]/12 border border-[#EF4444]/35 px-4 py-3 flex items-center justify-between gap-3 text-xs text-[#FECACA]"
          >
            <span>{activeError}</span>
            <button
              type="button"
              onClick={() => {
                setQuickUploadError(null);
                clearProfileError();
              }}
              className="px-2.5 py-1 rounded-lg bg-white/10 text-white hover:bg-white/18 cursor-pointer shrink-0"
            >
              關閉
            </button>
          </div>
        )}

        <CreatorHeroStage
          profile={displayedProfile}
          projects={recentProjects}
          assets={assets}
          storageStats={storageStats}
          isEditing={isEditorOpen}
          isUploadingImage={isUploadingImage}
          onOpenEditor={handleOpenEditor}
          onQuickUploadImage={(kind, file) => void handleQuickUploadImage(kind, file)}
        />

        <CreatorPortfolioSection
          projects={recentProjects}
          pinnedProjectIds={profile.pinnedProjectIds}
          isLoading={isLoadingProjects}
          onOpenProject={openProject}
          onTogglePin={handleTogglePin}
          onCreateProject={(kind) => {
            createNewProject(kind);
          }}
        />

        <CreatorAssetShelf
          assets={assets}
          isLoading={isLoadingAssets}
          onOpenProject={openProject}
          onCreateProject={(kind) => {
            createNewProject(kind);
          }}
        />
      </main>

      {/* Live Preview Frosted Edit Drawer */}
      {isEditorOpen && (
        <ProfileEditDrawer
          profile={profile}
          isSaving={saveStatus === 'saving'}
          onDraftPreviewChange={setLiveDraftPreview}
          onSave={handleSaveProfile}
          onReset={handleResetProfile}
          onClose={handleCloseEditor}
        />
      )}

      {/* Floating Obsidian Confirmation Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-20 left-1/2 z-50 px-4 py-2.5 rounded-full glass-bar inline-flex items-center gap-2 text-xs font-medium text-[#F4F5F7] animate-toast-in pointer-events-none"
        >
          <CheckCircle2 className="w-3.5 h-3.5 text-[#F4F5F7]" strokeWidth={2} aria-hidden="true" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
