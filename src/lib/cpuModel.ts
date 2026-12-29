// Qwen3-0.6B Q4_K_M, quantized by Unsloth. The five TriPilot data packages
// contain consecutive ranges of this exact GGUF (see the README for provenance).
export const CPU_MODEL_FILE = 'Qwen3-0.6B-Q4_K_M.gguf';
export const CPU_MODEL_URL = 'https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/resolve/50968a4468ef4233ed78cd7c3de230dd1d61a56b/' + CPU_MODEL_FILE;
const CACHE = 'turbouniverse-model-qwen3-0.6b-q4km-v1';
const PARTS = [
  { size: 80000000, hash: '79cdb8b5a9289d809a115dbb7438b99323b958a143a594a85c1f503c78366995',
    archiveSize: 75559802, archiveHash: 'dd0da01dc4211d88f4f90ef901051b0fec1e883b125fce4ec5bbd27203e4fcb8' },
  { size: 80000000, hash: 'ae1fe1632f35dfd5f6faacf260ec8b970bfbec6c86224d7d992270ed05faeaf9',
    archiveSize: 77956934, archiveHash: '3c1ec7c3da781bb3db72722e1b67f1e7fb950672b235d90166bb1a066b15dbb7' },
  { size: 80000000, hash: '54f4278690385e5727083e2785b0a48fb586c1c7da73443dee2fd433e6485284',
    archiveSize: 78486301, archiveHash: '9400cd5e7f78900fa6a3c6e40526257bd0092ce3b20306994434ec861bbcf1e8' },
  { size: 80000000, hash: '275e558514f9760af4d5c3d6aba695387d4a9b2bec2c241e31bd861a8c288b0d',
    archiveSize: 78499835, archiveHash: 'f93ad03ed552365dc2400b5a93de0a263ff2d530b4e6ce1428e873da96726d72' },
  { size: 76705472, hash: '4797e05d23ab6796132b092f6c16fad8bd8184340cb3b159f7cfffefd814a7c9',
    archiveSize: 75495328, archiveHash: '603f64215bc23515e6e266fcf09ac418b4c28cbbc5ade68dc6a3b2a66f19af21' },
];
export const CPU_PART_COUNT = PARTS.length;
export const CPU_MODEL_BYTES = PARTS.reduce((sum, part) => sum + part.size, 0);
export type CPUModelSource = 'download' | 'saved' | Blob;
type Part = typeof PARTS[number];
type ReportProgress = (fraction: number, message: string) => void;

function key(part: Part) {
  return new URL('/.models/' + part.hash, location.origin).href;
}

/** Inspect names only. Never fetch, read weights or create a cache on page open. */
export async function savedCPUParts(): Promise<number | null> {
  try {
    if (!await caches.has(CACHE)) return 0;
    const urls = new Set((await (await caches.open(CACHE)).keys()).map(request => request.url));
    return PARTS.filter(part => urls.has(key(part))).length;
  } catch { return null; }
}

/** Coordinate writes across tabs when Web Locks are available. */
async function withModelLock<T>(options: LockOptions, work: (available: boolean) => Promise<T>): Promise<T> {
  let started = false;
  try {
    const locks = globalThis.navigator?.locks;
    if (locks?.request) {
      return await locks.request(CACHE, options, lock => {
        started = true;
        return work(!!lock);
      });
    }
  } catch (cause) {
    options.signal?.throwIfAborted();
    // A denied lock is optional. Never retry a failed transfer here.
    if (started) throw cause;
  }
  return work(true);
}

export async function removeCPUModel() {
  return withModelLock({ ifAvailable: true }, async available => {
    if (!available) return false;
    await caches.delete(CACHE);
    return true;
  });
}

async function matches(data: Blob, size: number, hash: string) {
  if (data.size !== size) return false;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await data.arrayBuffer()));
  return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('') === hash;
}

