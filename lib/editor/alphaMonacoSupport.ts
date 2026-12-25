import type * as Monaco from 'monaco-editor';

export interface AlphaCodeSnippet {
  id: string;
  label: string;
  description: string;
  prefix: string;
  /** Monaco tab-stop snippet body (used in Monaco autocomplete) */
  body: string;
  /** Plain text body (used when inserting directly from toolbar dropdown) */
  plainText: string;
}

export interface AlphaCodeCorrectionResult {
  code: string;
  fixesApplied: string[];
  changed: boolean;
}

export const ALPHA_MONACO_THEME_ID = 'alpha-night';

/** Mirror server-side TSX detection so Monaco switches cleanly between .ts and .tsx models. */
export function containsJsxSyntax(code: string): boolean {
  const withoutComments = code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  if (/<\s*>\s*[\s\S]*?<\s*\/\s*>/.test(withoutComments)) return true;
  if (/<\/[A-Za-z][A-Za-z0-9._-]*\s*>/.test(withoutComments)) return true;
  if (/<[A-Za-z][A-Za-z0-9._-]*(?:\s+[^<>]*?)?\/>/.test(withoutComments)) return true;
  return false;
}

export const ALPHA_CODE_SNIPPETS: AlphaCodeSnippet[] = [
  {
    id: 'build-landscape',
    label: 'World (Landscape)',
    description: 'Standard landscape World with build() export',
    prefix: 'alpha-world',
    body: [
      "import { World } from 'alpha';",
      '',
      'export function build() {',
      '  const world = new World({',
      "    mode: '${1|landscape,portrait|}',",
      '    width: ${2:900},',
      '    height: ${3:560},',
      '    gravity: { x: 0, y: ${4:480} },',
      '  });',
      '',
      '  world.createBody({',
      "    type: 'dynamic',",
      "    shape: 'box',",
      '    position: { x: ${5:450}, y: ${6:140} },',
      '    width: 48,',
      '    height: 48,',
      "    color: '#38BDF8',",
      '  });',
      '',
      '  return { world };',
      '}',
    ].join('\n'),
    plainText: [
      "import { World } from 'alpha';",
      '',
      'export function build() {',
      '  const world = new World({',
      "    mode: 'landscape',",
      '    width: 900,',
      '    height: 560,',
      '    gravity: { x: 0, y: 480 },',
      '  });',
      '',
      '  world.createBody({',
      "    type: 'dynamic',",
      "    shape: 'box',",
      '    position: { x: 450, y: 140 },',
      '    width: 48,',
      '    height: 48,',
      "    color: '#38BDF8',",
      '  });',
      '',
      '  return { world };',
      '}',
    ].join('\n'),
  },
  {
    id: 'build-portrait',
    label: 'World (Portrait)',
    description: 'Vertical portrait World (540x900) for mobile / arcade scenes',
    prefix: 'alpha-portrait',
    body: [
      "import { World } from 'alpha';",
      '',
      'export function build() {',
      '  const world = new World({',
      "    mode: 'portrait',",
      '    gravity: { x: 0, y: ${1:520} },',
      "    backgroundColor: '${2:#0B111E}',",
      '  });',
      '',
      '  world.createBody({',
      "    type: 'static',",
      "    shape: 'box',",
      '    position: { x: 270, y: 840 },',
      '    width: 420,',
      '    height: 22,',
      "    color: '#334155',",
      '  });',
      '',
      '  return { world };',
      '}',
    ].join('\n'),
    plainText: [
      "import { World } from 'alpha';",
      '',
      'export function build() {',
      '  const world = new World({',
      "    mode: 'portrait',",
      '    gravity: { x: 0, y: 520 },',
      "    backgroundColor: '#0B111E',",
      '  });',
      '',
      '  world.createBody({',
      "    type: 'static',",
      "    shape: 'box',",
      '    position: { x: 270, y: 840 },',
      '    width: 420,',
      '    height: 22,',
      "    color: '#334155',",
      '  });',
      '',
      '  return { world };',
      '}',
    ].join('\n'),
  },
  {
    id: 'alpha-game',
    label: 'AlphaGame Loop',
    description: 'Interactive game loop with pointer, keyboard, update, and HUD render',
    prefix: 'alpha-game',
    body: [
      'const game = world.createGame({',
      "  title: '${1:My Alpha Game}',",
      "  controlsHint: '${2:Space or Click to act}',",
      '  onPointerDown({ position }) {',
      '    $0',
      '  },',
      '  onUpdate(dt, input, g) {',
      "    if (input.wasKeyPressed('Space')) {",
      '      g.score += 1;',
      '    }',
      '  },',
      '  onRender(ctx, g) {',
      "    ctx.fillStyle = '#F8FAFC';",
      "    ctx.font = 'bold 16px monospace';",
      '    ctx.fillText(`Score: \\${g.score}`, 18, 28);',
      '  },',
      '});',
    ].join('\n'),
    plainText: [
      'const game = world.createGame({',
      "  title: 'My Alpha Game',",
      "  controlsHint: 'Space or Click to act',",
      '  onPointerDown({ position }) {',
      '    // Handle click/tap',
      '  },',
      '  onUpdate(dt, input, g) {',
      "    if (input.wasKeyPressed('Space')) {",
      '      g.score += 1;',
      '    }',
      '  },',
      '  onRender(ctx, g) {',
      "    ctx.fillStyle = '#F8FAFC';",
      "    ctx.font = 'bold 16px monospace';",
      '    ctx.fillText(`Score: ${g.score}`, 18, 28);',
      '  },',
      '});',
    ].join('\n'),
  },
  {
    id: 'rigid-body',
    label: 'Rigid Body',
    description: 'Spawn a dynamic/static/sensor body with rigidness and sprite support',
    prefix: 'alpha-body',
    body: [
      'const ${1:body} = world.createBody({',
      "  type: '${2|dynamic,static,kinematic,sensor|}',",
      "  shape: '${3|box,circle,capsule,polygon|}',",
      '  position: { x: ${4:450}, y: ${5:200} },',
      '  width: ${6:54},',
      '  height: ${7:54},',
      '  rigidness: ${8:0.85},',
      '  restitution: ${9:0.35},',
      "  color: '${10:#38BDF8}',",
      '});',
    ].join('\n'),
    plainText: [
      'const body = world.createBody({',
      "  type: 'dynamic',",
      "  shape: 'box',",
      '  position: { x: 450, y: 200 },',
      '  width: 54,',
      '  height: 54,',
      '  rigidness: 0.85,',
      '  restitution: 0.35,',
      "  color: '#38BDF8',",
      '});',
    ].join('\n'),
  },
  {
    id: 'soft-blob',
    label: 'Soft Body Blob',
    description: 'Pressurized soft-body membrane (Boyle ideal gas pressure)',
    prefix: 'alpha-blob',
    body: [
      'const ${1:blob} = world.addSoftBody({',
      "  mode: 'blob',",
      '  position: { x: ${2:450}, y: ${3:200} },',
      '  radius: ${4:48},',
      '  segments: ${5:18},',
      '  pressure: ${6:230},',
      '  rigidness: ${7:0.45},',
      "  color: '${8:#F59E0B}',",
      '});',
    ].join('\n'),
    plainText: [
      'const blob = world.addSoftBody({',
      "  mode: 'blob',",
      '  position: { x: 450, y: 200 },',
      '  radius: 48,',
      '  segments: 18,',
      '  pressure: 230,',
      '  rigidness: 0.45,',
      "  color: '#F59E0B',",
      '});',
    ].join('\n'),
  },
  {
    id: 'destructible',
    label: 'Destructible Body',
    description: 'Make a rigid body fracture into convex shards on impact',
    prefix: 'alpha-destruct',
    body: [
      'world.destruction.makeDestructible(${1:targetBody}, {',
      '  maxHealth: ${2:80},',
      '  damageThreshold: ${3:90},',
      '  fragmentCount: ${4:5},',
      '  fragmentLife: ${5:10},',
      '  shatterImpulse: ${6:110},',
      '});',
    ].join('\n'),
    plainText: [
      'world.destruction.makeDestructible(targetBody, {',
      '  maxHealth: 80,',
      '  damageThreshold: 90,',
      '  fragmentCount: 5,',
      '  fragmentLife: 10,',
      '  shatterImpulse: 110,',
      '});',
    ].join('\n'),
  },
  {
    id: 'sph-fluid',
    label: 'SPH Fluid',
    description: '2D SPH liquid container + emitter + fluid block',
    prefix: 'alpha-fluid',
    body: [
      'world.fluid.addContainer({ x: ${1:80}, y: ${2:260}, width: ${3:340}, height: ${4:240} });',
      "world.fluid.spawnBlock(${5:150}, ${6:290}, 8, 6, 15, '#38BDF8');",
      'world.fluid.addEmitter({',
      '  x: ${7:240},',
      '  y: ${8:120},',
      '  direction: { x: 0.1, y: 1 },',
      '  speed: 210,',
      '  rate: 24,',
      '});',
    ].join('\n'),
    plainText: [
      'world.fluid.addContainer({ x: 80, y: 260, width: 340, height: 240 });',
      "world.fluid.spawnBlock(150, 290, 8, 6, 15, '#38BDF8');",
      'world.fluid.addEmitter({',
      '  x: 240,',
      '  y: 120,',
      '  direction: { x: 0.1, y: 1 },',
      '  speed: 210,',
      '  rate: 24,',
      '});',
    ].join('\n'),
  },
  {
    id: 'nature-sprite',
    label: 'Image-to-Physics Sprite',
    description: 'Turn any image into rigid, softbody UV mesh, or ragdoll physics',
    prefix: 'alpha-sprite',
    body: [
      'const ${1:spriteObj} = world.createSprite({',
      "  image: '${2:assets/sprites/bird_hero.svg}',",
      "  nature: '${3|rigid,softbody,ragdoll|}',",
      '  position: { x: ${4:450}, y: ${5:200} },',
      '  width: ${6:96},',
      '  height: ${7:96},',
      '  rigidness: ${8:0.45},',
      '});',
    ].join('\n'),
    plainText: [
      'const spriteObj = world.createSprite({',
      "  image: 'assets/sprites/bird_hero.svg',",
      "  nature: 'softbody',",
      '  position: { x: 450, y: 200 },',
      '  width: 96,',
      '  height: 96,',
      '  rigidness: 0.45,',
      '});',
    ].join('\n'),
  },
  {
    id: 'ink-puppet',
    label: 'Ink & Bones Puppet',
    description: 'Attach a stylized hierarchical skeletal rig to a physics body',
    prefix: 'alpha-puppet',
    body: [
      'const ${1:puppet} = createInkPuppet(world, ${2:spec}, {',
      '  position: { x: ${3:450}, y: ${4:260} },',
      '  scale: ${5:2},',
      "  initialClip: '${6:idle}',",
      '  attachToBody: ${7:true},',
      '});',
    ].join('\n'),
    plainText: [
      'const puppet = createInkPuppet(world, spec, {',
      '  position: { x: 450, y: 260 },',
      '  scale: 2,',
      "  initialClip: 'idle',",
      '  attachToBody: true,',
      '});',
    ].join('\n'),
  },
  {
    id: 'collision-audio',
    label: 'Collision Audio',
    description: 'Play sound automatically when bodies collide above minSpeed',
    prefix: 'alpha-audio',
    body: [
      "world.playAudioOnCollision('${1:assets/sounds/coin.wav}', {",
      '  bodyA: ${2:heroBody},',
      '  minSpeed: ${3:80},',
      '  volume: ${4:0.75},',
      '  cooldownMs: ${5:120},',
      '});',
    ].join('\n'),
    plainText: [
      "world.playAudioOnCollision('assets/sounds/coin.wav', {",
      '  bodyA: heroBody,',
      '  minSpeed: 80,',
      '  volume: 0.75,',
      '  cooldownMs: 120,',
      '});',
    ].join('\n'),
  },
  {
    id: 'react-overlay',
    label: 'React HUD Overlay',
    description: 'Render live React JSX controls over the physics canvas',
    prefix: 'alpha-ui',
    body: [
      'function Overlay() {',
      '  const [count, setCount] = useState(0);',
      '  return (',
      '    <div style={{ padding: 14, color: "#F8FAFC", fontFamily: "system-ui" }}>',
      '      <button',
      '        type="button"',
      '        onClick={() => setCount((c) => c + 1)}',
      '        style={{ padding: "6px 12px", borderRadius: 6, background: "#0EA5E9", color: "#082F49", fontWeight: 700, border: "none", cursor: "pointer" }}',
      '      >',
      '        Count: {count}',
      '      </button>',
      '    </div>',
      '  );',
      '}',
      'return { world, ui: Overlay };',
    ].join('\n'),
    plainText: [
      'function Overlay() {',
      '  const [count, setCount] = useState(0);',
      '  return (',
      '    <div style={{ padding: 14, color: "#F8FAFC", fontFamily: "system-ui" }}>',
      '      <button',
      '        type="button"',
      '        onClick={() => setCount((c) => c + 1)}',
      '        style={{ padding: "6px 12px", borderRadius: 6, background: "#0EA5E9", color: "#082F49", fontWeight: 700, border: "none", cursor: "pointer" }}',
      '      >',
      '        Count: {count}',
      '      </button>',
      '    </div>',
      '  );',
      '}',
      'return { world, ui: Overlay };',
    ].join('\n'),
  },
];

