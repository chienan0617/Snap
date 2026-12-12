export type AdjustmentGroupId = 'light' | 'color' | 'detail';

export interface AdjustmentParams {
  // Light (光影)
  exposure: number; // [-100, 100], default 0
  contrast: number; // [-100, 100], default 0
  highlights: number; // [-100, 100], default 0
  shadows: number; // [-100, 100], default 0
  whites: number; // [-100, 100], default 0
  blacks: number; // [-100, 100], default 0
  // Color (色彩)
  temperature: number; // [-100, 100], default 0
  tint: number; // [-100, 100], default 0
  vibrance: number; // [-100, 100], default 0
  saturation: number; // [-100, 100], default 0
  // Detail & Style (細節與風格)
  clarity: number; // [-100, 100], default 0
  sharpen: number; // [0, 100], default 0
  vignette: number; // [0, 100], default 0
  grain: number; // [0, 100], default 0
  fade: number; // [0, 100], default 0
}

export type AdjustmentParamKey = keyof AdjustmentParams;

export type AdjustmentParamIconName =
  | 'Sun'
  | 'Contrast'
  | 'Sunrise'
  | 'Moon'
  | 'Circle'
  | 'CircleDot'
  | 'Thermometer'
  | 'Pipette'
  | 'Sparkles'
  | 'Droplets'
  | 'Focus'
  | 'Triangle'
  | 'Aperture'
  | 'Grip'
  | 'CloudFog';

export type SliderTrackTone = 'neutral' | 'temperature' | 'tint';

export interface AdjustmentParamMeta {
  key: AdjustmentParamKey;
  group: AdjustmentGroupId;
  labelZh: string;
  min: number;
  max: number;
  defaultValue: number;
  step: number;
  iconName: AdjustmentParamIconName;
  trackTone: SliderTrackTone;
}

export interface AdjustmentPreset {
  id: string;
  name: string;
  params: AdjustmentParams;
  createdAt: number;
  updatedAt: number;
  schemaVersion: 1;
}

export interface HistogramData {
  r: Uint32Array;
  g: Uint32Array;
  b: Uint32Array;
  luma: Uint32Array;
  maxCount: number;
  clippedLowRatio: number;
  clippedHighRatio: number;
}

export type RendererBackend = 'webgl2' | 'canvas2d';

export type AdjustmentErrorCode =
  | 'WEBGL_UNAVAILABLE'
  | 'SHADER_COMPILE_FAILED'
  | 'CONTEXT_LOST'
  | 'SOURCE_IMAGE_INVALID'
  | 'PRESET_VALIDATION_FAILED'
  | 'PRESET_QUOTA_EXCEEDED'
  | 'STORAGE_UNAVAILABLE';

export interface AdjustmentError {
  code: AdjustmentErrorCode;
  message: string;
  recoverable: boolean;
}

export type Result<T, E = AdjustmentError> =
  | { ok: true; value: T }
  | { ok: false; error: E };

/**
 * Optional interpolated existing style filter recipe previewed on top of the
 * 15-parameter adjustment pass inside the darkroom for WYSIWYG grading.
 */
export interface StyleFilterPassParams {
  id: string;
  label: string;
  intensity: number;
  brightness: number;
  contrast: number;
  saturation: number;
  temperature: number;
  fade: number;
  tint?: readonly [number, number, number, number];
  vignette: number;
  grain: number;
}

export type AdjustmentImageSource =
  | HTMLImageElement
  | ImageBitmap
  | HTMLCanvasElement;

export interface AdjustmentHostAdapter {
  /** 取得未經調色與濾鏡處理的原始底層主照片來源 */
  getBasePhotoSource(): AdjustmentImageSource | null;
  /** 讀取目前底層主照片已保存的非破壞性調色參數（若無則回傳預設值） */
  getExistingParams(): AdjustmentParams;
  /** 讀取目前啟用中之風格濾鏡（供所見即所得疊加預覽；原圖或 0% 則回傳 null） */
  getActiveStyleFilter?(): StyleFilterPassParams | null;
  /** 退出並確認時呼叫：將最終參數寫入主照片狀態，並建立單一筆主畫布 Undo 紀錄 */
  commitAdjustment(
    params: AdjustmentParams,
    renderedBitmap: HTMLCanvasElement,
  ): Promise<void>;
  /** 預覽或取消還原時同步更新主畫布底圖（不產生新主歷史紀錄） */
  syncBasePhotoPreview(
    params: AdjustmentParams,
    renderedBitmap: HTMLCanvasElement | null,
  ): void;
  /** 通知主編輯器隱藏／恢復主工具列與貼圖抽屜 */
  setMainChromeHidden(hidden: boolean): void;
  /** 可選：顯示主編輯器通知 Toast */
  notify?(message: string, tone?: 'neutral' | 'success' | 'error'): void;
}
