import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { buildStandaloneAlphaLibrary } from '../lib/export/exportPipeline';
import { generateProjectIndexHtml, generateStandaloneMainTs } from '../lib/export/standaloneTemplates';
import { runAlphaCodeCorrections } from '../lib/editor/alphaMonacoSupport';

const REPO_ROOT = process.cwd();

function materializeTextFiles(baseDir: string, files: Record<string, string>): void {
  for (const [rel, content] of Object.entries(files)) {
    const dest = path.join(baseDir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, content, 'utf8');
  }
}

async function loadCompiledAlpha() {
  const pkg = buildStandaloneAlphaLibrary(REPO_ROOT);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alpha-systems-test-'));
  materializeTextFiles(tmpDir, pkg.files);
  const mod = await import(pathToFileURL(path.join(tmpDir, 'alpha-engine/dist/index.js')).href);
  return {
    pkg,
    alpha: mod,
    cleanup: () => fs.rmSync(tmpDir, { recursive: true, force: true }),
  };
}

test('AlphaConsole: levels, object/circular inspection, search, repeat collapse, pruning & physics error reporting', async () => {
  const { alpha, cleanup } = await loadCompiledAlpha();
  try {
    const { AlphaConsole } = alpha;
    const c = new AlphaConsole({ maxEntries: 55 });
    c.log('hello log');
    c.info('hello info');
    c.debug('hello debug');
    c.warn('hello warn');
    const err = new Error('boom physics');
    c.error(err);

    // Repeat collapsing
    c.warn('repeated message');
    c.warn('repeated message');
    const warns = c.getEntries({ levels: ['warn'] });
    const repeated = warns.find((e: { message: string }) => e.message.includes('repeated message'));
    assert.ok(repeated);
    assert.equal(repeated.count, 2);

    // Circular object inspection must never throw
    const circular: Record<string, unknown> = { name: 'alpha', list: [1, 2, 3] };
    circular.self = circular;
    c.log('inspect', circular);
    const inspected = c.getEntries({ query: 'Circular' });
    assert.ok(inspected.length >= 1, 'Expected circular reference annotation');

    // Physics error reporting includes stack trace & source
    c.reportPhysicsError('physics', new Error('solver divergence'), 'Test divergence');
    const physErrors = c.getEntries({ source: 'physics', levels: ['error'] });
    assert.equal(physErrors.length, 1);
    assert.ok(physErrors[0].stack && physErrors[0].stack.includes('solver divergence'));

    // Max-entry pruning (min clamp 50)
    for (let i = 0; i < 80; i++) {
      c.log(`entry ${i}`);
    }
    assert.ok(c.getEntries().length <= 55, 'Expected console pruning to honor maxEntries');

    // Clear resets entries & counts
    c.clear();
    assert.equal(c.getEntries().length, 0);
    assert.equal(c.getCounts().error, 0);
  } finally {
    cleanup();
  }
});

test('Rigidness property: clamps [0,1], separates softbody stiffness/compliance, and preserves mass', async () => {
  const { alpha, cleanup } = await loadCompiledAlpha();
  try {
    const { World } = alpha;
    const world = new World({ width: 900, height: 540, gravity: { x: 0, y: 400 } });
    const softBody = world.createBody({
      type: 'dynamic',
      shape: 'box',
      position: { x: 200, y: 200 },
      rigidness: -5,
      mass: 4,
    });
    const stiffBody = world.createBody({
      type: 'dynamic',
      shape: 'box',
      position: { x: 320, y: 200 },
      rigidness: 9,
      mass: 4,
    });

    assert.equal(softBody.rigidness, 0);
    assert.equal(stiffBody.rigidness, 1);
    assert.ok(softBody.getCompliance() > stiffBody.getCompliance());
    assert.equal(softBody.mass, stiffBody.mass);

    const clothFlex = world.addSoftBody({
      mode: 'grid',
      position: { x: 200, y: 120 },
      cols: 4,
      rows: 4,
      spacing: 20,
      nodeMass: 0.5,
      rigidness: 0.05,
      tearThreshold: 3.0,
    });
    const clothStiff = world.addSoftBody({
      mode: 'grid',
      position: { x: 500, y: 120 },
      cols: 4,
      rows: 4,
      spacing: 20,
      nodeMass: 0.5,
      rigidness: 0.95,
      tearThreshold: 3.0,
    });

    assert.ok(clothStiff.stiffness > clothFlex.stiffness);
    assert.equal(clothStiff.springs[0].tearThreshold, clothFlex.springs[0].tearThreshold);
    assert.equal(clothStiff.nodes[0].mass, clothFlex.nodes[0].mass);
  } finally {
    cleanup();
  }
});

