// Large single-file scenes can stall the viewer while the browser parses them.
// 8 MiB separates the three known problem works (12.55, 20.67 and 21.55 MiB)
// from 40 randomly sampled verified works, whose largest entry was about 4.36 MiB.
export const LARGE_SCENE_BYTES = 8 * 1024 * 1024;

const DEFAULT_BASE = globalThis.document?.baseURI ?? 'http://localhost/';

// Curated scene URLs are /v/<token>/ shells of a few KB; the real HTML is /c/<token>/.
export function contentProbeUrl(scene, base = DEFAULT_BASE) {
  const url = new URL(scene, base);
  const match = url.pathname.match(/^\/v\/([^/]+)\//);
  if (match) url.pathname = `/c/${match[1]}/`;
  return url.href;
}

export function isLargeScene(bytes) {
  return Number.isFinite(bytes) && bytes >= LARGE_SCENE_BYTES;
}

function headerNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

// A HEAD failure, missing size, CSP block or timeout all resolve to null so the caller loads normally.
export async function probeSceneBytes(scene, { fetch: fetchImpl = globalThis.fetch, timeout = 5_000 } = {}) {
  if (typeof fetchImpl !== 'function') return null;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const deadline = controller ? setTimeout(() => controller.abort(), timeout) : null;
  try {
    const response = await fetchImpl(contentProbeUrl(scene), {
      method: 'HEAD',
      mode: 'cors',
      cache: 'no-store',
      signal: controller?.signal,
    });
    if (!response?.ok) return null;
    // A ranged response reports the whole document after the slash; prefer it over the part length.
    const total = response.headers.get('content-range')?.match(/\/(\d+)\s*$/)?.[1];
    return headerNumber(total) ?? headerNumber(response.headers.get('content-length'));
  } catch {
    return null;
  } finally {
    clearTimeout(deadline);
  }
}

export async function sceneBytes(scene, knownBytes, options) {
  if (Number.isFinite(knownBytes) && knownBytes >= 0) return knownBytes;
  return probeSceneBytes(scene, options);
}
