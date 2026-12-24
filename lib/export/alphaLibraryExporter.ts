import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { getStandaloneMediaSource } from './standaloneMediaSource';

export type AlphaLibraryVariant = 'core' | 'full';

export interface AlphaLibraryDiagnostic {
  file: string;
  line: number;
  column: number;
  code: number;
  message: string;
}

export interface AlphaLibraryPackageResult {
  variant: AlphaLibraryVariant;
  rootFolderName: 'Alpha';
  version: string;
  fingerprint: string;
  /** Map of paths relative to `Alpha/` -> file contents */
  files: Record<string, string>;
  stats: {
    totalFiles: number;
    srcFiles: number;
    distEsmFiles: number;
    distTypeFiles: number;
    exampleFiles: number;
    docFiles: number;
    testFiles: number;
    engineModules: number;
    inkModules: number;
    box2dExports: number;
    exportedSymbolsCount: number;
    uncompressedBytes: number;
  };
  exportedSymbols: string[];
  excludedModules: string[];
  includedIntegrations: string[];
  typecheckPassed: boolean;
  esmGraphVerified: boolean;
  securityClean: boolean;
}

const ALPHA_LIB_VERSION = '1.1.0';

/**
 * Clean modular directory mapping inside `Alpha/src/`.
 * Every relative import between modules is automatically rewritten via TypeScript AST
 * so both `Alpha/src/` and compiled `Alpha/dist/esm/` + `Alpha/dist/types/` resolve cleanly.
 */
const ALPHA_MODULE_DEST: Record<string, string> = {
  'index.ts': 'index.ts',
  'presets.ts': 'presets.ts',
  'world.ts': 'core/world.ts',
  'window.ts': 'core/window.ts',
  'types.ts': 'core/types.ts',
  'console.ts': 'core/console.ts',
  'game.ts': 'core/game.ts',
  'rigidBody.ts': 'bodies/rigidBody.ts',
  'softBody.ts': 'bodies/softBody.ts',
  'particles.ts': 'bodies/particles.ts',
  'collision.ts': 'collision/collision.ts',
  'joints.ts': 'constraints/joints.ts',
  'chains.ts': 'constraints/chains.ts',
  'assemblies.ts': 'constraints/assemblies.ts',
  'laws.ts': 'laws/laws.ts',
  'fluid.ts': 'fluid/fluid.ts',
  'destruction.ts': 'destruction/destruction.ts',
  'nature.ts': 'nature/nature.ts',
  'builders.ts': 'builders/builders.ts',
  'animation.ts': 'animation/animation.ts',
  'inkRig.ts': 'animation/inkRig.ts',
  'math.ts': 'math/math.ts',
  'media.ts': 'assets/media.ts',
  'box2d.ts': 'vendor/box2d/box2d.ts',
  // Optional integration adapters (included in Option B: 'full')
  'renderer.ts': 'integrations/renderer.ts',
  'runtime.ts': 'integrations/runtime.ts',
};

const OPTIONAL_INTEGRATION_SOURCE_FILES = new Set(['renderer.ts', 'runtime.ts']);

function toPosixRelative(fromFile: string, toFile: string): string {
  const fromDir = path.posix.dirname(fromFile);
  let rel = path.posix.relative(fromDir, toFile);
  if (!rel.startsWith('./') && !rel.startsWith('../')) {
    rel = `./${rel}`;
  }
  return rel;
}

function stripTsExtension(p: string): string {
  return p.replace(/\.(tsx?|mts|cts)$/i, '');
}

/**
 * Resolves any module specifier from a source file inside `lib/alpha/` into its
 * new relative specifier inside `Alpha/src/`.
 */
function resolveModularSrcSpecifier(
  originalFileName: string,
  targetSrcRelPath: string,
  rawSpec: string
): string {
  if (rawSpec === '../file-explorer/types/AssetTypes') {
    return toPosixRelative(targetSrcRelPath, 'assets/media');
  }
  if (rawSpec === '../../ink-and-bones-main/src/index') {
    return toPosixRelative(targetSrcRelPath, 'vendor/ink-and-bones/index');
  }
  if (rawSpec === '../../phaser-box2d-main/vite-template/src/PhaserBox2D.js') {
    return toPosixRelative(targetSrcRelPath, 'vendor/box2d/PhaserBox2D.js');
  }

  // Handle internal relative `./foo` imports within lib/alpha/
  if (rawSpec.startsWith('./')) {
    const base = rawSpec.slice(2).replace(/\.ts$/, '');
    // `media.ts` lives in `assets/media.ts` after rewriting, and references `./types`
    const candidateKey = `${base}.ts`;
    const mappedDest = ALPHA_MODULE_DEST[candidateKey];
    if (mappedDest) {
      return toPosixRelative(targetSrcRelPath, stripTsExtension(mappedDest));
    }
  }

  void originalFileName;
  return rawSpec;
}

interface TextEdit {
  start: number;
  end: number;
  text: string;
}

function applyTextEdits(source: string, edits: TextEdit[]): string {
  if (edits.length === 0) return source;
  const sorted = [...edits].sort((a, b) => b.start - a.start);
  let out = source;
  for (const edit of sorted) {
    out = out.slice(0, edit.start) + edit.text + out.slice(edit.end);
  }
  return out;
}

/**
 * Uses TypeScript's AST (never regex over string literals) to cleanly rewrite
 * import/export specifiers to the modular `Alpha/src/` directory structure,
 * and omits optional `./renderer` + `./runtime` re-exports in Option A (`'core'`).
 */
function rewriteModularAlphaTsFile(
  originalFileName: string,
  sourceText: string,
  targetSrcRelPath: string,
  variant: AlphaLibraryVariant
): string {
  const sf = ts.createSourceFile(originalFileName, sourceText, ts.ScriptTarget.ES2022, true);
  const edits: TextEdit[] = [];

  for (const st of sf.statements) {
    if (ts.isImportDeclaration(st) && ts.isStringLiteral(st.moduleSpecifier)) {
      const nextSpec = resolveModularSrcSpecifier(
        originalFileName,
        targetSrcRelPath,
        st.moduleSpecifier.text
      );
      if (nextSpec !== st.moduleSpecifier.text) {
        edits.push({
          start: st.moduleSpecifier.getStart(sf),
          end: st.moduleSpecifier.getEnd(),
          text: JSON.stringify(nextSpec),
        });
      }
      continue;
    }

    if (
      ts.isExportDeclaration(st) &&
      st.moduleSpecifier &&
      ts.isStringLiteral(st.moduleSpecifier)
    ) {
      const rawSpec = st.moduleSpecifier.text;
      if (
        originalFileName === 'index.ts' &&
        variant === 'core' &&
        (rawSpec === './renderer' || rawSpec === './runtime')
      ) {
        edits.push({
          start: st.getFullStart(),
          end: st.getEnd(),
          text: '',
        });
        continue;
      }

      const nextSpec = resolveModularSrcSpecifier(originalFileName, targetSrcRelPath, rawSpec);
      if (nextSpec !== rawSpec) {
        edits.push({
          start: st.moduleSpecifier.getStart(sf),
          end: st.moduleSpecifier.getEnd(),
          text: JSON.stringify(nextSpec),
        });
      }
    }
  }

  return applyTextEdits(sourceText, edits);
}

function generateBox2DDts(box2dSource: string): { dts: string; exportNames: string[] } {
  const sf = ts.createSourceFile(
    'PhaserBox2D.js',
    box2dSource,
    ts.ScriptTarget.ES2022,
    true,
    ts.ScriptKind.JS
  );
  const names = new Set<string>();
  for (const st of sf.statements) {
    if (ts.isExportDeclaration(st) && st.exportClause && ts.isNamedExports(st.exportClause)) {
      for (const el of st.exportClause.elements) {
        names.add(el.name.text);
      }
    }
  }
  const sorted = Array.from(names).sort();
  const lines = [
    '// Auto-generated TypeScript declarations for PhaserBox2D (Box2D v3)',
    ...sorted.map((name) => `export declare const ${name}: any;`),
    '',
  ];
  return { dts: lines.join('\n'), exportNames: sorted };
}

function toJsModuleSpecifier(spec: string): string {
  if (!spec.startsWith('./') && !spec.startsWith('../')) return spec;
  if (
    spec.endsWith('.js') ||
    spec.endsWith('.mjs') ||
    spec.endsWith('.cjs') ||
    spec.endsWith('.json')
  ) {
    return spec;
  }
  return `${spec}.js`;
}

