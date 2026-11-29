export type AspectRatioId = '9:16' | '4:5' | '1:1' | '16:9' | 'original';

export type BackgroundMode = 'smart-gradient' | 'solid' | 'custom-gradient' | 'blur';

export type TextStyleVariant = 'plain' | 'solid' | 'glass' | 'neon';

export type TextAlign = 'left' | 'center' | 'right';

export type ToolId =
  | 'photo'
  | 'background'
  | 'text'
  | 'pip'
  | 'sticker'
  | 'widget'
  | 'draw'
  | 'filter'
  | 'layers';

export type EyedropperTarget =
  | 'text-color'
  | 'background-solid'
  | 'gradient-start'
  | 'gradient-end'
  | 'draw-color';

export type ExportFormat = 'png' | 'jpeg';

export type ExportScale = 1 | 2;

export type StickerKind =
  | 'location'
  | 'mention'
  | 'hashtag'
  | 'music'
  | 'date'
  | 'polaroid'
  | 'poll'
  | 'qa';

export type StickerTheme = 'glass' | 'light' | 'dark' | 'gradient';

export const PIP_MASK_ORDER = [
  'rounded',
  'rect',
  'square',
  'circle',
  'heart',
  'star',
  'polaroid',
] as const;

export type PipMaskShape = (typeof PIP_MASK_ORDER)[number] | 'cutout';

export type BrushMode = 'marker' | 'highlighter' | 'neon' | 'eraser';

export type LayerKind = 'text' | 'sticker' | 'pip';

export interface LayerRef {
  id: string;
  kind: LayerKind;
}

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
  visible: boolean;
  locked: boolean;
}

export interface StickerLayerState {
  id: string;
  kind: StickerKind;
  x: number;
  y: number;
  scale: number;
  angle: number;
  theme: StickerTheme;
  /** Main text: place name, @handle, #tag, song title, date/D-day, caption, poll/Q&A title */
  title: string;
  /** Secondary text: artist name, countdown subtitle, poll option A, Q&A prompt */
  subtitle: string;
  /** Poll option B text */
  optionB: string;
  /** Progress 0..100 for music bar or poll split percentage */
  progress: number;
  /** Accent hex used in gradient/highlight styles */
  accentColor: string;
  /** Optional custom image for Music mini cover or Polaroid frame */
  coverImageSrc: string | null;
  visible: boolean;
  locked: boolean;
}

export interface PipLayerState {
  id: string;
  src: string;
  width: number;
  height: number;
  x: number;
  y: number;
  scale: number;
  angle: number;
  mask: PipMaskShape;
  shadow: boolean;
  border: boolean;
  caption: string;
  visible: boolean;
  locked: boolean;
}

/** Normalized point [x (0..1), y (0..1), pressure (0..1)] */
export type StrokePoint = [number, number, number];

export interface BrushStroke {
  id: string;
  mode: BrushMode;
  color: string;
  /** Stroke thickness in logical px on 1080 short-edge space */
  size: number;
  points: StrokePoint[];
}

export interface BrushSettings {
  mode: BrushMode;
  color: string;
  size: number;
}

export interface ToneAdjustments {
  /** -50..50 */
  brightness: number;
  /** -50..50 */
  contrast: number;
  /** -100..100 */
  saturation: number;
  /** -50..50 */
  temperature: number;
  /** 0..100 */
  vignette: number;
  /** 0..100 */
  grain: number;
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
  adjustments: ToneAdjustments;
  textLayers: TextLayerState[];
  stickerLayers: StickerLayerState[];
  pipLayers: PipLayerState[];
  brushStrokes: BrushStroke[];
  drawingVisible: boolean;
  /** Unified bottom-to-top z-order of text, sticker, and PiP objects */
  layerOrder: LayerRef[];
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
