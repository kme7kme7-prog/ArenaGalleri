import assert from 'node:assert/strict';
import test from 'node:test';
import { LARGE_SCENE_BYTES, contentProbeUrl, isLargeScene, probeSceneBytes, sceneBytes } from '../site/scene-size.js';

const headers = (values) => new Headers(values);
const response = (values, ok = true) => ({ ok, headers: headers(values) });

test('content probe maps /v/ shells to /c/ HTML on the same host and leaves other scenes alone', () => {
  assert.equal(contentProbeUrl('https://w.example/v/abc123/'), 'https://w.example/c/abc123/');
  assert.equal(contentProbeUrl('https://w.example/v/abc123/extra/?x=1'), 'https://w.example/c/abc123/?x=1');
  assert.equal(contentProbeUrl('https://gallery.example/results/work/'), 'https://gallery.example/results/work/');
  assert.equal(contentProbeUrl('results/work/', 'https://gallery.example/task/'), 'https://gallery.example/task/results/work/');
});

test('the large-scene threshold is 8 MiB', () => {
  assert.equal(LARGE_SCENE_BYTES, 8 * 1024 * 1024);
  assert.equal(isLargeScene(8 * 1024 * 1024 - 1), false);
  assert.equal(isLargeScene(8 * 1024 * 1024), true);
  assert.equal(isLargeScene(null), false);
  assert.equal(isLargeScene(Number.NaN), false);
});

test('known bytes win without sending a HEAD request', async () => {
  let calls = 0;
  const fetch = async () => { calls++; throw new Error('must not fetch'); };
  assert.equal(await sceneBytes('https://w.example/v/abc/', 12_000_000, { fetch }), 12_000_000);
  assert.equal(calls, 0);
});

test('HEAD uses content-length or the total from content-range', async () => {
  const seen = [];
  const fetch = async (url, options) => {
    seen.push([url, options]);
    return response({ 'content-length': '12345' });
  };
  assert.equal(await probeSceneBytes('https://w.example/v/abc/', { fetch }), 12345);
  assert.equal(seen[0][0], 'https://w.example/c/abc/');
  assert.equal(seen[0][1].method, 'HEAD');
  assert.equal(seen[0][1].mode, 'cors');
  assert.equal(seen[0][1].cache, 'no-store');
  assert.equal(await probeSceneBytes('https://w.example/v/abc/', {
    fetch: async () => response({ 'content-length': '10', 'content-range': 'bytes 0-9/9876543' }),
  }), 9876543);
});

test('a stalled HEAD aborts at the deadline and resolves to null', async () => {
  const fetch = (_url, { signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
  });
  assert.equal(await probeSceneBytes('https://w.example/v/abc/', { fetch, timeout: 10 }), null);
});

test('HEAD failures and missing sizes resolve to null instead of blocking the viewer', async () => {
  assert.equal(await probeSceneBytes('https://w.example/v/abc/', { fetch: async () => response({}, false) }), null);
  assert.equal(await probeSceneBytes('https://w.example/v/abc/', { fetch: async () => response({}) }), null);
  assert.equal(await probeSceneBytes('https://w.example/v/abc/', { fetch: async () => { throw new TypeError('CSP or CORS'); } }), null);
  assert.equal(await probeSceneBytes('https://w.example/v/abc/', { fetch: async () => ({ ok: true, headers: { get: () => null } }) }), null);
});
