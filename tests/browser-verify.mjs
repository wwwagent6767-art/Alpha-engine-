import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const REPO_ROOT = process.cwd();
const require = createRequire(import.meta.url);

function loadPlaywright() {
  const candidates = [
    'playwright',
    '/tmp/alpha-pw/node_modules/playwright',
    path.join(os.tmpdir(), 'alpha-pw', 'node_modules', 'playwright'),
  ];
  for (const id of candidates) {
    try {
      return require(id);
    } catch {
      // keep trying
    }
  }
  throw new Error(
    'Playwright not found. Install into /tmp/alpha-pw via: npm install --prefix /tmp/alpha-pw --no-save playwright'
  );
}

function findChromiumExecutable() {
  const envPath = process.env.CHROMIUM_PATH || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  if (envPath && fs.existsSync(envPath)) return envPath;

  const knownPaths = [
    '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell',
  ];
  for (const p of knownPaths) {
    if (fs.existsSync(p)) return p;
  }

  const msRoot = '/ms-playwright';
  if (fs.existsSync(msRoot)) {
    for (const entry of fs.readdirSync(msRoot)) {
      const shellCandidate = path.join(
        msRoot,
        entry,
        'chrome-headless-shell-linux64',
        'chrome-headless-shell'
      );
      if (fs.existsSync(shellCandidate)) return shellCandidate;
      const chromeCandidate = path.join(msRoot, entry, 'chrome-linux', 'chrome');
      if (fs.existsSync(chromeCandidate)) return chromeCandidate;
    }
  }
  return undefined;
}

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7+X8sAAAAASUVORK5CYII=',
  'base64'
);
const TINY_WAV = Buffer.from(
  '524946462400000057415645666d7420100000000100010044ac000088580100020010006461746100000000',
  'hex'
);
const TINY_WOFF2 = Buffer.from('774f4632000100000000002000010000', 'hex');
const TINY_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="14" fill="#38bdf8"/></svg>\n';

function createExtensionRewriter() {
  return (context) => {
    const { factory } = context;
    const rewriteSpec = (spec) => {
      if (!spec.startsWith('./') && !spec.startsWith('../')) return spec;
      if (/\.(?:mjs|cjs|js|json)$/i.test(spec)) return spec;
      return `${spec}.js`;
    };
    const visit = (node) => {
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
        const next = rewriteSpec(node.moduleSpecifier.text);
        if (next !== node.moduleSpecifier.text) {
          return factory.updateImportDeclaration(
            node,
            node.modifiers,
            node.importClause,
            factory.createStringLiteral(next),
            node.attributes
          );
        }
      }
      if (
        ts.isExportDeclaration(node) &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        const next = rewriteSpec(node.moduleSpecifier.text);
        if (next !== node.moduleSpecifier.text) {
          return factory.updateExportDeclaration(
            node,
            node.modifiers,
            node.isTypeOnly,
            node.exportClause,
            factory.createStringLiteral(next),
            node.attributes
          );
        }
      }
      return ts.visitEachChild(node, visit, context);
    };
    return (sf) => ts.visitNode(sf, visit);
  };
}

function compileTsModules(outDir, entryFiles) {
  const options = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    noImplicitAny: true,
    esModuleInterop: true,
    skipLibCheck: true,
    outDir,
    rootDir: REPO_ROOT,
  };
  const host = ts.createCompilerHost(options);
  const program = ts.createProgram(entryFiles, options, host);
  const emitResult = program.emit(
    undefined,
    (fileName, data) => {
      fs.mkdirSync(path.dirname(fileName), { recursive: true });
      fs.writeFileSync(fileName, data, 'utf8');
    },
    undefined,
    undefined,
    { after: [createExtensionRewriter()] }
  );
  const errors = ts
    .getPreEmitDiagnostics(program)
    .concat(emitResult.diagnostics)
    .filter((d) => d.category === ts.DiagnosticCategory.Error);
  if (errors.length > 0) {
    const msgs = errors.map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n')).join('\n');
    throw new Error(`TypeScript compile failed:\n${msgs}`);
  }
}