test('DestructionManager: polygon fragmentation, momentum transfer, deferred flush, breakable joints, and fragment limits', async () => {
  const { alpha, cleanup } = await loadCompiledAlpha();
  try {
    const { World, fragmentConvexPolygon, signedPolygonArea } = alpha;
    const shards = fragmentConvexPolygon(
      [
        { x: -40, y: -40 },
        { x: 40, y: -40 },
        { x: 40, y: 40 },
        { x: -40, y: 40 },
      ],
      5,
      64,
      123,
      { x: 5, y: -5 }
    );
    assert.ok(shards.length >= 2 && shards.length <= 5);
    let totalShardArea = 0;
    for (const s of shards) {
      assert.ok(s.length >= 3);
      const a = signedPolygonArea(s);
      assert.ok(a > 0, 'Shards must be CCW convex polygons');
      totalShardArea += a;
    }
    assert.ok(Math.abs(totalShardArea - 6400) < 25, 'Fragment area should closely match parent area');

    const world = new World({ width: 900, height: 540, gravity: { x: 0, y: 480 } });
    world.destruction.maxFragments = 12;

    const crate = world.createBody({
      type: 'dynamic',
      shape: 'box',
      position: { x: 300, y: 200 },
      width: 80,
      height: 80,
      velocity: { x: 120, y: 0 },
      mass: 10,
    });
    world.destruction.makeDestructible(crate, {
      maxHealth: 50,
      damageThreshold: 60,
      fragmentCount: 5,
      fragmentLife: 0.2,
      shatterImpulse: 50,
    });

    // Shattering queues deferred op without mutating world arrays mid-call
    const queued = world.destruction.shatterBody(crate);
    assert.equal(queued, true);
    assert.ok(world.getRigidBodyById(crate.id), 'Parent must remain until flushDeferred runs');

    // Calling world.step flushes safely after substeps
    world.step(1 / 60);
    assert.equal(world.getRigidBodyById(crate.id), undefined, 'Parent removed after flush');
    const stats = world.destruction.getStats();
    assert.ok(stats.activeFragments >= 2 && stats.activeFragments <= 12);
    assert.equal(stats.totalFractures, 1);

    // Average shard momentum stays close to parent velocity on X axis
    const shardBodies = world.rigidBodies.filter((b: { userData?: Record<string, unknown> }) => Boolean(b.userData?.isFragment));
    const avgVx =
      shardBodies.reduce((sum: number, b: { velocity: { x: number } }) => sum + b.velocity.x, 0) /
      Math.max(1, shardBodies.length);
    assert.ok(Math.abs(avgVx - 120) < 90, `Expected momentum transfer near 120, got ${avgVx}`);

    // Fragment lifetime expiry removes shards safely
    for (let i = 0; i < 20; i++) world.step(1 / 60);
    assert.equal(world.destruction.getStats().activeFragments, 0);

    // Breakable joint rupture under stretch
    const a = world.createBody({ type: 'static', shape: 'circle', position: { x: 400, y: 100 }, radius: 10 });
    const b = world.createBody({ type: 'dynamic', shape: 'circle', position: { x: 400, y: 260 }, radius: 10 });
    const j = world.addJoint({ type: 'distance', bodyA: a, bodyB: b, length: 40, stiffness: 0, damping: 0 });
    let brokeReason = '';
    world.destruction.makeBreakableJoint(j, {
      maxStretch: 15,
      durability: 1,
      onBreak: (_joint: unknown, reason: string) => {
        brokeReason = reason;
      },
    });
    world.step(1 / 60);
    assert.equal(brokeReason, 'stretch');
    assert.equal(world.joints.find((x: { id: string }) => x.id === j.id), undefined);
  } finally {
    cleanup();
  }
});

