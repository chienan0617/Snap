// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStickerCutout } from '../hooks/useStickerCutout';
import type { WorkerRequestMessage, WorkerResponseMessage } from '../types/worker-protocol.types';

class MockSam2Worker {
  public onmessage: ((event: MessageEvent<WorkerResponseMessage>) => void) | null = null;
  public onerror: ((event: ErrorEvent) => void) | null = null;
  public postedMessages: WorkerRequestMessage[] = [];
  public terminated = false;

  public postMessage = (msg: WorkerRequestMessage) => {
    this.postedMessages.push(msg);
    if (msg.type === 'INIT_MODEL') {
      queueMicrotask(() => {
        this.emit({
          type: 'MODEL_READY',
          requestId: msg.requestId,
          backend: 'wasm',
          source: 'huggingface',
        });
      });
    } else if (msg.type === 'ENCODE_IMAGE') {
      queueMicrotask(() => {
        this.emit({
          type: 'IMAGE_ENCODED',
          requestId: msg.requestId,
          width: msg.width,
          height: msg.height,
          encodeMs: 12,
        });
      });
    }
  };

  public emit(data: WorkerResponseMessage) {
    this.onmessage?.({ data } as MessageEvent<WorkerResponseMessage>);
  }

  public emitCrash(message: string) {
    this.onerror?.({ message } as ErrorEvent);
  }

  public terminate = () => {
    this.terminated = true;
  };
}

function createMockSourceImage(): HTMLImageElement {
  const sourceImg = {
    complete: true,
    naturalWidth: 200,
    naturalHeight: 200,
    width: 200,
    height: 200,
  } as HTMLImageElement;
  Object.setPrototypeOf(sourceImg, HTMLImageElement.prototype);
  return sourceImg;
}

function mockJsdomCanvas() {
  const origCreate = document.createElement.bind(document);
  return vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
    if (tag.toLowerCase() !== 'canvas') return origCreate(tag);
    const state = { width: 100, height: 100 };
    const ctx = {
      imageSmoothingEnabled: true,
      imageSmoothingQuality: 'high',
      drawImage: vi.fn(),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4),
        width: w,
        height: h,
      }),
    };
    return {
      get width() {
        return state.width;
      },
      set width(v: number) {
        state.width = v;
      },
      get height() {
        return state.height;
      },
      set height(v: number) {
        state.height = v;
      },
      getContext: () => ctx,
      toBlob: (cb: (blob: Blob | null) => void, type?: string) => {
        cb(new Blob(['fake-image'], { type: type || 'image/webp' }));
      },
    } as unknown as HTMLCanvasElement;
  });
}

