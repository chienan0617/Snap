export interface CutoutQuota {
  limit: number;
  used: number;
  remaining: number;
  resetAt: string;
}

export interface SavedCutoutRecord {
  id: string;
  createdAt: number;
  pngBlob: Blob;
  outlinedBlob: Blob;
  width: number;
  height: number;
  outlineEnabled: boolean;
  outlineWidth: number;
  outlineColor: string;
}

export interface CutoutLibraryItem extends SavedCutoutRecord {
  /** Data URL rendered in the sticker drawer's "我的去背貼圖" strip */
  previewDataUrl: string;
}

export interface CutoutModalSession {
  /** Source file/blob being sent for AI foreground segmentation */
  sourceBlob: Blob;
  /** Optional existing PiP layer id when user taps "AI 去背" on an already-placed photo */
  replacePipId: string | null;
}
