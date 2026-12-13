export type WatermarkWorkspace = 'photo' | 'sticker' | 'video' | 'audio' | 'slides';

export interface WatermarkPayload {
  /** Protocol version (currently 1) */
  version: number;
  /** Originating CA Studio workspace */
  workspace: WatermarkWorkspace;
  /** Export Unix timestamp in whole seconds */
  timestampSec: number;
  /** 4-character lowercase hexadecimal tracking ID matching the exported filename */
  hexId: string;
}

export type WatermarkLayerStatus = 'verified' | 'not-found' | 'unsupported' | 'error';

export interface WatermarkLayerResult {
  status: WatermarkLayerStatus;
  /** Human-readable method name (e.g., "8×8 DCT 頻域浮水印", "PNG tEXt 簽章區塊") */
  method: string;
  payload: WatermarkPayload | null;
  /** 0..100 confidence score (for signal-domain extraction) */
  confidence: number;
  detail: string;
}

export type WatermarkVerificationVerdict =
  | 'verified-dual'
  | 'verified-signal'
  | 'verified-metadata'
  | 'not-found';

export interface WatermarkVerificationReport {
  fileName: string;
  fileSize: number;
  fileType: string;
  verdict: WatermarkVerificationVerdict;
  /** Best recovered payload (prefers signal layer when both match, else metadata layer) */
  payload: WatermarkPayload | null;
  /** Whether Layer 1 and Layer 2 match identically when both are present */
  layersConsistent: boolean;
  /** Layer 1: Robust frequency/signal-domain watermark (DCT pixels or audio spectrum) */
  signalLayer: WatermarkLayerResult;
  /** Layer 2: Format-native container metadata signature */
  metadataLayer: WatermarkLayerResult;
  elapsedMs: number;
}