function createModuleSpecifierTransformer<T extends ts.SourceFile | ts.Bundle>(
  rewrite: (spec: string) => string
): ts.TransformerFactory<T> {
  return (context: ts.TransformationContext) => {
    const { factory } = context;

    const visit: ts.Visitor = (node) => {
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
        const nextSpec = rewrite(node.moduleSpecifier.text);
        if (nextSpec !== node.moduleSpecifier.text) {
          return factory.updateImportDeclaration(
            node,
            node.modifiers,
            node.importClause,
            factory.createStringLiteral(nextSpec),
            node.attributes
          );
        }
      }

      if (
        ts.isExportDeclaration(node) &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        const nextSpec = rewrite(node.moduleSpecifier.text);
        if (nextSpec !== node.moduleSpecifier.text) {
          return factory.updateExportDeclaration(
            node,
            node.modifiers,
            node.isTypeOnly,
            node.exportClause,
            factory.createStringLiteral(nextSpec),
            node.attributes
          );
        }
      }

      if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        node.arguments.length >= 1 &&
        ts.isStringLiteral(node.arguments[0])
      ) {
        const nextSpec = rewrite(node.arguments[0].text);
        if (nextSpec !== node.arguments[0].text) {
          const updatedArgs = [...node.arguments];
          updatedArgs[0] = factory.createStringLiteral(nextSpec);
          return factory.updateCallExpression(
            node,
            node.expression,
            node.typeArguments,
            updatedArgs
          );
        }
      }

      return ts.visitEachChild(node, visit, context);
    };

    return (node: T): T => {
      if (ts.isSourceFile(node)) {
        return ts.visitNode(node, visit) as T;
      }
      return node;
    };
  };
}

function collectExportNamesFromJsGraph(
  entryRelPath: string,
  esmFiles: Record<string, string>
): string[] {
  const cache = new Map<string, Set<string>>();

  const resolveJs = (baseDir: string, spec: string): { path: string; code: string } | null => {
    const joined = path.posix.normalize(path.posix.join(baseDir, spec));
    const candidates = [joined, `${joined}.js`, `${joined}/index.js`];
    for (const c of candidates) {
      if (esmFiles[c] !== undefined) return { path: c, code: esmFiles[c] };
    }
    return null;
  };

  const walk = (filePath: string, visiting: Set<string>): Set<string> => {
    const hit = cache.get(filePath);
    if (hit) return hit;
    if (visiting.has(filePath)) return new Set();
    visiting.add(filePath);

    const code = esmFiles[filePath];
    const exported = new Set<string>();
    if (!code) {
      visiting.delete(filePath);
      return exported;
    }

    const sf = ts.createSourceFile(filePath, code, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
    for (const st of sf.statements) {
      const mods = ts.canHaveModifiers(st) ? ts.getModifiers(st) : undefined;
      const isExported = Boolean(mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
      const isDefault = Boolean(mods?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword));
      if (isExported && isDefault) {
        exported.add('default');
      } else if (isExported) {
        if ((ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st)) && st.name) {
          exported.add(st.name.text);
        } else if (ts.isVariableStatement(st)) {
          for (const decl of st.declarationList.declarations) {
            if (ts.isIdentifier(decl.name)) exported.add(decl.name.text);
          }
        }
      }
      if (ts.isExportDeclaration(st)) {
        if (st.exportClause && ts.isNamedExports(st.exportClause)) {
          for (const el of st.exportClause.elements) exported.add(el.name.text);
        } else if (st.exportClause && ts.isNamespaceExport(st.exportClause)) {
          exported.add(st.exportClause.name.text);
        } else if (st.moduleSpecifier && ts.isStringLiteral(st.moduleSpecifier)) {
          const target = resolveJs(path.posix.dirname(filePath), st.moduleSpecifier.text);
          if (target) {
            for (const sym of walk(target.path, visiting)) {
              if (sym !== 'default') exported.add(sym);
            }
          }
        }
      }
    }

    visiting.delete(filePath);
    cache.set(filePath, exported);
    return exported;
  };

  return Array.from(walk(entryRelPath, new Set())).sort();
}

function verifyEsmFilesStandalone(
  esmFiles: Record<string, string>,
  skipFiles: Set<string> = new Set()
): void {
  const issues: string[] = [];
  const resolveJs = (baseDir: string, spec: string): string | null => {
    const joined = path.posix.normalize(path.posix.join(baseDir, spec));
    const candidates = [joined, `${joined}.js`, `${joined}/index.js`];
    for (const c of candidates) {
      if (esmFiles[c] !== undefined) return c;
    }
    return null;
  };

  const exportMapCache = new Map<string, Set<string>>();
  const getExports = (targetPath: string): Set<string> => {
    if (exportMapCache.has(targetPath)) return exportMapCache.get(targetPath)!;
    const list = collectExportNamesFromJsGraph(targetPath, esmFiles);
    const set = new Set(list);
    exportMapCache.set(targetPath, set);
    return set;
  };

  for (const [filePath, code] of Object.entries(esmFiles)) {
    if (skipFiles.has(filePath) || (!filePath.endsWith('.js') && !filePath.endsWith('.mjs'))) continue;
    const sf = ts.createSourceFile(filePath, code, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);

    for (const st of sf.statements) {
      if (
        (ts.isImportDeclaration(st) || ts.isExportDeclaration(st)) &&
        st.moduleSpecifier &&
        ts.isStringLiteral(st.moduleSpecifier)
      ) {
        const spec = st.moduleSpecifier.text;
        if (filePath.startsWith('tests/') && spec.startsWith('node:')) {
          continue;
        }
        if (!spec.startsWith('./') && !spec.startsWith('../')) {
          issues.push(`${filePath}: Non-relative external specifier "${spec}" is disallowed.`);
          continue;
        }
        const resolved = resolveJs(path.posix.dirname(filePath), spec);
        if (!resolved) {
          issues.push(`${filePath}: Missing relative target "${spec}".`);
          continue;
        }
        if (resolved.endsWith('PhaserBox2D.js')) continue;

        const targetExports = getExports(resolved);
        if (ts.isImportDeclaration(st) && st.importClause) {
          if (st.importClause.name && !targetExports.has('default')) {
            issues.push(`${filePath}: "${resolved}" missing default export.`);
          }
          if (st.importClause.namedBindings && ts.isNamedImports(st.importClause.namedBindings)) {
            for (const el of st.importClause.namedBindings.elements) {
              const name = el.propertyName ? el.propertyName.text : el.name.text;
              if (!targetExports.has(name)) {
                issues.push(`${filePath}: "${resolved}" missing named export "${name}".`);
              }
            }
          }
        }
        if (ts.isExportDeclaration(st) && st.exportClause && ts.isNamedExports(st.exportClause)) {
          for (const el of st.exportClause.elements) {
            const name = el.propertyName ? el.propertyName.text : el.name.text;
            if (!targetExports.has(name)) {
              issues.push(`${filePath}: re-export "${name}" missing in "${resolved}".`);
            }
          }
        }
      }
    }
  }

  if (issues.length > 0) {
    throw new Error(`Alpha library ESM integrity verification failed:\n${issues.slice(0, 10).join('\n')}`);
  }
}

function generatePackageJson(variant: AlphaLibraryVariant): string {
  const exportsField: Record<string, unknown> = {
    '.': {
      types: './dist/types/index.d.ts',
      import: './dist/esm/index.js',
      default: './dist/esm/index.js',
    },
    './src': {
      types: './src/index.ts',
      default: './src/index.ts',
    },
    './presets': {
      types: './dist/types/presets.d.ts',
      import: './dist/esm/presets.js',
      default: './dist/esm/presets.js',
    },
    './box2d': {
      types: './dist/types/vendor/box2d/box2d.d.ts',
      import: './dist/esm/vendor/box2d/box2d.js',
      default: './dist/esm/vendor/box2d/box2d.js',
    },
    './ink-and-bones': {
      types: './dist/types/vendor/ink-and-bones/index.d.ts',
      import: './dist/esm/vendor/ink-and-bones/index.js',
      default: './dist/esm/vendor/ink-and-bones/index.js',
    },
  };

  if (variant === 'full') {
    exportsField['./integrations'] = {
      types: './dist/types/integrations/index.d.ts',
      import: './dist/esm/integrations/index.js',
      default: './dist/esm/integrations/index.js',
    };
  }

  exportsField['./src/*'] = './src/*';
  exportsField['./dist/esm/*'] = './dist/esm/*';
  exportsField['./dist/types/*'] = './dist/types/*';

  return JSON.stringify(
    {
      name: 'alpha-engine',
      version: ALPHA_LIB_VERSION,
      description:
        variant === 'full'
          ? 'Standalone Alpha 2D Physics & Simulation Library with optional Canvas 2D renderer and runtime integrations.'
          : 'Standalone Alpha 2D Physics & Simulation Library (zero website/playground/GUI dependencies).',
      type: 'module',
      main: './dist/esm/index.js',
      module: './dist/esm/index.js',
      types: './dist/types/index.d.ts',
      exports: exportsField,
      sideEffects: false,
      license: 'MIT',
    },
    null,
    2
  );
}

