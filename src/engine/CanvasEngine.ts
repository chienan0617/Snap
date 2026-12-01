import { Canvas, FabricImage, Rect, type TOriginX, type TOriginY } from 'fabric';
import { resolveLogicalCanvasSize } from '../registries/ratios';
import { drawCanvasBackground } from './backgroundRenderer';
import { renderBrushLayerCanvas } from './brushRenderer';
import { hasActiveAdjustments, renderFilteredImageCanvas } from './filterPipeline';
import { getCachedImage } from './imageLoader';
import { rgbToHex } from './paletteExtractor';
import { StyledPipObject, type PipImageSource } from './pipRenderer';
import { snapNormalizedPosition, snapRotationAngle } from './snapGuides';
import { StyledStickerObject } from './stickerRenderer';
import { StyledTextObject } from './textRenderer';
import type {
  CanvasDocumentState,
  LayerRef,
  PhotoTransform,
  PipLayerState,
  SnapGuideState,
  StickerLayerState,
  TextLayerState,
} from '../types/editor';

export interface CanvasEngineCallbacks {
  onSelectLayer: (ref: LayerRef | null) => void;
  onEditText: (id: string) => void;
  onTapPip: (id: string) => void;
  onCommitTextTransform: (
    id: string,
    patch: Pick<TextLayerState, 'x' | 'y' | 'scale' | 'angle'>,
  ) => void;
  onCommitStickerTransform: (
    id: string,
    patch: Pick<StickerLayerState, 'x' | 'y' | 'scale' | 'angle'>,
  ) => void;
  onCommitPipTransform: (
    id: string,
    patch: Pick<PipLayerState, 'x' | 'y' | 'scale' | 'angle'>,
  ) => void;
  onCommitPhotoTransform: (patch: Partial<PhotoTransform>) => void;
  onSnapGuidesChange: (guides: SnapGuideState) => void;
  onMobileLayerDragState: (dragging: boolean, hoveringTrash: boolean) => void;
  onDeleteLayerByTrash: (ref: LayerRef) => void;
  onPickColor: (hex: string) => void;
}

const EMPTY_GUIDES: SnapGuideState = {
  verticalCenter: false,
  horizontalCenter: false,
  safeBoundsWarning: false,
  snappedAngle: null,
};

export function computeContainAndCoverScales(
  photoW: number,
  photoH: number,
  canvasW: number,
  canvasH: number,
): { containScale: number; coverScale: number } {
  if (photoW <= 0 || photoH <= 0) return { containScale: 1, coverScale: 1 };
  // True edge-to-edge Contain fit along either width or height (zero inset gap)
  const containScale = Math.min(canvasW / photoW, canvasH / photoH);
  const coverScale = Math.max(canvasW / photoW, canvasH / photoH);
  return { containScale, coverScale };
}

export class CanvasEngine {
  private canvas: Canvas;
  private canvasEl: HTMLCanvasElement;
  private callbacks: CanvasEngineCallbacks;

  private logicalWidth = 1080;
  private logicalHeight = 1920;
  private displayScale = 0.35;

  private bgImageObj: FabricImage | null = null;
  private photoObj: FabricImage | null = null;
  private brushImageObj: FabricImage | null = null;
  private textObjects = new Map<string, StyledTextObject>();
  private stickerObjects = new Map<string, StyledStickerObject>();
  private pipObjects = new Map<string, StyledPipObject>();
  private filteredPipCache = new Map<string, { key: string; canvas: HTMLCanvasElement }>();

  private sourceImage: HTMLImageElement | null = null;
  private lastPhotoKey = '';
  private lastBgKey = '';
  private lastBrushKey = '';
  private isSyncing = false;
  private eyedropperEnabled = false;
  private drawingModeEnabled = false;
  private isMobileViewport = false;
  private lastTappedTextId: string | null = null;
  private lastTapTime = 0;
  private pipTapCandidate: {
    id: string;
    clientX: number;
    clientY: number;
    downAt: number;
    moved: boolean;
  } | null = null;
  private pinchSession: {
    targetKind: 'photo' | 'text' | 'sticker' | 'pip';
    targetId: string | null;
    startLeft: number;
    startTop: number;
    startScale: number;
    startAngle: number;
    startDist: number;
    startGestureAngle: number;
    startMidX: number;
    startMidY: number;
  } | null = null;

