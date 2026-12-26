import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(process.cwd());
const server = spawn('python3', ['server.py', '--host', '127.0.0.1', '--port', '8000'], {
  cwd: root,
  stdio: 'ignore'
});

const baseUrl = 'http://127.0.0.1:8000';
let serverReady = false;
try {
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      const response = await fetch(baseUrl + '/animation-lab/app.mjs', { cache:'no-store' });
      if (response.ok) {
        const mime = response.headers.get('content-type') || '';
        if (!mime.toLowerCase().startsWith('text/javascript') &&
            !mime.toLowerCase().startsWith('application/javascript')) {
          throw new Error('app.mjs has invalid MIME type: ' + mime);
        }
        serverReady = true;
        break;
      }
    } catch (error) {
      if (String(error.message).includes('invalid MIME')) throw error;
    }
    await new Promise(resolveWait => setTimeout(resolveWait, 300));
  }
  if (!serverReady) throw new Error('Python server did not start or app.mjs was not served.');

  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist']
  });
  const page = await browser.newPage({ viewport:{ width:1440, height:980 } });
  const pageErrors = [];
  let moduleMime = null;
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('response', response => {
    if (response.url().endsWith('/animation-lab/app.mjs')) {
      moduleMime = response.headers()['content-type'] || '';
    }
  });

  try {
    const response = await page.goto(baseUrl + '/animation-lab/', { waitUntil:'domcontentloaded', timeout:60000 });
    if (!response || !response.ok()) throw new Error('Animation Lab HTML failed to load.');
    await page.waitForFunction(() => {
      const state = window.__ANIMATION_LAB;
      return state && (state.status === 'error' || state.status === 'animation-error' ||
        (state.modelLoaded && state.activeAnimation === 'bind'));
    }, { timeout:120000 });

    const state = await page.evaluate(() => window.__ANIMATION_LAB);
    if (!state.modelLoaded) throw new Error('Knight FBX model did not load: ' + (state.lastError || state.status));
    if (state.meshCount < 1) throw new Error('Knight model contains no meshes.');
    if (state.activeAnimation !== 'bind') throw new Error('Neutral bind pose did not start: ' + (state.lastError || state.status));
    await page.locator('#viewport canvas').screenshot({ path:'animation-lab-bind-pose.png' });
    if (state.poseHeight < 1.5 || state.poseMinY < -0.15 || state.poseMinY > 0.15) {
      throw new Error('Neutral standing pose has invalid bounds: height=' + state.poseHeight + ', minY=' + state.poseMinY);
    }
    if (!moduleMime || (!moduleMime.toLowerCase().startsWith('text/javascript') &&
        !moduleMime.toLowerCase().startsWith('application/javascript'))) {
      throw new Error('Browser got invalid JavaScript module MIME type: ' + moduleMime);
    }

    await page.locator('[data-animation-id="idle"]').click();
    await page.waitForFunction(() => window.__ANIMATION_LAB?.activeAnimation === 'idle', { timeout:60000 });
    await page.waitForTimeout(1200);
    const idleRetargetStats = await page.evaluate(() => window.__ANIMATION_LAB?.lastRetargetStats);
    if (!idleRetargetStats || idleRetargetStats.sourceBones < 20 || idleRetargetStats.meshCount < 1) {
      throw new Error('Idle FBX does not contain a complete animated character model: ' + JSON.stringify(idleRetargetStats));
    }
    if (idleRetargetStats.method !== 'native-fbx') {
      throw new Error('Idle was not played on its own FBX model and rig: ' + JSON.stringify(idleRetargetStats));
    }
    await page.locator('#viewport canvas').screenshot({ path:'animation-lab-idle-pose.png' });

    const buttons = await page.locator('.anim-item').count();
    if (buttons !== 15) throw new Error('Expected one neutral-pose control plus 14 FBX clips, got ' + buttons);
    const ids = ['idle','strafe','run','turn','block','cast','slash','kick','combo','jump','hit','hitHead','hitBody','death'];
    for (const id of ids) {
      await page.locator('[data-animation-id="' + id + '"]').click();
      await page.waitForFunction((wanted) => {
        const current = window.__ANIMATION_LAB;
        return current && (current.activeAnimation === wanted || current.status === 'animation-error');
      }, id, { timeout:60000 });
      const current = await page.evaluate(() => window.__ANIMATION_LAB);
      if (current.activeAnimation !== id) {
        throw new Error('Animation ' + id + ' failed: ' + (current.lastError || current.status));
      }
      const retargetStats = await page.evaluate(() => window.__ANIMATION_LAB.lastRetargetStats);
      if (!retargetStats || retargetStats.method !== 'native-fbx' ||
          retargetStats.sourceBones < 20 || retargetStats.meshCount < 1) {
        throw new Error('Animation ' + id + ' does not contain a complete animated FBX model: ' + JSON.stringify(retargetStats));
      }
      await page.waitForTimeout(600);
      const motion = await page.evaluate(() => window.__ANIMATION_LAB.getCurrentPoseStats?.());
      if (!motion || motion.movedBones < 2 ||
          (motion.maxRotationDelta < 0.015 && motion.maxPositionDelta < 0.01)) {
        throw new Error('Animation ' + id + ' loaded but did not move its own rig: ' + JSON.stringify(motion));
      }
      console.log('ANIMATION_MOTION ' + JSON.stringify(motion));
      await page.locator('#viewport canvas').screenshot({ path:'animation-' + id + '.png' });
    }

    await page.locator('[data-animation-id="bind"]').click();
    await page.waitForFunction(() => window.__ANIMATION_LAB?.activeAnimation === 'bind', { timeout:60000 });
    await page.waitForTimeout(500);
    const rigInfo = await page.evaluate(() => {
      const current = window.__ANIMATION_LAB;
      return {
        boneNames: current.boneNames,
        nodeNames: current.nodeNames,
        idleTracks: current.lastAnimationTrackNames
      };
    });
    await page.locator('#viewport canvas').screenshot({ path:'animation-lab-neutral-pose-final.png' });
    if (pageErrors.length) throw new Error('Browser page errors: ' + pageErrors.join(' | '));

    await page.screenshot({ path:'animation-lab-smoke.png', fullPage:true });
    console.log('RIG_DIAGNOSTICS ' + JSON.stringify(rigInfo));
    console.log('IDLE_RETARGET ' + JSON.stringify(idleRetargetStats));
    console.log('PASS: Python server served app.mjs as ' + moduleMime +
      '; Knight meshes=' + state.meshCount + '; neutral pose bounds=' + state.poseHeight.toFixed(2) + ' units; all 14 complete FBX models played on their native skeletons in Chromium.');
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}

// Ensure the latest rig-diagnostics test runs on every push.

// Visual audit: save a separate rendered frame for each of the 14 clips.