function buildMultiSceneSampleFiles() {
  const codeFiles = {
    'scenes/custom_arena.ts': `import { World, AlphaGame, Vec2 } from 'alpha-engine';
import { createArenaWalls } from '../shared/levelHelper';
import heroUrl from '../assets/hero_bird.svg';

export async function build(): Promise<{ world: World; game: AlphaGame }> {
  const world = new World({
    width: 1024,
    height: 640,
    gravity: { x: 0, y: 400 },
    backgroundColor: '#123456',
    backgroundImage: 'assets/bg/arena sky.png',
  });
  world.setBackgroundImage('assets/bg/arena sky.png');
  createArenaWalls(world, new Vec2(1024, 640));
  world.addRigidBody({
    shape: 'box',
    position: { x: 500, y: 200 },
    width: 48,
    height: 48,
    label: heroUrl,
    sprite: { src: 'hero_bird.svg' },
  });
  const game = new AlphaGame(world, {
    title: 'Custom Arena Alpha',
    controlsHint: 'Drag boxes in the custom arena',
  });
  return { world, game };
}
`,
    'scenes/second_scene.ts': `import { World, AlphaGame, createSpinner, playAudio, resolveAsset, Vec2 } from 'alpha-engine';
import { ALPHA_PRESETS } from 'alpha-engine/presets';

export function build(): { world: World; game: AlphaGame } {
  const world = new World({
    width: 1280,
    height: 720,
    gravity: { x: 0, y: 320 },
    backgroundColor: '#1e1b4b',
  });
  void ALPHA_PRESETS.length;
  createSpinner(world, { position: { x: 640, y: 360 }, length: 180, motorSpeed: 2.0 });
  const resolvedFont = resolveAsset('fonts/arcade.woff2');
  void resolvedFont;
  void fetch('./config/level_data.json');
  playAudio('audio/boing.wav', { volume: 0.4 });
  const game = new AlphaGame(world, { title: 'Second Scene' });
  const v = new Vec2(1, 2);
  void v;
  return { world, game };
}
`,
    'shared/levelHelper.ts': `import { World, Vec2 } from 'alpha-engine';

export function createArenaWalls(world: World, size: Vec2): void {
  world.addRigidBody({
    shape: 'box',
    position: { x: size.x / 2, y: size.y - 20 },
    width: size.x,
    height: 40,
    isStatic: true,
  });
}
`,
    'config/level_data.json': JSON.stringify({ level: 1, wind: 0.5, theme: 'arena' }, null, 2),
  };
  const assetPaths = [
    'assets/hero_bird.svg',
    'assets/bg/arena sky.png',
    'assets/audio/boing.wav',
    'assets/fonts/arcade.woff2',
  ];
  return { codeFiles, assetPaths };
}

function writeBinaryAssets(projectDir) {
  const entries = [
    ['assets/hero_bird.svg', TINY_SVG],
    ['assets/bg/arena sky.png', TINY_PNG],
    ['assets/audio/boing.wav', TINY_WAV],
    ['assets/fonts/arcade.woff2', TINY_WOFF2],
  ];
  for (const [rel, data] of entries) {
    const abs = path.join(projectDir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, data);
  }
}