  constructor(canvasEl: HTMLCanvasElement, callbacks: CanvasEngineCallbacks) {
    this.canvasEl = canvasEl;
    this.callbacks = callbacks;
    this.canvas = new Canvas(canvasEl, {
      preserveObjectStacking: true,
      selection: false,
      uniformScaling: true,
      backgroundColor: '#0B0C10',
      enableRetinaScaling: true,
    });

    this.bindEvents();
  }

  public setMobileMode(isMobile: boolean): void {
    this.isMobileViewport = isMobile;
  }

  public setInteractionModes(eyedropper: boolean, drawing: boolean): void {
    this.eyedropperEnabled = eyedropper;
    this.drawingModeEnabled = drawing;
    this.canvas.defaultCursor = eyedropper ? 'crosshair' : drawing ? 'crosshair' : 'default';
    this.canvas.hoverCursor = eyedropper || drawing ? 'crosshair' : 'move';
    this.canvas.skipTargetFind = eyedropper || drawing;
    if (eyedropper || drawing) {
      this.canvas.discardActiveObject();
      this.canvas.requestRenderAll();
    }
  }

  public setSourceImage(img: HTMLImageElement | null): void {
    this.sourceImage = img;
    this.lastPhotoKey = '';
    this.lastBgKey = '';
  }

  public getDisplaySize(): { width: number; height: number; scale: number } {
    return {
      width: Math.round(this.logicalWidth * this.displayScale),
      height: Math.round(this.logicalHeight * this.displayScale),
      scale: this.displayScale,
    };
  }

  public captureThumbnailDataUrl(maxEdge = 320): string | null {
    try {
      const srcW = this.canvasEl.width;
      const srcH = this.canvasEl.height;
      if (srcW <= 0 || srcH <= 0) return null;
      const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
      const thumb = document.createElement('canvas');
      thumb.width = Math.max(1, Math.round(srcW * scale));
      thumb.height = Math.max(1, Math.round(srcH * scale));
      const ctx = thumb.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(this.canvasEl, 0, 0, thumb.width, thumb.height);
      return thumb.toDataURL('image/jpeg', 0.72);
    } catch {
      return null;
    }
  }

  public resizeToFit(availWidth: number, availHeight: number): void {
    const safeW = Math.max(180, availWidth);
    const safeH = Math.max(180, availHeight);
    this.displayScale = Math.min(safeW / this.logicalWidth, safeH / this.logicalHeight);
    const cssW = Math.max(1, Math.round(this.logicalWidth * this.displayScale));
    const cssH = Math.max(1, Math.round(this.logicalHeight * this.displayScale));

    this.canvas.setDimensions({ width: cssW, height: cssH });
    this.canvas.setZoom(this.displayScale);
    this.canvas.requestRenderAll();
  }

