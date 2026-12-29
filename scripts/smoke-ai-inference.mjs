// Prefer the existing hardware test where a real WebGPU adapter is available.
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';

const executablePath = process.env.CHROMIUM_PATH ||
  ['/usr/bin/chromium', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);

async function hasGPU() {
  if (process.env.CPU_MODEL_PATH) return false;
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage();
    await page.route('http://localhost/', route => route.fulfill({ contentType: 'text/html', body: '<title>Check WebGPU</title>' }));
    await page.goto('http://localhost/');
    return await page.evaluate(async () => {
      const adapter = await navigator.gpu?.requestAdapter();
      return !!adapter && !adapter.info?.isFallbackAdapter;
    }).catch(() => false);
  } finally { await browser.close(); }
}

const gpu = await hasGPU();
console.log('Testing real local inference with', gpu ? 'WebGPU' : 'CPU');
await import(gpu ? './smoke-local-ai.mjs' : './smoke-cpu-ai.mjs');