function materializeTextFiles(rootDir, fileMap) {
  for (const [rel, content] of Object.entries(fileMap)) {
    const abs = path.join(rootDir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  }
}

async function waitForServerLine(proc) {
  return new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for server URL. Output:\n${output}`));
    }, 15000);
    const onChunk = (chunk) => {
      output += chunk.toString('utf8');
      const m = output.match(/http:\/\/(?:localhost|127\.0\.0\.1):(\d+)(\/[^\s]*)?/);
      if (m) {
        clearTimeout(timer);
        const port = m[1];
        const pathname = m[2] || '/';
        resolve({ url: `http://127.0.0.1:${port}${pathname}`, baseUrl: `http://127.0.0.1:${port}` });
      }
    };
    proc.stdout?.on('data', onChunk);
    proc.stderr?.on('data', onChunk);
    proc.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Server exited early (${code}):\n${output}`));
    });
  });
}

function ensureSharedViteNodeModules(tmpRoot) {
  const cacheBase = path.join(tmpRoot, 'shared-vite-deps');
  fs.mkdirSync(cacheBase, { recursive: true });
  execFileSync('npm', ['install', '--no-save', 'vite@^6.2.0', 'typescript@^5.8.0'], {
    cwd: cacheBase,
    stdio: 'pipe',
  });
  return path.join(cacheBase, 'node_modules');
}

function killProcessTree(proc) {
  if (!proc || !proc.pid) return;
  try {
    process.kill(-proc.pid, 'SIGKILL');
  } catch {
    try {
      proc.kill('SIGKILL');
    } catch {
      // ignore
    }
  }
}

async function main() {
  const { chromium } = loadPlaywright();
  const executablePath = findChromiumExecutable();
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'alpha-browser-verify-'));
  const childProcs = [];
  let browser;

  try {
    // Compile exportPipeline so we can invoke runExportPipeline directly from ESM
    const tsOut = path.join(tmpRoot, 'compiled-pipeline');
    fs.mkdirSync(tsOut, { recursive: true });
    fs.writeFileSync(path.join(tsOut, 'package.json'), JSON.stringify({ type: 'module' }));
    fs.symlinkSync(path.join(REPO_ROOT, 'node_modules'), path.join(tsOut, 'node_modules'), 'dir');
    compileTsModules(tsOut, [path.join(REPO_ROOT, 'lib/export/exportPipeline.ts')]);
    const pipelineMod = await import(
      pathToFileURL(path.join(tsOut, 'lib/export/exportPipeline.js')).href
    );
    const { runExportPipeline } = pipelineMod;

    const sharedNodeModules = ensureSharedViteNodeModules(tmpRoot);
    const { codeFiles, assetPaths } = buildMultiSceneSampleFiles();

    // Build standalone project
    const standaloneRes = runExportPipeline(
      {
        mode: 'project',
        projectName: 'standalone-arena',
        entryPath: 'scenes/custom_arena.ts',
        codeFiles,
        assetPaths,
        includeAssets: true,
      },
      REPO_ROOT
    );
    assert.equal(standaloneRes.ok, true, 'Standalone export pipeline failed');

    const standaloneDir = path.join(tmpRoot, 'standalone-arena');
    materializeTextFiles(standaloneDir, standaloneRes.files);
    writeBinaryAssets(standaloneDir);
    fs.symlinkSync(sharedNodeModules, path.join(standaloneDir, 'node_modules'), 'dir');
    execFileSync('node', ['scripts/alpha-cli.mjs', 'build'], { cwd: standaloneDir, stdio: 'pipe' });

    // Launch Chromium
    browser = await chromium.launch({
      headless: true,
      executablePath,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    });

    // =========================================================================
    // Test A: Standalone ./build/index.html live Chromium verification
    // =========================================================================
    const standaloneProc = spawn(
      'node',
      ['scripts/alpha-cli.mjs', 'serve', '--no-open', '--port', '4611'],
      { cwd: standaloneDir, stdio: ['ignore', 'pipe', 'pipe'], detached: true }
    );
    childProcs.push(standaloneProc);
    const standaloneSrv = await waitForServerLine(standaloneProc);

    const ctxA = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const pageA = await ctxA.newPage();

    const pageErrors = [];
    const consoleErrors = [];
    const badResponses = [];
    const fetchedUrls = [];

    pageA.on('pageerror', (err) => pageErrors.push(err.message));
    pageA.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    pageA.on('response', (res) => {
      fetchedUrls.push({ url: res.url(), status: res.status() });
      if (res.status() >= 400) badResponses.push(`${res.status()} ${res.url()}`);
    });

    await pageA.addInitScript(() => {
      window.__playedAudioSrcs = [];
      const origPlay = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        window.__playedAudioSrcs.push(this.currentSrc || this.src || '');
        return origPlay ? origPlay.call(this).catch(() => undefined) : Promise.resolve();
      };
    });

    await pageA.goto(standaloneSrv.url, { waitUntil: 'networkidle' });
    await pageA.waitForFunction(
      () => {
        const err = document.getElementById('error-box');
        if (err && err.textContent && err.textContent.trim().length > 0) {
          throw new Error('Error box shown: ' + err.textContent);
        }
        return Boolean(window.alphaRuntime);
      },
      null,
      { timeout: 15000 }
    );

    // Wait a moment for RAF steps & background image draw
    await pageA.waitForTimeout(900);

    const colorInputCount = await pageA.locator('input[type="color"]').count();
    assert.equal(colorInputCount, 0, 'Standalone player must not expose background color pickers');
    const spawnToolCount = await pageA.locator('[data-alpha-tool]').count();
    assert.equal(spawnToolCount, 0, 'Standalone player must not expose object-spawning toolbar buttons');
    const controlChromeCount = await pageA.locator('#btn-play, #btn-step, #btn-reset, #metric-time, #scene-select').count();
    assert.equal(controlChromeCount, 0, 'Standalone player must show only the output window');

    const scene1Info = await pageA.evaluate(() => {
      const canvas = document.getElementById('alpha-canvas');
      const ctx = canvas.getContext('2d');
      const px = Array.from(ctx.getImageData(4, 4, 1, 1).data);
      const rect = canvas.getBoundingClientRect();
      const metrics = window.alphaRuntime.getMetrics();
      const bounds = window.alphaRuntime.getWorld().getPhysicsBounds();
      const sizePct = window.alphaRuntime.getWorld().getSizePercent();
      return {
        px,
        title: document.title,
        simTime: metrics.time,
        bodyCount: metrics.rigidBodyCount,
        bounds,
        sizePct,
        rect: { width: Math.round(rect.width), height: Math.round(rect.height) },
      };
    });

    assert.match(scene1Info.title, /Custom Arena Alpha/);
    assert.equal(scene1Info.sizePct, 100);
    assert.deepEqual(scene1Info.bounds, { x: 0, y: 0, width: 1024, height: 640 });
    assert.equal(scene1Info.rect.width, 1280, '100% size must cover full landscape screen width');
    assert.equal(scene1Info.rect.height, 800, '100% size must cover full landscape screen height');
    assert.deepEqual(scene1Info.px, [255, 255, 255, 255], 'Scene 1 backgroundImage should draw on full-screen canvas');
    assert.ok(scene1Info.simTime > 0, `Sim time should advance, got ${scene1Info.simTime}`);
    assert.ok(scene1Info.bodyCount >= 2, `Expected >= 2 rigid bodies, got ${scene1Info.bodyCount}`);

    // Clicking on canvas in standalone output must NOT spawn objects
    const box = await pageA.locator('#alpha-canvas').boundingBox();
    assert.ok(box, 'Canvas bounding box missing');
    await pageA.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.3);
    await pageA.waitForTimeout(150);

    const afterClickBodies = await pageA.evaluate(() => window.alphaRuntime.getMetrics().rigidBodyCount);
    assert.equal(afterClickBodies, scene1Info.bodyCount, 'Canvas click in exported build must not spawn bodies');

    // Drag gesture + synthetic TouchEvents work cleanly
    await pageA.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.4);
    await pageA.mouse.down();
    await pageA.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.35, { steps: 5 });
    await pageA.mouse.up();

    await pageA.evaluate(() => {
      const canvas = document.getElementById('alpha-canvas');
      const rect = canvas.getBoundingClientRect();
      const makeTouch = (x, y) =>
        new Touch({ identifier: 1, target: canvas, clientX: x, clientY: y, pageX: x, pageY: y });
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      canvas.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [makeTouch(cx, cy)], targetTouches: [makeTouch(cx, cy)], changedTouches: [makeTouch(cx, cy)] }));
      canvas.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [makeTouch(cx + 30, cy - 20)], targetTouches: [makeTouch(cx + 30, cy - 20)], changedTouches: [makeTouch(cx + 30, cy - 20)] }));
      canvas.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [makeTouch(cx + 30, cy - 20)] }));
    });

    // Changing world size (%) must resize the whole output window without altering physics width/height
    await pageA.evaluate(() => {
      window.alphaRuntime.getWorld().setSize('75%');
    });
    await pageA.waitForTimeout(200);
    const resizedInfo = await pageA.evaluate(() => {
      const canvas = document.getElementById('alpha-canvas');
      const rect = canvas.getBoundingClientRect();
      return {
        rect: { width: Math.round(rect.width), height: Math.round(rect.height) },
        bounds: window.alphaRuntime.getWorld().getPhysicsBounds(),
      };
    });
    assert.equal(resizedInfo.rect.width, 960, '75% size on 1280px must resize output width to 960px');
    assert.equal(resizedInfo.rect.height, 600, '75% size on 800px must resize output height to 600px');
    assert.deepEqual(resizedInfo.bounds, { x: 0, y: 0, width: 1024, height: 640 }, 'Physics collision area must stay 1024x640');

    // Reset back to 100% and verify portrait screen forces landscape layout covering the whole screen
    await pageA.evaluate(() => {
      window.alphaRuntime.getWorld().setSize('100%');
    });
    await pageA.setViewportSize({ width: 400, height: 800 });
    await pageA.waitForTimeout(200);
    const portraitInfo = await pageA.evaluate(() => {
      const canvas = document.getElementById('alpha-canvas');
      const rect = canvas.getBoundingClientRect();
      return {
        rotated: canvas.dataset.alphaRotated,
        offsetWidth: canvas.offsetWidth,
        offsetHeight: canvas.offsetHeight,
        visualWidth: Math.round(rect.width),
        visualHeight: Math.round(rect.height),
      };
    });
    assert.equal(portraitInfo.rotated, 'true', 'Portrait viewport must orient output stage in landscape');
    assert.equal(portraitInfo.offsetWidth, 800, 'Landscape output width on 400x800 screen must be 800');
    assert.equal(portraitInfo.offsetHeight, 400, 'Landscape output height on 400x800 screen must be 400');
    assert.equal(portraitInfo.visualWidth, 400);
    assert.equal(portraitInfo.visualHeight, 800);
    await pageA.setViewportSize({ width: 1280, height: 800 });

    // Switch scene to scenes_second_scene (tests background #1e1b4b, JSON fetch, audio playback, resize)
    await pageA.evaluate(() => window.switchAlphaScene('scenes_second_scene'));
    await pageA.waitForTimeout(300);

    const scene2Info = await pageA.evaluate(() => {
      const canvas = document.getElementById('alpha-canvas');
      const ctx = canvas.getContext('2d');
      const px = Array.from(ctx.getImageData(4, 4, 1, 1).data);
      return {
        px,
        title: document.title,
        bodyBg: getComputedStyle(document.body).backgroundColor,
        playedAudio: window.__playedAudioSrcs || [],
      };
    });

    assert.equal(scene2Info.title, 'Second Scene');
    assert.deepEqual(scene2Info.px, [30, 27, 75, 255], 'Scene 2 should render exact #1e1b4b background');
    assert.equal(scene2Info.bodyBg, 'rgb(30, 27, 75)', 'Body background should match developer world background');
    assert.ok(
      scene2Info.playedAudio.some((u) => u.includes('assets/audio/boing.wav')),
      `Expected boing.wav audio play, got ${JSON.stringify(scene2Info.playedAudio)}`
    );
    assert.ok(
      fetchedUrls.some((f) => f.url.includes('/config/level_data.json') && f.status === 200),
      'Expected ./config/level_data.json HTTP 200 fetch in Scene 2'
    );

    assert.deepEqual(pageErrors, [], `Unexpected pageerror(s): ${pageErrors.join('; ')}`);
    assert.deepEqual(consoleErrors, [], `Unexpected console error(s): ${consoleErrors.join('; ')}`);
    assert.deepEqual(badResponses, [], `Unexpected HTTP >= 400 responses: ${badResponses.join('; ')}`);
    await ctxA.close();
    killProcessTree(standaloneProc);
    console.log('Test A (Standalone ./build/index.html live Chromium) PASS');

    // =========================================================================
    // Test B: Real Chromium mountAlpha() lifecycle (no DOM/Canvas/RAF stubs)
    // =========================================================================
    const ctxB = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const pageB = await ctxB.newPage();

    // Serve standaloneDir/build so we can import the bundled runtime OR test live mountAlpha via Vite dev server
    const lifecycleProc = spawn(
      'node',
      ['scripts/alpha-cli.mjs', 'serve', '--no-open', '--port', '4622'],
      { cwd: standaloneDir, stdio: ['ignore', 'pipe', 'pipe'], detached: true }
    );
    childProcs.push(lifecycleProc);
    const lifeSrv = await waitForServerLine(lifecycleProc);

    await pageB.goto(lifeSrv.url, { waitUntil: 'networkidle' });
    await pageB.waitForFunction(() => Boolean(window.alphaRuntime), null, { timeout: 15000 });

    // Compile a standalone test harness referencing the workspace alpha-engine src via Vite
    const harnessHtml = path.join(standaloneDir, 'lifecycle-test.html');
    fs.writeFileSync(
      harnessHtml,
      `<!doctype html><html><body><canvas id="c1" width="600" height="400"></canvas><canvas id="c2" width="600" height="400"></canvas><script type="module">