test('FluidSimulator: SPH density, pressure, container bounds, particle cap, emitters & rigid-body interaction', async () => {
  const { alpha, cleanup } = await loadCompiledAlpha();
  try {
    const { World } = alpha;
    const world = new World({ width: 900, height: 540, gravity: { x: 0, y: 480 } });
    world.fluid.setMaxParticles(80);
    world.fluid.addContainer({ x: 100, y: 100, width: 260, height: 220 });
    world.fluid.spawnBlock(160, 140, 8, 6, 15, '#38BDF8');
    assert.equal(world.fluid.particles.length, 48);

    const floater = world.createBody({
      type: 'dynamic',
      shape: 'box',
      position: { x: 220, y: 215 },
      width: 60,
      height: 24,
      density: 0.4,
    });
    const startY = floater.position.y;

    for (let i = 0; i < 45; i++) {
      world.step(1 / 60);
    }

    const fStats = world.fluid.getStats();
    assert.ok(fStats.particleCount <= 80);
    assert.ok(Number.isFinite(fStats.averageDensity) && fStats.averageDensity > 0);
    assert.ok(Number.isFinite(floater.position.y) && Math.abs(floater.position.y - startY) < 250);

    for (const p of world.fluid.particles) {
      assert.ok(p.x >= 99 && p.x <= 361, `Fluid escaped X container: ${p.x}`);
      assert.ok(p.y >= 99 && p.y <= 321, `Fluid escaped Y container: ${p.y}`);
    }

    // Emitter honors maxParticles cap
    world.fluid.addEmitter({ x: 220, y: 115, rate: 200, speed: 120 });
    for (let i = 0; i < 30; i++) world.step(1 / 60);
    assert.equal(world.fluid.particles.length, 80);

    world.fluid.clear();
    assert.equal(world.fluid.particles.length, 0);
    assert.equal(world.fluid.emitters.length, 0);
  } finally {
    cleanup();
  }
});

test('Nature Image-to-Physics: alpha contour hull, softbody UV mesh editing, and ragdoll guidance warning', async () => {
  const { alpha, cleanup } = await loadCompiledAlpha();
  try {
    const {
      World,
      buildSpriteEntity,
      extractColliderFromImageData,
      generateEditableSoftMesh,
      signedPolygonArea,
    } = alpha;

    const w = 16;
    const h = 16;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const manhattan = Math.abs(x - 7.5) + Math.abs(y - 7.5);
        data[(y * w + x) * 4 + 3] = manhattan <= 6 ? 255 : 0;
      }
    }
    const hull = extractColliderFromImageData({ width: w, height: h, data }, 100, 100, 32, 10);
    assert.ok(hull.length >= 4 && hull.length <= 10);
    assert.ok(signedPolygonArea(hull) > 0);

    const mesh = generateEditableSoftMesh(4, 4, 120, 120, { x: 0, y: 0 }, [0, 3]);
    assert.equal(mesh.nodes.length, 16);
    assert.equal(mesh.triangles.length, 18);
    assert.equal(mesh.nodes[0].pinned, true);

    const world = new World({ width: 900, height: 540 });

    const rigidHandle = buildSpriteEntity(world, {
      image: 'assets/sprites/bird_hero.svg',
      nature: 'rigid',
      position: { x: 200, y: 200 },
      width: 80,
      height: 80,
      imageData: { width: w, height: h, data },
      rigidness: 0.9,
    });
    assert.ok(rigidHandle.body);
    assert.equal(rigidHandle.body.shape, 'polygon');

    const softHandle = world.createSprite({
      image: 'assets/sprites/bird_hero.svg',
      nature: 'softbody',
      position: { x: 420, y: 180 },
      width: 100,
      height: 100,
      meshCols: 4,
      meshRows: 4,
      rigidness: 0.25,
      pinnedIndices: [0, 3],
    });
    assert.ok(softHandle.softBody);
    assert.equal(softHandle.softBody.meshTriangles.length, 18);
    assert.ok(softHandle.softBody.nodes[0].uv);
    assert.equal(softHandle.updateMeshNode(1, { x: 420, y: 155 }), true);
    softHandle.setRigidness(0.85);
    assert.equal(softHandle.softBody.rigidness, 0.85);

    const ragHandle = world.createSprite({
      image: 'assets/sprites/bird_hero.svg',
      nature: 'ragdoll',
      position: { x: 640, y: 180 },
      skeletonPreset: 'frontViewHuman11',
      rigidness: 0.5,
    });
    assert.ok(ragHandle.ragdoll);
    assert.ok(ragHandle.ragdoll.bones.length === 11);
    assert.ok(ragHandle.warnings.length >= 1, 'Expected honest rigging note for single flat image');
  } finally {
    cleanup();
  }
});