/** Known public symbols exported by the 'alpha' package for missing-import auto-fix. */
const KNOWN_ALPHA_EXPORTS = [
  'World',
  'AlphaGame',
  'Vec2',
  'Vector2',
  'Mat2',
  'RigidBody',
  'SoftBody',
  'Joint',
  'AlphaWindow',
  'ParticleSystem',
  'AlphaConsole',
  'alphaConsole',
  'InkPuppetRig',
  'InkAndBones',
  'Ragdoll',
  'Gun',
  'Skeletons',
  'AnimationController',
  'PartAnimationTrack',
  'FluentAnimator',
  'DestructionManager',
  'FluidSimulator',
  'CanvasRenderer2D',
  'createInkPuppet',
  'createRagdoll',
  'createChain',
  'createSpinner',
  'createGun',
  'createWheeledVehicle',
  'createTerrainChain',
  'createNGonBody',
  'createRegularPolygonVertices',
  'createBoxVertices',
  'createInputState',
  'createLaw',
  'createGravityLaw',
  'createOrbitalGravityLaw',
  'createFrictionAndDragLaw',
  'createSpeedLimitLaw',
  'createPressureAndBuoyancyLaw',
  'createForceFieldLaw',
  'createWindowBoundaryLaw',
  'createLiftLaw',
  'createMagnusLaw',
  'createAerodynamicPitchLaw',
  'createWindAndTurbulenceLaw',
  'createElectrostaticLaw',
  'createMagneticLorentzLaw',
  'createCentrifugalLaw',
  'createHarmonicAnchorLaw',
  'createBox',
  'createCircle',
  'createCapsule',
  'createPolygon',
  'createSoftBlob',
  'createSoftGrid',
  'createSoftRope',
  'createVortex',
  'createAttractor',
  'createRepulsor',
  'createDirectionalField',
  'createFluidRegion',
  'createParticles',
  'explodeAt',
  'spawnToolObject',
  'spawn',
  'buildSpriteEntity',
  'extractColliderFromImageData',
  'generateEditableSoftMesh',
  'playAudio',
  'stopAudio',
  'stopAllAudio',
  'preloadAudio',
  'loadImage',
  'registerAssets',
  'listAssets',
  'resolveAsset',
  'audio',
  'animate',
  'fixTilt',
  'fixAngle',
  'deg',
  'rad',
  'toDegrees',
  'clamp',
  'mountAlpha',
] as const;

