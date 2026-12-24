import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import {
  buildStandaloneAlphaLibrary,
  runExportPipeline,
  validateSafeRelativePath,
} from '../lib/export/exportPipeline';
import { getStandaloneMediaSource } from '../lib/export/standaloneMediaSource';

const REPO_ROOT = process.cwd();

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7+X8sAAAAASUVORK5CYII=',
  'base64'
);

const TINY_WAV = Buffer.from(
  '524946462400000057415645666d7420100000000100010044ac000088580100020010006461746100000000',
  'hex'
);

const TINY_WOFF2 = Buffer.from('774f4632000100000000002000010000', 'hex');

const TINY_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="14" fill="#38bdf8"/></svg>\n`;

function buildMultiSceneSampleFiles() {
  const codeFiles: Record<string, string> = {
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
    'unused/orphan_note.ts': `export const UNUSED_CONSTANT = 42;\n`,
    'config/level_data.json': JSON.stringify({ level: 1, wind: 0.5, theme: 'arena' }, null, 2),
  };

  const assetPaths = [
    'assets/hero_bird.svg',
    'assets/bg/arena sky.png',
    'assets/audio/boing.wav',
    'assets/fonts/arcade.woff2',
    'assets/unused_prop.png',
  ];

  return { codeFiles, assetPaths };
}

function writeBinaryAssets(projectDir: string) {
  const files: Array<[string, Buffer | string]> = [
    ['assets/hero_bird.svg', TINY_SVG],
    ['assets/bg/arena sky.png', TINY_PNG],
    ['assets/audio/boing.wav', TINY_WAV],
    ['assets/fonts/arcade.woff2', TINY_WOFF2],
    ['assets/unused_prop.png', TINY_PNG],
  ];
  for (const [rel, data] of files) {
    const abs = path.join(projectDir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, data);
  }
}

function materializeTextFiles(rootDir: string, fileMap: Record<string, string>) {
  for (const [rel, content] of Object.entries(fileMap)) {
    const abs = path.join(rootDir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  }
}

function httpGet(url: string): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => {
        resolve({
          status: res.statusCode ?? 0,
          headers: res.headers,
          body: Buffer.concat(chunks),
        });
      });
    });
    req.on('error', reject);
  });
}

function httpGetRawPath(
  baseUrl: string,
  rawPath: string
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  const u = new URL(baseUrl);
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: u.hostname,
        port: Number(u.port),
        path: rawPath,
        method: 'GET',
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks),
          });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

async function waitForServerUrl(proc: ChildProcess): Promise<string> {
  return new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for server URL. Output so far:\n${output}`));
    }, 15000);

    const onChunk = (chunk: Buffer) => {
      output += chunk.toString('utf8');
      const match = output.match(/http:\/\/(?:localhost|127\.0\.0\.1):(\d+)/);
      if (match) {
        clearTimeout(timer);
        resolve(`http://127.0.0.1:${match[1]}`);
      }
    };

    proc.stdout?.on('data', onChunk);
    proc.stderr?.on('data', onChunk);
    proc.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Server exited early with code ${code}.\n${output}`));
    });
  });
}

let cachedViteNodeModulesDir: string | null = null;

function ensureSharedViteNodeModules(tmpRoot: string): string {
  if (cachedViteNodeModulesDir && fs.existsSync(path.join(cachedViteNodeModulesDir, '.bin', 'vite'))) {
    return cachedViteNodeModulesDir;
  }
  const cacheBase = path.join(tmpRoot, 'shared-vite-deps');
  fs.mkdirSync(cacheBase, { recursive: true });
  execFileSync('npm', ['install', '--no-save', 'vite@^6.2.0', 'typescript@^5.8.0'], {
    cwd: cacheBase,
    stdio: 'pipe',
  });
  cachedViteNodeModulesDir = path.join(cacheBase, 'node_modules');
  return cachedViteNodeModulesDir;
}

test('Stage 1 & Security: path validation rejects traversal, absolute, NUL, and drive paths', () => {
  assert.equal(validateSafeRelativePath('../etc/passwd').ok, false);
  assert.equal(validateSafeRelativePath('assets/../../secret.png').ok, false);
  assert.equal(validateSafeRelativePath('/etc/passwd').ok, false);
  assert.equal(validateSafeRelativePath('C:\\temp\\scene.ts').ok, false);
  assert.equal(validateSafeRelativePath('scenes/bad\0file.ts').ok, false);
  assert.equal(validateSafeRelativePath('scenes/bg arena.png').ok, true);
});

test('Stages 1-4 Error Detection: rejects traversal, playground imports, missing modules, and missing/case-mismatched assets', () => {
  const { assetPaths } = buildMultiSceneSampleFiles();

  // Traversal in entryPath
  const traversalRes = runExportPipeline(
    {
      mode: 'project',
      projectName: 'bad-path',
      entryPath: '../outside.ts',
      codeFiles: { 'scene.ts': 'export function build() {}' },
    },
    REPO_ROOT
  );
  assert.equal(traversalRes.ok, false);

  // Forbidden Playground/React import
  const pgRes = runExportPipeline(
    {
      mode: 'project',
      projectName: 'pg-leak',
      entryPath: 'scene.ts',
      codeFiles: {
        'scene.ts': `import { World } from 'alpha-engine';
