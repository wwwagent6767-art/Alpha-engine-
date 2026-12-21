export const ALPHA_LIBRARY_WARNING_SHORT =
  'WARNING: This exported project depends on the bundled Alpha 2D Physics Engine library located in ./alpha-engine. Do NOT delete, rename, or move the ./alpha-engine folder or the project will fail to run.';

export interface StandaloneMainOptions {
  entryImportPath: string;
  entryDir: string;
  assetPaths: string[];
  projectName: string;
}

export function generateAlphaLibraryPackageJson(): string {
  return JSON.stringify(
    {
      name: 'alpha-engine',
      version: '1.0.0',
      description:
        'Alpha 2D Physics Engine library package — includes rigid bodies, soft bodies, joints, ragdolls, force fields, physical laws, particles, Ink & Bones puppet rigging, Box2D v3, object builders, and standalone canvas runtime.',
      type: 'module',
      main: './dist/index.js',
      module: './dist/index.js',
      types: './src/index.ts',
      exports: {
        '.': {
          types: './src/index.ts',
          import: './dist/index.js',
          default: './dist/index.js',
        },
        './src/*': './src/*',
        './dist/*': './dist/*',
      },
      files: ['src', 'dist', 'README.md'],
      sideEffects: false,
      license: 'MIT',
    },
    null,
    2
  );
}

export function generateAlphaLibraryReadme(): string {
  return `# alpha-engine (Standalone Library Package)

> **WARNING — LIBRARY DEPENDENCY**
> This folder contains the full **Alpha 2D Physics Engine** runtime library, including:
> - Rigid bodies, convex polygons, capsules, segments, Continuous Collision Detection (CCD)
> - Sequential Impulse Solver with dynamic contact capacity & warm starting
> - Soft bodies (pressurized blobs, elastic lattice grids, ropes) & SPH-like particles
> - Joints (revolute, distance, spring, prismatic, weld, wheel, motor, mouse)
> - Articulated assemblies (\`createRagdoll\`, \`createChain\`, \`createSpinner\`, \`createWheeledVehicle\`, \`createGun\`, \`createTerrainChain\`, \`createNGonBody\`)
> - Full code-driven builders (\`spawn\`, \`createVortex\`, \`createAttractor\`, \`createRepulsor\`, \`createDirectionalField\`, \`createSoftBlob\`, \`createSoftGrid\`, \`createBox\`, \`createCircle\`, \`createCapsule\`, \`createPolygon\`, \`createParticles\`, \`explodeAt\`, \`spawnToolObject\`)
> - All 16+ physical laws (gravity, orbital gravity, drag, buoyancy, force fields, lift, Magnus, wind/turbulence, electrostatic, magnetic Lorentz, centrifugal, harmonic anchors)
> - **Ink & Bones** procedural skeletal puppet rigging
> - **Box2D v3** (PhaserBox2D) native bridge
> - \`AlphaGame\` keyboard/pointer/touch game framework
> - \`CanvasRenderer2D\` & standalone \`mountAlpha(canvas, options)\` runtime

## Using \`alpha-engine\` as a Dependency

\`\`\`json
{
  "dependencies": {
    "alpha-engine": "file:./alpha-engine"
  }
}
\`\`\`

## Quick Start (Pure TypeScript / JavaScript)

\`\`\`ts
import {
  World,
  mountAlpha,
  createRagdoll,
  createVortex,
  createSoftBlob,
  createSoftGrid,
  createSpinner,
  createChain,
  spawn,
} from 'alpha-engine';

const world = new World({ width: 900, height: 540, gravity: { x: 0, y: 600 } });

// Spawn EVERY object directly from code — zero playground required
createRagdoll(world, { position: { x: 260, y: 180 }, scale: 72 });
createVortex(world, { x: 640, y: 260 }, { radius: 180, strength: 280 });
createSoftBlob(world, { x: 450, y: 140 }, { radius: 42, pressure: 220 });
createSoftGrid(world, { x: 160, y: 160 }, { cols: 4, rows: 4, spacing: 22 });
createSpinner(world, { position: { x: 450, y: 360 }, length: 160, motorSpeed: 4 });
createChain(world, { startPoint: { x: 760, y: 80 }, linkCount: 6, pinStart: true });
spawn.box(world, { x: 420, y: 60 }, { width: 44, height: 44 });
spawn.particles(world, { x: 450, y: 240 }, 30);

const canvas = document.getElementById('alpha-canvas') as HTMLCanvasElement;
const runtime = mountAlpha(canvas, { world, autoPlay: true });

// Programmatically switch interactive tools at any time:
runtime.setTool('ragdoll'); // or 'vortex', 'soft_blob', 'explode', 'drag', ...
\`\`\`

## Native Browser ESM (No Bundler / No \`npm install\`)

\`\`\`html
<script type="module">
  import { World, mountAlpha, createRagdoll, createVortex } from './alpha-engine/dist/index.js';
  const world = new World({ width: 900, height: 540 });
  createRagdoll(world, { position: { x: 300, y: 180 } });
  createVortex(world, { x: 600, y: 260 });
  mountAlpha(document.getElementById('alpha-canvas'), { world });
</script>
\`\`\`
`;
}