const KNOWN_REACT_HOOKS = ['useState', 'useEffect', 'useRef', 'useMemo', 'useCallback'] as const;

function stripCommentsAndStringsForIdentifierScan(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, '')
    .replace(/(["'`])(?:\\.|(?!\1)[^\\\n])*\1/g, '""');
}

function collectDeclaredIdentifiers(strippedSource: string): Set<string> {
  const declared = new Set<string>();
  const importRegex = /import\s+(?:type\s+)?([\s\S]*?)\s+from\s+["'][^"']+["']/g;
  let match: RegExpExecArray | null;
  while ((match = importRegex.exec(strippedSource)) !== null) {
    const clause = match[1] ?? '';
    for (const tok of clause.matchAll(/\b([A-Za-z_$][\w$]*)\b/g)) {
      const id = tok[1];
      if (id !== 'as' && id !== 'type') {
        declared.add(id);
      }
    }
  }
  const declRegex =
    /\b(?:const|let|var|function|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)\b/g;
  while ((match = declRegex.exec(strippedSource)) !== null) {
    declared.add(match[1]);
  }
  return declared;
}

function insertOrMergeNamedImport(
  code: string,
  moduleName: string,
  namesToAdd: string[]
): string {
  if (namesToAdd.length === 0) return code;
  const escaped = moduleName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const namedRe = new RegExp(
    `import\\s*\\{([\\s\\S]*?)\\}\\s*from\\s*['"]${escaped}['"]\\s*;?`
  );
  const match = namedRe.exec(code);
  if (match) {
    const existingRaw = match[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const existingNames = new Set(
      existingRaw.map((item) => item.split(/\s+as\s+/)[0]?.replace(/^type\s+/, '').trim())
    );
    const merged = [...existingRaw];
    for (const sym of namesToAdd) {
      if (!existingNames.has(sym)) {
        merged.push(sym);
      }
    }
    const replacement =
      merged.length <= 4
        ? `import { ${merged.join(', ')} } from '${moduleName}';`
        : `import {\n  ${merged.join(',\n  ')},\n} from '${moduleName}';`;
    return code.slice(0, match.index) + replacement + code.slice(match.index + match[0].length);
  }

  const line =
    namesToAdd.length <= 4
      ? `import { ${namesToAdd.join(', ')} } from '${moduleName}';\n`
      : `import {\n  ${namesToAdd.join(',\n  ')},\n} from '${moduleName}';\n`;
  return `${line}${code}`;
}

/**
 * Applies deterministic, safe Alpha Engine code corrections:
 * - Inserts missing `alpha` and `react` hook imports
 * - Ensures top-level `function build(` is exported
 * - Fixes `orientation` -> `mode`, `'vertical'` -> `'portrait'`, `'horizontal'` -> `'landscape'`
 * - Fixes `isBullet:` -> `bullet:` on RigidBody configs
 */
export function runAlphaCodeCorrections(source: string): AlphaCodeCorrectionResult {
  let next = source;
  const fixesApplied: string[] = [];

  if (
    /(^|\n)function\s+build\s*\(/.test(next) &&
    !/\bexport\s+(?:default\s+)?function\s+build\s*\(/.test(next)
  ) {
    next = next.replace(/(^|\n)function\s+build\s*\(/, '$1export function build(');
    fixesApplied.push('Added `export` to `function build()`');
  }

  const nextWorldOrientation = next.replace(
    /(new\s+World\s*\(\s*\{[\s\S]*?)(\borientation\b)(\s*:)/g,
    '$1mode$3'
  );
  if (nextWorldOrientation !== next) {
    next = nextWorldOrientation;
    fixesApplied.push("Renamed WorldConfig `orientation` to `mode`");
  }

  const nextPropOrientation = next.replace(/\bworld\.orientation\b/g, 'world.mode');
  if (nextPropOrientation !== next) {
    next = nextPropOrientation;
    fixesApplied.push('Updated `world.orientation` to `world.mode`');
  }

  const nextModeVals = next
    .replace(/(mode\s*:\s*)(['"])vertical\2/g, "$1'portrait'")
    .replace(/(mode\s*:\s*)(['"])horizontal\2/g, "$1'landscape'")
    .replace(/(setMode\s*\(\s*)(['"])vertical\2/g, "$1'portrait'")
    .replace(/(setMode\s*\(\s*)(['"])horizontal\2/g, "$1'landscape'");
  if (nextModeVals !== next) {
    next = nextModeVals;
    fixesApplied.push("Normalized orientation value to `'portrait'` / `'landscape'`");
  }

  const nextBullet = next.replace(/\bisBullet\s*:/g, 'bullet:');
  if (nextBullet !== next) {
    next = nextBullet;
    fixesApplied.push('Fixed `isBullet` property to `bullet`');
  }

  const stripped = stripCommentsAndStringsForIdentifierScan(next);
  const declared = collectDeclaredIdentifiers(stripped);

  const missingReactHooks = KNOWN_REACT_HOOKS.filter((hook) => {
    if (declared.has(hook)) return false;
    return new RegExp(`(?<!\\.)\\b${hook}\\s*\\(`).test(stripped);
  });

  if (missingReactHooks.length > 0) {
    next = insertOrMergeNamedImport(next, 'react', [...missingReactHooks]);
    fixesApplied.push(`Added React hook import(s): ${missingReactHooks.join(', ')}`);
  }

  const hasNamespaceAlphaImport = /import\s+\*\s+as\s+[A-Za-z_$][\w$]*\s+from\s+['"]alpha['"]/.test(
    stripped
  );
  if (!hasNamespaceAlphaImport) {
    const missingAlpha = KNOWN_ALPHA_EXPORTS.filter((sym) => {
      if (declared.has(sym)) return false;
      return new RegExp(`(?<!\\.)\\b${sym}\\b`).test(stripped);
    });

    if (missingAlpha.length > 0) {
      next = insertOrMergeNamedImport(next, 'alpha', [...missingAlpha]);
      fixesApplied.push(`Added Alpha import(s): ${missingAlpha.join(', ')}`);
    }
  }

  return {
    code: next,
    fixesApplied,
    changed: next !== source,
  };
}

/** Ambient TypeScript declaration bundle injected into Monaco so IntelliSense matches Alpha runtime 1:1. */
export const ALPHA_MONACO_AMBIENT_DTS = `
declare module 'alpha' {
  export type WorldOrientationMode = 'landscape' | 'portrait';
  export type BodyShapeType = 'circle' | 'box' | 'polygon' | 'capsule' | 'segment';
  export type BodyTypeOption = 'dynamic' | 'static' | 'kinematic' | 'sensor';
  export type SoftBodyMode = 'blob' | 'grid' | 'rope';
  export type WindowWallMode = 'solid' | 'wrap' | 'open';
  export type ForceFieldType = 'radial' | 'vortex' | 'directional' | 'drag';
  export type JointType = 'distance' | 'spring' | 'pin' | 'revolute' | 'prismatic' | 'weld' | 'wheel' | 'motor' | 'mouse';
  export type NatureMode = 'rigid' | 'softbody' | 'ragdoll';
  export type GameStatus = 'ready' | 'playing' | 'won' | 'lost' | 'paused';

  export interface IVec2 { x: number; y: number; }
  export type IVector2 = IVec2;

  export class Vec2 implements IVec2 {
    x: number;
    y: number;
    constructor(x?: number, y?: number);
    static zero(): Vec2;
    static add(a: IVec2, b: IVec2): Vec2;
    static sub(a: IVec2, b: IVec2): Vec2;
    static scale(v: IVec2, s: number): Vec2;
    static dot(a: IVec2, b: IVec2): number;
    static cross(a: IVec2, b: IVec2): number;
    static dist(a: IVec2, b: IVec2): number;
    clone(): Vec2;
    set(x: number, y: number): this;
    copy(v: IVec2): this;
    add(v: IVec2): this;
    sub(v: IVec2): this;
    scale(s: number): this;
    len(): number;
    lenSq(): number;
    normalize(): this;
    perp(): Vec2;
    rotate(angleRad: number): Vec2;
  }
  export const Vector2: typeof Vec2;

  export interface SpriteConfig {
    src: string;
    width?: number;
    height?: number;
    scale?: number;
    scaleX?: number;
    scaleY?: number;
    offsetX?: number;
    offsetY?: number;
    rotationOffset?: number;
    flipX?: boolean;
    flipY?: boolean;
    opacity?: number;
    fit?: 'stretch' | 'contain' | 'cover';
    hideShape?: boolean;
  }

  export interface BackgroundImageConfig {
    src: string;
    fit?: 'cover' | 'contain' | 'stretch' | 'tile';
    opacity?: number;
    tint?: string;
    offsetX?: number;
    offsetY?: number;
    scale?: number;
  }

  export interface RigidBodyConfig {
    id?: string;
    label?: string;
    shape: BodyShapeType;
    position: IVec2;
    velocity?: IVec2;
    angle?: number;
    angularVelocity?: number;
    radius?: number;
    length?: number;
    p1?: IVec2;
    p2?: IVec2;
    width?: number;
    height?: number;
    vertices?: IVec2[];
    mass?: number;
    isStatic?: boolean;
    isSensor?: boolean;
    fixedRotation?: boolean;
    bullet?: boolean;
    enableSleep?: boolean;
    friction?: number;
    staticFriction?: number;
    restitution?: number;
    density?: number;
    linearDamping?: number;
    angularDamping?: number;
    gravityScale?: number;
    rigidness?: number;
    layer?: number;
    mask?: number;
    groupIndex?: number;
    color?: string;
    strokeColor?: string;
    sprite?: string | SpriteConfig;
    windowId?: string;
    userData?: Record<string, unknown>;
  }

  export interface CreateBodyConfig extends Partial<Omit<RigidBodyConfig, 'shape' | 'position'>> {
    type?: BodyTypeOption;
    shape?: BodyShapeType;
    position?: IVec2;
  }

  export class RigidBody {
    id: string;
    label?: string;
    shape: BodyShapeType;
    position: Vec2;
    velocity: Vec2;
    angle: number;
    angularVelocity: number;
    mass: number;
    isStatic: boolean;
    isSensor: boolean;
    rigidness: number;
    restitution: number;
    friction: number;
    color: string;
    userData: Record<string, unknown>;
    applyForce(force: IVec2, worldPoint?: IVec2): void;
    applyImpulse(impulse: IVec2, worldPoint?: IVec2): void;
    applyTorque(torque: number): void;
    setPosition(pos: IVec2): void;
    setVelocity(vel: IVec2): void;
    setAngle(rad: number): void;
    setStatic(isStatic: boolean): void;
    setSensor(isSensor: boolean): void;
    setRigidness(r: number): void;
    setSprite(sprite: string | SpriteConfig | null): void;
    wakeUp(): void;
    sleep(): void;
    worldToLocal(pt: IVec2): Vec2;
    localToWorld(pt: IVec2): Vec2;
    playAudioOnCollision(world: World, src: string, options?: CollisionAudioOptions): () => void;
  }

  export interface SoftBodyConfig {
    id?: string;
    label?: string;
    mode: SoftBodyMode;
    position: IVec2;
    radius?: number;
    segments?: number;
    cols?: number;
    rows?: number;
    spacing?: number;
    length?: number;
    nodeMass?: number;
    nodeRadius?: number;
    stiffness?: number;
    damping?: number;
    pressure?: number;
    rigidness?: number;
    tearThreshold?: number;
    pinnedIndices?: number[];
    sprite?: string | SpriteConfig;
    color?: string;
    strokeColor?: string;
    windowId?: string;
  }

  export class SoftBody {
    id: string;
    mode: SoftBodyMode;
    stiffness: number;
    damping: number;
    pressure: number;
    rigidness: number;
    nodes: Array<{ position: Vec2; velocity: Vec2; force: Vec2; mass: number; pinned: boolean }>;
    setRigidness(r: number): void;
    setSprite(sprite: string | SpriteConfig | null): void;
  }

  export interface JointConfig {
    id?: string;
    type: JointType;
    bodyA: RigidBody;
    bodyB?: RigidBody | null;
    localAnchorA?: IVec2;
    localAnchorB?: IVec2;
    worldPoint?: IVec2;
    target?: IVec2;
    length?: number;
    stiffness?: number;
    damping?: number;
    enableSpring?: boolean;
    hertz?: number;
    dampingRatio?: number;
    collideConnected?: boolean;
    enableMotor?: boolean;
    motorSpeed?: number;
    maxMotorTorque?: number;
    enableLimit?: boolean;
    lowerAngle?: number;
    upperAngle?: number;
    axis?: IVec2;
    lowerTranslation?: number;
    upperTranslation?: number;
    rigidness?: number;
    color?: string;
  }

  export class Joint {
    id: string;
    type: JointType;
    bodyA: RigidBody;
    bodyB: RigidBody | null;
    motorSpeed: number;
    enableMotor: boolean;
  }

  export interface AlphaWindow {
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    wallMode: WindowWallMode;
    size: string;
    setSize(size: string | number): void;
    containsPoint(pt: IVec2): boolean;
  }

  export interface ForceFieldConfig {
    label?: string;
    type: ForceFieldType;
    position: IVec2;
    radius: number;
    strength: number;
    direction?: IVec2;
    falloff?: 0 | 1 | 2;
    enabled?: boolean;
    color?: string;
  }

  export interface FluidRegionConfig {
    label?: string;
    x: number;
    y: number;
    width: number;
    height: number;
    density: number;
    viscosity: number;
    flowVelocity?: IVec2;
    color?: string;
  }

  export interface AudioPlayOptions {
    volume?: number;
    rate?: number;
    loop?: boolean;
    cooldownMs?: number;
    id?: string;
  }

  export interface CollisionAudioOptions extends AudioPlayOptions {
    minSpeed?: number;
    bodyA?: RigidBody | string;
    bodyB?: RigidBody | string;
    beginOnly?: boolean;
  }

  export interface ConditionalAudioOptions extends AudioPlayOptions {
    edgeTrigger?: boolean;
  }

  export interface CollisionEvent {
    bodyA: RigidBody;
    bodyB: RigidBody;
    normal: Vec2;
    penetration: number;
    relativeSpeed: number;
  }

  export interface SensorEvent {
    sensorBody: RigidBody;
    visitorBody: RigidBody;
  }

  export interface GameInputState {
    keysDown: Set<string>;
    keysPressed: Set<string>;
    keysReleased: Set<string>;
    pointer: Vec2;
    pointerDown: boolean;
    pointerJustPressed: boolean;
    pointerJustReleased: boolean;
    isKeyDown(code: string): boolean;
    wasKeyPressed(code: string): boolean;
    wasKeyReleased(code: string): boolean;
  }

  export interface AlphaGameConfig {
    title: string;
    subtitle?: string;
    controlsHint?: string;
    initialStatus?: GameStatus;
    onUpdate?: (dt: number, input: GameInputState, game: AlphaGame) => void;
    onRender?: (ctx: CanvasRenderingContext2D, game: AlphaGame) => void;
    onReset?: (game: AlphaGame) => void;
    onKeyDown?: (event: { key: string; code: string; repeat: boolean; input: GameInputState; game: AlphaGame }) => void;
    onKeyUp?: (event: { key: string; code: string; repeat: boolean; input: GameInputState; game: AlphaGame }) => void;
    onPointerDown?: (event: { position: Vec2; button: number; pointerType: string; input: GameInputState; game: AlphaGame }) => void;
    onPointerMove?: (event: { position: Vec2; button: number; pointerType: string; input: GameInputState; game: AlphaGame }) => void;
    onPointerUp?: (event: { position: Vec2; button: number; pointerType: string; input: GameInputState; game: AlphaGame }) => void;
  }

  export class AlphaGame {
    readonly world: World;
    title: string;
    subtitle: string;
    controlsHint: string;
    score: number;
    lives: number;
    status: GameStatus;
    hudMessage: string;
    state: Record<string, number | string | boolean>;
    constructor(world: World, config: AlphaGameConfig);
    reset(): void;
  }

  export interface WorldConfig {
    width?: number;
    height?: number;
    size?: string | number;
    /** Viewport orientation: 'landscape' (default) or 'portrait' */
    mode?: WorldOrientationMode;
    gravity?: IVec2;
    backgroundColor?: string;
    backgroundImage?: string | BackgroundImageConfig;
    velocityIterations?: number;
    positionIterations?: number;
    subSteps?: number;
    timeScale?: number;
    enableDefaultWindow?: boolean;
    fixedTimeStep?: number;
  }

  export class World {
    windows: AlphaWindow[];
    rigidBodies: RigidBody[];
    softBodies: SoftBody[];
    joints: Joint[];
    mode: WorldOrientationMode;
    size: string;
    backgroundColor: string;
    time: number;
    stepCount: number;
    particles: {
      maxParticles: number;
      spawnBurst(position: IVec2, count?: number, options?: Record<string, unknown>): void;
      clear(): void;
    };
    destruction: {
      maxFragments: number;
      makeDestructible(body: RigidBody, config?: {
        maxHealth?: number;
        damageThreshold?: number;
        fragmentCount?: number;
        fragmentLife?: number;
        shatterImpulse?: number;
      }): void;
      makeBreakableJoint(joint: Joint, config?: {
        maxImpulse?: number;
        maxStretch?: number;
        durability?: number;
      }): void;
      shatterBody(body: RigidBody): boolean;
    };
    fluid: {
      maxParticles: number;
      gasConstant: number;
      viscosity: number;
      surfaceTension: number;
      setMaxParticles(limit: number): void;
      addContainer(bounds: { x: number; y: number; width: number; height: number }): void;
      spawnBlock(x: number, y: number, cols: number, rows: number, spacing?: number, color?: string): void;
      addEmitter(config: { x: number; y: number; direction?: IVec2; speed?: number; rate?: number; color?: string }): void;
      clear(): void;
    };
    constructor(config?: WorldConfig);
    getMode(): WorldOrientationMode;
    setMode(mode: WorldOrientationMode): void;
    setSize(size: string | number): void;
    getSizePercent(): number;
    getPhysicsBounds(): { x: number; y: number; width: number; height: number };
    setBackgroundColor(color: string): void;
    setBackgroundImage(image: string | BackgroundImageConfig | null, options?: Partial<BackgroundImageConfig>): void;
    setTimeScale(scale: number): void;
    addWindow(config: { x?: number; y?: number; width: number; height: number; wallMode?: WindowWallMode; size?: string | number; gravityOverride?: IVec2 | null }): AlphaWindow;
    addRigidBody(config: RigidBodyConfig): RigidBody;
    createBody(config: CreateBodyConfig): RigidBody;
    removeRigidBody(idOrBody: string | RigidBody): void;
    addSoftBody(config: SoftBodyConfig): SoftBody;
    addJoint(config: JointConfig): Joint;
    removeJoint(idOrJoint: string | Joint): void;
    addForceField(config: ForceFieldConfig): unknown;
    addFluidRegion(config: FluidRegionConfig): unknown;
    createSprite(config: {
      image: string;
      nature: NatureMode;
      position: IVec2;
      width?: number;
      height?: number;
      rigidness?: number;
      meshCols?: number;
      meshRows?: number;
      pinnedIndices?: number[];
      skeletonPreset?: string;
    }): {
      body?: RigidBody;
      softBody?: SoftBody;
      ragdoll?: unknown;
      updateMeshNode(index: number, pos: IVec2): boolean;
      setRigidness(r: number): void;
    };
    createGame(config: AlphaGameConfig): AlphaGame;
    addLaw(law: { id: string; name: string; enabled: boolean; applyForces?: (ctx: { world: World; dt: number; time: number; rigidBodies: RigidBody[]; softBodies: SoftBody[] }) => void; postIntegrate?: (ctx: { world: World; dt: number; time: number }) => void }): void;
    explode(center: IVec2, radius?: number, strength?: number, spawnParticles?: boolean): void;
    raycast(origin: IVec2, direction: IVec2, maxDistance?: number): Array<{ body: RigidBody; point: Vec2; normal: Vec2; distance: number }>;
    queryPoint(point: IVec2): RigidBody[];
    onCollision(cb: (event: CollisionEvent) => void): () => void;
    onCollisionBegin(cb: (event: CollisionEvent) => void): () => void;
    onHit(minSpeed: number, cb: (event: CollisionEvent) => void): () => void;
    onSensorEnter(cb: (event: SensorEvent) => void): () => void;
    onSensorExit(cb: (event: SensorEvent) => void): () => void;
    onBeforeStep(cb: (dt: number, world: World) => void): () => void;
    onAfterStep(cb: (dt: number, world: World) => void): () => void;
    onRender(cb: (ctx: CanvasRenderingContext2D, world: World) => void): () => void;
    playAudioOnCollision(src: string, options?: CollisionAudioOptions): () => void;
    playAudioOnCondition(predicate: () => boolean, src: string, options?: ConditionalAudioOptions): () => void;
    mountHTML(elementOrHtml: HTMLElement | string): () => void;
    clearHTML(): void;
    step(dt?: number): void;
    clearEntities(): void;
  }

  export const alphaConsole: {
    log(...args: unknown[]): void;
    info(...args: unknown[]): void;
    debug(...args: unknown[]): void;
    warn(...args: unknown[]): void;
    error(...args: unknown[]): void;
    clear(): void;
  };

  export function createRegularPolygonVertices(sides: number, radius: number): Vec2[];
  export function createBoxVertices(width: number, height: number): Vec2[];
  export function createChain(world: World, config: Record<string, unknown>): unknown;
  export function createRagdoll(world: World, config: Record<string, unknown>): {
    bones: Array<{ name: string; body: RigidBody; joint: Joint | null }>;
    setPartSprite(part: string, sprite: string | SpriteConfig): void;
    animatePose(pose: 'idle' | 'wave' | 'walk' | 'kick' | 'jump' | 'tpose'): unknown;
  };
  export function createSpinner(world: World, config: Record<string, unknown>): { body: RigidBody; joint: Joint };
  export function createWheeledVehicle(world: World, config: Record<string, unknown>): unknown;
  export function createGun(world: World, config: Record<string, unknown>): unknown;
  export function createTerrainChain(world: World, points: IVec2[], options?: Record<string, unknown>): RigidBody[];
  export function createNGonBody(world: World, position: IVec2, sides: number, radius: number, options?: Partial<RigidBodyConfig>): RigidBody;
  export function createInkPuppet(world: World, spec: Record<string, unknown>, options?: Record<string, unknown>): unknown;
  export function createBox(world: World, position: IVec2, options?: Partial<RigidBodyConfig>): RigidBody;
  export function createCircle(world: World, position: IVec2, options?: Partial<RigidBodyConfig>): RigidBody;
  export function createCapsule(world: World, position: IVec2, options?: Partial<RigidBodyConfig>): RigidBody;
  export function createPolygon(world: World, position: IVec2, options?: Partial<RigidBodyConfig> & { sides?: number }): RigidBody;
  export function createSoftBlob(world: World, position: IVec2, options?: Partial<SoftBodyConfig>): SoftBody;
  export function createSoftGrid(world: World, position: IVec2, options?: Partial<SoftBodyConfig>): SoftBody;
  export function createSoftRope(world: World, position: IVec2, options?: Partial<SoftBodyConfig>): SoftBody;
  export function createVortex(world: World, position: IVec2, options?: Partial<ForceFieldConfig>): unknown;
  export function createAttractor(world: World, position: IVec2, options?: Partial<ForceFieldConfig>): unknown;
  export function createRepulsor(world: World, position: IVec2, options?: Partial<ForceFieldConfig>): unknown;
  export function createDirectionalField(world: World, position: IVec2, options?: Partial<ForceFieldConfig>): unknown;
  export function createFluidRegion(world: World, config: FluidRegionConfig): unknown;
  export function createParticles(world: World, position: IVec2, count?: number, options?: Record<string, unknown>): void;
  export function explodeAt(world: World, position: IVec2, radius?: number, strength?: number, particles?: boolean): void;
  export function playAudio(src: string, options?: AudioPlayOptions): unknown;
  export function stopAudio(id: string): void;
  export function stopAllAudio(): void;
  export function listAssets(category?: 'images' | 'audio' | 'scripts' | 'other'): Array<{ id: string; relativePath: string; name: string }>;
  export function registerAssets(assets: Record<string, string>): void;
  export function loadImage(src: string): Promise<HTMLImageElement | null>;
  export function clamp(val: number, min: number, max: number): number;
  export function createLaw(config: Record<string, unknown>): unknown;
  export const InkAndBones: Record<string, any>;
}

declare module 'alpha-engine' {
  export * from 'alpha';
}

declare module '@/lib/alpha' {
  export * from 'alpha';
}

declare module 'react' {
  export function useState<S>(initialState: S | (() => S)): [S, (value: S | ((prev: S) => S)) => void];
  export function useEffect(effect: () => void | (() => void), deps?: readonly unknown[]): void;
  export function useRef<T>(initialValue: T): { current: T };
  export function useMemo<T>(factory: () => T, deps: readonly unknown[]): T;
  export function useCallback<T extends (...args: any[]) => any>(callback: T, deps: readonly unknown[]): T;
  export type ReactNode = any;
  namespace JSX {
    interface IntrinsicElements {
      [elemName: string]: any;
    }
  }
}

declare module 'react/jsx-runtime' {
  export const jsx: any;
  export const jsxs: any;
  export const Fragment: any;
}

declare module '*.svg' { const src: string; export default src; }
declare module '*.png' { const src: string; export default src; }
declare module '*.jpg' { const src: string; export default src; }
declare module '*.jpeg' { const src: string; export default src; }
declare module '*.webp' { const src: string; export default src; }
declare module '*.wav' { const src: string; export default src; }
declare module '*.mp3' { const src: string; export default src; }
declare module '*.ogg' { const src: string; export default src; }
`;

let registeredMonacoInstance: typeof Monaco | null = null;
let dynamicAssetPathsRef: string[] = [];

export function updateMonacoAssetPaths(assetPaths: string[]): void {
  dynamicAssetPathsRef = Array.from(new Set(assetPaths)).sort();
}

export function registerAlphaMonacoSupport(monaco: typeof Monaco, initialAssetPaths: string[] = []): void {
  updateMonacoAssetPaths(initialAssetPaths);
  if (registeredMonacoInstance === monaco) return;
  registeredMonacoInstance = monaco;

  monaco.editor.defineTheme(ALPHA_MONACO_THEME_ID, {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '64748B', fontStyle: 'italic' },
      { token: 'keyword', foreground: '38BDF8', fontStyle: 'bold' },
      { token: 'string', foreground: '34D399' },
      { token: 'number', foreground: 'FBBF24' },
      { token: 'type', foreground: 'C084FC' },
      { token: 'identifier', foreground: 'E2E8F0' },
      { token: 'delimiter', foreground: '94A3B8' },
      { token: 'tag', foreground: 'F472B6' },
      { token: 'attribute.name', foreground: '7DD3FC' },
    ],
    colors: {
      'editor.background': '#080D18',
      'editor.foreground': '#E2E8F0',
      'editorLineNumber.foreground': '#475569',
      'editorLineNumber.activeForeground': '#38BDF8',
      'editor.lineHighlightBackground': '#0F172A99',
      'editor.selectionBackground': '#0284C744',
      'editorCursor.foreground': '#38BDF8',
      'editorGutter.background': '#070B14',
      'editorWidget.background': '#0F172A',
      'editorWidget.border': '#1E293B',
      'editorSuggestWidget.background': '#0F172A',
      'editorSuggestWidget.border': '#334155',
      'editorSuggestWidget.selectedBackground': '#0369A155',
      'editorHoverWidget.background': '#0F172A',
      'editorHoverWidget.border': '#334155',
      'editorError.foreground': '#FB7185',
      'editorWarning.foreground': '#FBBF24',
    },
  });

  const tsApi =
    ((monaco.languages as unknown as { typescript?: typeof monaco.typescript })?.typescript ??
      monaco.typescript) as typeof monaco.typescript;
  const tsDefaults = tsApi.typescriptDefaults;
  tsDefaults.setEagerModelSync(true);
  tsDefaults.setCompilerOptions({
    target: tsApi.ScriptTarget.ES2020,
    module: tsApi.ModuleKind.ESNext,
    moduleResolution: tsApi.ModuleResolutionKind.NodeJs,
    jsx: tsApi.JsxEmit.ReactJSX,
    allowNonTsExtensions: true,
    allowSyntheticDefaultImports: true,
    esModuleInterop: true,
    strict: true,
    noEmit: true,
  });
  tsDefaults.setDiagnosticsOptions({
    noSemanticValidation: false,
    noSyntaxValidation: false,
  });
  tsDefaults.addExtraLib(ALPHA_MONACO_AMBIENT_DTS, 'ts:alpha-engine-env.d.ts');

  monaco.languages.registerCompletionItemProvider('typescript', {
    triggerCharacters: ['/', "'", '"', '.', '-'],
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position);
      const lineText = model.getLineContent(position.lineNumber);
      const beforeCursor = lineText.slice(0, position.column - 1);

      const defaultRange: Monaco.IRange = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      };

      const suggestions: Monaco.languages.CompletionItem[] = [];

      const quoteMatch = /(['"])([^'"]*)$/.exec(beforeCursor);
      if (quoteMatch) {
        const prefixText = quoteMatch[2];
        const quoteStartCol = position.column - prefixText.length;
        const assetRange: Monaco.IRange = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: quoteStartCol,
          endColumn: position.column,
        };
        for (const assetPath of dynamicAssetPathsRef) {
          suggestions.push({
            label: assetPath,
            kind: monaco.languages.CompletionItemKind.File,
            detail: 'Alpha Project Asset',
            insertText: assetPath,
            range: assetRange,
          });
        }
        if (/mode\s*:\s*['"][^'"]*$/.test(beforeCursor) || /setMode\s*\(\s*['"][^'"]*$/.test(beforeCursor)) {
          suggestions.push(
            {
              label: 'landscape',
              kind: monaco.languages.CompletionItemKind.EnumMember,
              detail: 'WorldOrientationMode (landscape)',
              insertText: 'landscape',
              range: assetRange,
            },
            {
              label: 'portrait',
              kind: monaco.languages.CompletionItemKind.EnumMember,
              detail: 'WorldOrientationMode (portrait)',
              insertText: 'portrait',
              range: assetRange,
            }
          );
        }
        return { suggestions };
      }

      for (const snippet of ALPHA_CODE_SNIPPETS) {
        suggestions.push({
          label: `${snippet.prefix} — ${snippet.label}`,
          kind: monaco.languages.CompletionItemKind.Snippet,
          detail: snippet.description,
          documentation: snippet.plainText,
          insertText: snippet.body,
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          filterText: `${snippet.prefix} ${snippet.label}`,
          range: defaultRange,
        });
      }

      return { suggestions };
    },
  });

  monaco.languages.registerCodeActionProvider('typescript', {
    provideCodeActions(model) {
      const source = model.getValue();
      const fixed = runAlphaCodeCorrections(source);
      if (!fixed.changed) {
        return { actions: [], dispose: () => {} };
      }

      const fullRange = model.getFullModelRange();
      return {
        actions: [
          {
            title: `Alpha Auto-Fix: ${fixed.fixesApplied.join('; ')}`,
            kind: 'quickfix',
            isPreferred: true,
            edit: {
              edits: [
                {
                  resource: model.uri,
                  versionId: model.getVersionId(),
                  textEdit: {
                    range: fullRange,
                    text: fixed.code,
                  },
                },
              ],
            },
          },
        ],
        dispose: () => {},
      };
    },
  });
}