test('Export compatibility: standalone alpha-engine library includes new subsystems and main.ts wires alphaConsole', () => {
  const pkg = buildStandaloneAlphaLibrary(REPO_ROOT);
  assert.ok(pkg.indexExportNames.includes('AlphaConsole'));
  assert.ok(pkg.indexExportNames.includes('DestructionManager'));
  assert.ok(pkg.indexExportNames.includes('FluidSimulator'));
  assert.ok(pkg.indexExportNames.includes('buildSpriteEntity'));
  assert.ok('alpha-engine/dist/destruction.js' in pkg.files);
  assert.ok('alpha-engine/dist/fluid.js' in pkg.files);
  assert.ok('alpha-engine/dist/nature.js' in pkg.files);
  assert.ok('alpha-engine/dist/console.js' in pkg.files);

  const mainTs = generateStandaloneMainTs({
    projectName: 'Test Game',
    scenes: [
      {
        id: 'main',
        name: 'Main',
        path: 'scripts/main.ts',
        dir: 'scripts',
        importPath: './scenes/main.ts',
        distPath: './scenes/main.js',
        isDefault: true,
      },
    ],
    assetPaths: [],
  });
  assert.ok(mainTs.includes('alphaConsole'));
  assert.ok(mainTs.includes('installGlobalConsole'));
  assert.ok(mainTs.includes('detachGlobalErrorHandlers'));
  assert.ok(mainTs.includes('alpha-ui-overlay'));

  const indexHtml = generateProjectIndexHtml('Test Game', 'scripts/main.ts');
  assert.ok(indexHtml.includes('id="alpha-ui-overlay"'));
  assert.ok(!indexHtml.includes('type="color"'));
  assert.ok(!indexHtml.toLowerCase().includes('background color'));
  assert.ok(!indexHtml.includes('data-alpha-tool'));
  assert.ok(!indexHtml.includes('id="btn-play"'));
});