describe('useStickerCutout state machine', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('never auto-executes Cloudflare AI or spawns SAM 2.1 on initial open (stays idle until explicit user start)', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ remaining: 15, used: 0, limit: 15 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const spawnedWorkers: MockSam2Worker[] = [];
    const sourceImg = createMockSourceImage();

    const { result } = renderHook(() =>
      useStickerCutout(sourceImg, {
        defaultEngine: 'cloudflare-auto',
        workerFactory: () => {
          const worker = new MockSam2Worker();
          spawnedWorkers.push(worker);
          return worker as unknown as Worker;
        },
      }),
    );

    await waitFor(() => {
      expect(result.current.state.sourceImageElement).toBe(sourceImg);
    });

    // Must remain calmly idle with zero workers spawned and zero POST /removeBg calls
    expect(result.current.state.status).toBe('idle');
    expect(result.current.state.hasStarted).toBe(false);
    expect(spawnedWorkers.length).toBe(0);

    const removeBgCalls = fetchSpy.mock.calls.filter(([input]) =>
      String(input).includes('/removeBg'),
    );
    expect(removeBgCalls.length).toBe(0);
  });

  it('handles explicit SAM 2.1 start, point add/undo/clear, granularity switch, stale decode rejection, resetToModePicker, crash fallback, and unmount cleanup', async () => {
    const spawnedWorkers: MockSam2Worker[] = [];
    const latestWorker = () => {
      const w = spawnedWorkers[spawnedWorkers.length - 1];
      if (!w) throw new Error('Expected worker instance');
      return w;
    };

    mockJsdomCanvas();
    const sourceImg = createMockSourceImage();

    const { result, unmount } = renderHook(() =>
      useStickerCutout(sourceImg, {
        defaultEngine: 'cloudflare-auto',
        workerFactory: () => {
          const worker = new MockSam2Worker();
          spawnedWorkers.push(worker);
          return worker as unknown as Worker;
        },
      }),
    );

    await waitFor(() => {
      expect(result.current.state.sourceImageElement).toBe(sourceImg);
    });
    expect(result.current.state.status).toBe('idle');
    expect(result.current.state.hasStarted).toBe(false);
    expect(spawnedWorkers.length).toBe(0);

    // Explicitly start Local SAM 2.1
    act(() => {
      void result.current.actions.startLocalSam2();
    });

    await waitFor(() => {
      expect(result.current.state.status).toBe('ready');
    });

    expect(result.current.state.hasStarted).toBe(true);
    expect(result.current.state.engine).toBe('local-sam2');
    expect(result.current.state.runtimeBackend).toBe('wasm');

    // Simulate rapid double-click and verify stale earlier decode response is ignored (EC-06)
    act(() => {
      result.current.actions.addPoint(0.2, 0.2, 1);
      result.current.actions.addPoint(0.6, 0.6, 1);
    });

    const firstWorker = latestWorker();
    const decodeMsgs = firstWorker.postedMessages.filter((m) => m.type === 'DECODE_MASK');
    expect(decodeMsgs.length).toBe(2);
    const staleReqId = decodeMsgs[0].requestId;
    const latestReqId = decodeMsgs[1].requestId;

    const makeCandidate = (index: 0 | 1 | 2, iouScore: number) => ({
      index,
      data: new Uint8ClampedArray(100 * 100).fill(index === 0 ? 10 : 255),
      width: 100,
      height: 100,
      iouScore,
    });

    act(() => {
      firstWorker.emit({
        type: 'MASK_RESULT',
        requestId: latestReqId,
        candidates: [makeCandidate(0, 0.7), makeCandidate(1, 0.95), makeCandidate(2, 0.85)],
        recommendedIndex: 1,
        decodeMs: 18,
      });
    });
    expect(result.current.state.selectedGranularity).toBe(1);
    expect(result.current.state.candidates.length).toBe(3);

    // Stale result arrives later -> MUST be ignored
    act(() => {
      firstWorker.emit({
        type: 'MASK_RESULT',
        requestId: staleReqId,
        candidates: [makeCandidate(0, 0.99)],
        recommendedIndex: 0,
        decodeMs: 50,
      });
    });
    expect(result.current.state.candidates.length).toBe(3);
    expect(result.current.state.selectedGranularity).toBe(1);

    // Switch granularity manually (1 -> 2)
    act(() => {
      result.current.actions.setSelectedGranularity(2);
    });
    expect(result.current.state.activeMask?.index).toBe(2);

    // Return to mode picker and re-enter SAM 2.1 without re-spawning worker
    act(() => {
      result.current.actions.resetToModePicker();
    });
    expect(result.current.state.status).toBe('idle');
    expect(result.current.state.hasStarted).toBe(false);

    act(() => {
      void result.current.actions.startLocalSam2();
    });
    expect(result.current.state.status).toBe('ready');
    expect(spawnedWorkers.length).toBe(1);

    // Undo point & clear
    act(() => {
      result.current.actions.undoPoint();
    });
    expect(result.current.state.points.length).toBe(1);

    act(() => {
      result.current.actions.clearPoints();
    });
    expect(result.current.state.points.length).toBe(0);
    expect(result.current.state.candidates.length).toBe(0);

    // Simulate Worker crash -> error state suggesting cloudflare-auto
    act(() => {
      firstWorker.emitCrash('Out of WebGPU memory');
    });
    expect(result.current.state.status).toBe('error');
    expect(result.current.state.error?.code).toBe('WORKER_CRASHED');
    expect(result.current.state.error?.suggestEngine).toBe('cloudflare-auto');
    expect(firstWorker.terminated).toBe(true);

    // Retry spawns a fresh Worker, and unmounting terminates it cleanly
    act(() => {
      result.current.actions.retryCurrentEngine();
    });
    await waitFor(() => {
      expect(result.current.state.status).toBe('ready');
    });
    const activeWorkerBeforeUnmount = latestWorker();
    expect(activeWorkerBeforeUnmount).not.toBe(firstWorker);
    expect(activeWorkerBeforeUnmount.terminated).toBe(false);
    unmount();
    expect(activeWorkerBeforeUnmount.terminated).toBe(true);
  });
});
