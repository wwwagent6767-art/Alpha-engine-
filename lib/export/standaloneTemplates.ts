export const ALPHA_LIBRARY_WARNING_SHORT =
  'WARNING: This exported project depends on the bundled Alpha 2D Physics Engine library located in ./alpha-engine (or ../alpha-engine in Shared Root Workspace mode). Do NOT delete, rename, or move the alpha-engine folder or the project will fail to run.';

export interface ExportedSceneDescriptor {
  id: string;
  name: string;
  path: string;
  dir: string;
  importPath: string;
  distPath: string;
  isDefault: boolean;
}

export interface StandaloneMainOptions {
  scenes: ExportedSceneDescriptor[];
  assetPaths: string[];
  runtimeJsonAssets?: string[];
  projectName: string;
  alphaEngineRelPath?: string; // './alpha-engine' (default) or '../alpha-engine'
}

export interface WorkspaceProjectEntry {
  slug: string;
  name: string;
  entryPath: string;
  scenes?: string[];
  exportedAt: string;
  assetCount: number;
}

export function generateAlphaLibraryPackageJson(): string {
  return JSON.stringify(
    {
      name: 'alpha-engine',
      version: '1.1.0',
      description:
        'Complete Alpha 2D Physics Engine library package — rigid bodies, soft bodies, joints, ragdolls, force fields, physical laws, particles, Ink & Bones puppet rigging, Box2D v3, presets, object builders, and standalone canvas runtime.',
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
        './presets': {
          types: './src/presets.ts',
          import: './dist/presets.js',
          default: './dist/presets.js',
        },
        './ink-and-bones': {
          types: './src/vendor/ink-and-bones/index.ts',
          import: './dist/vendor/ink-and-bones/index.js',
          default: './dist/vendor/ink-and-bones/index.js',
        },
        './box2d': {
          types: './src/vendor/box2d/PhaserBox2D.d.ts',
          import: './dist/vendor/box2d/PhaserBox2D.js',
          default: './dist/vendor/box2d/PhaserBox2D.js',
        },
        './src/*': './src/*',
        './dist/*': './dist/*',
      },
      files: ['src', 'dist', 'alpha-engine-meta.json', 'README.md'],
      sideEffects: false,
      license: 'MIT',
    },
    null,
    2
  );
}

export function generateAlphaLibraryReadme(): string {
  return `# alpha-engine (Complete Standalone Library Package)

> **WARNING — SHARED LIBRARY DEPENDENCY**
> This folder contains the **entire Alpha 2D Physics Engine** — every physics module, helper function, type, preset, and vendored engine:
> - Rigid bodies, convex polygons, capsules, segments, Continuous Collision Detection (CCD)
> - Sequential Impulse Solver with dynamic contact capacity & warm starting
> - Soft bodies (pressurized blobs, elastic lattice grids, ropes) & SPH-like particles
> - Joints (revolute, distance, spring, prismatic, weld, wheel, motor, mouse)
> - Articulated assemblies (\`createRagdoll\`, \`createChain\`, \`createSpinner\`, \`createWheeledVehicle\`, \`createGun\`, \`createTerrainChain\`, \`createNGonBody\`)
> - Full code-driven builders (\`spawn\`, \`createVortex\`, \`createAttractor\`, \`createRepulsor\`, \`createDirectionalField\`, \`createFluidRegion\`, \`createSoftBlob\`, \`createSoftGrid\`, \`createSoftRope\`, \`createBox\`, \`createCircle\`, \`createCapsule\`, \`createPolygon\`, \`createParticles\`, \`explodeAt\`, \`spawnToolObject\`)
> - All 16+ physical laws (gravity, orbital gravity, drag, buoyancy, force fields, lift, Magnus, wind/turbulence, electrostatic, magnetic Lorentz, centrifugal, harmonic anchors)
> - Full math utilities (\`Vec2\`, \`Vector2\`, \`Mat2\`, \`clamp\`, \`isFiniteNumber\`, \`safeNumber\`, \`safeDiv\`, \`aabbOverlaps\`, \`aabbContainsPoint\`, \`createBoxVertices\`, \`createRegularPolygonVertices\`, \`computeSignedArea\`, \`ensureCCW\`, \`centerPolygonAtOrigin\`, \`computePolygonInertia\`)
> - Full **Ink & Bones** procedural skeletal puppet rigging (named exports + \`InkAndBones\` namespace)
> - Full **Box2D v3** (PhaserBox2D) native bridge with complete ESM TypeScript declarations
> - Built-in presets (\`import { ALPHA_PRESETS } from 'alpha-engine/presets'\`)
> - \`AlphaGame\` keyboard/pointer/touch game framework
> - \`CanvasRenderer2D\` & standalone \`mountAlpha(canvas, options)\` runtime
> - Complete standalone asset helpers (\`registerAssets\`, \`setActiveScriptDirectory\`, \`setAssetBaseUrl\`, \`clearRegisteredAssets\`, \`resolveAsset\`, \`listAssets\`, \`getImageSync\`, \`loadImage\`, \`playAudio\`, \`stopAudio\`, \`stopAllAudio\`, \`preloadAudio\`, \`audio\`)

## Using \`alpha-engine\` as a Dependency

\`\`\`json
{
  "dependencies": {
    "alpha-engine": "file:./alpha-engine"
  }
}
\`\`\`
(Or \`"file:../alpha-engine"\` when placed inside a shared workspace root folder.)
`;
}

