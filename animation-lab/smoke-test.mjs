import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';

const root = resolve(process.cwd());
const mime = {
  '.html':'text/html; charset=utf-8',
  '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8',
  '.png':'image/png',
  '.fbx':'application/octet-stream',
  '.mjs':'text/javascript; charset=utf-8'
};
const server = createServer(async (req, res) => {
  try {
    let pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    if (pathname.endsWith('/')) pathname += 'index.html';
    const file = resolve(root, '.' + pathname);
    if (file !== root && !file.startsWith(root + sep)) {
      res.writeHead(403); res.end('Forbidden'); return;
    }
    const info = await stat(file);
    if (!info.isFile()) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, {
      'Content-Type': mime[extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': info.size,
      'Cache-Control':'no-store'
    });
    createReadStream(file).pipe(res);
  } catch {
    res.writeHead(404); res.end('Not found');
  }
});
await new Promise((resolveListen, reject) => {
  server.once('error', reject);
  server.listen(8000, '127.0.0.1', resolveListen);
});

const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist']
});
const page = await browser.newPage({ viewport:{ width:1440, height:980 } });
const pageErrors = [];
page.on('pageerror', error => pageErrors.push(error.message));

try {
  const response = await page.goto('http://127.0.0.1:8000/animation-lab/', { waitUntil:'domcontentloaded', timeout:60000 });
  if (!response || !response.ok()) throw new Error('Animation Lab HTML failed to load.');
  await page.waitForFunction(() => {
    const state = window.__ANIMATION_LAB;
    return state && (state.status === 'error' || state.status === 'animation-error' ||
      (state.modelLoaded && state.activeAnimation === 'idle'));
  }, { timeout:120000 });
  const state = await page.evaluate(() => window.__ANIMATION_LAB);
  if (!state.modelLoaded) throw new Error('Knight FBX model did not load: ' + (state.lastError || state.status));
  if (state.meshCount < 1) throw new Error('Knight model contains no meshes.');
  if (state.activeAnimation !== 'idle') throw new Error('Idle clip did not start: ' + (state.lastError || state.status));

  const buttons = await page.locator('.anim-item').count();
  if (buttons !== 14) throw new Error('Expected 14 animation controls, got ' + buttons);

  const ids = ['idle','strafe','run','turn','block','cast','slash','kick','combo','jump','hit','hitHead','hitBody','death'];
  for (const id of ids) {
    await page.locator('[data-animation-id="' + id + '"]').click();
    await page.waitForFunction((wanted) => {
      const state = window.__ANIMATION_LAB;
      return state && (state.activeAnimation === wanted || state.status === 'animation-error');
    }, id, { timeout:60000 });
    const check = await page.evaluate(() => window.__ANIMATION_LAB);
    if (check.activeAnimation !== id) {
      throw new Error('Animation ' + id + ' failed: ' + (check.lastError || check.status));
    }
  }
  await page.locator('[data-animation-id="idle"]').click();
  await page.waitForFunction(() => window.__ANIMATION_LAB?.activeAnimation === 'idle', { timeout:60000 });
  await page.waitForTimeout(1500);
  if (pageErrors.length) throw new Error('Browser page errors: ' + pageErrors.join(' | '));

  await page.locator('#viewport canvas').screenshot({ path:'animation-lab-canvas.png' });
  await page.screenshot({ path:'animation-lab-smoke.png', fullPage:true });
  console.log('PASS: Knight model meshes=' + state.meshCount + '; all 14 FBX clips loaded in Chromium.');
} finally {
  await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}