function generateTsConfigJson(): string {
  return JSON.stringify(
    {
      compilerOptions: {
        target: 'ES2022',
        module: 'ESNext',
        moduleResolution: 'bundler',
        lib: ['ES2022', 'DOM', 'DOM.Iterable'],
        strict: true,
        noImplicitAny: true,
        esModuleInterop: true,
        skipLibCheck: true,
        allowJs: true,
        isolatedModules: true,
        noEmit: true,
      },
      include: ['src/**/*', 'examples/**/*', '*.ts'],
    },
    null,
    2
  );
}

function generateAlphaConfigJson(variant: AlphaLibraryVariant, excluded: string[], integrations: string[]): string {
  return JSON.stringify(
    {
      libraryName: 'Alpha',
      version: ALPHA_LIB_VERSION,
      variant,
      distribution: 'zip-standalone',
      entries: {
        typescriptSource: './src/index.ts',
        esmModule: './dist/esm/index.js',
        declarations: './dist/types/index.d.ts',
        presets: './dist/esm/presets.js',
        ...(variant === 'full' ? { integrations: './dist/esm/integrations/index.js' } : {}),
      },
      physicsModules: [
        'core/world',
        'core/window',
        'core/console',
        'core/game',
        'bodies/rigidBody',
        'bodies/softBody',
        'bodies/particles',
        'collision/collision',
        'constraints/joints',
        'constraints/chains',
        'constraints/assemblies',
        'laws/laws',
        'fluid/fluid',
        'destruction/destruction',
        'nature/nature',
        'builders/builders',
        'animation/animation',
        'animation/inkRig',
        'math/math',
        'assets/media',
        'vendor/box2d',
        'vendor/ink-and-bones',
      ],
      includedOptionalIntegrations: integrations,
      excludedOptionalModules: excluded,
      strictWebsiteIsolation: true,
    },
    null,
    2
  );
}

function generateIntegrationsBarrelTs(): string {
  return `export {
  CanvasRenderer2D,
  DEFAULT_DEBUG_OPTIONS,
  computeViewportTransform,
} from './renderer';
export type {
  PointerDragVisual,
  WorldViewportTransform,
} from './renderer';

export { mountAlpha } from './runtime';
export type {
  AlphaRuntimeOptions,
  AlphaRuntimeHandle,
  AlphaSceneMountOptions,
} from './runtime';
`;
}

