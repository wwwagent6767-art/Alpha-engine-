import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { runExportPipeline } from '../lib/export/exportPipeline';
import { ZipArchiveBuilder } from '../lib/file-explorer/filesystem/FileExporter';

const REPO_ROOT = process.cwd();
const TSC_BIN = path.join(REPO_ROOT, 'node_modules', 'typescript', 'bin', 'tsc');

/**
 * Pure-JS PKZip Central Directory Extractor (reads actual binary ZIP bytes written by ZipArchiveBuilder
 * and extracts every entry to `outDir`, verifying local header & central directory offsets).
 */
function extractZipBuffer(zipBytes: Buffer, outDir: string): string[] {
  // Locate End of Central Directory (signature 0x06054b50)
  let eocdOffset = -1;
  for (let i = zipBytes.length - 22; i >= Math.max(0, zipBytes.length - 65557); i--) {
    if (zipBytes.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  assert.ok(eocdOffset >= 0, 'Invalid ZIP archive: missing End of Central Directory record');

  const totalEntries = zipBytes.readUInt16LE(eocdOffset + 10);
  const cdOffset = zipBytes.readUInt32LE(eocdOffset + 16);
  const extractedNames: string[] = [];

  let cursor = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    assert.equal(
      zipBytes.readUInt32LE(cursor),
      0x02014b50,
      `Invalid Central Directory signature at entry ${i}`
    );
    const compression = zipBytes.readUInt16LE(cursor + 10);
    assert.equal(compression, 0, 'Expected stored (method 0) ZIP entry');
    const compSize = zipBytes.readUInt32LE(cursor + 20);
    const nameLen = zipBytes.readUInt16LE(cursor + 28);
    const extraLen = zipBytes.readUInt16LE(cursor + 30);
    const commentLen = zipBytes.readUInt16LE(cursor + 32);
    const localHeaderOffset = zipBytes.readUInt32LE(cursor + 42);

    const entryName = zipBytes.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    cursor += 46 + nameLen + extraLen + commentLen;

    assert.equal(
      zipBytes.readUInt32LE(localHeaderOffset),
      0x04034b50,
      `Invalid Local File Header signature for "${entryName}"`
    );
    const lhNameLen = zipBytes.readUInt16LE(localHeaderOffset + 26);
    const lhExtraLen = zipBytes.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
    const payload = zipBytes.subarray(dataStart, dataStart + compSize);

    // Enforce safe containment inside outDir
    const normalized = path.posix.normalize(entryName).replace(/^\/+/, '');
    assert.equal(normalized.startsWith('..'), false, `ZIP slip rejected: "${entryName}"`);

    const destPath = path.join(outDir, ...normalized.split('/'));
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, payload);
    extractedNames.push(normalized);
  }

  return extractedNames;
}

async function buildAndExtractAlphaZip(
  variant: 'core' | 'full',
  workspaceRoot: string
): Promise<{
  alphaDir: string;
  entries: string[];
  zipSize: number;
  pipelineRes: ReturnType<typeof runExportPipeline>;
}> {
  const res = runExportPipeline(
    {
      mode: 'library',
      libraryVariant: variant,
      projectName: 'Alpha',
    },
    REPO_ROOT
  );

  if (!res.ok) throw new Error(res.error);

  assert.equal(res.mode, 'library');
  assert.equal(res.projectName, 'Alpha');
  assert.equal(res.libraryVariant, variant);

  // Build real PKZip matching FileExporter.ts behavior
  const zip = new ZipArchiveBuilder();
  for (const [relPath, text] of Object.entries(res.files)) {
    zip.addTextFile(`Alpha/${relPath}`, text);
  }
  const zipBlob = zip.generateZipBlob();
  const zipBuffer = Buffer.from(await zipBlob.arrayBuffer());
  const zipFilePath = path.join(workspaceRoot, `Alpha-${variant}.zip`);
  fs.writeFileSync(zipFilePath, zipBuffer);

  const extractDir = path.join(workspaceRoot, `extracted-${variant}`);
  fs.mkdirSync(extractDir, { recursive: true });
  const entries = extractZipBuffer(fs.readFileSync(zipFilePath), extractDir);

  // Assert strictly ONE top-level entry named `Alpha`
  const topLevel = fs.readdirSync(extractDir);
  assert.deepEqual(topLevel, ['Alpha'], `Expected single top-level Alpha/ folder, got: ${topLevel.join(', ')}`);

  return {
    alphaDir: path.join(extractDir, 'Alpha'),
    entries,
    zipSize: zipBuffer.length,
    pipelineRes: res,
  };
}

