export type {
  WatermarkLayerResult,
  WatermarkLayerStatus,
  WatermarkPayload,
  WatermarkVerificationReport,
  WatermarkVerificationVerdict,
  WatermarkWorkspace,
} from './watermarkTypes';

export {
  areWatermarkPayloadsEqual,
  bitsToPacket,
  computeKeyedCrc16,
  createWatermarkPayload,
  decodeWatermarkMetadataTag,
  decodeWatermarkPacket,
  encodeWatermarkMetadataTag,
  encodeWatermarkPacket,
  findWatermarkTagInBytes,
  normalizeHexId,
  packetToBits,
  WATERMARK_PACKET_BITS,
  WATERMARK_PACKET_BYTES,
  WATERMARK_PROTOCOL_VERSION,
  WORKSPACE_LABELS_ZH,
} from './watermarkPayload';

export {
  embedCanvasDctWatermark,
  embedImageDctWatermark,
  extractCanvasDctWatermark,
  extractImageDctWatermark,
  type ImageDctEmbedStats,
  type ImageDctExtractResult,
} from './imageDctWatermark';

export {
  cloneAndWatermarkAudioChannels,
  embedAudioSpreadWatermark,
  extractAudioSpreadWatermark,
  type AudioWatermarkEmbedStats,
  type AudioWatermarkExtractResult,
} from './audioSpreadWatermark';

export {
  buildMp4WatermarkFreeBox,
  buildWebmWatermarkVoidElement,
  embedJpegWatermarkBytes,
  embedMp3WatermarkBlob,
  embedMp3WatermarkBytes,
  embedMp4WatermarkBlob,
  embedMp4WatermarkBytes,
  embedPngWatermarkBlob,
  embedPngWatermarkBytes,
  embedWavWatermarkBuffer,
  embedWebmWatermarkBlob,
  extractContainerWatermarkMetadata,
  type ContainerMetadataExtraction,
} from './containerMetadata';

export {
  embedWatermarkIntoPngBlob,
  embedWatermarkIntoPngDataUrl,
  verifyExportedFileWatermark,
} from './watermarkVerifier';