function generateDocsAndExamples(variant: AlphaLibraryVariant): Record<string, string> {
  const files: Record<string, string> = {};

  files['README.md'] = `# Alpha 2D Physics Library (v${ALPHA_LIB_VERSION})

Standalone, self-contained **TypeScript & JavaScript ES Module** distribution of the Alpha 2D Physics Engine.
Exported in **${variant === 'full' ? 'Option B: Complete Alpha Library + Optional Integrations' : 'Option A: Complete Alpha Library (Core Physics)'}** mode.

- Zero dependency on the Alpha Engine website, React GUI, playground, or external installs.
- Works directly in **TypeScript projects**, **Node.js ESM**, **Vite / esbuild / Rollup**, or **plain browsers**.
- Includes pre-compiled \`dist/esm/*.js\`, full compiler-verified \`.d.ts\` declarations in \`dist/types/\` and beside \`dist/esm/\`, plus full readable TypeScript sources in \`src/\`.

## Quick Start (Directly Inside \`Alpha/\`)

### 1. TypeScript (\`script.ts\`)
\`\`\`ts
import { World, createGravityLaw, createBox, createCircle, createVortex } from './src/index';

const world = new World({ width: 900, height: 540 });
world.addLaw(createGravityLaw(0, 480));

createBox(world, { x: 450, y: 500 }, { width: 800, height: 30, isStatic: true });
const ball = createCircle(world, { x: 450, y: 120 }, { radius: 24, rigidness: 0.9, restitution: 0.6 });
createVortex(world, { x: 450, y: 300 }, { radius: 220, strength: 120000 });

for (let i = 0; i < 60; i++) {
  world.step(1 / 60);
}
console.log('Ball position:', ball.position.x.toFixed(1), ball.position.y.toFixed(1));
\`\`\`

### 2. JavaScript ESM (\`script.js\` in Node.js or Browser)
\`\`\`js
import { World, createGravityLaw, RigidBody } from './dist/esm/index.js';

const world = new World({ width: 900, height: 540 });
world.addLaw(createGravityLaw(0, 500));

const body = world.addRigidBody({
  shape: 'box',
  position: { x: 450, y: 100 },
  width: 40,
  height: 40,
  rigidness: 0.85,
});
world.step(1 / 60);
\`\`\`

## Directory Structure
- \`src/\` — Modular TypeScript source tree (core, bodies, collision, constraints, laws, fluid, destruction, nature, builders, animation, math, vendor${variant === 'full' ? ', integrations' : ''})
- \`dist/esm/\` — Pre-compiled ES2022 JS modules (plus sibling \`.d.ts\` declarations)
- \`dist/types/\` — Canonical TypeScript declaration files (\`.d.ts\`)
- \`examples/\` — Runnable TypeScript & JavaScript physics demos
- \`docs/\` — Setup, architecture, and browser/bundler integration guides
- \`tests/\` — Zero-dependency standalone Node verification suite (\`node tests/verify-alpha-library.mjs\`)
- \`API_REFERENCE.md\` — Verified public API reference
`;

  files['API_REFERENCE.md'] = `# Alpha 2D Physics Library — Verified API Reference

All exports below are available from \`'./src/index'\` (TypeScript) and \`'./dist/esm/index.js'\` (JavaScript ESM).

## 1. Core Simulation & World
- \`new World(config?: WorldConfig)\`
  - \`config\`: \`{ width, height, size, gravity, backgroundColor, velocityIterations, positionIterations }\`
  - Methods: \`addRigidBody(cfg)\`, \`createBody(cfg)\` (supports \`type: 'dynamic'|'static'|'kinematic'\`, \`nature: 'rigid'|'softbody'|'ragdoll'\`, \`rigidness: number\`), \`addSoftBody(cfg)\`, \`addJoint(cfg)\`, \`addLaw(law)\`, \`addForceField(cfg)\`, \`addFluidRegion(cfg)\`, \`addWindow(cfg)\`, \`createNatureEntity(cfg)\`, \`step(dt)\`, \`update(dt)\`, \`raycast(origin, dir, maxDist)\`, \`queryPoint(pt)\`, \`getMetrics()\`, \`getPhysicsBounds()\`, \`setSize(pct)\`, \`getSizePercent()\`.
  - Subsystems attached on every \`World\`: \`world.particles\`, \`world.fluid\`, \`world.destruction\`.
- \`new AlphaWindow(config?: WindowConfig)\` — Independent physics simulation bounds & wall modes (\`'solid' | 'wrap' | 'open'\`).
- \`alphaConsole\`, \`AlphaConsole\`, \`installGlobalConsole()\` — Diagnostics, object inspection, filtering, and error capture.
- \`new AlphaGame(world, config)\`, \`createInputState()\` — Keyboard, pointer, and touch game loop controller.

## 2. Bodies & Shapes
- \`new RigidBody(config)\` — Shapes: \`'circle'\`, \`'box'\`, \`'polygon'\`, \`'capsule'\`, \`'segment'\`. Supports \`rigidness\` in \`[0, 1]\`, CCD \`isBullet\`, \`friction\`, \`restitution\`, \`density\`, collision masks, and \`applyForce\` / \`applyImpulse\`.
- \`new SoftBody(config)\` — Modes: \`'blob'\`, \`'grid'\`, \`'rope'\`. Configurable \`rigidness\`, \`stiffness\`, \`damping\`, \`pressure\`, \`tearThreshold\`.
- \`new ParticleSystem(maxParticles)\` — Decorative or buoyant emitter particles.

## 3. Collision Detection & Spatial Queries
- \`SpatialHashGrid\` — Broadphase 2D hash grid.
- \`detectRigidCollision(a, b)\` — Narrowphase SAT & circle/capsule/segment manifold generation.
- \`raycastBody(body, origin, dir, maxDist)\`, \`pointInBody(body, pt)\`, \`bodyOverlapsCircle(body, center, radius)\`, \`computeTimeOfImpact(a, b, dt)\`.

## 4. Joints, Chains & Articulated Assemblies
- \`new Joint(config)\` — \`'revolute'\`, \`'distance'\`, \`'spring'\`, \`'prismatic'\`, \`'weld'\`, \`'wheel'\`, \`'motor'\`, \`'mouse'\`.
- \`createChain(world, cfg)\` — Multi-link articulated chains.
- \`createRagdoll(world, config)\`, \`Skeletons\`, \`Ragdoll\`, \`createSpinner\`, \`createWheeledVehicle\`, \`createGun\`, \`createTerrainChain\`, \`createNGonBody\`.

## 5. Physics Laws & Force Fields (\`laws.ts\`)
- \`createLaw\`, \`createGravityLaw\`, \`createOrbitalGravityLaw\`, \`createFrictionAndDragLaw\`, \`createSpeedLimitLaw\`, \`createPressureAndBuoyancyLaw\`, \`createForceFieldLaw\`, \`createWindowBoundaryLaw\`, \`createLiftLaw\`, \`createMagnusLaw\`, \`createAerodynamicPitchLaw\`, \`createWindAndTurbulenceLaw\`, \`createElectrostaticLaw\`, \`createMagneticLorentzLaw\`, \`createCentrifugalLaw\`, \`createHarmonicAnchorLaw\`.

## 6. Code Builders (\`builders.ts\`)
- \`createBox\`, \`createCircle\`, \`createCapsule\`, \`createPolygon\`, \`createSoftBlob\`, \`createSoftGrid\`, \`createSoftRope\`, \`createVortex\`, \`createAttractor\`, \`createRepulsor\`, \`createDirectionalField\`, \`createFluidRegion\`, \`createParticles\`, \`explodeAt\`, \`spawn\`.

## 7. SPH Fluid Simulation (\`fluid.ts\`)
- \`new FluidSimulator(config)\` (also on \`world.fluid\`): Poly6 density, Spiky pressure gradient, viscosity Laplacian, surface tension, \`addEmitter\`, \`addContainer\`, \`addParticle\`, \`spawnBlock\`, bidirectional rigid-body buoyancy.

## 8. Destructible World (\`destruction.ts\`)
- \`new DestructionManager(config)\` (also on \`world.destruction\`): \`makeDestructible(body, cfg)\`, \`makeJointBreakable(joint, cfg)\`, \`applyDamage(body, amount, impactPt)\`, \`fragmentConvexPolygon(verts, count, impactPt)\`, deferred safe world mutation queue.

## 9. Nature & Image-to-Physics (\`nature.ts\`)
- \`computeConvexHull\`, \`extractColliderFromImageData\`, \`generateEditableSoftMesh\`, \`buildSpriteEntity\`.
  - **Honest note on Ragdoll Sprite Rigging**: Supplying a single flat full-body image applies to static display; articulated ragdoll parts map per-bone sprites (\`boneSprites\`) via \`createRagdoll\` or \`InkPuppetRig\`.

## 10. Math, Animation, Vendored Engines & Media
- Math: \`Vec2\`, \`Vector2\`, \`Mat2\`, \`clamp\`, \`aabbOverlaps\`, \`createBoxVertices\`, \`createRegularPolygonVertices\`, \`computePolygonInertia\`.
- Animation & Procedural Rigging: \`AnimationController\`, \`PartAnimationTrack\`, \`FluentAnimator\`, \`animate\`, \`fixTilt\`, \`InkPuppetRig\`, \`createInkPuppet\`, and full \`InkAndBones\` namespace (\`./dist/esm/vendor/ink-and-bones/index.js\`).
- Box2D v3 Wrapper: \`Box2D\`, \`ensureBox2DInitialized\`, \`createBox2DWorld\`, \`stepBox2DWorld\`, \`destroyBox2DWorld\` (\`./dist/esm/vendor/box2d/box2d.js\`).
- Presets: \`import { ALPHA_PRESETS } from './dist/esm/presets.js'\`.
${
  variant === 'full'
    ? `\n## 11. Optional Integrations (Included in Option B)\n- \`CanvasRenderer2D\`, \`DEFAULT_DEBUG_OPTIONS\`, \`computeViewportTransform\` (\`./src/integrations/renderer\` or \`./dist/esm/integrations/renderer.js\`)\n- \`mountAlpha\` (\`./src/integrations/runtime\` or \`./dist/esm/integrations/runtime.js\`)\n- Barrel subpath: \`./dist/esm/integrations/index.js\`\n`
    : `\n## 11. Core-Only Exclusion Note (Option A)\nThis package was exported as **Complete Alpha Library (Option A — Core Physics)**. Optional DOM canvas rendering helpers (\`CanvasRenderer2D\`, \`mountAlpha\`) are omitted so the bundle remains lightweight for headless physics, custom WebGL/Canvas2D renderers, or game framework loops. Re-export using **Option B** to include built-in canvas rendering & \`mountAlpha\`.\n`
}
`;

  files['docs/GETTING_STARTED.md'] = `# Getting Started with Alpha Library

## Running JavaScript Directly in Node.js (Zero Installs Required)
Because Alpha uses standard ES Modules with explicit \`.js\` relative specifiers in \`dist/esm/\`, you can immediately run scripts inside the \`Alpha/\` folder with Node 18+:

\`\`\`bash
node examples/runnable-node-demo.js
node tests/verify-alpha-library.mjs
\`\`\`

## Using in TypeScript Projects
Point any TypeScript file (for example \`Alpha/script.ts\`) at \`./src/index\` or \`./dist/esm/index.js\`:

\`\`\`ts
import { World, createGravityLaw, RigidBody } from './src/index';
\`\`\`

\`tsconfig.json\` is configured with \`strict: true\` and \`noImplicitAny: true\`.

## Using in the Browser
- With **Vite / esbuild / Parcel / Webpack**: drop \`Alpha/\` into your project (e.g. \`src/vendor/Alpha\`) and import from \`'./vendor/Alpha/src/index'\` or \`'./vendor/Alpha/dist/esm/index.js'\`.
- With native browser ES Modules (\`<script type="module">\` over any HTTP server): import directly from \`./dist/esm/index.js\`.
`;

  files['docs/ARCHITECTURE.md'] = `# Alpha Library Architecture

Every subsystem is organized by domain inside \`src/\` with mirrored builds in \`dist/esm/\` and type definitions in \`dist/types/\`:

1. \`src/core/\` — \`World\`, \`AlphaWindow\`, \`AlphaGame\`, \`AlphaConsole\`, and shared \`types\`.
2. \`src/bodies/\` — \`RigidBody\`, \`SoftBody\`, and \`ParticleSystem\`.
3. \`src/collision/\` — \`SpatialHashGrid\`, SAT convex polygon & capsule/circle/segment narrowphase, swept AABB & TOI.
4. \`src/constraints/\` — \`Joint\`, \`createChain\`, \`Ragdoll\`, \`Skeletons\`, \`createSpinner\`, \`createWheeledVehicle\`, \`createGun\`, \`createTerrainChain\`.
5. \`src/laws/\` — 16 composable \`Law\` modules applied prior to integration each substep.
6. \`src/fluid/\` — 2D SPH \`FluidSimulator\` using \`SpatialHashGrid\` neighbour search.
7. \`src/destruction/\` — \`DestructionManager\` with polygon clipping, collision damage, breakable joints, and deferred mutation queue.
8. \`src/nature/\` — \`buildSpriteEntity\`, \`extractColliderFromImageData\`, \`generateEditableSoftMesh\`.
9. \`src/vendor/\` — Complete vendored \`InkAndBones\` procedural character engine and \`PhaserBox2D\` (Box2D v3).
${variant === 'full' ? '10. `src/integrations/` — Optional `CanvasRenderer2D` and `mountAlpha` browser loop.' : ''}
`;

  files['docs/INTEGRATIONS.md'] = `# Rendering & Engine Integration Guide

## Integrating Into Any Renderer (Canvas 2D, PixiJS, Three.js, Custom Engine)
Alpha separates physics state from rendering. After calling \`world.step(1 / 60)\`, read:
- Rigid bodies: \`for (const b of world.rigidBodies)\` -> \`b.position\`, \`b.angle\`, \`b.shapeType\`, \`b.getWorldVertices()\`
- Soft bodies: \`for (const sb of world.softBodies)\` -> \`sb.nodes\`, \`sb.springs\`
- Fluid: \`for (const fp of world.fluid.particles)\` -> \`fp.x\`, \`fp.y\`, \`fp.radius\`, \`fp.density\`
- Joints: \`for (const j of world.joints)\` -> \`j.getWorldAnchorA()\`, \`j.getWorldAnchorB()\`

${
  variant === 'full'
    ? `## Included Built-in Canvas Integration (Option B)
