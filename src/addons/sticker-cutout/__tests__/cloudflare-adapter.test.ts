import { describe, expect, it } from 'vitest';
import {
  CloudflareAdapterError,
  fetchCloudflareQuota,
  removeBackgroundViaCloudflare,
} from '../services/cloudflare-adapter';

describe('cloudflare-adapter', () => {
  it('returns PNG Blob and parses rate-limit quota headers on 200 OK', async () => {
    let sentFieldName = '';
    const mockFetch: typeof fetch = async (input, init) => {
      expect(String(input)).toBe('https://cas.example.workers.dev/photoStudio/removeBg');
      const form = init?.body as FormData;
      expect(form instanceof FormData).toBe(true);
      if (form.has('image')) sentFieldName = 'image';

      return new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
        status: 200,
        headers: {
          'Content-Type': 'image/png',
          'X-RateLimit-Limit': '15',
          'X-RateLimit-Remaining': '14',
          'X-Request-Id': 'req-ok-1',
        },
      });
    };

    const outcome = await removeBackgroundViaCloudflare(
      'https://cas.example.workers.dev/',
      new Blob([new Uint8Array([1, 2, 3])], { type: 'image/webp' }),
      undefined,
      mockFetch,
    );

    expect(sentFieldName).toBe('image');
    expect(outcome.pngBlob.type).toBe('image/png');
    expect(outcome.requestId).toBe('req-ok-1');
    expect(outcome.quota).toEqual({
      limit: 15,
      remaining: 14,
      used: 1,
      resetAt: undefined,
    });
  });

  it('rejects 200 OK response with non-image JSON content-type as CLOUDFLARE_API_ERROR', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ ok: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

    await expect(
      removeBackgroundViaCloudflare(
        'https://cas.example.workers.dev',
        new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }),
        undefined,
        mockFetch,
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof CloudflareAdapterError &&
        err.cutoutError.code === 'CLOUDFLARE_API_ERROR',
    );
  });

  it('maps 429 RATE_LIMITED to CLOUDFLARE_QUOTA_EXCEEDED suggesting local-sam2', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({ error: { code: 'RATE_LIMITED', message: 'Daily limit reached' } }),
        { status: 429, headers: { 'Content-Type': 'application/json' } },
      );

    await expect(
      removeBackgroundViaCloudflare(
        'https://cas.example.workers.dev',
        new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }),
        undefined,
        mockFetch,
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof CloudflareAdapterError &&
        err.cutoutError.code === 'CLOUDFLARE_QUOTA_EXCEEDED' &&
        err.cutoutError.suggestEngine === 'local-sam2',
    );
  });

  it('maps 500 upstream errors to CLOUDFLARE_API_ERROR and degrades fetchCloudflareQuota cleanly', async () => {
    const mock500: typeof fetch = async () =>
      new Response(
        JSON.stringify({ error: { code: 'UPSTREAM_ERROR', message: 'Upstream down' } }),
        { status: 500, headers: { 'Content-Type': 'application/json' } },
      );

    await expect(
      removeBackgroundViaCloudflare(
        'https://cas.example.workers.dev',
        new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }),
        undefined,
        mock500,
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof CloudflareAdapterError &&
        err.cutoutError.code === 'CLOUDFLARE_API_ERROR',
    );

    const brokenQuotaFetch: typeof fetch = async () => {
      throw new Error('Network down');
    };
    const quota = await fetchCloudflareQuota(
      'https://cas.example.workers.dev',
      undefined,
      brokenQuotaFetch,
    );
    expect(quota).toBeNull();
  });
});