import { World, mountAlpha } from '/src/../alpha-engine/src/index.ts';
window.__runLifecycle = async () => {
  const results = {};
  // 1. Invalid canvas throws
  let invalidCanvasThrew = false;
  try { mountAlpha(null, { world: new World() }); } catch { invalidCanvasThrew = true; }
  results.invalidCanvasThrew = invalidCanvasThrew;

  // 2. Invalid context throws
  const fakeCanvas = document.createElement('canvas');
  fakeCanvas.getContext = () => null;
  let invalidCtxThrew = false;
  try { mountAlpha(fakeCanvas, { world: new World() }); } catch { invalidCtxThrew = true; }
  results.invalidCtxThrew = invalidCtxThrew;

  const c1 = document.getElementById('c1');
  const w1 = new World({ width: 640, height: 480, backgroundColor: '#112233' });
  const h1 = mountAlpha(c1, { world: w1, width: 640, height: 480, autoPlay: true });
  const w2 = new World({ width: 800, height: 600, backgroundColor: '#223344' });
  const h2 = mountAlpha(c1, { world: w2, width: 800, height: 600, autoPlay: true });

  // Double-mount destroys first handle
  results.firstDestroyedAfterRemount = h1.togglePlay() === false;

  // setScene resizes viewport
  const w3 = new World({ width: 960, height: 540, backgroundColor: '#334455' });
  h2.setScene(w3, null, { width: 960, height: 540, autoPlay: true });
  results.resizedWidth = c1.width;
  results.resizedHeight = c1.height;

  // Injected stepUnscaled error triggers onError inside real browser RAF
  let capturedErr = '';
  const wErr = new World({ width: 400, height: 300 });
  wErr.stepUnscaled = () => { throw new Error('boom-in-real-raf'); };
  const hErr = mountAlpha(document.getElementById('c2'), {
    world: wErr,
    width: 400,
    height: 300,
    autoPlay: true,
    onError: (e) => { capturedErr = e.message; },
  });
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 40))));
  results.capturedRafError = capturedErr;

  // destroy blocks post-destroy calls
  hErr.destroy();
  h2.destroy();
  h2.setViewportSize(1234, 777);
  results.postDestroyTogglePlay = h2.togglePlay();
  results.postDestroyWidthUnchanged = c1.width === 960 && c1.height === 540;
  return results;
};
</script></body></html>`,
      'utf8'
    );

    const viteProc = spawn(
      'node',
      ['scripts/alpha-cli.mjs', 'dev', '--no-open', '--port', '4625'],
      { cwd: standaloneDir, stdio: ['ignore', 'pipe', 'pipe'], detached: true }
    );
    childProcs.push(viteProc);
    const viteSrv = await waitForServerLine(viteProc);
    await pageB.goto(`${viteSrv.baseUrl}/lifecycle-test.html`, { waitUntil: 'networkidle' });
    await pageB.waitForFunction(() => typeof window.__runLifecycle === 'function', null, {
      timeout: 15000,
    });
    const lifeRes = await pageB.evaluate(() => window.__runLifecycle());
    assert.equal(lifeRes.invalidCanvasThrew, true, 'mountAlpha(null) must throw');
    assert.equal(lifeRes.invalidCtxThrew, true, 'mountAlpha with null 2d context must throw');
    assert.equal(lifeRes.firstDestroyedAfterRemount, true, 'double-mount must destroy previous handle');
    assert.equal(lifeRes.resizedWidth, 960, 'setScene must resize canvas width');
    assert.equal(lifeRes.resizedHeight, 540, 'setScene must resize canvas height');
    assert.equal(lifeRes.capturedRafError, 'boom-in-real-raf', 'RAF error must invoke onError');
    assert.equal(lifeRes.postDestroyTogglePlay, false, 'destroy() must make togglePlay() return false');
    assert.equal(lifeRes.postDestroyWidthUnchanged, true, 'destroy() must ignore setViewportSize');

    await ctxB.close();
    killProcessTree(lifecycleProc);
    killProcessTree(viteProc);
    console.log('Test B (Real Chromium mountAlpha() lifecycle) PASS');

    // =========================================================================
    // Test C: Workspace subfolder auto-root + launcher + --isolated flag
    // =========================================================================
    const wsDir = path.join(tmpRoot, 'ws-root');
    const wsRes1 = runExportPipeline(
      {
        mode: 'workspace',
        projectName: 'alpha-one',
        entryPath: 'scenes/custom_arena.ts',
        codeFiles,
        assetPaths,
        includeAssets: true,
      },
      REPO_ROOT
    );
    const wsRes2 = runExportPipeline(
      {
        mode: 'workspace',
        projectName: 'alpha-two',
        entryPath: 'scenes/second_scene.ts',
        codeFiles,
        assetPaths,
        includeAssets: true,
        knownEngineFingerprint: wsRes1.engineFingerprint,
      },
      REPO_ROOT
    );
    assert.equal(wsRes1.ok, true);
    assert.equal(wsRes2.ok, true);

    materializeTextFiles(wsDir, wsRes1.engineFiles);
    materializeTextFiles(wsDir, wsRes1.workspaceFiles ?? {});
    materializeTextFiles(path.join(wsDir, 'alpha-one'), wsRes1.files);
    writeBinaryAssets(path.join(wsDir, 'alpha-one'));
    materializeTextFiles(path.join(wsDir, 'alpha-two'), wsRes2.files);
    writeBinaryAssets(path.join(wsDir, 'alpha-two'));

    const templatesTsOut = path.join(tmpRoot, 'compiled-templates');
    fs.mkdirSync(templatesTsOut, { recursive: true });
    fs.writeFileSync(path.join(templatesTsOut, 'package.json'), JSON.stringify({ type: 'module' }));
    compileTsModules(templatesTsOut, [path.join(REPO_ROOT, 'lib/export/standaloneTemplates.ts')]);
    const { generateWorkspaceLauncherHtml } = await import(
      pathToFileURL(path.join(templatesTsOut, 'lib/export/standaloneTemplates.js')).href
    );

    const wsEntries = [
      {
        slug: 'alpha-one',
        name: 'Alpha One',
        entryPath: 'scenes/custom_arena.ts',
        scenes: ['scenes/custom_arena.ts', 'scenes/second_scene.ts'],
        assetCount: assetPaths.length,
        exportedAt: new Date().toISOString(),
      },
      {
        slug: 'alpha-two',
        name: 'Alpha Two',
        entryPath: 'scenes/second_scene.ts',
        scenes: ['scenes/second_scene.ts'],
        assetCount: assetPaths.length,
        exportedAt: new Date().toISOString(),
      },
    ];
    fs.writeFileSync(
      path.join(wsDir, 'alpha-workspace.json'),
      JSON.stringify(
        {
          workspaceVersion: 2,
          engineVersion: wsRes1.engineVersion,
          engineFingerprint: wsRes1.engineFingerprint,
          projects: wsEntries,
        },
        null,
        2
      ),
      'utf8'
    );
    fs.writeFileSync(
      path.join(wsDir, 'index.html'),
      generateWorkspaceLauncherHtml(wsEntries, wsRes1.engineVersion, wsRes1.engineFingerprint),
      'utf8'
    );

    fs.symlinkSync(sharedNodeModules, path.join(wsDir, 'alpha-one', 'node_modules'), 'dir');
    fs.symlinkSync(sharedNodeModules, path.join(wsDir, 'alpha-two', 'node_modules'), 'dir');
    execFileSync('node', ['scripts/workspace-cli.mjs', 'build'], { cwd: wsDir, stdio: 'pipe' });

    // Start from INSIDE alpha-one/ -> should auto-serve workspace root and open /alpha-one/build/index.html
    const subProc = spawn(
      'node',
      ['scripts/alpha-cli.mjs', 'serve', '--no-open', '--port', '4633'],
      { cwd: path.join(wsDir, 'alpha-one'), stdio: ['ignore', 'pipe', 'pipe'], detached: true }
    );
    childProcs.push(subProc);
    const subSrv = await waitForServerLine(subProc);
    assert.match(subSrv.url, /\/alpha-one\/build\/index\.html$/, 'Subfolder serve should open /alpha-one/build/index.html');

    const ctxC = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const pageC = await ctxC.newPage();
    const cErrors = [];
    const cBad = [];
    pageC.on('pageerror', (e) => cErrors.push(e.message));
    pageC.on('response', (r) => {
      if (r.status() >= 400) cBad.push(`${r.status()} ${r.url()}`);
    });

    await pageC.goto(subSrv.url, { waitUntil: 'networkidle' });
    await pageC.waitForFunction(() => Boolean(window.alphaRuntime), null, { timeout: 15000 });
    const backVisible = await pageC.locator('#workspace-back-link').isVisible();
    assert.equal(backVisible, true, 'Back link should be visible when served via workspace root');

    // Click back link -> launcher -> sibling alpha-two
    await pageC.click('#workspace-back-link');
    await pageC.waitForURL(/\/index\.html$/);
    await pageC.click('a[href="./alpha-two/build/index.html"]');
    await pageC.waitForURL(/\/alpha-two\/build\/index\.html$/);
    await pageC.waitForFunction(() => Boolean(window.alphaRuntime), null, { timeout: 15000 });
    assert.equal(await pageC.title(), 'Second Scene');

    // Now test --isolated -> back link auto-hides, zero 404s
    const isoProc = spawn(
      'node',
      ['scripts/alpha-cli.mjs', 'serve', '--isolated', '--no-open', '--port', '4638'],
      { cwd: path.join(wsDir, 'alpha-one'), stdio: ['ignore', 'pipe', 'pipe'], detached: true }
    );
    childProcs.push(isoProc);
    const isoSrv = await waitForServerLine(isoProc);
    await pageC.goto(isoSrv.url, { waitUntil: 'networkidle' });
    await pageC.waitForFunction(() => Boolean(window.alphaRuntime), null, { timeout: 15000 });
    const backHiddenIsolated = await pageC.locator('#workspace-back-link').isHidden();
    assert.equal(backHiddenIsolated, true, 'Back link must auto-hide when served with --isolated');

    assert.deepEqual(cErrors, [], `Workspace pageerror(s): ${cErrors.join('; ')}`);
    assert.deepEqual(cBad, [], `Workspace HTTP >= 400 responses: ${cBad.join('; ')}`);

    await ctxC.close();
    killProcessTree(subProc);
    killProcessTree(isoProc);
    console.log('Test C (Workspace subfolder auto-root + launcher + isolated --isolated) PASS');
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    for (const p of childProcs) {
      killProcessTree(p);
    }
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