\`\`\`ts
import { World, createGravityLaw, mountAlpha } from '../dist/esm/index.js';
const handle = mountAlpha(canvasElement, { world, autoPlay: true });
\`\`\`
`
    : `## Option A Core Package Note
Built-in DOM canvas mounting (\`mountAlpha\`, \`CanvasRenderer2D\`) was omitted in Option A. Either iterate over \`world.rigidBodies\` in your own render loop, or re-export using **Option B (Complete Alpha Library + Optional Integrations)**.`
}
`;

  // Examples (all verified against real APIs and compiled by TypeScript strict mode)
  files['examples/01-rigid-body-collision.ts'] = `import {
  World,
  RigidBody,
  createGravityLaw,
  detectRigidCollision,
} from '../src/index';

export function runRigidBodyDemo() {
  const world = new World({ width: 900, height: 540 });
  world.addLaw(createGravityLaw(0, 480));

  const floor = world.addRigidBody({
    shape: 'box',
    isStatic: true,
    position: { x: 450, y: 500 },
    width: 800,
    height: 40,
  });
  void floor;

  const box = world.createBody({
    type: 'dynamic',
    shape: 'box',
    position: { x: 450, y: 455 },
    width: 50,
    height: 50,
    rigidness: 0.9,
  });

  const manifold = detectRigidCollision(box, floor);
  void RigidBody;
  for (let i = 0; i < 60; i++) {
    world.step(1 / 60);
  }

  return {
    initialOverlap: Boolean(manifold),
    boxY: box.position.y,
    bodyCount: world.rigidBodies.length,
  };
}
`;

  files['examples/02-laws-and-softbody.ts'] = `import {
  World,
  createGravityLaw,
  createFrictionAndDragLaw,
  createSoftBlob,
  createVortex,
} from '../src/index';

export function runLawsAndSoftBodyDemo() {
  const world = new World({ width: 900, height: 540 });
  world.addLaw(createGravityLaw(0, 400));
  world.addLaw(createFrictionAndDragLaw(0.05, 0.02));

  const blob = createSoftBlob(world, { x: 450, y: 200 }, {
    radius: 56,
    segments: 14,
    rigidness: 0.35,
  });

  const vortex = createVortex(world, { x: 450, y: 320 }, {
    radius: 260,
    strength: 95000,
  });

  for (let i = 0; i < 45; i++) {
    world.step(1 / 60);
  }

  return {
    nodeCount: blob.nodes.length,
    vortexActive: vortex.enabled,
    firstNodePos: { x: blob.nodes[0].position.x, y: blob.nodes[0].position.y },
  };
}
`;

  files['examples/03-fluid-and-destruction.ts'] = `import { World, createGravityLaw } from '../src/index';

export function runFluidAndDestructionDemo() {
  const world = new World({ width: 900, height: 540 });
  world.addLaw(createGravityLaw(0, 450));

  // SPH Fluid Container & Emitter
  world.fluid.addContainer({ x: 180, y: 320, width: 540, height: 200 });
  world.fluid.addEmitter({
    x: 450,
    y: 120,
    direction: { x: 0, y: 1 },
    speed: 140,
    rate: 120,
  });

  // Destructible rigid body
  const crate = world.createBody({
    type: 'dynamic',
    shape: 'box',
    position: { x: 450, y: 280 },
    width: 64,
    height: 64,
    rigidness: 0.8,
  });
  world.destruction.makeDestructible(crate, {
    maxHealth: 50,
    fragmentCount: 4,
    fragmentLife: 8,
  });
  world.destruction.applyDamage(crate, 60, { x: 450, y: 280 });

  for (let i = 0; i < 30; i++) {
    world.step(1 / 60);
  }

  return {
    fluidParticles: world.fluid.particles.length,
    destructionStats: world.destruction.getStats(),
  };
}
`;

  files['examples/04-ragdoll-and-vortex.ts'] = `import { World, createGravityLaw, createRagdoll, createSpinner } from '../src/index';

export function runRagdollAndSpinnerDemo() {
  const world = new World({ width: 900, height: 540 });
  world.addLaw(createGravityLaw(0, 420));

  const ragdoll = createRagdoll(world, { position: { x: 360, y: 180 }, scale: 72 });
  const spinner = createSpinner(world, { position: { x: 540, y: 360 }, length: 160, motorSpeed: 2.5 });

  for (let i = 0; i < 40; i++) {
    world.step(1 / 60);
  }

  return {
    ragdollBodies: ragdoll.bodies.length,
    ragdollJoints: ragdoll.joints.length,
    spinnerBodyAngle: spinner.blade.angle,
  };
}
`;

  files['examples/runnable-node-demo.js'] = `import {
  World,
  RigidBody,
  createGravityLaw,
  createSoftBlob,
  createVortex,
  createRagdoll,
} from '../dist/esm/index.js';

const world = new World({ width: 900, height: 540 });
world.addLaw(createGravityLaw(0, 480));

const floor = world.addRigidBody({
  shape: 'box',
  isStatic: true,
  position: { x: 450, y: 500 },
  width: 800,
  height: 30,
});
void RigidBody;
void floor;

const crate = world.createBody({
  type: 'dynamic',
  shape: 'box',
  position: { x: 450, y: 140 },
  width: 48,
  height: 48,
  rigidness: 0.9,
});

const blob = createSoftBlob(world, { x: 260, y: 180 }, { radius: 42, rigidness: 0.35 });
createVortex(world, { x: 450, y: 280 }, { radius: 220, strength: 60000 });
const ragdoll = createRagdoll(world, { position: { x: 640, y: 180 } });
world.fluid.addContainer({ x: 100, y: 360, width: 700, height: 150 });
world.fluid.addParticle(300, 320);

for (let frame = 0; frame < 60; frame++) {
  world.step(1 / 60);
}