export function generateProjectPackageJson(projectName: string): string {
  return JSON.stringify(
    {
      name: projectName,
      version: '1.0.0',
      private: true,
      type: 'module',
      description: `Standalone Alpha 2D physics project (${projectName}). Uses bundled ./alpha-engine as a local library dependency.`,
      scripts: {
        dev: 'vite',
        build: 'vite build',
        preview: 'vite preview',
        typecheck: 'tsc --noEmit',
      },
      dependencies: {
        'alpha-engine': 'file:./alpha-engine',
      },
      devDependencies: {
        typescript: '^5.7.2',
        vite: '^6.0.0',
      },
    },
    null,
    2
  );
}

export function generateProjectTsConfig(): string {
  return JSON.stringify(
    {
      compilerOptions: {
        target: 'ES2022',
        module: 'ESNext',
        moduleResolution: 'bundler',
        lib: ['ES2022', 'DOM', 'DOM.Iterable'],
        strict: true,
        skipLibCheck: true,
        esModuleInterop: true,
        resolveJsonModule: true,
        isolatedModules: true,
        noEmit: true,
        paths: {
          'alpha-engine': ['./alpha-engine/src/index.ts'],
          alpha: ['./alpha-engine/src/index.ts'],
          'ink-and-bones': ['./alpha-engine/src/vendor/ink-and-bones/index.ts'],
          '@sero-ai/ink-and-bones': ['./alpha-engine/src/vendor/ink-and-bones/index.ts'],
        },
      },
      include: ['src/**/*', 'project/**/*'],
    },
    null,
    2
  );
}

export function generateProjectViteConfig(): string {
  return `import { defineConfig } from 'vite';
import path from 'node:path';

// NOTE: This project uses the bundled ./alpha-engine library directly as a dependency.
export default defineConfig({
  resolve: {
    alias: {
      'alpha-engine': path.resolve(__dirname, './alpha-engine/src/index.ts'),
      alpha: path.resolve(__dirname, './alpha-engine/src/index.ts'),
      '@/lib/alpha': path.resolve(__dirname, './alpha-engine/src/index.ts'),
      'ink-and-bones': path.resolve(__dirname, './alpha-engine/src/vendor/ink-and-bones/index.ts'),
      '@sero-ai/ink-and-bones': path.resolve(__dirname, './alpha-engine/src/vendor/ink-and-bones/index.ts'),
    },
  },
  server: {
    port: 5173,
  },
});
`;
}

