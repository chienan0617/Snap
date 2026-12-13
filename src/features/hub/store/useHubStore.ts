import { create } from 'zustand';
import {
  navigateToStudioRoute,
  parseStudioHash,
} from '../routing/hashRouter';
import { projectRepository, type ProjectRepository } from '../storage/projectRepository';
import type {
  AutoSaveStatus,
  ProjectFilterKind,
  ProjectKind,
  StudioProjectMeta,
  WorkspaceView,
} from '../types/project.types';

export type ProjectMediaCleaner = (projectId: string) => Promise<void>;
export type PendingVideoEntryHint = 'bgm-shared' | null;

export interface HubStoreState {
  activeWorkspace: WorkspaceView;
  activeProjectId: string | null;
  /** Distinguishes opening a brand-new photo canvas vs resuming a saved photo draft */
  photoEntryMode: 'new' | 'draft';
  /** One-shot hint instructing Video Studio to open directly on the Shared BGM tab */
  pendingVideoEntryHint: PendingVideoEntryHint;
  /** Incremented whenever a fresh project session is created so workspace mounts cleanly */
  sessionNonce: number;
  recentProjects: StudioProjectMeta[];
  filterKind: ProjectFilterKind;
  isLoadingProjects: boolean;
  autoSaveStatus: AutoSaveStatus;
  lastError: string | null;
}

export interface HubStoreActions {
  loadRecentProjects: () => Promise<void>;
  setFilterKind: (kind: ProjectFilterKind) => void;
  createNewProject: (kind: ProjectKind) => string;
  openNewVideoWithSharedBgm: () => string;
  consumePendingVideoEntryHint: () => void;
  openProject: (id: string, kind: ProjectKind) => void;
  openProfile: () => void;
  returnToHub: () => Promise<void>;
  syncFromHash: (rawHash: string) => void;
  syncActiveProjectUrl: (kind: ProjectKind, projectId: string) => void;
  deleteProject: (id: string, kind: ProjectKind, cleanMedia?: ProjectMediaCleaner) => Promise<void>;
  setAutoSaveStatus: (status: AutoSaveStatus) => void;
  setActiveProjectId: (id: string | null) => void;
  clearError: () => void;
}

export type HubStore = HubStoreState & HubStoreActions;

let activeRepository: ProjectRepository = projectRepository;
let registeredVideoCleaner: ProjectMediaCleaner | null = null;
let registeredAudioCleaner: ProjectMediaCleaner | null = null;
let registeredSlidesCleaner: ProjectMediaCleaner | null = null;

export function configureHubRepository(repo: ProjectRepository): void {
  activeRepository = repo;
}

export function registerVideoProjectCleaner(cleaner: ProjectMediaCleaner | null): void {
  registeredVideoCleaner = cleaner;
}

export function registerAudioProjectCleaner(cleaner: ProjectMediaCleaner | null): void {
  registeredAudioCleaner = cleaner;
}

export function registerSlidesProjectCleaner(cleaner: ProjectMediaCleaner | null): void {
  registeredSlidesCleaner = cleaner;
}

