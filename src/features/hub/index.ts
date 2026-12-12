export { WorkspaceShell } from './components/WorkspaceShell';
export { StudioHubPage } from './components/StudioHubPage';
export { RecentProjectCard } from './components/RecentProjectCard';
export {
  createProjectRepository,
  projectRepository,
  type ProjectRepository,
} from './storage/projectRepository';
export {
  configureHubRepository,
  registerVideoProjectCleaner,
  useHubStore,
  type HubStore,
  type HubStoreActions,
  type HubStoreState,
  type ProjectMediaCleaner,
} from './store/useHubStore';
export type {
  AutoSaveStatus,
  HubAspectRatioId,
  ProjectFilterKind,
  ProjectKind,
  StudioProjectMeta,
  StudioProjectRecord,
  WorkspaceView,
} from './types/project.types';