export function generateProjectPackageJson(
  projectName: string,
  alphaEngineRelPath = './alpha-engine'
): string {
  const cleanEnginePath = alphaEngineRelPath.replace(/\/+$/, '');
  return JSON.stringify(
    {
      name: projectName,
      version: '1.0.0',
      private: true,
      type: 'module',
      description: `Standalone Alpha 2D physics project (${projectName}). Uses ${cleanEnginePath} as a local library dependency.`,
      scripts: {
        dev: 'node scripts/alpha-cli.mjs dev',
        build: 'node scripts/alpha-cli.mjs build',
        preview: 'node scripts/alpha-cli.mjs serve',
        start: 'node scripts/alpha-cli.mjs launch',
        typecheck: 'node scripts/alpha-cli.mjs typecheck',
      },
      dependencies: {
        'alpha-engine': `file:${cleanEnginePath}`,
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

export function generateProjectTsConfig(alphaEngineRelPath = './alpha-engine'): string {
  const base = alphaEngineRelPath.replace(/\/+$/, '');
  return JSON.stringify(
    {
      compilerOptions: {
        target: 'ES2022',
        module: 'ESNext',
        moduleResolution: 'bundler',
        lib: ['ES2022', 'DOM', 'DOM.Iterable'],
        strict: true,
        noImplicitAny: true,
        skipLibCheck: true,
        esModuleInterop: true,
        resolveJsonModule: true,
        isolatedModules: true,
        noEmit: true,
        paths: {
          'alpha-engine': [`${base}/src/index.ts`],
          'alpha-engine/presets': [`${base}/src/presets.ts`],
          alpha: [`${base}/src/index.ts`],
          '@/lib/alpha': [`${base}/src/index.ts`],
          physics: [`${base}/src/index.ts`],
          '@/physics': [`${base}/src/index.ts`],
          '@/lib/physics': [`${base}/src/index.ts`],
          'ink-and-bones': [`${base}/src/vendor/ink-and-bones/index.ts`],
          '@sero-ai/ink-and-bones': [`${base}/src/vendor/ink-and-bones/index.ts`],
        },
      },
      include: ['src/**/*', 'project/**/*'],
    },
    null,
    2
  );
}

export function generateProjectEnvDts(): string {
  return `/// <reference types="vite/client" />

declare module '*.svg' { const src: string; export default src; }
declare module '*.png' { const src: string; export default src; }
declare module '*.jpg' { const src: string; export default src; }
declare module '*.jpeg' { const src: string; export default src; }
declare module '*.gif' { const src: string; export default src; }
declare module '*.webp' { const src: string; export default src; }
declare module '*.bmp' { const src: string; export default src; }
declare module '*.ico' { const src: string; export default src; }
declare module '*.avif' { const src: string; export default src; }
declare module '*.wav' { const src: string; export default src; }
declare module '*.mp3' { const src: string; export default src; }
declare module '*.ogg' { const src: string; export default src; }
declare module '*.m4a' { const src: string; export default src; }
declare module '*.aac' { const src: string; export default src; }
declare module '*.flac' { const src: string; export default src; }
declare module '*.weba' { const src: string; export default src; }
declare module '*.webm' { const src: string; export default src; }
declare module '*.opus' { const src: string; export default src; }
declare module '*.woff' { const src: string; export default src; }
declare module '*.woff2' { const src: string; export default src; }
declare module '*.ttf' { const src: string; export default src; }
declare module '*.otf' { const src: string; export default src; }
declare module '*.eot' { const src: string; export default src; }
`;
}

export function generateProjectViteConfig(alphaEngineRelPath = './alpha-engine'): string {
  const base = alphaEngineRelPath.replace(/\/+$/, '');
  return `import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const resolveFromConfig = (relPath: string) =>
  fileURLToPath(new URL(relPath, import.meta.url));

const rootDir = resolveFromConfig('.');
const outDir = path.join(rootDir, 'build');

function resolveContainedPath(baseDir: string, relPath: string): string {
  const cleanRel = relPath.replace(/\\\\/g, '/').replace(/^\\/+/, '');
  const baseResolved = path.resolve(baseDir);
  const resolved = path.resolve(baseResolved, cleanRel);
  const prefix = baseResolved.endsWith(path.sep) ? baseResolved : baseResolved + path.sep;
  if (resolved !== baseResolved && !resolved.startsWith(prefix)) {
    throw new Error(\`Refusing to access asset path escaping root: "\${relPath}"\`);
  }
  return resolved;
}

// Pure ESM config — compiles live TypeScript from /src/main.ts and writes production bundles
// to ./build cleanly without copying raw source scripts or leaving stale output.
export default defineConfig({
  base: './',
  plugins: [
    {
      name: 'alpha-live-ts-entry',
      transformIndexHtml(html) {
        return html.replace('./dist/main.js', '/src/main.ts');
      },
      closeBundle() {
        const manifestPath = path.join(rootDir, 'alpha-assets-manifest.json');
        if (!fs.existsSync(manifestPath)) {
          throw new Error('Missing alpha-assets-manifest.json during production bundle verification.');
        }

        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
          assets?: unknown;
          runtimeJsonAssets?: unknown;
        };

        const mediaAssets = Array.isArray(manifest.assets) ? manifest.assets : [];
        const jsonAssets = Array.isArray(manifest.runtimeJsonAssets) ? manifest.runtimeJsonAssets : [];
        const toCopy: Array<{ rel: string; baseFrom: string }> = [
          ...mediaAssets
            .filter((x): x is string => typeof x === 'string' && x.length > 0)
            .map((rel) => ({ rel, baseFrom: rootDir })),
          ...jsonAssets
            .filter((x): x is string => typeof x === 'string' && x.length > 0)
            .map((rel) => ({ rel, baseFrom: path.join(rootDir, 'project') })),
        ];

        for (const item of toCopy) {
          const srcAsset = resolveContainedPath(item.baseFrom, item.rel);
          const destAsset = resolveContainedPath(outDir, item.rel);
          if (!fs.existsSync(srcAsset) || !fs.statSync(srcAsset).isFile()) {
            throw new Error(\`Missing declared asset in exported package: "\${item.rel}"\`);
          }
          fs.mkdirSync(path.dirname(destAsset), { recursive: true });
          fs.copyFileSync(srcAsset, destAsset);
        }

        fs.copyFileSync(manifestPath, path.join(outDir, 'alpha-assets-manifest.json'));

        const builtHtml = path.join(outDir, 'index.html');
        if (!fs.existsSync(builtHtml)) {
          throw new Error('Vite build completed without producing ./build/index.html.');
        }
      },
    },
  ],
  resolve: {
    alias: {
      'alpha-engine/presets': resolveFromConfig(${JSON.stringify(`${base}/src/presets.ts`)}),
      'alpha-engine': resolveFromConfig(${JSON.stringify(`${base}/src/index.ts`)}),
      alpha: resolveFromConfig(${JSON.stringify(`${base}/src/index.ts`)}),
      '@/lib/alpha': resolveFromConfig(${JSON.stringify(`${base}/src/index.ts`)}),
      physics: resolveFromConfig(${JSON.stringify(`${base}/src/index.ts`)}),
      '@/physics': resolveFromConfig(${JSON.stringify(`${base}/src/index.ts`)}),
      '@/lib/physics': resolveFromConfig(${JSON.stringify(`${base}/src/index.ts`)}),
      'ink-and-bones': resolveFromConfig(${JSON.stringify(`${base}/src/vendor/ink-and-bones/index.ts`)}),
      '@sero-ai/ink-and-bones': resolveFromConfig(${JSON.stringify(`${base}/src/vendor/ink-and-bones/index.ts`)}),
    },
  },
  build: {
    target: 'es2022',
    outDir: 'build',
    emptyOutDir: true,
    assetsInlineLimit: 0,
  },
  server: {
    port: 5173,
    fs: {
      allow: [rootDir, resolveFromConfig(${JSON.stringify(base)})],
    },
  },
});
`;
}

export function generateProjectCliScript(): string {
  return `import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const buildDir = path.join(projectRoot, 'build');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.avif': 'image/avif',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.weba': 'audio/webm',
  '.webm': 'audio/webm',
  '.opus': 'audio/opus',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.eot': 'application/vnd.ms-fontobject',
  '.wasm': 'application/wasm',
};

function parsePortFlag(defaultPort = 4173) {
  const idx = process.argv.indexOf('--port');
  if (idx >= 0 && process.argv[idx + 1]) {
    const parsed = Number(process.argv[idx + 1]);
    if (Number.isInteger(parsed) && parsed > 0 && parsed < 65536) return parsed;
  }
  if (process.env.PORT) {
    const envPort = Number(process.env.PORT);
    if (Number.isInteger(envPort) && envPort > 0 && envPort < 65536) return envPort;
  }
  return defaultPort;
}

function runBin(binName, args) {
  const ext = process.platform === 'win32' ? '.cmd' : '';
  const binPath = path.join(projectRoot, 'node_modules', '.bin', binName + ext);
  execSync(\`"\${binPath}" \${args.join(' ')}\`, {
    cwd: projectRoot,
    stdio: 'inherit',
    shell: true,
  });
}

function ensureDependenciesInstalled() {
  const vitePkg = path.join(projectRoot, 'node_modules', 'vite', 'package.json');
  const tscPkg = path.join(projectRoot, 'node_modules', 'typescript', 'package.json');
  if (fs.existsSync(vitePkg) && fs.existsSync(tscPkg)) return;
  console.log('[alpha] Installing dependencies (first run)...');
  execSync('npm install', { cwd: projectRoot, stdio: 'inherit', shell: true });
}

function runTypecheck() {
  ensureDependenciesInstalled();
  console.log('[alpha] Typechecking TypeScript (strict)...');
  runBin('tsc', ['--noEmit']);
}

function removeStaleBuild() {
  if (fs.existsSync(buildDir)) {
    fs.rmSync(buildDir, { recursive: true, force: true });
  }
}

function runBuild() {
  // Always clear previous ./build before compiling so failed builds never leave stale output on disk
  removeStaleBuild();
  runTypecheck();
  console.log('[alpha] Building standalone output into ./build...');
  runBin('vite', ['build']);
  const builtIndex = path.join(buildDir, 'index.html');
  if (!fs.existsSync(builtIndex)) {
    throw new Error('[alpha] Build failed: ./build/index.html was not generated.');
  }
  console.log('\\n[alpha] Build succeeded! Output written to ./build');
  console.log('[alpha] Run "npm start" (or press Ctrl+Shift+B in VS Code) to preview ./build.');
}

function openBrowser(url) {
  try {
    if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    // Headless environments ignore browser launch
  }
}

function detectParentWorkspaceRoot() {
  const parent = path.resolve(projectRoot, '..');
  const slug = path.basename(projectRoot);
  if (!slug || parent === projectRoot) return null;
  if (
    fs.existsSync(path.join(parent, 'alpha-workspace.json')) &&
    fs.existsSync(path.join(parent, 'index.html')) &&
    fs.existsSync(path.join(parent, 'alpha-engine'))
  ) {
    return { workspaceRoot: parent, slug };
  }
  return null;
}

function resolveServeTarget() {
  const isolated = process.argv.includes('--isolated');
  if (!isolated) {
    const ws = detectParentWorkspaceRoot();
    if (ws) {
      return {
        serveRoot: ws.workspaceRoot,
        initialPath: \`/\${encodeURIComponent(ws.slug)}/build/index.html\`,
        mode: 'workspace',
      };
    }
  }
  return {
    serveRoot: buildDir,
    initialPath: '/',
    mode: 'isolated',
  };
}

function serveDir(serveRoot, startPort = 4173, shouldOpen = true, initialPath = '/', mode = 'isolated') {
  const resolvedRoot = path.resolve(serveRoot);
  const rootWithSep = resolvedRoot.endsWith(path.sep) ? resolvedRoot : resolvedRoot + path.sep;

  const server = http.createServer((req, res) => {
    const rawUrl = (req.url || '/').split('?')[0];
    let decoded;
    try {
      decoded = decodeURIComponent(rawUrl);
    } catch {
      res.writeHead(400);
      res.end('Bad Request');
      return;
    }

    if (decoded.includes('\\0')) {
      res.writeHead(400);
      res.end('Bad Request');
      return;
    }

    let rel = decoded.replace(/^\\/+/, '');
    if (!rel) rel = 'index.html';

    let target = path.resolve(resolvedRoot, rel);
    if (target !== resolvedRoot && !target.startsWith(rootWithSep)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
      target = path.join(target, 'index.html');
    }
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(target).pipe(res);
  });

  const tryListen = (port) => {
    const onError = (err) => {
      if (err && err.code === 'EADDRINUSE' && port < startPort + 20) {
        tryListen(port + 1);
      } else {
        console.error(\`[alpha] Server failed on port \${port}:\`, err);
        process.exit(1);
      }
    };
    server.once('error', onError);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', onError);
      const safeInitial = initialPath.startsWith('/') ? initialPath : \`/\${initialPath}\`;
      const url = \`http://localhost:\${port}\${safeInitial}\`;
      console.log(\`\\n[alpha] Serving production build at: \${url}\`);
      if (mode === 'workspace') {
        console.log(\`[alpha] Shared workspace launcher: http://localhost:\${port}/index.html\`);
      }
      console.log('[alpha] Press Ctrl+C to stop the server.');
      if (shouldOpen) openBrowser(url);
    });
  };

  tryListen(startPort);
}

const cmd = process.argv[2] || 'build';
const port = parsePortFlag(4173);
const shouldOpen = !process.argv.includes('--no-open');

try {
  if (cmd === 'typecheck') {
    runTypecheck();
  } else if (cmd === 'build') {
    runBuild();
  } else if (cmd === 'dev') {
    ensureDependenciesInstalled();
    runBin('vite', ['--port', String(port), ...(shouldOpen ? ['--open'] : [])]);
  } else if (cmd === 'serve' || cmd === 'preview') {
    if (process.argv.includes('--with-build')) {
      runBuild();
    }
    const builtIndex = path.join(buildDir, 'index.html');
    if (!fs.existsSync(builtIndex)) {
      console.error('[alpha] Production build ./build/index.html not found. Run "npm run build" first (or pass --with-build).');
      process.exit(1);
    }
    const target = resolveServeTarget();
    serveDir(target.serveRoot, port, shouldOpen, target.initialPath, target.mode);
  } else if (cmd === 'launch' || cmd === 'start') {
    runBuild();
    const target = resolveServeTarget();
    serveDir(target.serveRoot, port, shouldOpen, target.initialPath, target.mode);
  } else {
    console.error(\`Unknown command: \${cmd}\`);
    process.exit(1);
  }
} catch (err) {
  console.error('[alpha] Error:', err instanceof Error ? err.message : err);
  process.exit(1);
}
`;
}

export function generateProjectVsCodeFiles(): Record<string, string> {
  const tasksJson = JSON.stringify(
    {
      version: '2.0.0',
      tasks: [
        {
          label: 'Alpha: Build & Open Output',
          type: 'shell',
          command: 'node scripts/alpha-cli.mjs launch',
          group: {
            kind: 'build',
            isDefault: true,
          },
          presentation: {
            reveal: 'always',
            panel: 'dedicated',
            focus: true,
          },
          problemMatcher: ['$tsc'],
        },
        {
          label: 'Alpha: Build Only (Typecheck + Bundle)',
          type: 'shell',
          command: 'npm run build',
          group: 'build',
          presentation: {
            reveal: 'always',
            panel: 'shared',
          },
          problemMatcher: ['$tsc'],
        },
        {
          label: 'Alpha: Dev Server (Live Reload)',
          type: 'shell',
          command: 'npm run dev',
          presentation: {
            reveal: 'always',
            panel: 'dedicated',
          },
          problemMatcher: [],
        },
      ],
    },
    null,
    2
  );

  const launchJson = JSON.stringify(
    {
      version: '0.2.0',
      configurations: [
        {
          name: 'Alpha: Build & Open Output',
          type: 'node',
          request: 'launch',
          program: '${workspaceFolder}/scripts/alpha-cli.mjs',
          args: ['launch'],
          console: 'integratedTerminal',
        },
      ],
    },
    null,
    2
  );

  const settingsJson = JSON.stringify(
    {
      'typescript.tsdk': 'node_modules/typescript/lib',
      'files.exclude': {
        '**/node_modules': true,
      },
    },
    null,
    2
  );

  return {
    '.vscode/tasks.json': tasksJson,
    '.vscode/launch.json': launchJson,
    '.vscode/settings.json': settingsJson,
  };
}

export function generateWorkspacePackageJson(): string {
  return JSON.stringify(
    {
      name: 'alpha-workspace',
      version: '1.0.0',
      private: true,
      type: 'module',
      description: 'Alpha 2D Physics Workspace root — builds and serves exported projects sharing ./alpha-engine.',
      scripts: {
        typecheck: 'node scripts/workspace-cli.mjs typecheck',
        build: 'node scripts/workspace-cli.mjs build',
        preview: 'node scripts/workspace-cli.mjs serve',
        start: 'node scripts/workspace-cli.mjs launch',
        serve: 'node scripts/workspace-cli.mjs serve',
      },
    },
    null,
    2
  );
}

export function generateWorkspaceCliScript(): string {
  return `import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const workspaceRoot = path.resolve(__dirname, '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.avif': 'image/avif',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.weba': 'audio/webm',
  '.webm': 'audio/webm',
  '.opus': 'audio/opus',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.eot': 'application/vnd.ms-fontobject',
  '.wasm': 'application/wasm',
};

function parseProjectFlag() {
  const idx = process.argv.indexOf('--project');
  if (idx >= 0 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return null;
}

function parsePortFlag(defaultPort = 4173) {
  const idx = process.argv.indexOf('--port');
  if (idx >= 0 && process.argv[idx + 1]) {
    const parsed = Number(process.argv[idx + 1]);
    if (Number.isInteger(parsed) && parsed > 0 && parsed < 65536) return parsed;
  }
  if (process.env.PORT) {
    const envPort = Number(process.env.PORT);
    if (Number.isInteger(envPort) && envPort > 0 && envPort < 65536) return envPort;
  }
  return defaultPort;
}

function getProjectDirs() {
  const manifestPath = path.join(workspaceRoot, 'alpha-workspace.json');
  if (fs.existsSync(manifestPath)) {
    try {
      const data = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (Array.isArray(data.projects)) {
        return data.projects
          .map((p) => p.slug)
          .filter((slug) => typeof slug === 'string' && fs.existsSync(path.join(workspaceRoot, slug, 'package.json')));
      }
    } catch {
      // Fallback to directory scan
    }
  }
  return fs
    .readdirSync(workspaceRoot, { withFileTypes: true })
    .filter(
      (d) =>
        d.isDirectory() &&
        d.name !== 'alpha-engine' &&
        d.name !== 'scripts' &&
        !d.name.startsWith('.') &&
        fs.existsSync(path.join(workspaceRoot, d.name, 'package.json'))
    )
    .map((d) => d.name);
}

function latestMtimeMs(dirPath) {
  if (!fs.existsSync(dirPath)) return 0;
  const st = fs.statSync(dirPath);
  if (st.isFile()) return st.mtimeMs;
  if (!st.isDirectory()) return 0;
  let maxMtime = st.mtimeMs;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'build' || entry.name === 'dist') continue;
    const childMtime = latestMtimeMs(path.join(dirPath, entry.name));
    if (childMtime > maxMtime) maxMtime = childMtime;
  }
  return maxMtime;
}

function isProjectBuildFresh(projectDir) {
  const builtIndex = path.join(projectDir, 'build', 'index.html');
  if (!fs.existsSync(builtIndex)) return false;
  const buildMtime = fs.statSync(builtIndex).mtimeMs;
  const watchTargets = [
    path.join(projectDir, 'src'),
    path.join(projectDir, 'project'),
    path.join(projectDir, 'index.html'),
    path.join(projectDir, 'package.json'),
    path.join(projectDir, 'vite.config.ts'),
    path.join(projectDir, 'alpha-assets-manifest.json'),
  ];
  for (const t of watchTargets) {
    if (latestMtimeMs(t) > buildMtime) return false;
  }
  return true;
}

function runProjectCommand(slug, subCmd) {
  const dir = path.join(workspaceRoot, slug);
  execSync(\`node scripts/alpha-cli.mjs \${subCmd}\`, {
    cwd: dir,
    stdio: 'inherit',
    shell: true,
  });
}

function buildProjects(onlyStale = false) {
  const slugs = getProjectDirs();
  if (slugs.length === 0) {
    throw new Error('No Alpha projects found in workspace root.');
  }
  for (const slug of slugs) {
    const dir = path.join(workspaceRoot, slug);
    if (onlyStale && isProjectBuildFresh(dir)) {
      console.log(\`[alpha-workspace] \${slug}/build is up to date.\`);
      continue;
    }
    console.log(\`[alpha-workspace] Building \${slug}...\`);
    runProjectCommand(slug, 'build');
  }
  console.log(\`[alpha-workspace] Verified \${slugs.length} project build(s).\`);
}

function typecheckAllProjects() {
  const slugs = getProjectDirs();
  for (const slug of slugs) {
    console.log(\`[alpha-workspace] Typechecking \${slug}...\`);
    runProjectCommand(slug, 'typecheck');
  }
}

function ensureBuiltOrFail(slugs) {
  const missing = slugs.filter(
    (slug) => !fs.existsSync(path.join(workspaceRoot, slug, 'build', 'index.html'))
  );
  if (missing.length > 0) {
    throw new Error(
      \`Missing production build (./build/index.html) for project(s): \${missing.join(', ')}. Run "npm run build" first (or pass --with-build).\`
    );
  }
}

function openBrowser(url) {
  try {
    if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    // Headless environments ignore browser launch
  }
}

function serveWorkspace(startPort = 4173, shouldOpen = true) {
  const resolvedRoot = path.resolve(workspaceRoot);
  const rootWithSep = resolvedRoot.endsWith(path.sep) ? resolvedRoot : resolvedRoot + path.sep;

  const server = http.createServer((req, res) => {
    const rawUrl = (req.url || '/').split('?')[0];
    let decoded;
    try {
      decoded = decodeURIComponent(rawUrl);
    } catch {
      res.writeHead(400);
      res.end('Bad Request');
      return;
    }

    if (decoded.includes('\\0')) {
      res.writeHead(400);
      res.end('Bad Request');
      return;
    }

    let rel = decoded.replace(/^\\/+/, '');
    if (!rel) rel = 'index.html';

    let target = path.resolve(resolvedRoot, rel);
    if (target !== resolvedRoot && !target.startsWith(rootWithSep)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
      target = path.join(target, 'index.html');
    }
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(target).pipe(res);
  });

  const tryListen = (port) => {
    const onError = (err) => {
      if (err && err.code === 'EADDRINUSE' && port < startPort + 20) {
        tryListen(port + 1);
      } else {
        console.error(\`[alpha-workspace] Server failed on port \${port}:\`, err);
        process.exit(1);
      }
    };
    server.once('error', onError);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', onError);
      const slugs = getProjectDirs();
      const requestedProject = parseProjectFlag();
      const resolvedSlug =
        requestedProject && slugs.includes(requestedProject)
          ? requestedProject
          : slugs.length === 1
          ? slugs[0]
          : null;
      const targetUrl = resolvedSlug
        ? \`http://localhost:\${port}/\${encodeURIComponent(resolvedSlug)}/build/index.html\`
        : \`http://localhost:\${port}/index.html\`;
      console.log(\`\\n[alpha-workspace] Production output ready at: \${targetUrl}\`);
      console.log(\`[alpha-workspace] Workspace launcher: http://localhost:\${port}/index.html\`);
      console.log('[alpha-workspace] Press Ctrl+C to stop the server.');
      if (shouldOpen) openBrowser(targetUrl);
    });
  };

  tryListen(startPort);
}

const cmd = process.argv[2] || 'launch';
const port = parsePortFlag(4173);
const shouldOpen = !process.argv.includes('--no-open');

try {
  if (cmd === 'typecheck') {
    typecheckAllProjects();
  } else if (cmd === 'build') {
    buildProjects(false);
  } else if (cmd === 'serve' || cmd === 'preview') {
    const slugs = getProjectDirs();
    if (process.argv.includes('--with-build')) {
      buildProjects(false);
    }
    ensureBuiltOrFail(slugs);
    serveWorkspace(port, shouldOpen);
  } else if (cmd === 'launch' || cmd === 'start') {
    buildProjects(!process.argv.includes('--with-build'));
    serveWorkspace(port, shouldOpen);
  } else {
    console.error(\`Unknown command: \${cmd}\`);
    process.exit(1);
  }
} catch (err) {
  console.error('[alpha-workspace] Error:', err instanceof Error ? err.message : err);
  process.exit(1);
}
`;
}

export function generateWorkspaceVsCodeFiles(): Record<string, string> {
  return {
    '.vscode/tasks.json': JSON.stringify(
      {
        version: '2.0.0',
        tasks: [
          {
            label: 'Alpha Workspace: Build & Launch Output',
            type: 'shell',
            command: 'node scripts/workspace-cli.mjs launch',
            group: {
              kind: 'build',
              isDefault: true,
            },
            presentation: {
              reveal: 'always',
              panel: 'dedicated',
              focus: true,
            },
            problemMatcher: ['$tsc'],
          },
          {
            label: 'Alpha Workspace: Build All Projects (Vite + tsc)',
            type: 'shell',
            command: 'node scripts/workspace-cli.mjs build',
            group: 'build',
            presentation: {
              reveal: 'always',
              panel: 'shared',
            },
            problemMatcher: ['$tsc'],
          },
        ],
      },
      null,
      2
    ),
  };
}

export function generateScenesRegistryTs(scenes: ExportedSceneDescriptor[]): string {
  const entries = scenes
    .map(
      (scene) => `  {
    id: ${JSON.stringify(scene.id)},
    name: ${JSON.stringify(scene.name)},
    path: ${JSON.stringify(scene.path)},
    dir: ${JSON.stringify(scene.dir)},
    isDefault: ${scene.isDefault ? 'true' : 'false'},
    load: () => import(${JSON.stringify(scene.importPath)}),
  }`
    )
    .join(',\n');

  return `export interface ExportedSceneEntry {
  id: string;
  name: string;
  path: string;
  dir: string;
  isDefault: boolean;
  load: () => Promise<Record<string, unknown>>;
}

export const EXPORTED_SCENES: ExportedSceneEntry[] = [
${entries}
];
`;
}

export function generateStandaloneMainTs(opts: StandaloneMainOptions): string {
  const allAssets = Array.from(
    new Set([...(opts.assetPaths ?? []), ...(opts.runtimeJsonAssets ?? [])])
  );
  const safeAssets = JSON.stringify(allAssets, null, 2);
  const safeProjectName = JSON.stringify(opts.projectName);

  return `import {
  World,
  mountAlpha,
  registerAssets,
  setActiveScriptDirectory,
  type AlphaGame,
  type AlphaRuntimeHandle,
  type AlphaTool,
  type DebugRenderOptions,
} from 'alpha-engine';
import { EXPORTED_SCENES, type ExportedSceneEntry } from './scenes.generated';

// Register all exported project assets (media + runtime JSON data) for standalone execution.
const EXPORTED_ASSETS: string[] = ${safeAssets};
registerAssets(EXPORTED_ASSETS, '.');

interface InstantiatedScene {
  world: World;
  game: AlphaGame | null;
  width: number;
  height: number;
}

function resolveWorldDimensions(world: World): { width: number; height: number } {
  const primary = world.windows[0];
  const width =
    primary && Number.isFinite(primary.width) && primary.width >= 64
      ? Math.round(primary.width)
      : 900;
  const height =
    primary && Number.isFinite(primary.height) && primary.height >= 64
      ? Math.round(primary.height)
      : 540;
  return { width, height };
}

async function instantiateSceneModule(
  mod: Record<string, unknown>,
  scene: ExportedSceneEntry
): Promise<InstantiatedScene> {
  let output: unknown = null;

  if (typeof mod.build === 'function') {
    output = await (mod.build as () => unknown)();
  } else if (typeof mod.default === 'function') {
    output = await (mod.default as () => unknown)();
  } else if (mod.default instanceof World) {
    output = mod.default;
  } else if (mod.world instanceof World) {
    output = { world: mod.world, game: mod.game };
  }

  let world: World | null = null;
  let game: AlphaGame | null = null;

  if (output instanceof World) {
    world = output;
  } else if (
    output &&
    typeof output === 'object' &&
    'world' in output &&
    (output as { world: unknown }).world instanceof World
  ) {
    const typed = output as { world: World; game?: AlphaGame | null };
    world = typed.world;
    game = typed.game ?? null;
  }

  if (!world) {
    throw new Error(
      \`Scene module "\${scene.path}" must export build(), default, or world returning a World or { world, game }.\`
    );
  }

  const dims = resolveWorldDimensions(world);
  return { world, game, width: dims.width, height: dims.height };
}

function pickInitialScene(): ExportedSceneEntry {
  if (EXPORTED_SCENES.length === 0) {
    throw new Error('No scenes are registered in EXPORTED_SCENES.');
  }
  const params = new URLSearchParams(window.location.search);
  const requested = params.get('scene');
  if (requested) {
    const byIdOrPath = EXPORTED_SCENES.find(
      (s) => s.id === requested || s.path === requested || s.name === requested
    );
    if (byIdOrPath) return byIdOrPath;
  }
  return EXPORTED_SCENES.find((s) => s.isDefault) ?? EXPORTED_SCENES[0];
}

const maybeCanvas = document.getElementById('alpha-canvas') as HTMLCanvasElement | null;
if (!maybeCanvas) {
  throw new Error('Canvas element #alpha-canvas not found in index.html');
}
const canvasEl: HTMLCanvasElement = maybeCanvas;

const titleEl = document.getElementById('scene-title');
const hintEl = document.getElementById('scene-hint');
const entryBadgeEl = document.getElementById('scene-entry-badge');
const sceneSelect = document.getElementById('scene-select') as HTMLSelectElement | null;
const errorBox = document.getElementById('error-box');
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

function showError(message: string) {
  if (!errorBox) return;
  errorBox.style.display = 'block';
  errorBox.textContent = message;
}

function clearError() {
  if (!errorBox) return;
  errorBox.style.display = 'none';
  errorBox.textContent = '';
}

function syncHeaderMeta(
  scene: ExportedSceneEntry,
  game: AlphaGame | null,
  dims: { width: number; height: number }
) {
  if (titleEl) {
    titleEl.textContent = game?.title ?? scene.name ?? ${safeProjectName};
  }
  if (hintEl) {
    hintEl.textContent =
      game?.controlsHint ??
      'Drag rigid bodies or soft-body nodes, or pick a physics tool to interact.';
  }
  if (entryBadgeEl) {
    entryBadgeEl.textContent = \`Scene: \${scene.path}\`;
  }
  canvasEl.style.aspectRatio = \`\${dims.width} / \${dims.height}\`;
}

async function bootstrap(): Promise<void> {
  const initialScene = pickInitialScene();
  let activeScene: ExportedSceneEntry = initialScene;
  let activeModule: Record<string, unknown> = {};

  setActiveScriptDirectory(initialScene.dir);
  const loadedInitial = await initialScene.load();
  activeModule = loadedInitial;
  const initialInstance = await instantiateSceneModule(loadedInitial, initialScene);
  syncHeaderMeta(initialScene, initialInstance.game, initialInstance);

  if (sceneSelect) {
    sceneSelect.innerHTML = '';
    for (const s of EXPORTED_SCENES) {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = \`\${s.name} (\${s.path})\`;
      sceneSelect.appendChild(opt);
    }
    sceneSelect.value = initialScene.id;
    if (EXPORTED_SCENES.length <= 1) {
      sceneSelect.style.display = 'none';
    }
  }

  let activeWorld: World = initialInstance.world;
  let activeGame: AlphaGame | null = initialInstance.game;

  const runtime: AlphaRuntimeHandle = mountAlpha(canvasEl, {
    world: initialInstance.world,
    game: initialInstance.game,
    width: initialInstance.width,
    height: initialInstance.height,
    autoPlay: true,
    tool: 'drag',
    onError: (err) => {
      showError(\`Simulation runtime error: \${err.message}\`);
    },
    onReset: () => {
      void switchScene(activeScene.id);
      return { world: activeWorld, game: activeGame };
    },
    onMetrics: (m) => {
      if (metricTime) metricTime.textContent = \`\${m.time.toFixed(2)} s\`;
      if (metricBodies) metricBodies.textContent = \`\${m.rigidBodyCount} / \${m.softNodeCount}\`;
      if (metricParticles) metricParticles.textContent = String(m.particleCount);
      if (metricCollisions) metricCollisions.textContent = String(m.activeCollisionCount);
      if (metricEnergy) metricEnergy.textContent = \`\${m.kineticEnergy.toFixed(1)} J\`;
    },
  });

  async function switchScene(sceneIdOrPath: string): Promise<boolean> {
    const nextScene = EXPORTED_SCENES.find(
      (s) => s.id === sceneIdOrPath || s.path === sceneIdOrPath
    );
    if (!nextScene) {
      showError(\`Unknown scene "\${sceneIdOrPath}".\`);
      return false;
    }
    try {
      clearError();
      setActiveScriptDirectory(nextScene.dir);
      const nextLoaded = await nextScene.load();
      activeModule = nextLoaded;
      const nextInstance = await instantiateSceneModule(nextLoaded, nextScene);
      activeScene = nextScene;
      activeWorld = nextInstance.world;
      activeGame = nextInstance.game;
      syncHeaderMeta(nextScene, nextInstance.game, nextInstance);
      runtime.setScene(nextInstance.world, nextInstance.game, {
        width: nextInstance.width,
        height: nextInstance.height,
        autoPlay: true,
      });
      if (sceneSelect) sceneSelect.value = nextScene.id;
      if (playBtn) playBtn.textContent = 'Pause';
      return true;
    } catch (err) {
      showError(
        \`Failed to switch to scene "\${nextScene.path}": \${err instanceof Error ? err.message : String(err)}\`
      );
      return false;
    }
  }

  if (sceneSelect) {
    sceneSelect.addEventListener('change', () => {
      void switchScene(sceneSelect.value);
    });
  }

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
      void switchScene(activeScene.id);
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

  window.addEventListener('pagehide', () => {
    runtime.destroy();
  });

  const winGlobal = window as unknown as Record<string, unknown>;
  winGlobal.alphaRuntime = runtime;
  winGlobal.alphaScenes = EXPORTED_SCENES;
  winGlobal.switchAlphaScene = switchScene;
}

void bootstrap().catch((err) => {
  showError(err instanceof Error ? err.message : String(err));
});
`;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function generateProjectIndexHtml(
  projectName: string,
  entryPath: string,
  alphaEngineRelPath = './alpha-engine',
  sceneCount = 1
): string {
  const safeTitle = escapeHtml(projectName);
  const safeEntry = escapeHtml(entryPath);
  const safeEngine = escapeHtml(alphaEngineRelPath.replace(/\/+$/, ''));
  const isWorkspace = alphaEngineRelPath.startsWith('..');

  const serveHint = isWorkspace
    ? 'Serve the built output cleanly via "npm start" or "npm run build" in your workspace/project folder.'
    : 'Run "npm start" (or "npm run build") to build and serve ./build/index.html.';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%230b111e'/%3E%3Ccircle cx='32' cy='32' r='18' fill='none' stroke='%2338bdf8' stroke-width='6'/%3E%3Ccircle cx='32' cy='32' r='6' fill='%2338bdf8'/%3E%3C/svg%3E" />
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
      main {
        flex: 1;
        max-width: 1040px;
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
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }
      h1 { margin: 0; font-size: 20px; font-weight: 700; }
      .hint { margin: 2px 0 0; font-size: 12px; color: var(--muted); }
      .header-right {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }
      .badge {
        font-size: 11px;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        color: var(--accent);
        background: rgba(56, 189, 248, 0.12);
        border: 1px solid rgba(56, 189, 248, 0.35);
        border-radius: 6px;
        padding: 4px 8px;
      }
      select {
        background: var(--panel);
        color: var(--text);
        border: 1px solid #334155;
        border-radius: 6px;
        padding: 5px 10px;
        font-size: 12px;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        cursor: pointer;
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
        background: #020617;
      }
      canvas {
        display: block;
        width: 100%;
        height: auto;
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
      .back-link {
        color: var(--accent);
        text-decoration: none;
        font-size: 12px;
        display: inline-block;
        margin-bottom: 4px;
      }
      .back-link:hover { text-decoration: underline; }
    </style>
  </head>
  <body>
    <main>
      <header>
        <div>
          ${isWorkspace ? '<a id="workspace-back-link" class="back-link" href="../../index.html">&larr; Back to Workspace Projects</a>' : ''}
          <h1 id="scene-title">${safeTitle}</h1>
          <p class="hint" id="scene-hint">Loading Alpha scene (${safeEntry})...</p>
        </div>
        <div class="header-right">
          ${sceneCount > 1 ? '<select id="scene-select" aria-label="Active scene selector"></select>' : '<select id="scene-select" style="display:none" aria-label="Active scene selector"></select>'}
          <span class="badge" id="scene-entry-badge">Scene: ${safeEntry}</span>
          <span class="badge">Engine: ${safeEngine}</span>
        </div>
      </header>

      <div id="error-box" role="alert"></div>

      <div class="toolbar" aria-label="Alpha interaction tools">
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
          const loc = event.filename ? '\\nSource: ' + event.filename + ':' + event.lineno : '';
          box.textContent = 'Runtime error: ' + (event.message || String(event.error)) + loc;
        }
      });
      window.addEventListener('unhandledrejection', (event) => {
        const box = document.getElementById('error-box');
        if (box) {
          box.style.display = 'block';
          box.textContent = 'Module load error: ' + String(event.reason) +
            '\\nTip: ${serveHint}';
        }
      });
    </script>
    <script>
      (function () {
        const backLink = document.getElementById('workspace-back-link');
        if (!backLink) return;
        const segments = window.location.pathname.split('/').filter(Boolean);
        // Hide the parent workspace back-link when ./build/ is deployed or served isolated
        if (segments.length < 2 || segments[segments.length - 1] !== 'build' && segments[segments.length - 2] !== 'build') {
          backLink.style.display = 'none';
        }
      })();
    </script>
    <script type="module" src="./dist/main.js"></script>
  </body>
</html>
`;
}

export function generateProjectReadme(
  projectName: string,
  entryPath: string,
  alphaEngineRelPath = './alpha-engine'
): string {
  const base = alphaEngineRelPath.replace(/\/+$/, '');
  const isWorkspace = base.startsWith('..');

  return `# ${projectName}

> **IMPORTANT — ALPHA ENGINE LIBRARY DEPENDENCY**
> This exported project uses **Alpha 2D Physics Engine** located at \`${base}/\`.
> - **Do NOT delete, rename, or move** the \`${base}/\` directory before running \`npm run build\`.
> - Once built into \`./build/\`, the \`./build/\` directory is a **100% self-contained standalone web package**.

## Fastest Way: Open in VS Code & Run Build

1. Open this folder in **VS Code**.
2. Press **\`Ctrl+Shift+B\`** (macOS: **\`Cmd+Shift+B\`**) — or run **\`npm start\`** in the terminal.
   - Automatically installs dependencies on first run (if \`node_modules\` is missing), runs strict \`tsc --noEmit\`, bundles with Vite into \`./build\`, and opens the production output in your browser.
3. Or run **\`npm run build\`** anytime to produce a verified portable production bundle in \`./build/\`.

## CLI Commands

- \`npm run typecheck\` — Strict TypeScript verification (\`strict: true\`, \`noImplicitAny: true\`)
- \`npm run build\` — Clears stale \`./build\`, typechecks, and emits fresh production bundle in \`./build/\`
- \`npm run preview\` — Serves verified \`./build/\` output over HTTP (never serves stale \`dist/\`)
- \`npm start\` — Builds cleanly and launches \`./build/\`

## Project Structure

- \`${base}/\` — Complete **Alpha 2D Physics Engine** library (source in \`src/\`, ESM in \`dist/\`, presets, Ink & Bones, Box2D v3).
- \`project/${entryPath}\` — Default TypeScript/JavaScript scene source.
- \`src/scenes.generated.ts\` — Auto-discovered multi-scene registry.
- \`src/main.ts\` — Standalone bootstrapper that registers assets, mounts scenes via \`mountAlpha()\`, and preserves scene-defined world dimensions & backgrounds.
- \`build/\` — Verified portable production bundle created by \`npm run build\` (deployable standalone to any static web server).
`;
}

export function generateDependencyWarningFile(
  projectName: string,
  alphaEngineRelPath = './alpha-engine'
): string {
  const base = alphaEngineRelPath.replace(/\/+$/, '');
  const isWorkspace = base.startsWith('..');

  return `====================================================================
ALPHA 2D PHYSICS ENGINE — LIBRARY DEPENDENCY WARNING
====================================================================

Project: ${projectName}

This project source tree uses the Alpha 2D Physics Engine located at:

    ${base}/

DO NOT delete, rename, or move ${base}/ before running "npm run build"!
After building, ./build/ is fully standalone and portable.

VS Code Quick Start:
    Open this folder in VS Code and press Ctrl+Shift+B (Cmd+Shift+B on Mac)
    or run: npm start   (builds ./build and opens output in browser)
    or run: npm run build

${
  isWorkspace
    ? `SHARED ROOT WORKSPACE MODE:
Use the parent workspace CLI (npm run build / npm start) or project npm start.`
    : ''
}
====================================================================
`;
}

export function generateWorkspaceLauncherHtml(
  projects: WorkspaceProjectEntry[],
  engineVersion: string,
  engineFingerprint: string
): string {
  const cards = projects
    .slice()
    .sort((a, b) => b.exportedAt.localeCompare(a.exportedAt))
    .map(
      (p) => `
      <a class="card" href="./${encodeURIComponent(p.slug)}/build/index.html">
        <div class="card-title">${escapeHtml(p.name)}</div>
        <div class="card-meta">Default Scene: <code>${escapeHtml(p.entryPath)}</code></div>
        <div class="card-meta">${p.scenes && p.scenes.length > 1 ? `${p.scenes.length} scenes · ` : ''}${p.assetCount} asset${p.assetCount === 1 ? '' : 's'} · Updated ${escapeHtml(new Date(p.exportedAt).toLocaleString())}</div>
      </a>`
    )
    .join('\n');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%230b111e'/%3E%3Ccircle cx='32' cy='32' r='18' fill='none' stroke='%2338bdf8' stroke-width='6'/%3E%3Ccircle cx='32' cy='32' r='6' fill='%2338bdf8'/%3E%3C/svg%3E" />
    <title>Alpha Workspace — Shared Engine Launcher</title>
    <style>
      :root { color-scheme: dark; --bg: #0b111e; --panel: #0f172a; --border: #1e293b; --text: #e2e8f0; --muted: #94a3b8; --accent: #38bdf8; }
      * { box-sizing: border-box; }
      body { margin: 0; min-height: 100vh; background: var(--bg); color: var(--text); font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; padding: 32px 20px; }
      main { max-width: 960px; margin: 0 auto; }
      h1 { margin: 0 0 6px; font-size: 24px; }
      p { margin: 0 0 20px; color: var(--muted); font-size: 13px; }
      .meta { display: inline-flex; gap: 10px; flex-wrap: wrap; margin-bottom: 24px; font-size: 12px; font-family: ui-monospace, Menlo, monospace; }
      .pill { background: rgba(56,189,248,0.12); border: 1px solid rgba(56,189,248,0.35); color: var(--accent); padding: 4px 10px; border-radius: 6px; }
      .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 14px; }
      .card { display: block; text-decoration: none; color: inherit; background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 16px; transition: border-color 0.15s, transform 0.15s; }
      .card:hover { border-color: var(--accent); transform: translateY(-1px); }
      .card-title { font-size: 16px; font-weight: 700; margin-bottom: 6px; color: #f8fafc; }
      .card-meta { font-size: 12px; color: var(--muted); margin-top: 3px; }
      code { font-family: ui-monospace, Menlo, monospace; color: #cbd5e1; }
    </style>
  </head>
  <body>
    <main>
      <h1>Alpha Export Workspace</h1>
      <p>All projects below share a single <code>./alpha-engine/</code> copy installed in this root directory and launch from their built <code>./build/</code> production bundles.</p>
      <div class="meta">
        <span class="pill">alpha-engine v${escapeHtml(engineVersion)}</span>
        <span class="pill">hash: ${escapeHtml(engineFingerprint.slice(0, 10))}</span>
        <span class="pill">${projects.length} project${projects.length === 1 ? '' : 's'}</span>
      </div>
      <div class="grid">
        ${cards || '<p>No projects exported yet.</p>'}
      </div>
    </main>
  </body>
</html>
`;
}

export function generateWorkspaceReadme(
  engineVersion: string,
  engineFingerprint: string
): string {
  return `# Alpha Export Workspace (Shared Root Directory)

This root folder stores **ONE shared copy** of the complete Alpha 2D Physics Engine inside \`./alpha-engine/\` (version \`${engineVersion}\`, hash \`${engineFingerprint.slice(0, 12)}\`).

Every project exported into this workspace lives in its own subfolder (\`./my-game/\`, \`./demo-2/\`, ...) and imports from \`../alpha-engine/\` — so exporting additional projects **never duplicates the engine source code again** unless Alpha itself updates.

## Open in VS Code & Run Build

Open **this root folder** (or any project subfolder) in VS Code and press **\`Ctrl+Shift+B\`** (macOS: **\`Cmd+Shift+B\`**) or run:

\`\`\`bash
npm start
\`\`\`

This automatically verifies builds are fresh (rebuilding stale or unbuilt projects via strict \`tsc --noEmit\` + \`vite build\`) and serves each project's \`./build/index.html\` over HTTP!
`;
}