  public syncDocument(
    doc: CanvasDocumentState,
    selectedLayer: LayerRef | null,
    editingTextId: string | null,
    availWidth: number,
    availHeight: number,
    comparingOriginal = false,
  ): void {
    if (this.pinchSession) return;
    this.isSyncing = true;
    try {
      const { width, height } = resolveLogicalCanvasSize(
        doc.ratioId,
        doc.photoWidth,
        doc.photoHeight,
      );
      const sizeChanged = width !== this.logicalWidth || height !== this.logicalHeight;
      this.logicalWidth = width;
      this.logicalHeight = height;

      this.resizeToFit(availWidth, availHeight);

      // 1. Background layer
      const bgKey = JSON.stringify({
        width,
        height,
        bg: doc.background,
        hasPhoto: Boolean(this.sourceImage && doc.photoSrc),
        photoSrc: doc.background.mode === 'blur' ? doc.photoSrc : null,
      });

      if (bgKey !== this.lastBgKey || sizeChanged) {
        this.lastBgKey = bgKey;
        const bgCanvas = document.createElement('canvas');
        bgCanvas.width = width;
        bgCanvas.height = height;
        const bgCtx = bgCanvas.getContext('2d');
        if (bgCtx) {
          drawCanvasBackground(bgCtx, width, height, doc.background, this.sourceImage);
        }

        if (this.bgImageObj) this.canvas.remove(this.bgImageObj);

        this.bgImageObj = new FabricImage(bgCanvas, {
          left: 0,
          top: 0,
          originX: 'left' as TOriginX,
          originY: 'top' as TOriginY,
          selectable: false,
          evented: false,
          hoverCursor: 'default',
          objectCaching: false,
        });
        this.canvas.add(this.bgImageObj);
      }

      // 2. Main Photo layer (with filter + Phase 2 tone adjustments, or raw photo when comparing)
      if (this.sourceImage && doc.photoSrc) {
        const filterKey = comparingOriginal
          ? `${doc.photoSrc}|RAW_COMPARE`
          : `${doc.photoSrc}|${doc.filter.filterId}|${doc.filter.intensity}|${JSON.stringify(doc.adjustments)}`;
        if (filterKey !== this.lastPhotoKey || !this.photoObj) {
          this.lastPhotoKey = filterKey;
          const filteredCanvas = renderFilteredImageCanvas(
            this.sourceImage,
            comparingOriginal ? 'original' : doc.filter.filterId,
            comparingOriginal ? 0 : doc.filter.intensity,
            1440,
            comparingOriginal ? undefined : doc.adjustments,
          );

          if (this.photoObj) this.canvas.remove(this.photoObj);

          this.photoObj = new FabricImage(filteredCanvas, {
            originX: 'center' as TOriginX,
            originY: 'center' as TOriginY,
            borderColor: 'rgba(244, 245, 247, 0.55)',
            borderScaleFactor: 1.4,
            cornerColor: '#FFFFFF',
            cornerStrokeColor: '#0B0C10',
            cornerSize: 10,
            cornerStyle: 'circle',
            transparentCorners: false,
            objectCaching: false,
          });
          this.photoObj.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false });
          this.canvas.add(this.photoObj);
        }

        if (this.photoObj) {
          const imgW = this.photoObj.width || 1;
          const imgH = this.photoObj.height || 1;
          const { containScale, coverScale } = computeContainAndCoverScales(
            imgW,
            imgH,
            width,
            height,
          );
          const appliedScale =
            doc.photoTransform.fitMode === 'cover'
              ? coverScale * doc.photoTransform.scale
              : containScale * doc.photoTransform.scale;

          const clipRadius =
            doc.photoTransform.cornerRadius > 0
              ? doc.photoTransform.cornerRadius / Math.max(0.05, appliedScale)
              : 0;

          const clipPath =
            clipRadius > 0
              ? new Rect({
                  width: imgW,
                  height: imgH,
                  rx: clipRadius,
                  ry: clipRadius,
                  originX: 'center' as TOriginX,
                  originY: 'center' as TOriginY,
                })
              : undefined;

          this.photoObj.set({
            left: width / 2 + doc.photoTransform.offsetX * width,
            top: height / 2 + doc.photoTransform.offsetY * height,
            scaleX: appliedScale,
            scaleY: appliedScale,
            angle: doc.photoTransform.angle,
            clipPath,
          });
          this.photoObj.setCoords();
        }
      } else if (this.photoObj) {
        this.canvas.remove(this.photoObj);
        this.photoObj = null;
        this.lastPhotoKey = '';
      }

      // 3. Reconcile Text, Sticker, and PiP object pools
      const textIds = new Set(doc.textLayers.map((l) => l.id));
      for (const [id, obj] of this.textObjects.entries()) {
        if (!textIds.has(id)) {
          this.canvas.remove(obj);
          this.textObjects.delete(id);
        }
      }
      for (const layer of doc.textLayers) {
        let obj = this.textObjects.get(layer.id);
        if (!obj) {
          obj = new StyledTextObject(layer, width, height);
          this.textObjects.set(layer.id, obj);
          this.canvas.add(obj);
        } else {
          obj.syncLayer(layer, width, height);
        }
        obj.visible = layer.visible && layer.id !== editingTextId;
        obj.selectable = !layer.locked;
        obj.evented = !layer.locked;
      }

