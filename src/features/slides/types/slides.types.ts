export type SlideAspectRatio = '16:9' | '4:3' | '9:16' | '1:1';

export type SlideThemeId = 'obsidian-glass' | 'editorial-paper' | 'slate-mineral';

export type SlideTransitionType = 'none' | 'fade' | 'slide-left' | 'zoom';

export type ElementAnimationType = 'none' | 'fade-in' | 'rise' | 'pop' | 'slide-in';

export type TextListStyle = 'none' | 'bullet' | 'numbered';

export type Result<T, E = SlidesError> =
  | { ok: true; value: T }
  | { ok: false; error: E };

export interface SlideSize {
  width: number;
  height: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AlignmentGuide {
  orientation: 'vertical' | 'horizontal';
  /** Logical canvas px coordinate along the perpendicular axis */
  position: number;
  /** Logical canvas start coordinate along the line axis */
  start: number;
  /** Logical canvas end coordinate along the line axis */
  end: number;
  source: 'canvas-center' | 'canvas-edge' | 'sibling';
}

export interface ElementAnimation {
  type: ElementAnimationType;
  /** [200, 2000], default 500 */
  durationMs: number;
  /** [0, 5000], default 0 */
  delayMs: number;
  /** 0-based entrance sequence */
  order: number;
}

export interface BaseSlideElement {
  id: string;
  /** Optional readable label displayed in Layer list */
  name?: string;
  /** Non-null when grouped */
  groupId: string | null;
  /** Logical canvas px */
  x: number;
  y: number;
  width: number;
  height: number;
  /** [-180, 180] */
  rotationDeg: number;
  /** [0, 1] */
  opacity: number;
  zIndex: number;
  locked: boolean;
  hidden: boolean;
  animation: ElementAnimation;
}

export interface TextSlideElement extends BaseSlideElement {
  type: 'text';
  text: string;
  /** Maps to FONT_REGISTRY id for clean web preloading & PPTX family lookup */
  fontId?: string;
  fontFamily: string;
  /** Logical px */
  fontSize: number;
  fontWeight: 400 | 600 | 700;
  italic: boolean;
  underline: boolean;
  align: 'left' | 'center' | 'right';
  listStyle?: TextListStyle;
  color: string;
  backgroundColor: string | null;
  lineHeight: number;
  shadow: boolean;
}

export type ShapeKind =
  | 'rect'
  | 'rounded-rect'
  | 'circle'
  | 'glass-card'
  | 'line'
  | 'arrow';

export interface ShapeSlideElement extends BaseSlideElement {
  type: 'shape';
  shapeKind: ShapeKind;
  fillColor: string;
  strokeColor: string;
  strokeWidth: number;
  borderRadius: number;
  /** Used when shapeKind === 'glass-card' */
  glassBlurPx?: number;
}

export type ImageMediaOrigin = 'inline' | 'vault-sticker' | 'vault-photo' | 'slides-opfs';

export interface ImageSlideElement extends BaseSlideElement {
  type: 'image';
  /** DataURL or dynamically resolved ObjectURL */
  src: string;
  /** Links to StudioAssetVault or slide-local OPFS storage */
  mediaAssetId?: string;
  mediaOrigin?: ImageMediaOrigin;
  isSticker: boolean;
  fit: 'contain' | 'cover';
  borderRadius: number;
}

export interface TableSlideElement extends BaseSlideElement {
  type: 'table';
  /** 1..12 */
  rows: number;
  /** 1..8 */
  cols: number;
  cells: string[][];
  headerRow: boolean;
  headerBgColor: string;
  cellBgColor: string;
  textColor: string;
  borderColor: string;
}

export type ChartKind = 'bar' | 'line' | 'pie';

export interface ChartSlideElement extends BaseSlideElement {
  type: 'chart';
  chartKind: ChartKind;
  title: string;
  labels: string[];
  values: number[];
  colors: string[];
  showLegend: boolean;
  /** Text/axis foreground color adapted to dark or light slide theme */
  labelColor?: string;
}

export type EmbeddedMediaOrigin = 'vault-video' | 'vault-audio' | 'slides-opfs';

export interface MediaSlideElement extends BaseSlideElement {
  type: 'video' | 'audio';
  mediaAssetId: string;
  mediaOrigin?: EmbeddedMediaOrigin;
  /** Original Video Studio project ID when referenced zero-copy from StudioAssetVault */
  sourceProjectId?: string;
  fileName: string;
  /** Lightweight preview JPEG data URL for video poster & PPTX fallback card */
  posterDataUrl?: string | null;
  durationMs?: number;
  autoplayInPresent: boolean;
  loop: boolean;
  muted: boolean;
}

export type SlideElement =
  | TextSlideElement
  | ShapeSlideElement
  | ImageSlideElement
  | TableSlideElement
  | ChartSlideElement
  | MediaSlideElement;

export interface SlideBackground {
  kind: 'solid' | 'gradient' | 'image';
  color?: string;
  gradientCss?: string;
  /** Explicit 2-stop hex pair for PPTX fallback mapping */
  gradientColors?: [string, string];
  imageSrc?: string;
}

export interface SlidePage {
  id: string;
  background: SlideBackground;
  elements: SlideElement[];
  transition: SlideTransitionType;
  speakerNotes: string;
}

export interface SlideDeckPayload {
  aspectRatio: SlideAspectRatio;
  /** Active palette theme guiding templates, chart colors & quick swatches */
  themeId?: SlideThemeId;
  /** 1..60 slides */
  slides: SlidePage[];
  /** Optional monochrome CA_logo corner watermark, defaults to false */
  watermarkEnabled: boolean;
}

export type SlidesExportFormat = 'pptx' | 'pdf' | 'png-zip';

export type SlidesErrorCode =
  | 'SLIDE_LIMIT_EXCEEDED'
  | 'INVALID_ELEMENT_DATA'
  | 'EXPORT_ABORTED'
  | 'PPTX_EXPORT_FAILED'
  | 'RASTERIZE_FAILED'
  | 'ASSET_NOT_FOUND'
  | 'STORAGE_FAILED';

export interface SlidesError {
  code: SlidesErrorCode;
  message: string;
  recoverable: boolean;
}