import Workbench from '@/components/AlphaWorkbench';
export function build() { void Workbench; return new World(); }`,
      },
    },
    REPO_ROOT
  );
  assert.equal(pgRes.ok, false);
  if (!pgRes.ok) {
    assert.equal(pgRes.failedStage, 'Scene Dependency Analysis');
  }

  // Missing helper module
  const missingDepRes = runExportPipeline(
    {
      mode: 'project',
      projectName: 'missing-dep',
      entryPath: 'scene.ts',
      codeFiles: {
        'scene.ts': `import { World } from 'alpha-engine';
import { missingFn } from './notHere';
export function build() { missingFn(); return new World(); }`,
      },
    },
    REPO_ROOT
  );
  assert.equal(missingDepRes.ok, false);
  if (!missingDepRes.ok) {
    assert.equal(missingDepRes.failedStage, 'Scene Dependency Analysis');
  }

  // Missing dynamic audio asset
  const missingAssetRes = runExportPipeline(
    {
      mode: 'project',
      projectName: 'missing-asset',
      entryPath: 'scene.ts',
      codeFiles: {
        'scene.ts': `import { World, playAudio } from 'alpha-engine';
export function build() { playAudio('audio/does_not_exist.wav'); return new World(); }`,
      },
      assetPaths,
    },
    REPO_ROOT
  );
  assert.equal(missingAssetRes.ok, false);
  if (!missingAssetRes.ok) {
    assert.equal(missingAssetRes.failedStage, 'Asset Dependency Analysis');
  }

  // Case-sensitive mismatch caught
  const caseMismatchRes = runExportPipeline(
    {
      mode: 'project',
      projectName: 'case-mismatch',
      entryPath: 'scene.ts',
      codeFiles: {
        'scene.ts': `import { World, playAudio } from 'alpha-engine';
