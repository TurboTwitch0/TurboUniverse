export type Backend = 'cpu' | 'gpu';
type GPUAccess = { requestAdapter(): Promise<{ features: { has(feature: string): boolean } } | null> };

export function canUseCPU() {
  try {
    // Small SIMD module (i8x16.splat, i8x16.popcnt), required by both WASM builds.
    return window.isSecureContext && !!crypto.subtle && typeof Worker !== 'undefined' &&
      WebAssembly.validate(new Uint8Array([
        0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10,
        1, 8, 0, 65, 0, 253, 15, 253, 98, 11,
      ]));
  } catch { return false; }
}

/** A browser can expose navigator.gpu without providing an adapter. */
export async function checkGraphics(): Promise<'f16' | 'f32' | 'unsupported' | 'unavailable'> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const gpu = (navigator as Navigator & { gpu?: GPUAccess }).gpu;
    if (!window.isSecureContext || !gpu) return 'unsupported';
    const adapter = await Promise.race([
      gpu.requestAdapter(),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 4000); }),
    ]);
    if (!adapter) return 'unavailable';
    return adapter.features.has('shader-f16') ? 'f16' : 'f32';
  } catch { return 'unavailable'; }
  finally { clearTimeout(timer); }
}