export function generateStandaloneMainTs(opts: StandaloneMainOptions): string {
  const safeImport = JSON.stringify(opts.entryImportPath);
  const safeEntryDir = JSON.stringify(opts.entryDir);
  const safeAssets = JSON.stringify(opts.assetPaths, null, 2);

  return `import {
  World,
  mountAlpha,
  registerAssets,
  setActiveScriptDirectory,
  type AlphaGame,
  type AlphaTool,
  type DebugRenderOptions,
} from 'alpha-engine';
import * as sceneModule from ${safeImport};

// Register all exported project media assets so resolveAsset(), sprites, and audio work offline/standalone.
const EXPORTED_ASSETS: string[] = ${safeAssets};
registerAssets(EXPORTED_ASSETS, '.');
setActiveScriptDirectory(${safeEntryDir});

function instantiateScene(): { world: World; game: AlphaGame | null } {
  const mod = sceneModule as Record<string, unknown>;
  let output: unknown = null;

  if (typeof mod.build === 'function') {
    output = (mod.build as () => unknown)();
  } else if (typeof mod.default === 'function') {
    output = (mod.default as () => unknown)();
  } else if (mod.default instanceof World) {
    output = mod.default;
  } else if (mod.world instanceof World) {
    output = { world: mod.world, game: mod.game };
  }

  if (output instanceof World) {
    return { world: output, game: null };
  }
  if (
    output &&
    typeof output === 'object' &&
    'world' in output &&
    (output as { world: unknown }).world instanceof World
  ) {
    const typed = output as { world: World; game?: AlphaGame | null };
    return { world: typed.world, game: typed.game ?? null };
  }

  throw new Error(
    'Exported scene module must export a build() function returning a World or { world, game }.'
  );
}

const canvas = document.getElementById('alpha-canvas') as HTMLCanvasElement | null;
if (!canvas) {
  throw new Error('Canvas element #alpha-canvas not found in index.html');
}

const initial = instantiateScene();
const titleEl = document.getElementById('scene-title');
const hintEl = document.getElementById('scene-hint');
const metricTime = document.getElementById('metric-time');
const metricBodies = document.getElementById('metric-bodies');
const metricParticles = document.getElementById('metric-particles');
const metricCollisions = document.getElementById('metric-collisions');
const metricEnergy = document.getElementById('metric-energy');
const playBtn = document.getElementById('btn-play');
const stepBtn = document.getElementById('btn-step');
const resetBtn = document.getElementById('btn-reset');
const toolButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-alpha-tool]'));
const speedButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-alpha-speed]'));
const debugChecks = Array.from(document.querySelectorAll<HTMLInputElement>('[data-alpha-debug]'));

function syncHeaderMeta(game: AlphaGame | null) {
  if (titleEl) {
    titleEl.textContent = game?.title ?? ${JSON.stringify(opts.projectName)};
  }
  if (hintEl) {
    hintEl.textContent =
      game?.controlsHint ??
      'Drag rigid bodies or soft-body nodes, or pick any tool (Ragdoll, Vortex, Soft Blob, etc.) to spawn into the world.';
  }
}

syncHeaderMeta(initial.game);

const runtime = mountAlpha(canvas, {
  world: initial.world,
  game: initial.game,
  width: 900,
  height: 540,
  autoPlay: true,
  tool: 'drag',
  onReset: () => {
    const rebuilt = instantiateScene();
    syncHeaderMeta(rebuilt.game);
    return rebuilt;
  },
  onMetrics: (m) => {
    if (metricTime) metricTime.textContent = \`\${m.time.toFixed(2)} s\`;
    if (metricBodies) metricBodies.textContent = \`\${m.rigidBodyCount} / \${m.softNodeCount}\`;
    if (metricParticles) metricParticles.textContent = String(m.particleCount);
    if (metricCollisions) metricCollisions.textContent = String(m.activeCollisionCount);
    if (metricEnergy) metricEnergy.textContent = \`\${m.kineticEnergy.toFixed(1)} J\`;
  },
});

if (playBtn) {
  playBtn.addEventListener('click', () => {
    const nowPlaying = runtime.togglePlay();
    playBtn.textContent = nowPlaying ? 'Pause' : 'Play';
  });
}

if (stepBtn) {
  stepBtn.addEventListener('click', () => {
    runtime.pause();
    if (playBtn) playBtn.textContent = 'Play';
    runtime.step(1 / 60);
  });
}

if (resetBtn) {
  resetBtn.addEventListener('click', () => {
    runtime.reset();
  });
}

for (const btn of toolButtons) {
  btn.addEventListener('click', () => {
    const tool = (btn.dataset.alphaTool ?? 'drag') as AlphaTool;
    runtime.setTool(tool);
    for (const other of toolButtons) {
      other.classList.toggle('active', other === btn);
    }
  });
}

for (const btn of speedButtons) {
  btn.addEventListener('click', () => {
    const scale = Number(btn.dataset.alphaSpeed ?? '1');
    if (Number.isFinite(scale)) {
      runtime.setTimeScale(scale);
      for (const other of speedButtons) {
        other.classList.toggle('active', other === btn);
      }
    }
  });
}

for (const chk of debugChecks) {
  chk.addEventListener('change', () => {
    const key = chk.dataset.alphaDebug as keyof DebugRenderOptions | undefined;
    if (key) {
      runtime.setDebugOptions({ [key]: chk.checked });
    }
  });
}

// Expose handle on window for scripting / debugging in standalone environments
(window as unknown as Record<string, unknown>).alphaRuntime = runtime;
`;
}