console.log('[Alpha Library Demo] Bodies:', world.rigidBodies.length);
console.log('[Alpha Library Demo] Soft blob nodes:', blob.nodes.length);
console.log('[Alpha Library Demo] Ragdoll parts:', ragdoll.bodies.length);
console.log('[Alpha Library Demo] Crate position:', {
  x: Number(crate.position.x.toFixed(2)),
  y: Number(crate.position.y.toFixed(2)),
});
console.log('[Alpha Library Demo] Fluid particles:', world.fluid.particles.length);
`;

  if (variant === 'full') {
    files['examples/browser-canvas-demo.html'] = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Alpha Library — Option B Browser Canvas Demo</title>
  <style>
    html, body { margin: 0; width: 100%; height: 100%; background: #0B111E; overflow: hidden; }
    canvas { display: block; width: 100%; height: 100%; }
  </style>
</head>
<body>
  <canvas id="scene"></canvas>
  <script type="module">
    import { World, createGravityLaw, createBox, createCircle, createRagdoll, mountAlpha } from '../dist/esm/index.js';

    const world = new World({ width: 960, height: 540, backgroundColor: '#0B111E' });
    world.addLaw(createGravityLaw(0, 480));
    createBox(world, { x: 480, y: 500 }, { width: 840, height: 28, isStatic: true, color: '#334155' });
    createCircle(world, { x: 420, y: 120 }, { radius: 26, restitution: 0.72, color: '#38BDF8' });
    createRagdoll(world, { x: 560, y: 160 });

    const canvas = document.getElementById('scene');
    mountAlpha(canvas, { world, autoPlay: true, fillContainer: true });
  </script>
</body>
</html>
`;
  } else {
    files['examples/browser-canvas-demo.html'] = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Alpha Library — Core Physics Headless Canvas Loop</title>
  <style>
    html, body { margin: 0; width: 100%; height: 100%; background: #0B111E; overflow: hidden; }
    canvas { display: block; width: 100%; height: 100%; }
  </style>
</head>
<body>
  <canvas id="scene" width="900" height="540"></canvas>
  <script type="module">
    import { World, createGravityLaw, createBox, createCircle } from '../dist/esm/index.js';

    const world = new World({ width: 900, height: 540 });
    world.addLaw(createGravityLaw(0, 480));
    createBox(world, { x: 450, y: 500 }, { width: 800, height: 28, isStatic: true, color: '#334155' });
    createCircle(world, { x: 450, y: 120 }, { radius: 24, restitution: 0.75, color: '#38BDF8' });

    const canvas = document.getElementById('scene');
    const ctx = canvas.getContext('2d');
    function tick() {
      world.step(1 / 60);
      ctx.fillStyle = world.backgroundColor;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      for (const b of world.rigidBodies) {
        ctx.fillStyle = b.color || '#38BDF8';
        if (b.shapeType === 'circle') {
          ctx.beginPath();
          ctx.arc(b.position.x, b.position.y, b.radius, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const verts = b.getWorldVertices();
          if (verts.length > 0) {
            ctx.beginPath();
            ctx.moveTo(verts[0].x, verts[0].y);
            for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i].x, verts[i].y);
            ctx.closePath();
            ctx.fill();
          }
        }
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  </script>
</body>
</html>
`;
  }

  files['examples/README.md'] = `# Alpha Library Examples

- \`01-rigid-body-collision.ts\` — \`World\`, \`RigidBody\`, gravity law, \`rigidness\`, and \`detectRigidCollision\`
- \`02-laws-and-softbody.ts\` — Gravity, drag, \`createSoftBlob\`, and \`createVortex\`
- \`03-fluid-and-destruction.ts\` — SPH \`FluidSimulator\` and \`DestructionManager\` fragmentation
- \`04-ragdoll-and-vortex.ts\` — Articulated \`createRagdoll\` and motorized \`createSpinner\`
- \`runnable-node-demo.js\` — Direct Node.js execution (\`node examples/runnable-node-demo.js\`)
- \`browser-canvas-demo.html\` — Browser ES Module canvas demonstration
`;

  files['tests/verify-alpha-library.mjs'] = `import assert from 'node:assert/strict';
import {
  World,
  RigidBody,
  SoftBody,
  createGravityLaw,
  createSoftBlob,
  createVortex,
  createRagdoll,
  detectRigidCollision,
  extractColliderFromImageData,
  FluidSimulator,
  DestructionManager,
  alphaConsole,
} from '../dist/esm/index.js';
import { ALPHA_PRESETS } from '../dist/esm/presets.js';

// 1. World + RigidBody + Gravity + Collision
const world = new World({ width: 900, height: 540 });
world.addLaw(createGravityLaw(0, 480));
const floor = world.addRigidBody({
  shape: 'box',
  isStatic: true,
  position: { x: 450, y: 500 },
  width: 800,
  height: 40,
});
assert.equal(floor instanceof RigidBody, true);
const box = world.createBody({
  type: 'dynamic',
  shape: 'box',
  position: { x: 450, y: 460 },
  width: 50,
  height: 50,
  rigidness: 0.9,
});
assert.equal(Boolean(detectRigidCollision(box, floor)), true);
assert.equal(box.rigidness, 0.9);

// 2. SoftBody + Laws (Vortex)
const blob = createSoftBlob(world, { x: 250, y: 200 }, { radius: 44, rigidness: 0.35 });
assert.equal(blob instanceof SoftBody, true);
assert.ok(blob.nodes.length >= 6);
const vortex = createVortex(world, { x: 450, y: 260 }, { radius: 220, strength: 85000 });
assert.equal(vortex.enabled, true);

// 3. Fluid simulation
assert.equal(world.fluid instanceof FluidSimulator, true);
world.fluid.addContainer({ x: 100, y: 300, width: 700, height: 220 });
world.fluid.addEmitter({ x: 300, y: 200, direction: { x: 0, y: 1 }, rate: 120, speed: 120 });

// 4. Destruction
assert.equal(world.destruction instanceof DestructionManager, true);
world.destruction.makeDestructible(box, { maxHealth: 40, fragmentCount: 4 });
world.destruction.applyDamage(box, 60, { x: 450, y: 460 });

// 5. Ragdoll & Nature
const ragdoll = createRagdoll(world, { position: { x: 640, y: 180 } });
assert.ok(ragdoll.bodies.length >= 5);
const hull = extractColliderFromImageData(
  {
    width: 8,
    height: 8,
    data: Array.from({ length: 8 * 8 * 4 }, (_, idx) => (idx % 4 === 3 ? 255 : 100)),
  },
  64,
  64
);
assert.ok(hull.length >= 3);

// 6. Run physics ticks cleanly
for (let i = 0; i < 30; i++) {
  world.step(1 / 60);
}
assert.ok(world.fluid.particles.length > 0);
assert.ok(world.destruction.getStats().totalFractures >= 1);
assert.ok(Array.isArray(ALPHA_PRESETS) && ALPHA_PRESETS.length > 0);
alphaConsole.info('Standalone Alpha library verification passed.');
console.log('[Alpha Self-Test] All core physics subsystems verified successfully.');
`;

  return files;
}

function getLeakPatternMatch(content: string, projectRoot: string): string | null {
  const forbiddenLiterals = [
    '/api/compile',
    '/api/export',
    'AlphaWorkbench',
    'ProjectAssetHub',
    'FileExplorer',
    'lucide-react',
    projectRoot,
  ];
  for (const pat of forbiddenLiterals) {
    if (pat && content.includes(pat)) return pat;
  }
  return null;
}

function inspectModuleImportsForLeaks(filePath: string, sourceText: string): string | null {
  const isJs = filePath.endsWith('.js') || filePath.endsWith('.mjs');
  const sf = ts.createSourceFile(
    filePath,
    sourceText,
    ts.ScriptTarget.ES2022,
    true,
    isJs ? ts.ScriptKind.JS : ts.ScriptKind.TS
  );
  const forbiddenSpecifiers = ['react', 'react-dom', 'next/', '@/components', '@/app', '@/lib/file-explorer'];

  for (const st of sf.statements) {
    if (
      (ts.isImportDeclaration(st) || ts.isExportDeclaration(st)) &&
      st.moduleSpecifier &&
      ts.isStringLiteral(st.moduleSpecifier)
    ) {
      const spec = st.moduleSpecifier.text;
      for (const bad of forbiddenSpecifiers) {
        if (spec === bad || spec.startsWith(bad)) {
          return spec;
        }
      }
    }
  }
  return null;
}

const cachedPackages = new Map<string, { mtimeKey: string; pkg: AlphaLibraryPackageResult }>();

function computePackageMtimeKey(projectRoot: string, variant: AlphaLibraryVariant): string {
  const dirs = [
    path.join(projectRoot, 'lib', 'alpha'),
    path.join(projectRoot, 'ink-and-bones-main', 'src'),
  ];
  const parts: string[] = [ALPHA_LIB_VERSION, variant];
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).sort()) {
      if (!f.endsWith('.ts')) continue;
      const st = fs.statSync(path.join(dir, f));
      parts.push(`${dir}/${f}:${st.mtimeMs}:${st.size}`);
    }
  }
  const extraFiles = [
    path.join(projectRoot, 'phaser-box2d-main', 'vite-template', 'src', 'PhaserBox2D.js'),
    path.join(projectRoot, 'lib', 'export', 'standaloneMediaSource.ts'),
    path.join(projectRoot, 'lib', 'export', 'alphaLibraryExporter.ts'),
  ];
  for (const ef of extraFiles) {
    if (fs.existsSync(ef)) {
      const st = fs.statSync(ef);
      parts.push(`${ef}:${st.mtimeMs}:${st.size}`);
    }
  }
  return parts.join('|');
}

/**
 * Builds the complete, strictly typed, compiled, and verified standalone `Alpha` library distribution.
 * Output file paths are relative to the single top-level `Alpha/` directory.
 */