      const stickerIds = new Set(doc.stickerLayers.map((l) => l.id));
      for (const [id, obj] of this.stickerObjects.entries()) {
        if (!stickerIds.has(id)) {
          this.canvas.remove(obj);
          this.stickerObjects.delete(id);
        }
      }
      for (const sticker of doc.stickerLayers) {
        const coverImg = getCachedImage(sticker.coverImageSrc);
        let obj = this.stickerObjects.get(sticker.id);
        if (!obj) {
          obj = new StyledStickerObject(sticker, width, height, coverImg);
          this.stickerObjects.set(sticker.id, obj);
          this.canvas.add(obj);
        } else {
          obj.syncSticker(sticker, width, height, coverImg);
        }
      }

      const pipIds = new Set(doc.pipLayers.map((l) => l.id));
      for (const [id, obj] of this.pipObjects.entries()) {
        if (!pipIds.has(id)) {
          this.canvas.remove(obj);
          this.pipObjects.delete(id);
          this.filteredPipCache.delete(id);
        }
      }
      const pipNeedsGrading =
        !comparingOriginal &&
        (doc.filter.filterId !== 'original' || hasActiveAdjustments(doc.adjustments));
      const pipFilterSuffix = pipNeedsGrading
        ? `${doc.filter.filterId}|${doc.filter.intensity}|${JSON.stringify(doc.adjustments)}`
        : 'RAW';

      for (const pip of doc.pipLayers) {
        const rawPipImg = getCachedImage(pip.src);
        let pipSource: PipImageSource | null = rawPipImg;
        if (rawPipImg && pipNeedsGrading) {
          const cacheKey = `${pip.src}|${pipFilterSuffix}`;
          const cached = this.filteredPipCache.get(pip.id);
          if (cached && cached.key === cacheKey) {
            pipSource = cached.canvas;
          } else {
            const graded = renderFilteredImageCanvas(
              rawPipImg,
              doc.filter.filterId,
              doc.filter.intensity,
              840,
              doc.adjustments,
            );
            this.filteredPipCache.set(pip.id, { key: cacheKey, canvas: graded });
            pipSource = graded;
          }
        }

        let obj = this.pipObjects.get(pip.id);
        if (!obj) {
          obj = new StyledPipObject(pip, width, height, pipSource);
          this.pipObjects.set(pip.id, obj);
          this.canvas.add(obj);
        } else {
          obj.syncPip(pip, width, height, pipSource);
        }
      }

      // 4. Isolated transparent Brush Ink layer (perfect-freehand + partial destination-out eraser)
      const brushKey = `${width}x${height}|${doc.drawingVisible}|${doc.brushStrokes.map((s) => s.id).join(',')}`;
      if (brushKey !== this.lastBrushKey || sizeChanged) {
        this.lastBrushKey = brushKey;
        if (this.brushImageObj) {
          this.canvas.remove(this.brushImageObj);
          this.brushImageObj = null;
        }
        if (doc.drawingVisible && doc.brushStrokes.length > 0) {
          const inkCanvas = renderBrushLayerCanvas(width, height, doc.brushStrokes);
          this.brushImageObj = new FabricImage(inkCanvas, {
            left: 0,
            top: 0,
            originX: 'left' as TOriginX,
            originY: 'top' as TOriginY,
            selectable: false,
            evented: false,
            hoverCursor: 'default',
            objectCaching: false,
          });
          this.canvas.add(this.brushImageObj);
        }
      }

      // 5. Enforce unified z-order: background -> photo -> layerOrder -> brush ink
      if (this.bgImageObj) this.canvas.bringObjectToFront(this.bgImageObj);
      if (this.photoObj) this.canvas.bringObjectToFront(this.photoObj);

      for (const ref of doc.layerOrder) {
        const obj =
          ref.kind === 'text'
            ? this.textObjects.get(ref.id)
            : ref.kind === 'sticker'
              ? this.stickerObjects.get(ref.id)
              : this.pipObjects.get(ref.id);
        if (obj) this.canvas.bringObjectToFront(obj);
      }

      if (this.brushImageObj) this.canvas.bringObjectToFront(this.brushImageObj);

