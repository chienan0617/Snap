import { create } from 'zustand';
import { projectRepository, type ProjectRepository } from '../storage/projectRepository';
import type {
  AutoSaveStatus,
  ProjectFilterKind,
  ProjectKind,
  StudioProjectMeta,
  WorkspaceView,
} from '../types/project.types';

export type ProjectMediaCleaner = (projectId: string) => Promise<void>;

export interface HubStoreState {
  activeWorkspace: WorkspaceView;
  activeProjectId: string | null;
  /** Distinguishes opening a brand-new photo canvas vs resuming a saved photo draft */
  photoEntryMode: 'new' | 'draft';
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
  openProject: (id: string, kind: ProjectKind) => void;
  returnToHub: () => Promise<void>;
  deleteProject: (id: string, kind: ProjectKind, cleanMedia?: ProjectMediaCleaner) => Promise<void>;
  setAutoSaveStatus: (status: AutoSaveStatus) => void;
  setActiveProjectId: (id: string | null) => void;
  clearError: () => void;
}

export type HubStore = HubStoreState & HubStoreActions;

let activeRepository: ProjectRepository = projectRepository;
let registeredVideoCleaner: ProjectMediaCleaner | null = null;

export function configureHubRepository(repo: ProjectRepository): void {
  activeRepository = repo;
}

export function registerVideoProjectCleaner(cleaner: ProjectMediaCleaner | null): void {
  registeredVideoCleaner = cleaner;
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
    set((state) => ({
      activeWorkspace: kind,
      activeProjectId: kind === 'video' ? newId : null,
      photoEntryMode: 'new',
      sessionNonce: state.sessionNonce + 1,
      autoSaveStatus: 'idle',
      lastError: null,
    }));
    return newId;
  },

  openProject: (id, kind) => {
    set((state) => ({
      activeWorkspace: kind,
      activeProjectId: id,
      photoEntryMode: 'draft',
      sessionNonce: state.sessionNonce + 1,
      autoSaveStatus: 'saved',
      lastError: null,
    }));
  },

  returnToHub: async () => {
    set({
      activeWorkspace: 'hub',
      activeProjectId: null,
      autoSaveStatus: 'idle',
    });
    await get().loadRecentProjects();
  },

  deleteProject: async (id, kind, cleanMedia) => {
    try {
      await activeRepository.remove(id, kind);
      if (kind === 'video') {
        const cleaner = cleanMedia ?? registeredVideoCleaner;
        if (cleaner) {
          await cleaner(id).catch(() => undefined);
        }
      }

      const wasActive = get().activeProjectId === id;
      set((state) => ({
        recentProjects: state.recentProjects.filter((p) => p.id !== id),
        ...(wasActive
          ? {
              activeWorkspace: 'hub' as const,
              activeProjectId: null,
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