export function buildAlphaLibraryPackage(
  projectRoot: string = process.cwd(),
  variant: AlphaLibraryVariant = 'core'
): AlphaLibraryPackageResult {
  const mtimeKey = computePackageMtimeKey(projectRoot, variant);
  const cached = cachedPackages.get(variant);
  if (cached && cached.mtimeKey === mtimeKey) {
    return cached.pkg;
  }

  const alphaDir = path.join(projectRoot, 'lib', 'alpha');
  const inkDir = path.join(projectRoot, 'ink-and-bones-main', 'src');
  const box2dFile = path.join(
    projectRoot,
    'phaser-box2d-main',
    'vite-template',
    'src',
    'PhaserBox2D.js'
  );
  const tsLibDir = path.join(projectRoot, 'node_modules', 'typescript', 'lib');

  const box2dSource = fs.readFileSync(box2dFile, 'utf8');
  const box2dDecl = generateBox2DDts(box2dSource);

  const srcFiles = new Map<string, string>();
  const excludedModules: string[] = [];
  const includedIntegrations: string[] = [];

  const alphaRawFiles = fs
    .readdirSync(alphaDir)
    .filter((f) => f.endsWith('.ts'))
    .sort();

  let engineModuleCount = 0;
  for (const fname of alphaRawFiles) {
    const destRel = ALPHA_MODULE_DEST[fname];
    if (!destRel) {
      throw new Error(`Unmapped Alpha module "${fname}" — update ALPHA_MODULE_DEST before exporting.`);
    }
    if (variant === 'core' && OPTIONAL_INTEGRATION_SOURCE_FILES.has(fname)) {
      excludedModules.push(`src/${destRel}`);
      continue;
    }
    if (variant === 'full' && OPTIONAL_INTEGRATION_SOURCE_FILES.has(fname)) {
      includedIntegrations.push(`src/${destRel}`);
    }

    engineModuleCount++;
    const rawSource =
      fname === 'media.ts'
        ? getStandaloneMediaSource()
        : fs.readFileSync(path.join(alphaDir, fname), 'utf8');

    const rewritten = rewriteModularAlphaTsFile(fname, rawSource, destRel, variant);
    srcFiles.set(destRel, rewritten);
  }

  if (variant === 'full') {
    srcFiles.set('integrations/index.ts', generateIntegrationsBarrelTs());
    includedIntegrations.push('src/integrations/index.ts');
  }

  const inkRawFiles = fs
    .readdirSync(inkDir)
    .filter((f) => f.endsWith('.ts'))
    .sort();
  for (const fname of inkRawFiles) {
    const content = fs.readFileSync(path.join(inkDir, fname), 'utf8');
    srcFiles.set(`vendor/ink-and-bones/${fname}`, content);
  }

  // Place Box2D JS + TypeScript declarations together under src/vendor/box2d/
  srcFiles.set('vendor/box2d/PhaserBox2D.js', box2dSource);
  srcFiles.set('vendor/box2d/PhaserBox2D.d.ts', box2dDecl.dts);

  // Compile all Alpha/src/**/*.ts in strict mode using TypeScript Compiler API
  // Emitting BOTH dist/esm/*.js (with .js specifiers) and dist/types/*.d.ts
  const virtualPkgRoot = path.normalize('/__alpha_standalone_lib__');
  const vSrcRoot = path.join(virtualPkgRoot, 'src');
  const vDistEsmRoot = path.join(virtualPkgRoot, 'dist', 'esm');
  const vDistTypesRoot = path.join(virtualPkgRoot, 'dist', 'types');

  const toVirtualSrc = (rel: string) => path.normalize(path.join(vSrcRoot, ...rel.split('/')));

  const virtualSrcMap = new Map<string, string>();
  for (const [rel, content] of srcFiles.entries()) {
    virtualSrcMap.set(toVirtualSrc(rel), content);
  }

  const compilerOptions: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    noImplicitAny: true,
    esModuleInterop: true,
    skipLibCheck: true,
    allowJs: true,
    declaration: true,
    declarationMap: false,
    sourceMap: false,
    removeComments: false,
    rootDir: vSrcRoot,
    outDir: vDistEsmRoot,
    declarationDir: vDistTypesRoot,
    lib: ['lib.es2022.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
  };

  const host = ts.createCompilerHost(compilerOptions);
  const libCache = new Map<string, ts.SourceFile>();

  const resolveDiskLibFile = (fileName: string): string | null => {
    if (!path.isAbsolute(fileName) && fileName.startsWith('lib.')) {
      const cand = path.join(tsLibDir, fileName);
      if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand;
    }
    const norm = path.normalize(fileName);
    const tsLibPrefix = tsLibDir.endsWith(path.sep) ? tsLibDir : tsLibDir + path.sep;
    if (norm.startsWith(tsLibPrefix) && fs.existsSync(norm) && fs.statSync(norm).isFile()) {
      return norm;
    }
    return null;
  };

  host.getSourceFile = (fileName, languageVersion) => {
    const norm = path.normalize(fileName);
    if (virtualSrcMap.has(norm)) {
      const kind = norm.endsWith('.js') ? ts.ScriptKind.JS : ts.ScriptKind.TS;
      return ts.createSourceFile(norm, virtualSrcMap.get(norm)!, languageVersion, true, kind);
    }
    const libPath = resolveDiskLibFile(fileName);
    if (libPath) {
      const hit = libCache.get(libPath);
      if (hit) return hit;
      const sf = ts.createSourceFile(
        libPath,
        fs.readFileSync(libPath, 'utf8'),
        languageVersion,
        true
      );
      libCache.set(libPath, sf);
      return sf;
    }
    return undefined;
  };

  host.fileExists = (fileName) => {
    const norm = path.normalize(fileName);
    if (virtualSrcMap.has(norm)) return true;
    return resolveDiskLibFile(fileName) !== null;
  };

  host.readFile = (fileName) => {
    const norm = path.normalize(fileName);
    if (virtualSrcMap.has(norm)) return virtualSrcMap.get(norm);
    const libPath = resolveDiskLibFile(fileName);
    if (libPath) return fs.readFileSync(libPath, 'utf8');
    return undefined;
  };

  host.resolveModuleNames = (moduleNames, containingFile) => {
    const normContaining = path.normalize(containingFile);
    const dir = path.dirname(normContaining);
    return moduleNames.map((modName): ts.ResolvedModuleFull | undefined => {
      if (modName === './PhaserBox2D.js' || modName.endsWith('/PhaserBox2D.js')) {
        const dtsPath = toVirtualSrc('vendor/box2d/PhaserBox2D.d.ts');
        return {
          resolvedFileName: dtsPath,
          isExternalLibraryImport: false,
          extension: ts.Extension.Dts,
        };
      }
      if (!modName.startsWith('./') && !modName.startsWith('../')) return undefined;
      const base = path.normalize(path.resolve(dir, modName));
      const tries: Array<{ p: string; ext: ts.Extension }> = [
        { p: `${base}.ts`, ext: ts.Extension.Ts },
        { p: `${base}.d.ts`, ext: ts.Extension.Dts },
        { p: base, ext: base.endsWith('.d.ts') ? ts.Extension.Dts : ts.Extension.Ts },
        { p: path.join(base, 'index.ts'), ext: ts.Extension.Ts },
      ];
      for (const t of tries) {
        if (virtualSrcMap.has(t.p)) {
          return {
            resolvedFileName: t.p,
            isExternalLibraryImport: false,
            extension: t.ext,
          };
        }
      }
      return undefined;
    });
  };

  const tsRootFiles = Array.from(srcFiles.keys())
    .filter((rel) => rel.endsWith('.ts') && !rel.endsWith('.d.ts'))
    .map((rel) => toVirtualSrc(rel));

  const program = ts.createProgram(tsRootFiles, compilerOptions, host);
  const compileErrors: AlphaLibraryDiagnostic[] = [];

  for (const vp of tsRootFiles) {
    const sf = program.getSourceFile(vp);
    if (!sf) continue;
    const diags = [
      ...program.getSyntacticDiagnostics(sf),
      ...program.getSemanticDiagnostics(sf),
    ];
    for (const d of diags) {
      if (d.category !== ts.DiagnosticCategory.Error) continue;
      let line = 1;
      let column = 1;
      const file = path.relative(virtualPkgRoot, vp).replace(/\\/g, '/');
      if (d.file && d.start !== undefined) {
        const pos = d.file.getLineAndCharacterOfPosition(d.start);
        line = pos.line + 1;
        column = pos.character + 1;
      }
      compileErrors.push({
        file,
        line,
        column,
        code: d.code,
        message: ts.flattenDiagnosticMessageText(d.messageText, '\n'),
      });
    }
  }

  if (compileErrors.length > 0) {
    throw new Error(
      `Alpha Library TypeScript compilation failed (${compileErrors.length} error(s)):\n` +
        compileErrors
          .slice(0, 8)
          .map((e) => `  ${e.file} (${e.line}:${e.column}) TS${e.code}: ${e.message}`)
          .join('\n')
    );
  }

  const emittedEsm: Record<string, string> = {};
  const emittedTypes: Record<string, string> = {};

  const emitResult = program.emit(
    undefined,
    (fileName, text) => {
      const norm = path.normalize(fileName);
      const rel = path.relative(virtualPkgRoot, norm).replace(/\\/g, '/');
      if (rel.startsWith('dist/esm/') && rel.endsWith('.js')) {
        emittedEsm[rel] = text;
      } else if (rel.startsWith('dist/types/') && rel.endsWith('.d.ts')) {
        emittedTypes[rel] = text;
        // Also ship sibling .d.ts inside dist/esm/ so direct imports from './dist/esm/index.js'
        // typecheck strictly even without resolving via dist/types/.
        const siblingEsmDts = rel.replace(/^dist\/types\//, 'dist/esm/');
        emittedTypes[siblingEsmDts] = text;
      }
    },
    undefined,
    false,
    {
      after: [createModuleSpecifierTransformer<ts.SourceFile>(toJsModuleSpecifier)],
      afterDeclarations: [createModuleSpecifierTransformer<ts.SourceFile | ts.Bundle>(toJsModuleSpecifier)],
    }
  );

  const emitErrors = emitResult.diagnostics.filter(
    (d) => d.category === ts.DiagnosticCategory.Error
  );
  if (emitErrors.length > 0) {
    throw new Error(
      `Alpha Library declaration/ESM emit failed:\n` +
        emitErrors
          .slice(0, 5)
          .map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'))
          .join('\n')
    );
  }

  // Copy vendor Box2D JS + declarations into both dist/esm and dist/types
  emittedEsm['dist/esm/vendor/box2d/PhaserBox2D.js'] = box2dSource;
  emittedTypes['dist/types/vendor/box2d/PhaserBox2D.d.ts'] = box2dDecl.dts;
  emittedTypes['dist/esm/vendor/box2d/PhaserBox2D.d.ts'] = box2dDecl.dts;

  // Assemble complete files map (all relative to top-level `Alpha/`)
  const files: Record<string, string> = {};
  for (const [rel, content] of srcFiles.entries()) {
    files[`src/${rel}`] = content;
  }
  Object.assign(files, emittedEsm, emittedTypes);

  const docsAndExamples = generateDocsAndExamples(variant);
  Object.assign(files, docsAndExamples);

  files['package.json'] = generatePackageJson(variant);
  files['tsconfig.json'] = generateTsConfigJson();
  files['alpha.config.json'] = generateAlphaConfigJson(
    variant,
    excludedModules,
    includedIntegrations
  );

  // Verify ESM module graph across dist/esm/* + examples/*.js + tests/*.mjs
  const esmAndExampleJs: Record<string, string> = {};
  for (const [p, c] of Object.entries(files)) {
    if (p.startsWith('dist/esm/') || p.startsWith('examples/') || p.startsWith('tests/')) {
      if (p.endsWith('.js') || p.endsWith('.mjs')) {
        esmAndExampleJs[p] = c;
      }
    }
  }
  verifyEsmFilesStandalone(esmAndExampleJs, new Set(['dist/esm/vendor/box2d/PhaserBox2D.js']));

  const exportedSymbols = collectExportNamesFromJsGraph('dist/esm/index.js', emittedEsm);

  // Compile all generated TypeScript examples strictly against the exported `src/` to guarantee accuracy
  const exampleTsRelPaths = Object.keys(files).filter(
    (p) => p.startsWith('examples/') && p.endsWith('.ts')
  );
  if (exampleTsRelPaths.length > 0) {
    const exSrcMap = new Map<string, string>(virtualSrcMap);
    for (const rel of exampleTsRelPaths) {
      exSrcMap.set(path.normalize(path.join(virtualPkgRoot, ...rel.split('/'))), files[rel]);
    }
    const exHost = ts.createCompilerHost({ ...compilerOptions, noEmit: true, declaration: false });
    exHost.getSourceFile = (fileName, languageVersion) => {
      const norm = path.normalize(fileName);
      if (exSrcMap.has(norm)) {
        const kind = norm.endsWith('.js') ? ts.ScriptKind.JS : ts.ScriptKind.TS;
        return ts.createSourceFile(norm, exSrcMap.get(norm)!, languageVersion, true, kind);
      }
      return host.getSourceFile(fileName, languageVersion);
    };
    exHost.fileExists = (fileName) => {
      const norm = path.normalize(fileName);
      return exSrcMap.has(norm) || host.fileExists(fileName);
    };
    exHost.readFile = (fileName) => {
      const norm = path.normalize(fileName);
      return exSrcMap.get(norm) ?? host.readFile(fileName);
    };
    exHost.resolveModuleNames = host.resolveModuleNames;

    const exRoots = exampleTsRelPaths.map((rel) =>
      path.normalize(path.join(virtualPkgRoot, ...rel.split('/')))
    );
    const exProgram = ts.createProgram(
      exRoots,
      { ...compilerOptions, noEmit: true, declaration: false },
      exHost
    );
    for (const rp of exRoots) {
      const sf = exProgram.getSourceFile(rp);
      if (!sf) continue;
      const diags = [
        ...exProgram.getSyntacticDiagnostics(sf),
        ...exProgram.getSemanticDiagnostics(sf),
      ].filter((d) => d.category === ts.DiagnosticCategory.Error);
      if (diags.length > 0) {
        throw new Error(
          `Example compilation error in ${path.relative(virtualPkgRoot, rp)}: ${ts.flattenDiagnosticMessageText(diags[0].messageText, '\n')}`
        );
      }
    }
  }

  // Strict security / isolation audit: ensure zero playground/GUI/website/root leaks
  for (const [rel, content] of Object.entries(files)) {
    if (rel.endsWith('.ts') || rel.endsWith('.js') || rel.endsWith('.mjs')) {
      const badSpec = inspectModuleImportsForLeaks(rel, content);
      if (badSpec) {
        throw new Error(`Alpha Library export isolation breach: "${rel}" imports "${badSpec}".`);
      }
    }
    const leakHit = getLeakPatternMatch(content, projectRoot);
    if (leakHit) {
      throw new Error(
        `Alpha Library export isolation breach: "${rel}" contains forbidden ref "${leakHit}".`
      );
    }
  }

  // Compute deterministic fingerprint + breakdown stats
  const hash = crypto.createHash('sha256');
  hash.update(`Alpha@${ALPHA_LIB_VERSION}:${variant}\n`);
  let uncompressedBytes = 0;
  for (const k of Object.keys(files).sort()) {
    const content = files[k];
    uncompressedBytes += Buffer.byteLength(content, 'utf8');
    hash.update(`${k}:${content.length}\n`);
    hash.update(content);
    hash.update('\n');
  }
  const fingerprint = hash.digest('hex').slice(0, 24);

  const keys = Object.keys(files);
  const pkg: AlphaLibraryPackageResult = {
    variant,
    rootFolderName: 'Alpha',
    version: ALPHA_LIB_VERSION,
    fingerprint,
    files,
    stats: {
      totalFiles: keys.length,
      srcFiles: keys.filter((k) => k.startsWith('src/')).length,
      distEsmFiles: keys.filter((k) => k.startsWith('dist/esm/') && k.endsWith('.js')).length,
      distTypeFiles: keys.filter((k) => k.startsWith('dist/types/')).length,
      exampleFiles: keys.filter((k) => k.startsWith('examples/')).length,
      docFiles: keys.filter(
        (k) => k.startsWith('docs/') || k === 'README.md' || k === 'API_REFERENCE.md'
      ).length,
      testFiles: keys.filter((k) => k.startsWith('tests/')).length,
      engineModules: engineModuleCount,
      inkModules: inkRawFiles.length,
      box2dExports: box2dDecl.exportNames.length,
      exportedSymbolsCount: exportedSymbols.length,
      uncompressedBytes,
    },
    exportedSymbols,
    excludedModules,
    includedIntegrations,
    typecheckPassed: true,
    esmGraphVerified: true,
    securityClean: true,
  };

  cachedPackages.set(variant, { mtimeKey, pkg });
  return pkg;
}