async function downloadPart(index: number, signal: AbortSignal, progress: (fraction: number) => void) {
  const part = PARTS[index];
  const name = 'tripilot-model-qwen-part-' + (index + 1);
  const url = `https://registry.npmjs.org/${name}/-/${name}-0.1.0-alpha.1.tgz`;
  const response = await fetch(url, { signal, referrerPolicy: 'no-referrer', credentials: 'omit', cache: 'no-store' });
  if (!response.ok || !response.body) throw new Error('Model part unavailable.');
  let bytes = 0;
  let percent = 0;
  const counted = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      bytes += chunk.byteLength;
      if (bytes > part.archiveSize) throw new Error('Unexpected model size.');
      const next = Math.floor(100 * bytes / part.archiveSize);
      if (next !== percent) { percent = next; progress(next / 100); }
      controller.enqueue(chunk);
    },
  }), { signal });
  const archive = await new Response(counted).blob();
  if (!await matches(archive, part.archiveSize, part.archiveHash)) throw new Error('Invalid model download.');
  signal.throwIfAborted();
  // Only decompress byte-for-byte pinned archives. In all five archives the
  // weights.part payload starts at byte 18944. No file paths or code are used.
  const tar = await new Response(archive.stream().pipeThrough(new DecompressionStream('gzip'), { signal })).blob();
  const data = tar.slice(18944, 18944 + part.size);
  if (!await matches(data, part.size, part.hash)) throw new Error('Invalid model data.');
  return data;
}

async function cachedPart(cache: Cache, part: Part) {
  const response = await cache.match(key(part));
  if (!response) return;
  const data = await response.blob();
  if (await matches(data, part.size, part.hash)) return data;
  await cache.delete(key(part));
}

/** A second tab can reuse the first tab's work, including a partial download. */
export async function readCPUModel(
  source: CPUModelSource,
  signal: AbortSignal,
  report: ReportProgress,
): Promise<Blob> {
  signal.throwIfAborted();
  const read = () => readParts(source, signal, report);
  if (source !== 'download') return read();

  const notice = setTimeout(() => report(0, 'Waiting for another tab'), 250);
  try {
    return await withModelLock({ signal }, () => {
      clearTimeout(notice);
      return read();
    });
  } finally { clearTimeout(notice); }
}

/** Bound verification memory to one part. A saved or local load never initiates a download. */
async function readParts(source: CPUModelSource, signal: AbortSignal, report: ReportProgress): Promise<Blob> {
  signal.throwIfAborted();
  if (source instanceof Blob && source.size !== CPU_MODEL_BYTES) {
    throw new Error(`Choose the 397 MB ${CPU_MODEL_FILE} file. This file has a different size.`);
  }
  let cache: Cache | undefined;
  if (typeof source === 'string') {
    try { cache = await caches.open(CACHE); } catch { /* Storage is optional. */ }
  }
  const parts: Blob[] = [];
  let offset = 0;
  for (const [i, part] of PARTS.entries()) {
    signal.throwIfAborted();
    const label = `part ${i + 1} of ${PARTS.length}`;
    report(i / PARTS.length, 'Checking ' + label);
    if (source instanceof Blob) {
      const data = source.slice(offset, offset + part.size);
      if (!await matches(data, part.size, part.hash)) {
        throw new Error(`The file does not match the verified ${CPU_MODEL_FILE} model. Check its version or download a fresh copy.`);
      }
      offset += part.size;
      continue;
    }
    let data = cache && await cachedPart(cache, part).catch(() => undefined);
    signal.throwIfAborted();
    if (!data) {
      if (source === 'saved') throw new Error('The saved model is incomplete or damaged. Resume the download to repair it, or choose a local file.');
      if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot unpack the download. Choose a local GGUF file or update your browser.');
      try {
        const progress = (fraction: number) => report((i + fraction) / PARTS.length, 'Downloading ' + label);
        progress(0);
        data = await downloadPart(i, signal, progress);
      } catch {
        signal.throwIfAborted();
        throw new Error(`Could not download and verify ${label} from npm. Check your connection and try again, or choose a local file.`);
      }
      signal.throwIfAborted();
      try { await cache?.put(key(part), new Response(data)); } catch { /* Continue in memory if quota is exhausted. */ }
    }
    parts.push(data);
  }
  signal.throwIfAborted();
  return source instanceof Blob ? source : new Blob(parts);
}