export function generateProjectIndexHtml(projectName: string, entryPath: string): string {
  const safeTitle = projectName
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const safeEntry = entryPath
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle} — Alpha 2D Standalone</title>
    <style>
      :root {
        color-scheme: dark;
        --bg: #0b111e;
        --panel: #0f172a;
        --border: #1e293b;
        --text: #e2e8f0;
        --muted: #94a3b8;
        --accent: #38bdf8;
        --warn-bg: rgba(245, 158, 11, 0.14);
        --warn-border: rgba(245, 158, 11, 0.45);
        --warn-text: #fde68a;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        background: var(--bg);
        color: var(--text);
        font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
        display: flex;
        flex-direction: column;
      }
      .warning-banner {
        background: var(--warn-bg);
        border-bottom: 1px solid var(--warn-border);
        color: var(--warn-text);
        font-size: 12px;
        line-height: 1.4;
        padding: 8px 16px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }
      .warning-banner code {
        background: rgba(15, 23, 42, 0.7);
        padding: 1px 6px;
        border-radius: 4px;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      }
      main {
        flex: 1;
        max-width: 1020px;
        width: 100%;
        margin: 0 auto;
        padding: 16px;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      header {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        justify-content: space-between;
        gap: 8px;
      }
      h1 { margin: 0; font-size: 20px; font-weight: 700; }
      .hint { margin: 2px 0 0; font-size: 12px; color: var(--muted); }
      .badge {
        font-size: 11px;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        color: var(--accent);
        background: rgba(56, 189, 248, 0.12);
        border: 1px solid rgba(56, 189, 248, 0.35);
        border-radius: 6px;
        padding: 3px 8px;
      }
      .toolbar {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        padding: 6px;
        background: var(--panel);
        border: 1px solid var(--border);
        border-radius: 8px;
      }
      button {
        background: #1e293b;
        color: var(--text);
        border: 1px solid #334155;
        border-radius: 6px;
        padding: 5px 10px;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
      }
      button:hover { background: #334155; }
      button.active {
        background: var(--accent);
        border-color: var(--accent);
        color: #082f49;
        font-weight: 700;
      }
      .stage {
        border: 1px solid var(--border);
        border-radius: 10px;
        overflow: hidden;
        background: var(--bg);
      }
      canvas {
        display: block;
        width: 100%;
        aspect-ratio: 900 / 540;
        touch-action: none;
        outline: none;
      }
      .controls-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        font-size: 12px;
      }
      .group { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
      label { display: inline-flex; align-items: center; gap: 4px; color: var(--muted); cursor: pointer; }
      .metrics {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
        gap: 8px;
        background: var(--panel);
        border: 1px solid var(--border);
        border-radius: 8px;
        padding: 10px 12px;
        font-size: 11px;
        color: var(--muted);
      }
      .metrics strong {
        display: block;
        color: var(--text);
        font-size: 13px;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        margin-top: 2px;
      }
      #error-box {
        display: none;
        padding: 10px 12px;
        background: rgba(244, 63, 94, 0.14);
        border: 1px solid rgba(244, 63, 94, 0.5);
        color: #fecdd3;
        border-radius: 8px;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 12px;
        white-space: pre-wrap;
      }
    </style>
  </head>
  <body>
    <div class="warning-banner" role="alert">
      <span>
        <strong>LIBRARY DEPENDENCY WARNING:</strong>
        This exported project uses <strong>Alpha 2D Physics Engine</strong> as a local library inside
        <code>./alpha-engine</code>. Keep that folder intact alongside <code>index.html</code> and <code>dist/</code>.
      </span>
      <span class="badge">alpha-engine: file:./alpha-engine</span>
    </div>

    <main>
      <header>
        <div>
          <h1 id="scene-title">${safeTitle}</h1>
          <p class="hint" id="scene-hint">Loading standalone Alpha scene (${safeEntry})...</p>
        </div>
        <span class="badge">Entry: ${safeEntry}</span>
      </header>

      <div id="error-box"></div>

      <div class="toolbar" aria-label="Alpha object spawner tools">
        <button type="button" data-alpha-tool="drag" class="active">Drag</button>
        <button type="button" data-alpha-tool="explode">Explode</button>
        <button type="button" data-alpha-tool="box">Box</button>
        <button type="button" data-alpha-tool="circle">Circle</button>
        <button type="button" data-alpha-tool="capsule">Capsule</button>
        <button type="button" data-alpha-tool="polygon">Polygon</button>
        <button type="button" data-alpha-tool="chain">Chain</button>
        <button type="button" data-alpha-tool="ragdoll">Ragdoll</button>
        <button type="button" data-alpha-tool="spinner">Spinner</button>
        <button type="button" data-alpha-tool="soft_blob">Soft Blob</button>
        <button type="button" data-alpha-tool="soft_grid">Soft Grid</button>
        <button type="button" data-alpha-tool="vortex">Vortex</button>
        <button type="button" data-alpha-tool="particles">Particles</button>
      </div>

      <div class="stage">
        <canvas id="alpha-canvas" width="900" height="540" tabindex="0"></canvas>
      </div>

      <div class="controls-row">
        <div class="group">
          <button type="button" id="btn-play">Pause</button>
          <button type="button" id="btn-step">Step</button>
          <button type="button" id="btn-reset">Reset</button>
          <button type="button" data-alpha-speed="0.25">0.25x</button>
          <button type="button" data-alpha-speed="0.5">0.5x</button>
          <button type="button" data-alpha-speed="1" class="active">1x</button>
          <button type="button" data-alpha-speed="2">2x</button>
        </div>
        <div class="group">
          <label><input type="checkbox" data-alpha-debug="showRigs" checked /> Rigs</label>
          <label><input type="checkbox" data-alpha-debug="showVelocities" /> Velocities</label>
          <label><input type="checkbox" data-alpha-debug="showContacts" /> Contacts</label>
          <label><input type="checkbox" data-alpha-debug="showAABBs" /> AABBs</label>
          <label><input type="checkbox" data-alpha-debug="showSoftStrain" checked /> Strain</label>
        </div>
      </div>

      <div class="metrics">
        <div>Sim Time<strong id="metric-time">0.00 s</strong></div>
        <div>Bodies / Nodes<strong id="metric-bodies">0 / 0</strong></div>
        <div>Particles<strong id="metric-particles">0</strong></div>
        <div>Collisions<strong id="metric-collisions">0</strong></div>
        <div>Kinetic Energy<strong id="metric-energy">0.0 J</strong></div>
      </div>
    </main>

    <script>
      window.addEventListener('error', (event) => {
        const box = document.getElementById('error-box');
        if (box) {
          box.style.display = 'block';
          box.textContent = 'Runtime error: ' + (event.message || String(event.error));
        }
      });
      window.addEventListener('unhandledrejection', (event) => {
        const box = document.getElementById('error-box');
        if (box) {
          box.style.display = 'block';
          box.textContent = 'Module load error: ' + String(event.reason) +
            '\\nTip: Serve this folder over HTTP (e.g. "npx serve ." or "python3 -m http.server").';
        }
      });
    </script>
    <script type="module" src="./dist/main.js"></script>
  </body>
</html>
`;
}

export function generateProjectReadme(projectName: string, entryPath: string): string {
  return `# ${projectName}

> **IMPORTANT — ALPHA ENGINE LIBRARY DEPENDENCY WARNING**
> This exported project uses **Alpha 2D Physics Engine** as a **local library dependency** inside \`./alpha-engine/\`.
> - **Do NOT delete, rename, or move** the \`./alpha-engine/\` directory.
> - Both the **zero-install browser build** (\`dist/main.js\`) and the **TypeScript/Vite build** (\`src/\` + \`package.json\`) import directly from \`alpha-engine\`.
> - Because browsers block ES module imports over \`file://\`, always serve this folder over a local HTTP server.

## Option 1 — Run Immediately (Zero \`npm install\` Required)

Because Alpha compiled everything to native browser ES Modules inside \`dist/\` and \`alpha-engine/dist/\`, you can launch it instantly:

\`\`\`bash
# Either:
npx serve .
# Or with Python:
python3 -m http.server 8080
\`\`\`

Then open the printed URL (e.g. \`http://localhost:8080\`).

## Option 2 — Full TypeScript + Vite Development Workflow

\`\`\`bash
npm install
npm run dev
\`\`\`

To typecheck or build for production:

\`\`\`bash
npm run typecheck
npm run build
\`\`\`

## Project Structure

- \`alpha-engine/\` — **Bundled Alpha 2D Physics Engine library** (source in \`src/\`, compiled browser ESM in \`dist/\`, includes Ink & Bones & Box2D v3).
- \`project/${entryPath}\` — Your original TypeScript/JavaScript scene source.
- \`src/main.ts\` — Standalone bootstrapper that registers assets and mounts your scene via \`mountAlpha()\`.
- \`dist/\` — Precompiled native browser ES modules ready to run without a bundler.
- \`index.html\` — Standalone HTML5 host with Play/Pause/Step/Reset, speed controls, debug toggles, and **all 13 spawn tools** (Drag, Explode, Box, Circle, Capsule, Polygon, Chain, Ragdoll, Spinner, Soft Blob, Soft Grid, Vortex, Particles).
- \`alpha-assets-manifest.json\` — Manifest of all exported images/audio assets.
- \`ALPHA_DEPENDENCY_WARNING.txt\` — Root-level warning reminder about the \`./alpha-engine\` dependency.

## Creating Any Object Purely From Code

All Playground objects work identically via code when importing from \`alpha-engine\`:

\`\`\`ts
import {
  World,
  createRagdoll,
  createVortex,
  createSoftBlob,
  createSoftGrid,
  createSpinner,
  createChain,
  spawn,
} from 'alpha-engine';

export function build() {
  const world = new World({ width: 900, height: 540 });
  createRagdoll(world, { position: { x: 280, y: 180 }, scale: 72 });
  createVortex(world, { x: 620, y: 240 }, { radius: 160, strength: 260 });
  createSoftBlob(world, { x: 450, y: 120 });
  createSoftGrid(world, { x: 160, y: 140 });
  createSpinner(world, { position: { x: 450, y: 360 } });
  createChain(world, { startPoint: { x: 740, y: 80 }, linkCount: 6, pinStart: true });
  spawn.box(world, { x: 400, y: 60 });
  spawn.particles(world, { x: 450, y: 240 }, 30);
  return world;
}
\`\`\`
`;
}

export function generateDependencyWarningFile(projectName: string): string {
  return `====================================================================
ALPHA 2D PHYSICS ENGINE — LIBRARY DEPENDENCY WARNING
====================================================================

Project: ${projectName}

This exported archive uses the Alpha 2D Physics Engine as a LOCAL
LIBRARY DEPENDENCY located in:

    ./alpha-engine/

DO NOT delete, rename, or move ./alpha-engine/!

Both the precompiled browser build (./dist/main.js) and the
TypeScript/Vite source project (./package.json -> "file:./alpha-engine")
depend on it directly.

All engine features are preserved with zero compromise:
- Rigid bodies, capsules, polygons, segments, CCD
- Soft bodies (blobs, grids, ropes) & particles
- Ragdolls, chains, spinners, wheeled vehicles, guns, terrain
- Vortex, radial, directional force fields & fluid buoyancy
- All 16+ physical laws & sequential impulse solver
- Ink & Bones puppet rigging & Box2D v3 bridge
- AlphaGame input loop & mountAlpha() standalone canvas runtime

Quick Launch (no npm install needed):
    npx serve .
    (or: python3 -m http.server 8080)

TypeScript / Vite Dev:
    npm install && npm run dev
====================================================================
`;
}