test('Unlimited defaults, World HTML5 overlay API, and HTML5/React preset integrity', async () => {
  const pkg = buildStandaloneAlphaLibrary(REPO_ROOT);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alpha-systems-unlimited-'));
  try {
    materializeTextFiles(tmpDir, pkg.files);
    const alpha = await import(pathToFileURL(path.join(tmpDir, 'alpha-engine/dist/index.js')).href);
    const presetsMod = await import(pathToFileURL(path.join(tmpDir, 'alpha-engine/dist/presets.js')).href);
    const { AlphaConsole, World } = alpha;
    const { ALPHA_PRESETS } = presetsMod;

    // Default console, fluid, destruction, and particle caps are Infinity (unlimited)
    const unlimitedConsole = new AlphaConsole();
    assert.equal(unlimitedConsole.getMaxEntries(), Number.POSITIVE_INFINITY);
    for (let i = 0; i < 650; i++) {
      unlimitedConsole.log(`unlimited ${i}`);
    }
    assert.equal(unlimitedConsole.getEntries().length, 650);

    const world = new World({ width: 900, height: 540 });
    assert.equal(world.fluid.maxParticles, Number.POSITIVE_INFINITY);
    assert.equal(world.destruction.maxFragments, Number.POSITIVE_INFINITY);
    assert.equal(world.destruction.maxEventHistory, Number.POSITIVE_INFINITY);
    assert.equal(world.particles.maxParticles, Number.POSITIVE_INFINITY);

    // Passing 0 or negative also selects unlimited mode
    world.fluid.setMaxParticles(0);
    assert.equal(world.fluid.maxParticles, Number.POSITIVE_INFINITY);
    unlimitedConsole.setMaxEntries(0);
    assert.equal(unlimitedConsole.getMaxEntries(), Number.POSITIVE_INFINITY);

    // world.mountHTML / clearHTML / listener lifecycle
    let changes = 0;
    const unsub = world.onHTMLOverlayChange(() => {
      changes++;
    });
    const dispose = world.mountHTML('<button>Launch</button>');
    assert.equal(world.getHTMLOverlays().length, 1);
    assert.equal(changes, 1);
    dispose();
    assert.equal(world.getHTMLOverlays().length, 0);
    assert.equal(changes, 2);
    world.mountHTML('<dialog open>Hi</dialog>');
    world.clearEntities();
    assert.equal(world.getHTMLOverlays().length, 0);
    unsub();

    // HTML5 + React + Math preset exists and builds cleanly without DOM in Node
    const uiPreset = ALPHA_PRESETS.find((p: { id: string }) => p.id === 'html5_react_ui_lab');
    assert.ok(uiPreset, 'Expected html5_react_ui_lab preset');
    const built = uiPreset.build();
    assert.ok(built.world instanceof World);
    assert.ok(built.world.rigidBodies.length >= 6);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('World.mode: supports landscape and portrait orientation defaults, runtime switching, and standalone template layout', async () => {
  const pkg = buildStandaloneAlphaLibrary(REPO_ROOT);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alpha-mode-test-'));
  try {
    materializeTextFiles(tmpDir, pkg.files);
    const alpha = await import(pathToFileURL(path.join(tmpDir, 'alpha-engine/dist/index.js')).href);
    const { World, getSafeWorldMode, normalizeWorldMode, ensureWorldCompatibility } = alpha;

    const landscapeWorld = new World();
    assert.equal(landscapeWorld.getMode(), 'landscape');
    assert.equal(landscapeWorld.mode, 'landscape');
    assert.equal(landscapeWorld.getPhysicsBounds().width, 900);
    assert.equal(landscapeWorld.getPhysicsBounds().height, 560);

    const portraitWorld = new World({ mode: 'portrait' });
    assert.equal(portraitWorld.getMode(), 'portrait');
    assert.equal(portraitWorld.mode, 'portrait');
    assert.equal(portraitWorld.getPhysicsBounds().width, 540);
    assert.equal(portraitWorld.getPhysicsBounds().height, 900);

    portraitWorld.setMode('landscape');
    assert.equal(portraitWorld.getMode(), 'landscape');
    portraitWorld.setMode('portrait');
    assert.equal(getSafeWorldMode(portraitWorld), 'portrait');

    assert.equal(normalizeWorldMode('PORTRAIT'), 'portrait');
    assert.equal(normalizeWorldMode('unknown', 'portrait'), 'portrait');

    const legacyObj: Record<string, unknown> = { mode: 'portrait' };
    ensureWorldCompatibility(legacyObj);
    assert.equal(typeof legacyObj.getMode, 'function');
    assert.equal((legacyObj.getMode as () => string)(), 'portrait');

    const mainTs = generateStandaloneMainTs({
      projectName: 'Portrait Game',
      scenes: [
        {
          id: 'main',
          name: 'Main',
          path: 'scripts/main.ts',
          dir: 'scripts',
          importPath: './scenes/main.ts',
          distPath: './scenes/main.js',
          isDefault: true,
        },
      ],
      assetPaths: [],
    });
    assert.ok(mainTs.includes('getSafeWorldMode'));
    assert.ok(mainTs.includes("worldMode === 'portrait'"));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Alpha Monaco support: runAlphaCodeCorrections fixes missing imports, unexported build, World.mode synonyms, and isBullet', () => {
  const broken = [
    'function build() {',
    "  const world = new World({ orientation: 'vertical' });",
    '  world.createBody({',
    "    shape: 'circle',",
    '    position: new Vec2(100, 120),',
    '    isBullet: true,',
    '  });',
    '  function HUD() {',
    '    const [n, setN] = useState(0);',
    '    return <button onClick={() => setN(n + 1)}>{n}</button>;',
    '  }',
    '  return { world, ui: HUD };',
    '}',
  ].join('\n');

  const res = runAlphaCodeCorrections(broken);
  assert.equal(res.changed, true);
  assert.ok(res.code.includes("import { World, Vec2 } from 'alpha';"));
  assert.ok(res.code.includes("import { useState } from 'react';"));
  assert.ok(res.code.includes('export function build()'));
  assert.ok(res.code.includes("mode: 'portrait'"));
  assert.ok(res.code.includes('bullet: true'));
  assert.ok(!res.code.includes('isBullet:'));
});

