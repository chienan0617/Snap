import { describe, expect, it } from 'vitest';
import {
  HUGGING_FACE_REMOTE_HOST,
  resolveModelSource,
} from '../services/model-source-resolver';

describe('model-source-resolver (R2 primary + Hugging Face fallback)', () => {
  it('returns r2 source when HEAD config.json responds 200 OK', async () => {
    const mockFetch: typeof fetch = async (input) => {
      expect(String(input)).toBe(
        'https://models.example.com/onnx-community/sam2.1-hiera-tiny-ONNX/resolve/main/config.json',
      );
      return new Response(null, { status: 200 });
    };

    const res = await resolveModelSource(
      'https://models.example.com/',
      'onnx-community/sam2.1-hiera-tiny-ONNX',
      4000,
      mockFetch,
    );
    expect(res).toEqual({
      source: 'r2',
      remoteHost: 'https://models.example.com/',
    });
  });

  it('falls back to Hugging Face CDN when R2 returns 404 or 500', async () => {
    const mockFetch404: typeof fetch = async () => new Response('Not Found', { status: 404 });
    const res404 = await resolveModelSource(
      'https://models.example.com',
      'onnx-community/sam2.1-hiera-tiny-ONNX',
      4000,
      mockFetch404,
    );
    expect(res404.source).toBe('huggingface');
    expect(res404.remoteHost).toBe(HUGGING_FACE_REMOTE_HOST);
    expect(res404.fallbackReason).toContain('404');

    const mockFetch500: typeof fetch = async () => new Response('Server Error', { status: 500 });
    const res500 = await resolveModelSource(
      'https://models.example.com',
      'onnx-community/sam2.1-hiera-tiny-ONNX',
      4000,
      mockFetch500,
    );
    expect(res500.source).toBe('huggingface');
    expect(res500.fallbackReason).toContain('500');
  });

  it('falls back to Hugging Face CDN when R2 probe times out via AbortSignal', async () => {
    const slowFetch: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted.', 'AbortError'));
        });
      });

    const res = await resolveModelSource(
      'https://models.example.com',
      'onnx-community/sam2.1-hiera-tiny-ONNX',
      120,
      slowFetch,
    );
    expect(res.source).toBe('huggingface');
    expect(res.remoteHost).toBe(HUGGING_FACE_REMOTE_HOST);
    expect(res.fallbackReason).toContain('timed out');
  });

  it('uses Hugging Face CDN directly without fetching when r2BaseUrl is null', async () => {
    let called = false;
    const guardFetch: typeof fetch = async () => {
      called = true;
      return new Response(null, { status: 200 });
    };

    const res = await resolveModelSource(
      null,
      'onnx-community/sam2.1-hiera-tiny-ONNX',
      4000,
      guardFetch,
    );
    expect(called).toBe(false);
    expect(res).toEqual({
      source: 'huggingface',
      remoteHost: HUGGING_FACE_REMOTE_HOST,
    });
  });
});
