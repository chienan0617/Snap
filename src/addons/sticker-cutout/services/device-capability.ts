import { STICKER_CUTOUT_CONFIG } from '../config/model-config';
import type { LocalRuntimeBackend } from '../types/cutout.types';

export interface DeviceCapabilityResult {
  hasWebGPU: boolean;
  recommendedBackend: LocalRuntimeBackend;
  isLowMemoryMobile: boolean;
  maxEncodeDimension: number;
}

interface NavigatorWithCapabilities extends Navigator {
  gpu?: {
    requestAdapter: () => Promise<unknown>;
  };
  deviceMemory?: number;
}

/**
 * Probes WebGPU adapter availability (not just `navigator.gpu` presence) and checks
 * mobile/memory constraints so mobile browsers stay safely below Safari/Chrome OOM ceilings.
 */
export async function detectDeviceCapability(): Promise<DeviceCapabilityResult> {
  let hasWebGPU = false;
  const nav = typeof navigator !== 'undefined' ? (navigator as NavigatorWithCapabilities) : undefined;

  if (nav?.gpu && typeof nav.gpu.requestAdapter === 'function') {
    try {
      const adapter = await nav.gpu.requestAdapter();
      hasWebGPU = adapter !== null && adapter !== undefined;
    } catch {
      hasWebGPU = false;
    }
  }

  const isCoarsePointer =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;

  const deviceMemory = typeof nav?.deviceMemory === 'number' ? nav.deviceMemory : undefined;
  const isLowMemoryMobile =
    (isCoarsePointer && (deviceMemory === undefined || deviceMemory <= 4)) ||
    (deviceMemory !== undefined && deviceMemory <= 4);

  const maxEncodeDimension = isLowMemoryMobile
    ? STICKER_CUTOUT_CONFIG.maxEncodeDimensionLowRam
    : STICKER_CUTOUT_CONFIG.maxEncodeDimensionDesktop;

  return {
    hasWebGPU,
    recommendedBackend: hasWebGPU ? 'webgpu' : 'wasm',
    isLowMemoryMobile,
    maxEncodeDimension,
  };
}