      // 6. Sync active selection
      if (selectedLayer && !editingTextId && !this.drawingModeEnabled && !this.eyedropperEnabled) {
        const target =
          selectedLayer.kind === 'text'
            ? this.textObjects.get(selectedLayer.id)
            : selectedLayer.kind === 'sticker'
              ? this.stickerObjects.get(selectedLayer.id)
              : this.pipObjects.get(selectedLayer.id);

        if (target && target.selectable && target.visible) {
          if (this.canvas.getActiveObject() !== target) {
            this.canvas.setActiveObject(target);
          }
        } else {
          this.canvas.discardActiveObject();
        }
      } else if (editingTextId || this.drawingModeEnabled || this.eyedropperEnabled) {
        this.canvas.discardActiveObject();
      }

      this.canvas.requestRenderAll();
    } finally {
      this.isSyncing = false;
    }
  }

  public sampleColorAtClientPoint(clientX: number, clientY: number): string | null {
    const rect = this.canvasEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const normX = (clientX - rect.left) / rect.width;
    const normY = (clientY - rect.top) / rect.height;
    if (normX < 0 || normX > 1 || normY < 0 || normY > 1) return null;

    const pixelX = Math.min(
      this.canvasEl.width - 1,
      Math.max(0, Math.floor(normX * this.canvasEl.width)),
    );
    const pixelY = Math.min(
      this.canvasEl.height - 1,
      Math.max(0, Math.floor(normY * this.canvasEl.height)),
    );

    const ctx = this.canvasEl.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    const data = ctx.getImageData(pixelX, pixelY, 1, 1).data;
    return rgbToHex(data[0], data[1], data[2]);
  }

  public beginPinchGesture(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    selectedLayer: LayerRef | null,
  ): boolean {
    if (this.eyedropperEnabled || this.drawingModeEnabled) return false;

    const dist = Math.max(10, Math.hypot(x2 - x1, y2 - y1));
    const gestureAngle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2;

    // Prefer active unlocked foreground object (text / sticker / PiP); fallback to main photo
    let targetObj: StyledTextObject | StyledStickerObject | StyledPipObject | FabricImage | null =
      null;
    let targetKind: 'photo' | 'text' | 'sticker' | 'pip' = 'photo';
    let targetId: string | null = null;

    if (selectedLayer) {
      const candidate =
        selectedLayer.kind === 'text'
          ? this.textObjects.get(selectedLayer.id)
          : selectedLayer.kind === 'sticker'
            ? this.stickerObjects.get(selectedLayer.id)
            : this.pipObjects.get(selectedLayer.id);
      if (candidate && candidate.visible && candidate.selectable) {
        targetObj = candidate;
        targetKind = selectedLayer.kind;
        targetId = selectedLayer.id;
      }
    }

    if (!targetObj && this.photoObj) {
      targetObj = this.photoObj;
      targetKind = 'photo';
      targetId = null;
    }

    if (!targetObj) return false;
    if (this.pipTapCandidate) {
      this.pipTapCandidate.moved = true;
    }

    // Immediately abort any in-flight Fabric 1-finger drag so Fabric never fights our 2-finger pinch
    this.canvas._currentTransform = null;
    this.canvas.skipTargetFind = true;
    this.callbacks.onMobileLayerDragState(false, false);
    if (targetKind !== 'photo' && this.canvas.getActiveObject() !== targetObj) {
      const prevSyncing = this.isSyncing;
      this.isSyncing = true;
      try {
        this.canvas.setActiveObject(targetObj);
      } finally {
        this.isSyncing = prevSyncing;
      }
    }

    this.pinchSession = {
      targetKind,
      targetId,
      startLeft: targetObj.left ?? this.logicalWidth / 2,
      startTop: targetObj.top ?? this.logicalHeight / 2,
      startScale: targetObj.scaleX ?? 1,
      startAngle: targetObj.angle ?? 0,
      startDist: dist,
      startGestureAngle: gestureAngle,
      startMidX: midX,
      startMidY: midY,
    };
    return true;
  }

  public updatePinchGesture(x1: number, y1: number, x2: number, y2: number): void {
    const s = this.pinchSession;
    if (!s) return;

    const targetObj =
      s.targetKind === 'photo'
        ? this.photoObj
        : s.targetKind === 'text' && s.targetId
          ? this.textObjects.get(s.targetId)
          : s.targetKind === 'sticker' && s.targetId
            ? this.stickerObjects.get(s.targetId)
            : s.targetId
              ? this.pipObjects.get(s.targetId)
              : null;

    if (!targetObj) return;

    const dist = Math.max(10, Math.hypot(x2 - x1, y2 - y1));
    const gestureAngle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2;

    const scaleRatio = dist / s.startDist;
    let minScale = 0.25;
    let maxScale = 4;
    if (s.targetKind === 'photo' && this.photoObj) {
      const { containScale } = computeContainAndCoverScales(
        this.photoObj.width || 1,
        this.photoObj.height || 1,
        this.logicalWidth,
        this.logicalHeight,
      );
      minScale = Math.max(0.05, containScale * 0.3);
      maxScale = Math.max(minScale + 0.1, containScale * 5);
    }
    const nextScale = Math.max(minScale, Math.min(maxScale, s.startScale * scaleRatio));

    // Smooth continuous angle (snap gently only to exact 0/90/180/270 cardinal angles)
    const rawAngle = s.startAngle + (gestureAngle - s.startGestureAngle);
    const { angle: snappedAngle, snapped } = snapRotationAngle(rawAngle);

    // Continuous pan without magnetic center-pop jitter during active pinch
    const invZoom = 1 / Math.max(0.05, this.displayScale);
    const nextLeft = s.startLeft + (midX - s.startMidX) * invZoom;
    const nextTop = s.startTop + (midY - s.startMidY) * invZoom;

    targetObj.set({
      left: nextLeft,
      top: nextTop,
      scaleX: nextScale,
      scaleY: nextScale,
      angle: snappedAngle,
    });
    targetObj.setCoords();
    this.canvas.requestRenderAll();

    this.callbacks.onSnapGuidesChange({
      verticalCenter: false,
      horizontalCenter: false,
      safeBoundsWarning: false,
      snappedAngle: snapped,
    });
  }

  public endPinchGesture(): void {
    const s = this.pinchSession;
    if (!s) return;
    this.pinchSession = null;
    this.canvas._currentTransform = null;
    this.canvas.skipTargetFind = this.eyedropperEnabled || this.drawingModeEnabled;
    this.callbacks.onSnapGuidesChange(EMPTY_GUIDES);

    const targetObj =
      s.targetKind === 'photo'
        ? this.photoObj
        : s.targetKind === 'text' && s.targetId
          ? this.textObjects.get(s.targetId)
          : s.targetKind === 'sticker' && s.targetId
            ? this.stickerObjects.get(s.targetId)
            : s.targetId
              ? this.pipObjects.get(s.targetId)
              : null;

    if (!targetObj) return;

    if (s.targetKind === 'photo' && this.photoObj) {
      const imgW = this.photoObj.width || 1;
      const imgH = this.photoObj.height || 1;
      const { containScale } = computeContainAndCoverScales(
        imgW,
        imgH,
        this.logicalWidth,
        this.logicalHeight,
      );
      const offsetX =
        ((this.photoObj.left ?? this.logicalWidth / 2) - this.logicalWidth / 2) /
        this.logicalWidth;
      const offsetY =
        ((this.photoObj.top ?? this.logicalHeight / 2) - this.logicalHeight / 2) /
        this.logicalHeight;
      const scale = Math.max(
        0.3,
        Math.min(5, (this.photoObj.scaleX ?? containScale) / Math.max(0.01, containScale)),
      );
      const angle = Math.round(this.photoObj.angle ?? 0);
      this.callbacks.onCommitPhotoTransform({
        offsetX,
        offsetY,
        scale,
        angle,
        fitMode: 'custom',
      });
      return;
    }

    if (s.targetId) {
      const x = Math.min(
        0.96,
        Math.max(0.04, (targetObj.left ?? this.logicalWidth / 2) / this.logicalWidth),
      );
      const y = Math.min(
        0.96,
        Math.max(0.04, (targetObj.top ?? this.logicalHeight / 2) / this.logicalHeight),
      );
      const scale = Math.max(0.25, Math.min(4, targetObj.scaleX ?? 1));
      const angle = Math.round(targetObj.angle ?? 0);

      if (s.targetKind === 'text') {
        this.callbacks.onCommitTextTransform(s.targetId, { x, y, scale, angle });
      } else if (s.targetKind === 'sticker') {
        this.callbacks.onCommitStickerTransform(s.targetId, { x, y, scale, angle });
      } else if (s.targetKind === 'pip') {
        this.callbacks.onCommitPipTransform(s.targetId, { x, y, scale, angle });
      }
    }
  }

  public dispose(): void {
    this.canvas.dispose();
  }

  private resolveLayerRef(target: unknown): LayerRef | null {
    if (target instanceof StyledTextObject) return { id: target.layerId, kind: 'text' };
    if (target instanceof StyledStickerObject) return { id: target.layerId, kind: 'sticker' };
    if (target instanceof StyledPipObject) return { id: target.layerId, kind: 'pip' };
    return null;
  }

  private extractClientPoint(e: Event | undefined): { x: number; y: number } {
    if (!e) return { x: 0, y: 0 };
    if ('touches' in e && (e as TouchEvent).touches.length > 0) {
      const t = (e as TouchEvent).touches[0];
      return { x: t.clientX, y: t.clientY };
    }
    if ('changedTouches' in e && (e as TouchEvent).changedTouches.length > 0) {
      const t = (e as TouchEvent).changedTouches[0];
      return { x: t.clientX, y: t.clientY };
    }
    if ('clientX' in e) {
      const m = e as MouseEvent;
      return { x: m.clientX, y: m.clientY };
    }
    return { x: 0, y: 0 };
  }

  private isPointerOverTrashZone(e: Event | undefined): boolean {
    if (!e || !this.isMobileViewport) return false;
    const { y: clientY } = this.extractClientPoint(e);
    return clientY > window.innerHeight - 110;
  }

  private bindEvents(): void {
    this.canvas.on('mouse:down', (opt) => {
      if (this.eyedropperEnabled) {
        const pt = this.extractClientPoint(opt.e);
        const hex = this.sampleColorAtClientPoint(pt.x, pt.y);
        if (hex) this.callbacks.onPickColor(hex);
        return;
      }

      if (this.drawingModeEnabled) return;

      const target = opt.target;
      if (target instanceof StyledPipObject && !target.__corner && target.pipData.mask !== 'cutout') {
        const pt = this.extractClientPoint(opt.e);
        this.pipTapCandidate = {
          id: target.layerId,
          clientX: pt.x,
          clientY: pt.y,
          downAt: Date.now(),
          moved: false,
        };
      } else {
        this.pipTapCandidate = null;
      }

      if (target instanceof StyledTextObject) {
        const now = Date.now();
        if (this.lastTappedTextId === target.layerId && now - this.lastTapTime < 340) {
          this.callbacks.onEditText(target.layerId);
          this.lastTappedTextId = null;
          return;
        }
        this.lastTappedTextId = target.layerId;
        this.lastTapTime = now;
      } else {
        this.lastTappedTextId = null;
      }
    });

    this.canvas.on('mouse:up', (opt) => {
      const candidate = this.pipTapCandidate;
      this.pipTapCandidate = null;
      if (!candidate || candidate.moved || this.eyedropperEnabled || this.drawingModeEnabled) {
        return;
      }
      const pt = this.extractClientPoint(opt.e);
      const dist = Math.hypot(pt.x - candidate.clientX, pt.y - candidate.clientY);
      const elapsed = Date.now() - candidate.downAt;
      if (dist < 6 && elapsed < 340) {
        this.callbacks.onTapPip(candidate.id);
      }
    });

    this.canvas.on('mouse:dblclick', (opt) => {
      if (this.eyedropperEnabled || this.drawingModeEnabled) return;
      if (opt.target instanceof StyledTextObject) {
        this.callbacks.onEditText(opt.target.layerId);
      }
    });

    this.canvas.on('selection:created', (opt) => {
      if (this.isSyncing) return;
      this.callbacks.onSelectLayer(this.resolveLayerRef(opt.selected?.[0]));
    });

    this.canvas.on('selection:updated', (opt) => {
      if (this.isSyncing) return;
      this.callbacks.onSelectLayer(this.resolveLayerRef(opt.selected?.[0]));
    });

    this.canvas.on('selection:cleared', () => {
      if (this.isSyncing) return;
      this.callbacks.onSelectLayer(null);
    });

    this.canvas.on('object:moving', (opt) => {
      if (this.pinchSession) return;
      if (this.pipTapCandidate) this.pipTapCandidate.moved = true;
      const target = opt.target;
      if (!target) return;

      const rawX = (target.left ?? this.logicalWidth / 2) / this.logicalWidth;
      const rawY = (target.top ?? this.logicalHeight / 2) / this.logicalHeight;
      const snapped = snapNormalizedPosition(rawX, rawY, target.angle ?? 0);

      target.set({
        left: snapped.x * this.logicalWidth,
        top: snapped.y * this.logicalHeight,
      });
      this.callbacks.onSnapGuidesChange(snapped.guides);

      const ref = this.resolveLayerRef(target);
      if (ref && this.isMobileViewport) {
        this.callbacks.onMobileLayerDragState(true, this.isPointerOverTrashZone(opt.e));
      }
    });

    this.canvas.on('object:scaling', () => {
      if (this.pinchSession) return;
      if (this.pipTapCandidate) this.pipTapCandidate.moved = true;
    });

    this.canvas.on('object:rotating', (opt) => {
      if (this.pinchSession) return;
      if (this.pipTapCandidate) this.pipTapCandidate.moved = true;
      const target = opt.target;
      if (!target) return;
      const { angle, snapped } = snapRotationAngle(target.angle ?? 0);
      if (snapped !== null) target.set({ angle });
      this.callbacks.onSnapGuidesChange({
        verticalCenter: false,
        horizontalCenter: false,
        safeBoundsWarning: false,
        snappedAngle: snapped,
      });
    });

    this.canvas.on('object:modified', (opt) => {
      if (this.pinchSession) return;
      this.callbacks.onSnapGuidesChange(EMPTY_GUIDES);
      const target = opt.target;
      if (!target) return;

      const ref = this.resolveLayerRef(target);
      if (ref) {
        const overTrash = this.isMobileViewport && this.isPointerOverTrashZone(opt.e);
        this.callbacks.onMobileLayerDragState(false, false);
        if (overTrash) {
          this.callbacks.onDeleteLayerByTrash(ref);
          return;
        }

        const x = Math.min(
          0.96,
          Math.max(0.04, (target.left ?? this.logicalWidth / 2) / this.logicalWidth),
        );
        const y = Math.min(
          0.96,
          Math.max(0.04, (target.top ?? this.logicalHeight / 2) / this.logicalHeight),
        );
        const scale = Math.max(0.25, Math.min(4, target.scaleX ?? 1));
        const angle = Math.round(target.angle ?? 0);

        if (ref.kind === 'text') {
          this.callbacks.onCommitTextTransform(ref.id, { x, y, scale, angle });
        } else if (ref.kind === 'sticker') {
          this.callbacks.onCommitStickerTransform(ref.id, { x, y, scale, angle });
        } else {
          this.callbacks.onCommitPipTransform(ref.id, { x, y, scale, angle });
        }
        return;
      }

      if (target === this.photoObj && this.photoObj) {
        const imgW = this.photoObj.width || 1;
        const imgH = this.photoObj.height || 1;
        const { containScale } = computeContainAndCoverScales(
          imgW,
          imgH,
          this.logicalWidth,
          this.logicalHeight,
        );

        const offsetX =
          ((this.photoObj.left ?? this.logicalWidth / 2) - this.logicalWidth / 2) /
          this.logicalWidth;
        const offsetY =
          ((this.photoObj.top ?? this.logicalHeight / 2) - this.logicalHeight / 2) /
          this.logicalHeight;
        const scale = Math.max(
          0.3,
          Math.min(5, (this.photoObj.scaleX ?? containScale) / Math.max(0.01, containScale)),
        );
        const angle = Math.round(this.photoObj.angle ?? 0);

        this.callbacks.onCommitPhotoTransform({
          offsetX,
          offsetY,
          scale,
          angle,
          fitMode: 'custom',
        });
      }
    });
  }
}
