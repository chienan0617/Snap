// Public entrypoint for CA Studio Adjustment Mode (Section 1.3 strict module boundary)
export { AdjustmentOverlay } from './components/AdjustmentOverlay';
export {
  ADJUSTMENT_GROUPS,
  ADJUSTMENT_PARAM_KEYS,
  ADJUSTMENT_PARAM_LIST,
  ADJUSTMENT_PARAM_MAP,
  DEFAULT_ADJUSTMENT_PARAMS,
  getParamsByGroup,
} from './constants/adjustmentParams';
export {
  AdjustmentPipeline,
  PersistentAdjustmentGrader,
  renderAdjustedCanvasOffscreen,
  type OffscreenRenderOptions,
} from './engine/adjustmentPipeline';
export {
  areParamsEqual,
  clampParam,
  countModifiedParams,
  createDefaultAdjustmentParams,
  formatParamValue,
  isDefaultParams,
  migrateLegacyAdjustments,
  sanitizeAdjustmentParams,
} from './engine/mathUtils';
export {
  useAdjustmentStore,
  hasUnsavedAdjustmentChanges,
  type AdjustmentTabId,
} from './store/useAdjustmentStore';
export {
  createCanvasHostAdapter,
  type HostCanvasDependencies,
} from './adapter/createCanvasHostAdapter';
export type {
  AdjustmentError,
  AdjustmentErrorCode,
  AdjustmentGroupId,
  AdjustmentHostAdapter,
  AdjustmentImageSource,
  AdjustmentParamIconName,
  AdjustmentParamKey,
  AdjustmentParamMeta,
  AdjustmentParams,
  AdjustmentPreset,
  HistogramData,
  RendererBackend,
  Result,
  StyleFilterPassParams,
} from './types/adjustment.types';
