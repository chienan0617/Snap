export type ProjectKind = 'photo' | 'video';

export type HubAspectRatioId = '9:16' | '16:9' | '4:5' | '1:1' | 'original';

export interface StudioProjectMeta {
  id: string;
  kind: ProjectKind;
  title: string;
  thumbnailDataUrl: string | null;
  /** Strictly null for photo projects; total timeline duration in ms for video projects */
  durationMs: number | null;
  aspectRatio: HubAspectRatioId;
  createdAt: number;
  updatedAt: number;
  schemaVersion: 1;
}

export interface StudioProjectRecord extends StudioProjectMeta {
  /** Validated on load by the owning workspace (Photo CanvasDocumentState or VideoProjectPayload) */
  payload: unknown;
}

export type WorkspaceView = 'hub' | 'photo' | 'video';

export type AutoSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export type ProjectFilterKind = 'all' | ProjectKind;
