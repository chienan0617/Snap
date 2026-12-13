export { WorkspaceShell } from './components/WorkspaceShell';
export { StudioHubPage } from './components/StudioHubPage';
export { RecentProjectCard } from './components/RecentProjectCard';
export {
  createProjectRepository,
  openProjectsDatabase,
  projectRepository,
  PROJECTS_DB_NAME,
  PROJECTS_DB_VERSION,
  PROJECTS_STORE_NAME,
  MEDIA_FALLBACK_STORE_NAME,
  SHARED_BGM_STORE_NAME,
  type ProjectRepository,
} from './storage/projectRepository';
export {
  createSharedBgmRepository,
  sharedBgmRepository,
  type SharedBgmRepository,
} from './storage/sharedBgmRepository';
export {
  formatStudioHash,
  getCurrentStudioHash,
  navigateToStudioRoute,
  parseStudioHash,
  type StudioRoute,
} from './routing/hashRouter';
export {
  configureHubRepository,
  registerAudioProjectCleaner,
  registerVideoProjectCleaner,
  useHubStore,
  type HubStore,
  type HubStoreActions,
  type HubStoreState,
  type PendingVideoEntryHint,
  type ProjectMediaCleaner,
} from './store/useHubStore';
export type {
  AutoSaveStatus,
  HubAspectRatioId,
  ProjectFilterKind,
  ProjectKind,
  SharedBgmRecord,
  StudioProjectMeta,
  StudioProjectRecord,
  WorkspaceView,
} from './types/project.types';
