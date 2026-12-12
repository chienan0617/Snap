import { migrateLegacyAdjustments, sanitizeAdjustmentParams } from '../engine/mathUtils';
import type {
  AdjustmentHostAdapter,
  AdjustmentImageSource,
  AdjustmentParams,
  StyleFilterPassParams,
} from '../types/adjustment.types';

export interface HostCanvasDependencies {
  getBasePhotoSource: () => AdjustmentImageSource | null;
  getRawAdjustments: () => Record<string, unknown> | AdjustmentParams | null | undefined;
  getActiveStyleFilter?: () => StyleFilterPassParams | null;
  onCommitParams: (params: AdjustmentParams, renderedBitmap: HTMLCanvasElement) => Promise<void> | void;
  onSyncPreview?: (params: AdjustmentParams, renderedBitmap: HTMLCanvasElement | null) => void;
  onSetMainChromeHidden: (hidden: boolean) => void;
  onNotify?: (message: string, tone?: 'neutral' | 'success' | 'error') => void;
}

/**
 * Decoupled adapter bridging CA Studio's Fabric.js main editor, Zundo store,
 * and filter pipeline to the standalone Adjustment Mode module.
 */
export function createCanvasHostAdapter(
  deps: HostCanvasDependencies,
): AdjustmentHostAdapter {
  return {
    getBasePhotoSource(): AdjustmentImageSource | null {
      return deps.getBasePhotoSource();
    },

    getExistingParams(): AdjustmentParams {
      const raw = deps.getRawAdjustments();
      return migrateLegacyAdjustments(raw as Record<string, unknown> | null | undefined);
    },

    getActiveStyleFilter(): StyleFilterPassParams | null {
      return deps.getActiveStyleFilter ? deps.getActiveStyleFilter() : null;
    },

    async commitAdjustment(
      params: AdjustmentParams,
      renderedBitmap: HTMLCanvasElement,
    ): Promise<void> {
      const clean = sanitizeAdjustmentParams(params);
      await deps.onCommitParams(clean, renderedBitmap);
    },

    syncBasePhotoPreview(
      params: AdjustmentParams,
      renderedBitmap: HTMLCanvasElement | null,
    ): void {
      deps.onSyncPreview?.(sanitizeAdjustmentParams(params), renderedBitmap);
    },

    setMainChromeHidden(hidden: boolean): void {
      deps.onSetMainChromeHidden(hidden);
    },

    notify(message: string, tone: 'neutral' | 'success' | 'error' = 'neutral'): void {
      deps.onNotify?.(message, tone);
    },
  };
}
