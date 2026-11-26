export type AspectRatioId = '9:16' | '4:5' | '1:1' | '16:9' | 'original';

export type BackgroundMode = 'smart-gradient' | 'solid' | 'custom-gradient' | 'blur';

export type TextStyleVariant = 'plain' | 'solid' | 'glass' | 'neon';

export type TextAlign = 'left' | 'center' | 'right';

export type ToolId = 'photo' | 'background' | 'text' | 'filter' | 'sticker' | 'draw';

export type EyedropperTarget = 'text-color' | 'background-solid' | 'gradient-start' | 'gradient-end';

export type ExportFormat = 'png' | 'jpeg';

export type ExportScale = 1 | 2;

export type Phase2FeatureKey = 'sticker' | 'draw' | 'drafts';

export interface PhotoTransform {
  /** Offset X relative to canvas center, normalized by canvas width (-1..1) */
  offsetX: number;
  /** Offset Y relative to canvas center, normalized by canvas height (-1..1) */
  offsetY: number;
  /** Multiplier on top of Contain baseline (1 = exact Contain) */
  scale: number;
  /** Rotation in degrees */
  angle: number;
  /** Corner radius in logical pixels (on 1080 short-edge space) */
  cornerRadius: number;
  /** Tracks whether current transform matches Contain, Cover, or manual Custom */
  fitMode: 'contain' | 'cover' | 'custom';
}

export interface TextLayerState {
  id: string;
  text: string;
  /** Center X normalized 0..1 of canvas width */
  x: number;
  /** Center Y normalized 0..1 of canvas height */
  y: number;
  /** Uniform scale multiplier */
  scale: number;
  /** Rotation in degrees */
  angle: number;
  fontId: string;
  /** Font size in logical pixels on 1080 short-edge space */
  fontSize: number;
  color: string;
  styleVariant: TextStyleVariant;
  align: TextAlign;
  /** Letter spacing in thousandths of em (-40..200) */
  letterSpacing: number;
  /** Line height multiplier (1.0..2.0) */
  lineHeight: number;
  opacity: number;
}

export interface ExtractedPalette {
  gradientStart: string;
  gradientEnd: string;
  ambientPrimary: string;
  ambientSecondary: string;
  swatches: string[];
}

export interface BackgroundState {
  mode: BackgroundMode;
  solidColor: string;
  gradientStart: string;
  gradientEnd: string;
  gradientAngle: number;
  blurAmount: number;
}

export interface FilterState {
  filterId: string;
  intensity: number;
}

export interface CanvasDocumentState {
  hasCanvas: boolean;
  photoSrc: string | null;
  photoWidth: number;
  photoHeight: number;
  photoName: string | null;
  ratioId: AspectRatioId;
  photoTransform: PhotoTransform;
  background: BackgroundState;
  filter: FilterState;
  textLayers: TextLayerState[];
  palette: ExtractedPalette;
}

export interface SnapGuideState {
  verticalCenter: boolean;
  horizontalCenter: boolean;
  safeBoundsWarning: boolean;
  snappedAngle: number | null;
}

export interface ToastNotice {
  id: number;
  message: string;
  tone: 'neutral' | 'success' | 'error';
}