function generateProjectId(kind: ProjectKind): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${kind}_${crypto.randomUUID()}`;
  }
  return `${kind}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export const useHubStore = create<HubStore>((set, get) => ({
  activeWorkspace: 'hub',
  activeProjectId: null,
  photoEntryMode: 'new',
  pendingVideoEntryHint: null,
  sessionNonce: 0,
  recentProjects: [],
  filterKind: 'all',
  isLoadingProjects: false,
  autoSaveStatus: 'idle',
  lastError: null,

  loadRecentProjects: async () => {
    set({ isLoadingProjects: true, lastError: null });
    try {
      const list = await activeRepository.listRecent();
      set({ recentProjects: list, isLoadingProjects: false });
    } catch {
      set({
        isLoadingProjects: false,
        lastError: '無法讀取近期專案清單，請確認瀏覽器儲存空間設定。',
      });
    }
  },

  setFilterKind: (kind) => set({ filterKind: kind }),

  createNewProject: (kind) => {
    const newId = generateProjectId(kind);
    const activeId = kind === 'photo' ? null : newId;
    set((state) => ({
      activeWorkspace: kind,
      activeProjectId: activeId,
      photoEntryMode: 'new',
      pendingVideoEntryHint: null,
      sessionNonce: state.sessionNonce + 1,
      autoSaveStatus: 'idle',
      lastError: null,
    }));
    navigateToStudioRoute({ workspace: kind, projectId: activeId });
    return newId;
  },

  openNewVideoWithSharedBgm: () => {
    const newId = generateProjectId('video');
    set((state) => ({
      activeWorkspace: 'video',
      activeProjectId: newId,
      photoEntryMode: 'new',
      pendingVideoEntryHint: 'bgm-shared',
      sessionNonce: state.sessionNonce + 1,
      autoSaveStatus: 'idle',
      lastError: null,
    }));
    navigateToStudioRoute({ workspace: 'video', projectId: newId });
    return newId;
  },

  consumePendingVideoEntryHint: () => set({ pendingVideoEntryHint: null }),

  openProject: (id, kind) => {
    set((state) => ({
      activeWorkspace: kind,
      activeProjectId: id,
      photoEntryMode: 'draft',
      pendingVideoEntryHint: null,
      sessionNonce: state.sessionNonce + 1,
      autoSaveStatus: 'saved',
      lastError: null,
    }));
    navigateToStudioRoute({ workspace: kind, projectId: id });
  },

  openProfile: () => {
    set({
      activeWorkspace: 'profile',
      activeProjectId: null,
      pendingVideoEntryHint: null,
      autoSaveStatus: 'idle',
      lastError: null,
    });
    navigateToStudioRoute({ workspace: 'profile', projectId: null });
  },

  returnToHub: async () => {
    set({
      activeWorkspace: 'hub',
      activeProjectId: null,
      pendingVideoEntryHint: null,
      autoSaveStatus: 'idle',
    });
    navigateToStudioRoute({ workspace: 'hub', projectId: null });
    await get().loadRecentProjects();
  },

  syncFromHash: (rawHash) => {
    const route = parseStudioHash(rawHash);
    const current = get();

    if (route.workspace === 'hub') {
      if (current.activeWorkspace !== 'hub' || current.activeProjectId !== null) {
        set({
          activeWorkspace: 'hub',
          activeProjectId: null,
          pendingVideoEntryHint: null,
          autoSaveStatus: 'idle',
        });
        void get().loadRecentProjects();
      }
      if (!rawHash || rawHash === '#') {
        navigateToStudioRoute({ workspace: 'hub', projectId: null }, { replace: true });
      }
      return;
    }

    if (route.workspace === 'profile') {
      if (current.activeWorkspace !== 'profile' || current.activeProjectId !== null) {
        set({
          activeWorkspace: 'profile',
          activeProjectId: null,
          pendingVideoEntryHint: null,
          autoSaveStatus: 'idle',
          lastError: null,
        });
      }
      if (rawHash !== '#/profile') {
        navigateToStudioRoute({ workspace: 'profile', projectId: null }, { replace: true });
      }
      return;
    }

    if (route.workspace === 'video' || route.workspace === 'audio' || route.workspace === 'slides') {
      const targetId = route.projectId ?? generateProjectId(route.workspace);
      if (!route.projectId) {
        navigateToStudioRoute({ workspace: route.workspace, projectId: targetId }, { replace: true });
      }
      if (current.activeWorkspace === route.workspace && current.activeProjectId === targetId) {
        return;
      }
      set((state) => ({
        activeWorkspace: route.workspace,
        activeProjectId: targetId,
        pendingVideoEntryHint: null,
        sessionNonce: state.sessionNonce + 1,
        autoSaveStatus: route.projectId ? 'saved' : 'idle',
        lastError: null,
      }));
      return;
    }

    // route.workspace === 'photo'
    const targetDraftId = route.projectId;
    if (
      current.activeWorkspace === 'photo' &&
      current.activeProjectId === targetDraftId &&
      current.photoEntryMode === (targetDraftId ? 'draft' : 'new')
    ) {
      return;
    }
    set((state) => ({
      activeWorkspace: 'photo',
      activeProjectId: targetDraftId,
      photoEntryMode: targetDraftId ? 'draft' : 'new',
      pendingVideoEntryHint: null,
      sessionNonce: state.sessionNonce + 1,
      autoSaveStatus: targetDraftId ? 'saved' : 'idle',
      lastError: null,
    }));
  },

  syncActiveProjectUrl: (kind, projectId) => {
    const current = get();
    if (current.activeWorkspace !== kind) return;
    set({ activeProjectId: projectId });
    navigateToStudioRoute({ workspace: kind, projectId }, { replace: true });
  },

  deleteProject: async (id, kind, cleanMedia) => {
    try {
      await activeRepository.remove(id, kind);
      if (kind === 'video') {
        const cleaner = cleanMedia ?? registeredVideoCleaner;
        if (cleaner) {
          await cleaner(id).catch(() => undefined);
        }
      } else if (kind === 'audio') {
        const cleaner = cleanMedia ?? registeredAudioCleaner;
        if (cleaner) {
          await cleaner(id).catch(() => undefined);
        }
      } else if (kind === 'slides') {
        const cleaner = cleanMedia ?? registeredSlidesCleaner;
        if (cleaner) {
          await cleaner(id).catch(() => undefined);
        }
      }

      const wasActive = get().activeProjectId === id;
      if (wasActive) {
        navigateToStudioRoute({ workspace: 'hub', projectId: null }, { replace: true });
      }
      set((state) => ({
        recentProjects: state.recentProjects.filter((p) => p.id !== id),
        ...(wasActive
          ? {
              activeWorkspace: 'hub' as const,
              activeProjectId: null,
              pendingVideoEntryHint: null,
              autoSaveStatus: 'idle' as const,
            }
          : {}),
      }));
    } catch {
      set({ lastError: '刪除專案時發生錯誤，請稍後再試。' });
    }
  },

  setAutoSaveStatus: (status) => set({ autoSaveStatus: status }),

  setActiveProjectId: (id) => set({ activeProjectId: id }),

  clearError: () => set({ lastError: null }),
}));
