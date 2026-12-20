import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fetchWithTimeout } from '../app/lib/fetchWithTimeout.ts';

describe('fetchWithTimeout (external API timeout guard)', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('returns the response when the request finishes before timeout', async () => {
    globalThis.fetch = (async (_input: any, init?: RequestInit) => {
      assert.ok(init?.signal instanceof AbortSignal);
      return new Response('ok', { status: 200 });
    }) as typeof fetch;

    const res = await fetchWithTimeout('https://example.test/ping', {}, 500);
    assert.equal(res.status, 200);
    assert.equal(await res.text(), 'ok');
  });

  it('aborts stalled requests once timeoutMs elapses', async () => {
    globalThis.fetch = ((_input: any, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(init.signal?.reason || new Error('Aborted'));
        });
      })) as typeof fetch;

    await assert.rejects(
      () => fetchWithTimeout('https://example.test/hang', {}, 40),
      /timed out/i
    );
  });

  it('forwards external AbortSignal cancellation immediately', async () => {
    const ext = new AbortController();
    globalThis.fetch = ((_input: any, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new Error('Cancelled by caller'));
        });
      })) as typeof fetch;

    const promise = fetchWithTimeout('https://example.test/cancel', { signal: ext.signal }, 5_000);
    ext.abort();
    await assert.rejects(() => promise, /Cancelled by caller/);
  });
});