test('Alpha Library ZIP Export (Option A Core): single Alpha/ folder, .d.ts + ESM, zero GUI leaks, strict tsc + Node execution', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'alpha-lib-core-'));
  try {
    const { alphaDir, entries, zipSize } = await buildAndExtractAlphaZip('core', tmpRoot);
    assert.ok(zipSize > 100_000, `Expected non-trivial Alpha.zip archive, got ${zipSize} bytes`);
    assert.equal(
      entries.every((e) => e.startsWith('Alpha/')),
      true,
      'Every ZIP entry must live inside top-level Alpha/'
    );

    // Check required folder structure & files
    for (const reqPath of [
      'src/index.ts',
      'src/presets.ts',
      'src/core/world.ts',
      'src/bodies/rigidBody.ts',
      'src/bodies/softBody.ts',
      'src/collision/collision.ts',
      'src/constraints/joints.ts',
      'src/constraints/assemblies.ts',
      'src/laws/laws.ts',
      'src/fluid/fluid.ts',
      'src/destruction/destruction.ts',
      'src/nature/nature.ts',
      'src/vendor/box2d/PhaserBox2D.js',
      'src/vendor/box2d/PhaserBox2D.d.ts',
      'src/vendor/ink-and-bones/index.ts',
      'dist/esm/index.js',
      'dist/esm/index.d.ts',
      'dist/types/index.d.ts',
      'dist/types/core/world.d.ts',
      'examples/01-rigid-body-collision.ts',
      'examples/runnable-node-demo.js',
      'docs/GETTING_STARTED.md',
      'docs/ARCHITECTURE.md',
      'tests/verify-alpha-library.mjs',
      'README.md',
      'API_REFERENCE.md',
      'tsconfig.json',
      'alpha.config.json',
      'package.json',
    ]) {
      assert.equal(fs.existsSync(path.join(alphaDir, reqPath)), true, `Missing required file: Alpha/${reqPath}`);
    }

    // Option A excludes optional frontend integrations
    assert.equal(fs.existsSync(path.join(alphaDir, 'src/integrations')), false);
    assert.equal(fs.existsSync(path.join(alphaDir, 'dist/esm/integrations')), false);

    // Zero website/GUI/playground files or leaked repo paths
    const forbiddenWalk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          forbiddenWalk(full);
        } else {
          const text = fs.readFileSync(full, 'utf8');
          assert.equal(text.includes(REPO_ROOT), false, `Found repo path leak in ${full}`);
          assert.equal(text.includes('AlphaWorkbench'), false, `Found AlphaWorkbench leak in ${full}`);
          assert.equal(text.includes('ProjectAssetHub'), false, `Found ProjectAssetHub leak in ${full}`);
          assert.equal(text.includes('/api/export'), false, `Found /api/export leak in ${full}`);
          assert.equal(text.includes('/api/compile'), false, `Found /api/compile leak in ${full}`);
        }
      }
    };
    forbiddenWalk(alphaDir);

    // Developer writes script.ts directly inside Alpha/ importing from './src/index' AND './dist/esm/index.js'
    fs.writeFileSync(
      path.join(alphaDir, 'script.ts'),
      `import {
  World,
  RigidBody,
  createGravityLaw,
  createSoftBlob,
  createVortex,
  createRagdoll,
  detectRigidCollision,
  extractColliderFromImageData,
  InkAndBones,
  Box2D,
} from './src/index';
import { World as DistWorld, ALPHA_ENGINE_VERSION } from './dist/esm/index.js';

const w = new World({ width: 800, height: 500 });
w.addLaw(createGravityLaw(0, 480));
const r = w.addRigidBody({ shape: 'box', position: { x: 400, y: 200 }, width: 40, height: 40, rigidness: 0.9 });
const standaloneBody = new RigidBody({ shape: 'circle', position: { x: 100, y: 100 }, radius: 16 });
const sb = createSoftBlob(w, { x: 200, y: 200 }, { segments: 12, rigidness: 0.35 });
const rag = createRagdoll(w, { position: { x: 600, y: 180 } });
const v = createVortex(w, { x: 400, y: 250 }, { strength: 50000 });
const hull = extractColliderFromImageData({ width: 4, height: 4, data: new Array(64).fill(255) }, 40, 40);
const wDist = new DistWorld({ width: 640, height: 360 });
void [detectRigidCollision, InkAndBones, Box2D, ALPHA_ENGINE_VERSION, sb, rag, v, hull, wDist, r, standaloneBody];
`,
      'utf8'
    );

    // Real strict TypeScript check (strict: true, noImplicitAny: true) on extracted Alpha/ + examples + script.ts
    try {
      execFileSync(process.execPath, [TSC_BIN, '-p', path.join(alphaDir, 'tsconfig.json'), '--noEmit'], {
        cwd: alphaDir,
        encoding: 'utf8',
      });
    } catch (err) {
      const e = err as { stdout?: string; stderr?: string; message?: string };
      throw new Error(`tsc failed in Option A:\n${e.stdout || ''}\n${e.stderr || ''}\n${e.message || ''}`);
    }

    // Execute standalone self-verification test & runnable Node demo directly in extracted Alpha/
    const verifyOut = execFileSync(process.execPath, ['tests/verify-alpha-library.mjs'], {
      cwd: alphaDir,
      encoding: 'utf8',
    });
    assert.ok(verifyOut.includes('All core physics subsystems verified successfully'));

    const demoOut = execFileSync(process.execPath, ['examples/runnable-node-demo.js'], {
      cwd: alphaDir,
      encoding: 'utf8',
    });
    assert.ok(demoOut.includes('[Alpha Library Demo] Bodies:'));

    // Write & execute script.js importing './dist/esm/index.js' and verifying real physics behavior
    fs.writeFileSync(
      path.join(alphaDir, 'script.js'),
      `import assert from 'node:assert/strict';
import * as Alpha from './dist/esm/index.js';

const world = new Alpha.World({ width: 900, height: 540 });
world.addLaw(Alpha.createGravityLaw(0, 480));
const floor = world.addRigidBody({ shape: 'box', isStatic: true, position: { x: 450, y: 500 }, width: 800, height: 30 });
assert.equal(floor instanceof Alpha.RigidBody, true);
const ball = world.createBody({ type: 'dynamic', shape: 'circle', position: { x: 450, y: 120 }, radius: 22, rigidness: 0.9 });
const initialY = ball.position.y;
for (let i = 0; i < 30; i++) world.step(1 / 60);
assert.ok(ball.position.y > initialY, 'Ball must accelerate downward under gravity');
assert.equal('CanvasRenderer2D' in Alpha, false, 'Option A must omit optional CanvasRenderer2D');
assert.equal('mountAlpha' in Alpha, false, 'Option A must omit optional mountAlpha');
console.log('SCRIPT_JS_OK');
`,
      'utf8'
    );
    const scriptOut = execFileSync(process.execPath, ['script.js'], {
      cwd: alphaDir,
      encoding: 'utf8',
    });
    assert.ok(scriptOut.includes('SCRIPT_JS_OK'));
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Alpha Library ZIP Export (Option B + Optional Integrations): exports CanvasRenderer2D & mountAlpha cleanly with strict tsc', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'alpha-lib-full-'));
  try {
    const { alphaDir, pipelineRes } = await buildAndExtractAlphaZip('full', tmpRoot);
    assert.equal(pipelineRes.ok, true);

    assert.equal(fs.existsSync(path.join(alphaDir, 'src/integrations/index.ts')), true);
    assert.equal(fs.existsSync(path.join(alphaDir, 'src/integrations/renderer.ts')), true);
    assert.equal(fs.existsSync(path.join(alphaDir, 'src/integrations/runtime.ts')), true);
    assert.equal(fs.existsSync(path.join(alphaDir, 'dist/esm/integrations/index.js')), true);
    assert.equal(fs.existsSync(path.join(alphaDir, 'dist/types/integrations/index.d.ts')), true);

    // Strict TypeScript check on extracted Option B package including integration script
    fs.writeFileSync(
      path.join(alphaDir, 'script.ts'),
      `import { World, CanvasRenderer2D, mountAlpha, computeViewportTransform } from './src/index';
import { CanvasRenderer2D as SubRenderer } from './dist/esm/integrations/index.js';

const w = new World({ width: 960, height: 540 });
const r = new CanvasRenderer2D();
const xf = computeViewportTransform(1280, 720, w.getPhysicsBounds());
void [r, mountAlpha, SubRenderer, xf];
`,
      'utf8'
    );

    execFileSync(process.execPath, [TSC_BIN, '-p', path.join(alphaDir, 'tsconfig.json'), '--noEmit'], {
      cwd: alphaDir,
      stdio: 'pipe',
    });

    // Dynamic ESM import test for both root and integrations barrel
    const rootMod = await import(pathToFileURL(path.join(alphaDir, 'dist/esm/index.js')).href);
    const intMod = await import(
      pathToFileURL(path.join(alphaDir, 'dist/esm/integrations/index.js')).href
    );
    assert.equal(typeof rootMod.CanvasRenderer2D, 'function');
    assert.equal(typeof rootMod.mountAlpha, 'function');
    assert.equal(rootMod.CanvasRenderer2D, intMod.CanvasRenderer2D);
    assert.equal(rootMod.mountAlpha, intMod.mountAlpha);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
