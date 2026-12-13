export type ProjectKind = 'photo' | 'video' | 'audio' | 'slides';

export type HubAspectRatioId = '9:16' | '16:9' | '4:5' | '4:3' | '1:1' | 'original';

export interface StudioProjectMeta {
  id: string;
  kind: ProjectKind;
  title: string;
  thumbnailDataUrl: string | null;
  /** Strictly null for photo and slides projects; total timeline duration in ms for video & audio projects */
  durationMs: number | null;
  aspectRatio: HubAspectRatioId;
  /** Optional track count metadata for audio projects (displayed on Hub card instead of ratio) */
  trackCount?: number;
  /** Optional slide count metadata for slides projects */
  slideCount?: number;
  createdAt: number;
  updatedAt: number;
  schemaVersion: 1;
}

export interface StudioProjectRecord extends StudioProjectMeta {
  /** Validated on load by the owning workspace (Photo, Video, or Audio payload) */
  payload: unknown;
}

export interface SharedBgmRecord {
  id: string;
  /** 1..48 chars */
  title: string;
  durationMs: number;
  mimeType: 'audio/mpeg' | 'audio/wav';
  /** OPFS relative path e.g. ca_studio_media/shared_bgm/<id>.mp3 */
  opfsPath: string;
  sizeBytes: number;
  createdAt: number;
}

export type WorkspaceView = 'hub' | 'profile' | 'photo' | 'video' | 'audio' | 'slides';

export type AutoSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export type ProjectFilterKind = 'all' | ProjectKind;