export function build() { playAudio('audio/BOING.WAV'); return new World(); }`,
      },
      assetPaths,
    },
    REPO_ROOT
  );
  assert.equal(caseMismatchRes.ok, false);
  if (!caseMismatchRes.ok) {
    assert.equal(caseMismatchRes.failedStage, 'Asset Dependency Analysis');
  }
});

test('Multi-scene discovery & 11-stage export output enforces strict TS, removes bg UI, and avoids rigid_soft_lab hardcoding', () => {
  const { codeFiles, assetPaths } = buildMultiSceneSampleFiles();
  const res = runExportPipeline(
    {
      mode: 'project',
      projectName: 'Multi Scene Arena',
      entryPath: 'scenes/custom_arena.ts',
      codeFiles,
      assetPaths,
      includeAssets: true,
    },
    REPO_ROOT
  );

  assert.equal(res.ok, true, res.ok ? '' : res.error);
  if (!res.ok) return;

  assert.equal(res.pipelineReport.stages.length, 11);
  assert.equal(res.pipelineReport.stages.every((s) => s.status === 'pass'), true);

  // Arbitrary default scene (no hardcoded rigid_soft_lab.ts anywhere)
  assert.equal(res.entryPath, 'scenes/custom_arena.ts');
  assert.equal(res.scenes.length, 2);
  assert.deepEqual(
    res.scenes.map((s) => s.path),
    ['scenes/custom_arena.ts', 'scenes/second_scene.ts']
  );
  assert.equal(res.files['src/scenes.generated.ts'].includes('rigid_soft_lab'), false);
  assert.equal(res.files['src/main.ts'].includes('rigid_soft_lab'), false);
  assert.equal(res.files['index.html'].includes('rigid_soft_lab'), false);

  // Helper / non-scene scripts not mistakenly registered as scenes, while tracked in dependencies
  assert.equal(res.pipelineReport.dependencies.reachableFiles.includes('shared/levelHelper.ts'), true);
  assert.equal(res.pipelineReport.dependencies.unusedCodeFiles.includes('unused/orphan_note.ts'), true);
  assert.equal(res.pipelineReport.assets.unusedAssets.includes('assets/unused_prop.png'), true);
  assert.equal(res.pipelineReport.assets.runtimeJsonAssets.includes('config/level_data.json'), true);

  // Strict TypeScript settings enforced
  const tsConfig = JSON.parse(res.files['tsconfig.json']);
  assert.equal(tsConfig.compilerOptions.strict, true);
  assert.equal(tsConfig.compilerOptions.noImplicitAny, true);

  // Zero user background editing or spawning UI in index.html / main.ts, while developer background code stays in scene file
  const htmlLower = res.files['index.html'].toLowerCase();
  assert.equal(htmlLower.includes('type="color"'), false);
  assert.equal(htmlLower.includes('background color'), false);
  assert.equal(htmlLower.includes('data-alpha-tool'), false);
  assert.equal(htmlLower.includes('id="btn-play"'), false);
  assert.equal(res.pipelineReport.security.backgroundEditingUiRemoved, true);
  assert.equal(res.pipelineReport.security.objectSpawningUiRemoved, true);
  assert.equal(res.files['project/scenes/custom_arena.ts'].includes('#123456'), true);
  assert.equal(res.files['project/scenes/custom_arena.ts'].includes('assets/bg/arena sky.png'), true);

  // Alpha Library exposes registerAssets, mountAlpha, presets, Ink & Bones, Box2D
  const lib = buildStandaloneAlphaLibrary(REPO_ROOT);
  assert.equal(lib.indexExportNames.includes('registerAssets'), true);
  assert.equal(lib.indexExportNames.includes('mountAlpha'), true);
  assert.equal(lib.indexExportNames.includes('setActiveScriptDirectory'), true);
  assert.equal(lib.indexExportNames.includes('computeViewportTransform'), true);
});

test('Window size (%) controls output viewport separately from physics breadth/length (width/height)', async () => {
  const lib = buildStandaloneAlphaLibrary(REPO_ROOT);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alpha-size-test-'));
  try {
    materializeTextFiles(tmpDir, lib.files);
    const alpha = await import(pathToFileURL(path.join(tmpDir, 'alpha-engine/dist/index.js')).href);
    const { World, computeViewportTransform } = alpha;

    const w = new World({ width: 1000, height: 500, size: '80%' });
    assert.equal(w.size, '80%');
    assert.equal(w.getSizePercent(), 80);
    assert.deepEqual(w.getPhysicsBounds(), { x: 0, y: 0, width: 1000, height: 500 });

    // Changing output size (%) leaves physics collision area intact
    w.setSize('65%');
    assert.equal(w.getSizePercent(), 65);
    assert.equal(w.windows[0].size, '65%');
    assert.deepEqual(w.getPhysicsBounds(), { x: 0, y: 0, width: 1000, height: 500 });

    // Changing physics width/height via setWindowProperties updates collision bounds independently of size
    w.setWindowProperties('main', { width: 1400, height: 700, size: '100%' });
    assert.equal(w.getSizePercent(), 100);
    assert.deepEqual(w.getPhysicsBounds(), { x: 0, y: 0, width: 1400, height: 700 });

    const xform = computeViewportTransform(1280, 800, w.getPhysicsBounds());
    assert.equal(Math.abs(xform.scale - 1280 / 1400) < 1e-9, true);
    assert.equal(Math.abs(xform.offsetX) < 1e-9, true);
    assert.equal(Math.abs(xform.offsetY - 80) < 1e-9, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Standalone Media Resolver enforces manifest membership, subdirectory relative URLs, and path safety', async () => {
  const transpiled = ts.transpileModule(getStandaloneMediaSource(), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alpha-media-test-'));
  try {
    const mediaPath = path.join(tmpDir, 'media.mjs');
    fs.writeFileSync(mediaPath, transpiled, 'utf8');
    const mod = await import(pathToFileURL(mediaPath).href);

    // Before registerAssets, backward-compat fallback
    const preReg = mod.resolveAsset('test.png');
    assert.equal(preReg.ok, true);

    mod.registerAssets(
      ['assets/bg/arena sky.png', 'assets/audio/boing.wav', 'assets/fonts/arcade.woff2'],
      '.'
    );

    const exact = mod.resolveAsset('assets/bg/arena sky.png');
    assert.equal(exact.ok, true);
    assert.equal(exact.url, './assets/bg/arena%20sky.png');
    assert.equal(exact.asset?.mimeType, 'image/png');

    const byName = mod.resolveAsset('arcade.woff2');
    assert.equal(byName.ok, true);
    assert.equal(byName.asset?.mimeType, 'font/woff2');

    const missing = mod.resolveAsset('missing_sprite.png');
    assert.equal(missing.ok, false);
    assert.equal(missing.reason, 'not_found');

    const traversal = mod.resolveAsset('../etc/passwd');
    assert.equal(traversal.ok, false);
    assert.equal(traversal.reason, 'not_found');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Runtime mountAlpha lifecycle: canvas guards, double-mount idempotency, setScene viewport/audio reset, error boundary, destroy()', async () => {
  const lib = buildStandaloneAlphaLibrary(REPO_ROOT);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alpha-runtime-test-'));
  const g = globalThis as Record<string, unknown>;
  const origWindow = g.window;
  const origDoc = g.document;
  const origRaf = g.requestAnimationFrame;
  const origCaf = g.cancelAnimationFrame;

  try {
    materializeTextFiles(tmpDir, lib.files);

    let nextRafId = 1;
    const rafCallbacks = new Map<number, (t: number) => void>();
    const canceledRafIds: number[] = [];

    g.requestAnimationFrame = (cb: (t: number) => void) => {
      const id = nextRafId++;
      rafCallbacks.set(id, cb);
      return id;
    };
    g.cancelAnimationFrame = (id: number) => {
      canceledRafIds.push(id);
      rafCallbacks.delete(id);
    };
    g.window = {
      addEventListener: () => {},
      removeEventListener: () => {},
      devicePixelRatio: 1,
    };
    g.document = {
      createElement: () => ({}),
      addEventListener: () => {},
      removeEventListener: () => {},
    };

    const makeCanvas = () => {
      const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
      const noop = () => {};
      const ctx = {
        setTransform: noop,
        clearRect: noop,
        fillRect: noop,
        strokeRect: noop,
        save: noop,
        restore: noop,
        beginPath: noop,
        closePath: noop,
        moveTo: noop,
        lineTo: noop,
        rect: noop,
        arc: noop,
        ellipse: noop,
        quadraticCurveTo: noop,
        bezierCurveTo: noop,
        clip: noop,
        fill: noop,
        stroke: noop,
        translate: noop,
        rotate: noop,
        scale: noop,
        setLineDash: noop,
        fillText: noop,
        strokeText: noop,
        drawImage: noop,
        measureText: () => ({ width: 0 }),
        createLinearGradient: () => ({ addColorStop: noop }),
        createRadialGradient: () => ({ addColorStop: noop }),
        fillStyle: '#000',
        strokeStyle: '#000',
        lineWidth: 1,
        globalAlpha: 1,
        font: '12px sans-serif',
        textAlign: 'left',
        textBaseline: 'alphabetic',
      };
      return {
        width: 900,
        height: 540,
        style: {} as Record<string, string>,
        clientWidth: 0,
        clientHeight: 0,
        getContext: (kind: string) => (kind === '2d' ? ctx : null),
        addEventListener: (ev: string, fn: (...args: unknown[]) => void) => {
          if (!listeners.has(ev)) listeners.set(ev, new Set());
          listeners.get(ev)!.add(fn);
        },
        removeEventListener: (ev: string, fn: (...args: unknown[]) => void) => {
          listeners.get(ev)?.delete(fn);
        },
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 540 }),
        hasAttribute: () => true,
        setAttribute: () => {},
        setPointerCapture: () => {},
        releasePointerCapture: () => {},
        _listeners: listeners,
      };
    };

    const alpha = await import(pathToFileURL(path.join(tmpDir, 'alpha-engine/dist/index.js')).href);
    const { World, AlphaGame, mountAlpha } = alpha;

    // Missing canvas / context validation
    assert.throws(() => mountAlpha(null as unknown as HTMLCanvasElement, { world: new World() }), /invalid canvas element/i);
    assert.throws(
      () => mountAlpha({ getContext: () => null } as unknown as HTMLCanvasElement, { world: new World() }),
      /2D canvas context/i
    );

    const canvas = makeCanvas();
    const w1 = new World({ width: 1000, height: 600, backgroundColor: '#112233' });
    const h1 = mountAlpha(canvas as unknown as HTMLCanvasElement, { world: w1, autoPlay: true });
    assert.deepEqual(h1.getViewportSize(), { width: 1000, height: 600 });
    assert.equal(h1.isDestroyed(), false);

    // Double mount on same canvas destroys previous instance
    const w2 = new World({ width: 800, height: 480 });
    const errors: string[] = [];
    const h2 = mountAlpha(canvas as unknown as HTMLCanvasElement, {
      world: w2,
      game: new AlphaGame(w2, { title: 'Scene Two' }),
      autoPlay: false,
      onError: (e: Error) => errors.push(e.message),
    });
    assert.equal(h1.isDestroyed(), true);
    assert.equal(canceledRafIds.length >= 1, true);
    assert.deepEqual(h2.getViewportSize(), { width: 800, height: 480 });

    // Switch scene dynamically with updated dimensions
    const w3 = new World({ width: 1280, height: 720 });
    h2.setScene(w3, null, { width: 1280, height: 720, autoPlay: true });
    assert.deepEqual(h2.getViewportSize(), { width: 1280, height: 720 });
    assert.equal(h2.getWorld(), w3);

    // Inject runtime step failure -> onError captures without crashing
    w3.stepUnscaled = () => {
      throw new Error('Injected physics step failure');
    };
    const pendingCallbacks = Array.from(rafCallbacks.values());
    assert.equal(pendingCallbacks.length > 0, true);
    pendingCallbacks[0](performance.now() + 20);
    assert.equal(errors.some((m) => m.includes('Injected physics step failure')), true);

    // Destroy & post-destroy guards
    h2.destroy();
    assert.equal(h2.isDestroyed(), true);
    assert.equal(h2.togglePlay(), false);
    h2.play();
    h2.setViewportSize(500, 500);
    assert.deepEqual(h2.getViewportSize(), { width: 1280, height: 720 });
  } finally {
    g.window = origWindow;
    g.document = origDoc;
    g.requestAnimationFrame = origRaf;
    g.cancelAnimationFrame = origCaf;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('E2E Standalone & Workspace Exports: strict tsc --noEmit, Vite build, stale-build failure cleanup, isolated serving, and traversal security', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'alpha-e2e-verify-'));
  const sharedNodeModules = ensureSharedViteNodeModules(tmpRoot);
  const { codeFiles, assetPaths } = buildMultiSceneSampleFiles();
  const childProcs: ChildProcess[] = [];

  try {
    // =========================================================================
    // 1. Standalone (`project`) export -> tsc --noEmit -> vite build -> isolated ./build/ check
    // =========================================================================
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
    assert.equal(standaloneRes.ok, true);
    if (!standaloneRes.ok) return;

    const projectDir = path.join(tmpRoot, 'standalone-arena');
    materializeTextFiles(projectDir, standaloneRes.files);
    writeBinaryAssets(projectDir);
    fs.symlinkSync(sharedNodeModules, path.join(projectDir, 'node_modules'), 'dir');

    // Run real strict typecheck (`tsc --noEmit` with strict: true, noImplicitAny: true)
    execFileSync('node', ['scripts/alpha-cli.mjs', 'typecheck'], {
      cwd: projectDir,
      stdio: 'pipe',
    });

    // Run real Vite production build (`npm run build` via alpha-cli)
    execFileSync('node', ['scripts/alpha-cli.mjs', 'build'], {
      cwd: projectDir,
      stdio: 'pipe',
    });

    const buildDir = path.join(projectDir, 'build');
    assert.equal(fs.existsSync(path.join(buildDir, 'index.html')), true);
    assert.equal(fs.existsSync(path.join(buildDir, 'alpha-assets-manifest.json')), true);
    assert.equal(fs.existsSync(path.join(buildDir, 'assets/hero_bird.svg')), true);
    assert.equal(fs.existsSync(path.join(buildDir, 'assets/bg/arena sky.png')), true);
    assert.equal(fs.existsSync(path.join(buildDir, 'assets/audio/boing.wav')), true);
    assert.equal(fs.existsSync(path.join(buildDir, 'assets/fonts/arcade.woff2')), true);
    assert.equal(fs.existsSync(path.join(buildDir, 'config/level_data.json')), true);

    // Negative check: break TS strictness -> `build` fails AND old `./build/` is cleared so preview fails cleanly!
    const sceneFile = path.join(projectDir, 'project/scenes/custom_arena.ts');
    const origSceneSrc = fs.readFileSync(sceneFile, 'utf8');
    fs.writeFileSync(sceneFile, `${origSceneSrc}\nexport function brokenImplicitAny(x) { return x; }\n`, 'utf8');
    let failedOnBrokenTs = false;
    try {
      execFileSync('node', ['scripts/alpha-cli.mjs', 'build'], { cwd: projectDir, stdio: 'pipe' });
    } catch {
      failedOnBrokenTs = true;
    }
    assert.equal(failedOnBrokenTs, true);
    assert.equal(fs.existsSync(buildDir), false, 'Failed build must remove stale ./build directory.');

    let failedServeUnbuilt = false;
    try {
      execFileSync('node', ['scripts/alpha-cli.mjs', 'serve', '--no-open'], { cwd: projectDir, stdio: 'pipe' });
    } catch {
      failedServeUnbuilt = true;
    }
    assert.equal(failedServeUnbuilt, true, 'serve must refuse to run without fresh ./build/index.html.');

    // Restore valid scene & rebuild
    fs.writeFileSync(sceneFile, origSceneSrc, 'utf8');
    execFileSync('node', ['scripts/alpha-cli.mjs', 'build'], { cwd: projectDir, stdio: 'pipe' });

    // Isolated portability test: copy ONLY `./build/` + `scripts/alpha-cli.mjs` into an unrelated folder
    const isolatedDir = path.join(tmpRoot, 'isolated-deploy-only');
    fs.mkdirSync(path.join(isolatedDir, 'scripts'), { recursive: true });
    fs.cpSync(buildDir, path.join(isolatedDir, 'build'), { recursive: true });
    fs.copyFileSync(
      path.join(projectDir, 'scripts/alpha-cli.mjs'),
      path.join(isolatedDir, 'scripts/alpha-cli.mjs')
    );

    const serveProc = spawn('node', ['scripts/alpha-cli.mjs', 'serve', '--no-open', '--port', '4511'], {
      cwd: isolatedDir,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    childProcs.push(serveProc);
    const baseUrl = await waitForServerUrl(serveProc);

    const indexResp = await httpGet(`${baseUrl}/index.html`);
    assert.equal(indexResp.status, 200);
    const htmlStr = indexResp.body.toString('utf8');
    assert.equal(htmlStr.includes('./assets/'), true);

    // Extract bundled JS entry filename from built HTML & fetch all emitted JS chunks
    const moduleMatch = htmlStr.match(/src="(\.\/assets\/[^"]+\.js)"/);
    assert.ok(moduleMatch, 'Built index.html must reference Vite bundled ./assets/*.js script');
    const jsAssetsOnDisk = fs
      .readdirSync(path.join(isolatedDir, 'build/assets'))
      .filter((f) => f.endsWith('.js'));
    assert.equal(jsAssetsOnDisk.length >= 2, true, 'Vite should emit entry + dynamic scene chunks');

    let combinedBundleCode = '';
    for (const jsFile of jsAssetsOnDisk) {
      const chunkResp = await httpGet(`${baseUrl}/assets/${encodeURIComponent(jsFile)}`);
      assert.equal(chunkResp.status, 200);
      assert.match(String(chunkResp.headers['content-type']), /javascript/);
      const text = chunkResp.body.toString('utf8');
      assert.equal(text.includes(REPO_ROOT), false, `Chunk ${jsFile} must contain zero dev workspace paths`);
      assert.equal(text.includes('/api/export'), false);
      combinedBundleCode += `\n${text}`;
    }
    assert.equal(combinedBundleCode.includes('#123456'), true, 'Developer backgroundColor #123456 must be preserved across scene chunks');
    assert.equal(combinedBundleCode.includes('#1e1b4b'), true, 'Developer backgroundColor #1e1b4b must be preserved across scene chunks');

    // Fetch media, font, space-named image, and runtime JSON directly from isolated ./build/
    const pngResp = await httpGet(`${baseUrl}/assets/bg/arena%20sky.png`);
    assert.equal(pngResp.status, 200);
    assert.equal(pngResp.body.equals(TINY_PNG), true);

    const wavResp = await httpGet(`${baseUrl}/assets/audio/boing.wav`);
    assert.equal(wavResp.status, 200);
    assert.equal(wavResp.body.equals(TINY_WAV), true);

    const woffResp = await httpGet(`${baseUrl}/assets/fonts/arcade.woff2`);
    assert.equal(woffResp.status, 200);
    assert.match(String(woffResp.headers['content-type']), /font\/woff2/);

    const jsonResp = await httpGet(`${baseUrl}/config/level_data.json`);
    assert.equal(jsonResp.status, 200);
    assert.equal(JSON.parse(jsonResp.body.toString('utf8')).level, 1);

    // HTTP Security traversal checks on isolated static server (unnormalized raw wire path + percent-encoded)
    const trav1 = await httpGetRawPath(baseUrl, '/../scripts/alpha-cli.mjs');
    assert.equal(trav1.status, 403);
    const trav2 = await httpGetRawPath(baseUrl, '/%2e%2e/scripts/alpha-cli.mjs');
    assert.equal(trav2.status, 403);
    const badUri = await httpGetRawPath(baseUrl, '/%ZZ');
    assert.equal(badUri.status, 400);

    serveProc.kill();

    // =========================================================================
    // 2. Shared Workspace (`workspace`) multi-project reuse + CLI verification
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
    assert.equal(wsRes1.ok, true);
    if (!wsRes1.ok) return;
    assert.equal(wsRes1.engineFilesIncluded, true);

    // Second export passes fingerprint and omits duplicate alpha-engine/ source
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
    assert.equal(wsRes2.ok, true);
    if (!wsRes2.ok) return;
    assert.equal(wsRes2.engineUpToDate, true);
    assert.equal(wsRes2.engineFilesIncluded, false);
    assert.equal(wsRes2.stats.engineBytesSkipped > 10000, true);

    materializeTextFiles(wsDir, wsRes1.engineFiles);
    materializeTextFiles(wsDir, wsRes1.workspaceFiles ?? {});
    materializeTextFiles(path.join(wsDir, 'alpha-one'), wsRes1.files);
    writeBinaryAssets(path.join(wsDir, 'alpha-one'));
    materializeTextFiles(path.join(wsDir, 'alpha-two'), wsRes2.files);
    writeBinaryAssets(path.join(wsDir, 'alpha-two'));
    fs.writeFileSync(
      path.join(wsDir, 'alpha-workspace.json'),
      JSON.stringify(
        {
          workspaceVersion: 2,
          engineVersion: wsRes1.engineVersion,
          engineFingerprint: wsRes1.engineFingerprint,
          projects: [
            { slug: 'alpha-one', name: 'Alpha One', entryPath: 'scenes/custom_arena.ts', scenes: ['scenes/custom_arena.ts', 'scenes/second_scene.ts'], assetCount: assetPaths.length, exportedAt: new Date().toISOString() },
            { slug: 'alpha-two', name: 'Alpha Two', entryPath: 'scenes/second_scene.ts', scenes: ['scenes/second_scene.ts'], assetCount: assetPaths.length, exportedAt: new Date().toISOString() },
          ],
        },
        null,
        2
      ),
      'utf8'
    );
    fs.writeFileSync(
      path.join(wsDir, 'index.html'),
      '<!doctype html><html><body><a href="./alpha-one/build/index.html">One</a><a href="./alpha-two/build/index.html">Two</a></body></html>',
      'utf8'
    );

    fs.symlinkSync(sharedNodeModules, path.join(wsDir, 'alpha-one', 'node_modules'), 'dir');
    fs.symlinkSync(sharedNodeModules, path.join(wsDir, 'alpha-two', 'node_modules'), 'dir');

    // Workspace CLI builds BOTH projects (typecheck + Vite -> ./build)
    execFileSync('node', ['scripts/workspace-cli.mjs', 'build'], {
      cwd: wsDir,
      stdio: 'pipe',
    });
    assert.equal(fs.existsSync(path.join(wsDir, 'alpha-one/build/index.html')), true);
    assert.equal(fs.existsSync(path.join(wsDir, 'alpha-two/build/index.html')), true);

    const wsServeProc = spawn('node', ['scripts/workspace-cli.mjs', 'serve', '--no-open', '--port', '4522'], {
      cwd: wsDir,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    childProcs.push(wsServeProc);
    const wsUrl = await waitForServerUrl(wsServeProc);

    const wsRootResp = await httpGet(`${wsUrl}/index.html`);
    assert.equal(wsRootResp.status, 200);
    const wsProj1Resp = await httpGet(`${wsUrl}/alpha-one/build/index.html`);
    assert.equal(wsProj1Resp.status, 200);
    const wsProj2Resp = await httpGet(`${wsUrl}/alpha-two/build/index.html`);
    assert.equal(wsProj2Resp.status, 200);
    const wsTrav = await httpGetRawPath(wsUrl, '/../../etc/passwd');
    assert.equal(wsTrav.status, 403);
    const wsTravEnc = await httpGetRawPath(wsUrl, '/%2e%2e/%2e%2e/etc/passwd');
    assert.equal(wsTravEnc.status, 403);

    wsServeProc.kill();
  } finally {
    for (const p of childProcs) {
      try {
        p.kill('SIGKILL');
      } catch {
        // ignore
      }
    }
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
