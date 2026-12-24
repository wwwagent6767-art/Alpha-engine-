import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import {
  type AlphaLibraryVariant,
  buildAlphaLibraryPackage,
} from './alphaLibraryExporter';
import { getStandaloneMediaSource } from './standaloneMediaSource';
import {
  ALPHA_LIBRARY_WARNING_SHORT,
  type ExportedSceneDescriptor,
  generateAlphaLibraryPackageJson,
  generateAlphaLibraryReadme,
  generateDependencyWarningFile,
  generateProjectCliScript,
  generateProjectEnvDts,
  generateProjectIndexHtml,
  generateProjectPackageJson,
  generateProjectReadme,
  generateProjectTsConfig,
  generateProjectViteConfig,
  generateProjectVsCodeFiles,
  generateScenesRegistryTs,
  generateStandaloneMainTs,
  generateWorkspaceCliScript,
  generateWorkspacePackageJson,
  generateWorkspaceReadme,
  generateWorkspaceVsCodeFiles,
} from './standaloneTemplates';

export const ENGINE_VERSION = '1.1.0';

export const MAX_PROJECT_FILES = 500;
export const MAX_SINGLE_FILE_BYTES = 400_000;
export const MAX_TOTAL_CODE_BYTES = 4_000_000;

export const IMAGE_ASSET_EXT_RE = /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif)$/i;
export const AUDIO_ASSET_EXT_RE = /\.(wav|mp3|ogg|m4a|aac|flac|weba|webm|opus)$/i;
export const FONT_ASSET_EXT_RE = /\.(woff2?|ttf|otf|eot)$/i;
export const ASSET_EXT_RE =
  /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif|wav|mp3|ogg|m4a|aac|flac|weba|webm|opus|woff2?|ttf|otf|eot)$/i;
export const SCRIPT_EXT_RE = /\.(tsx?|jsx?|mjs|cjs)$/i;

const FORBIDDEN_IMPORT_PREFIXES = [
  '@/components/',
  '@/lib/file-explorer/',
  '@/app/',
  'next/',
  'react',
  'react-dom',
];

const DIRECT_URL_PREFIXES = ['http://', 'https://', 'data:', 'blob:', '/'];

export interface ExportRequestBody {
  mode?: unknown;
  libraryVariant?: unknown;
  projectName?: unknown;
  entryPath?: unknown;
  entryCode?: unknown;
  selectedScenes?: unknown;
  codeFiles?: unknown;
  assetPaths?: unknown;
  includeAssets?: unknown;
  knownEngineFingerprint?: unknown;
  forceIncludeEngine?: unknown;
}

export interface ExportDiagnostic {
  file: string;
  line: number;
  column: number;
  code: number;
  message: string;
  stage?: string;
}

export interface PipelineStageReport {
  stage: number;
  name: string;
  status: 'pass' | 'fail' | 'warn';
  durationMs: number;
  details: string;
  warnings?: string[];
}

export interface ExportedSceneSummary {
  id: string;
  name: string;
  path: string;
  isDefault: boolean;
  dependencies: string[];
  assets: string[];
}

export interface ExportPipelineReport {
  stages: PipelineStageReport[];
  scenes: ExportedSceneSummary[];
  dependencies: {
    resolvedModulesCount: number;
    reachableFiles: string[];
    unusedCodeFiles: string[];
  };
  assets: {
    totalPackagedAssets: number;
    referencedAssetCount: number;
    runtimeJsonAssets: string[];
    byCategory: {
      image: number;
      audio: number;
      font: number;
      json: number;
      other: number;
    };
    unusedAssets: string[];
  };
  verifiedExports: {
    checkedFiles: number;
    checkedImports: number;
    missingExports: number;
    exportedSymbolsCount: number;
  };
  security: {
    traversalChecksPassed: boolean;
    externalDevRefsCount: number;
    backgroundEditingUiRemoved: boolean;
    objectSpawningUiRemoved: boolean;
  };
}

export interface StandaloneLibraryBundle {
  files: Record<string, string>;
  engineFileCount: number;
  inkFileCount: number;
  box2dExportCount: number;
  indexExportNames: string[];
  fingerprint: string;
}

export interface ExportPipelineSuccess {
  ok: true;
  status: 200;
  mode: 'project' | 'library' | 'workspace';
  libraryVariant?: AlphaLibraryVariant;
  excludedModules?: string[];
  includedIntegrations?: string[];
  uncompressedBytes?: number;
  projectName: string;
  entryPath: string;
  engineVersion: string;
  engineFingerprint: string;
  engineUpToDate: boolean;
  engineFilesIncluded: boolean;
  warning: string;
  files: Record<string, string>;
  engineFiles: Record<string, string>;
  workspaceFiles?: Record<string, string>;
  workspaceReadme?: string;
  binaryAssetPaths: string[];
  runtimeJsonAssetPaths: string[];
  scenes: ExportedSceneSummary[];
  verifiedExports: {
    checkedFiles: number;
    missingExports: number;
    exportedSymbolsCount: number;
  };
  pipelineReport: ExportPipelineReport;
  stats: {
    totalTextFiles: number;
    engineModules: number;
    inkModules: number;
    box2dExports: number;
    userCodeFiles: number;
    sceneCount: number;
    assetCount: number;
    engineBytesSkipped: number;
  };
}

export interface ExportPipelineFailure {
  ok: false;
  status: number;
  error: string;
  failedStage: string;
  diagnostics: ExportDiagnostic[];
  pipelineReport?: {
    stages: PipelineStageReport[];
  };
}

export type ExportPipelineResult = ExportPipelineSuccess | ExportPipelineFailure;

/**
 * Strictly validates & normalizes a project-relative POSIX path, rejecting
 * leading slashes, Windows drive prefixes, NUL bytes, and upward traversal escaping root.
 */
export function validateSafeRelativePath(
  raw: string
): { ok: true; path: string } | { ok: false; reason: string } {
  if (typeof raw !== 'string') {
    return { ok: false, reason: 'Path must be a string.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, reason: 'Path must not be empty.' };
  }
  if (trimmed.includes('\0')) {
    return { ok: false, reason: `Path "${raw}" contains illegal null byte.` };
  }
  if (/^[a-zA-Z]:/.test(trimmed)) {
    return { ok: false, reason: `Path "${raw}" uses a forbidden OS drive letter.` };
  }
  const slashNorm = trimmed.replace(/\\/g, '/');
  if (slashNorm.startsWith('/')) {
    return { ok: false, reason: `Absolute path "${raw}" is forbidden in project exports.` };
  }
  if (/^[a-zA-Z]+:\/\//.test(slashNorm)) {
    return { ok: false, reason: `URI path "${raw}" is forbidden as a project file path.` };
  }

  const out: string[] = [];
  for (const seg of slashNorm.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (out.length === 0) {
        return {
          ok: false,
          reason: `Path traversal violation: "${raw}" escapes above project root.`,
        };
      }
      out.pop();
      continue;
    }
    out.push(seg);
  }
  const normalized = out.join('/');
  if (!normalized) {
    return { ok: false, reason: `Path "${raw}" resolves to empty.` };
  }
  return { ok: true, path: normalized };
}

export function sanitizeProjectName(raw: unknown): string {
  if (typeof raw !== 'string') return 'alpha-project';
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || 'alpha-project';
}

function toPosixRelative(fromFile: string, toFile: string): string {
  const fromDir = path.posix.dirname(fromFile);
  let rel = path.posix.relative(fromDir, toFile);
  if (!rel.startsWith('./') && !rel.startsWith('../')) {
    rel = `./${rel}`;
  }
  return rel;
}

function isDirectExternalUrl(ref: string): boolean {
  const trimmed = ref.trim();
  return DIRECT_URL_PREFIXES.some((prefix) => trimmed.startsWith(prefix));
}

function getLineAndCol(sf: ts.SourceFile, pos: number): { line: number; column: number } {
  const lc = sf.getLineAndCharacterOfPosition(pos);
  return { line: lc.line + 1, column: lc.character + 1 };
}

function createEsmImportRewriter(
  resolveSpecifier: (specifier: string) => string
): ts.TransformerFactory<ts.SourceFile> {
  return (context: ts.TransformationContext) => {
    const { factory } = context;

    const visit: ts.Visitor = (node) => {
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
        const nextSpec = resolveSpecifier(node.moduleSpecifier.text);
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
        const nextSpec = resolveSpecifier(node.moduleSpecifier.text);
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
        const nextSpec = resolveSpecifier(node.arguments[0].text);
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

    return (sourceFile: ts.SourceFile) => ts.visitNode(sourceFile, visit) as ts.SourceFile;
  };
}

function transpileToBrowserEsm(
  sourceText: string,
  fileName: string,
  resolveSpecifier: (specifier: string) => string
): { code: string; diagnostics: ExportDiagnostic[] } {
  const result = ts.transpileModule(sourceText, {
    fileName,
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
      allowJs: true,
      isolatedModules: true,
      sourceMap: false,
      removeComments: false,
    },
    transformers: {
      after: [createEsmImportRewriter(resolveSpecifier)],
    },
  });

  const diagnostics: ExportDiagnostic[] = (result.diagnostics ?? [])
    .filter((d) => d.category === ts.DiagnosticCategory.Error)
    .map((d) => {
      let line = 1;
      let column = 1;
      if (d.file && d.start !== undefined) {
        const pos = d.file.getLineAndCharacterOfPosition(d.start);
        line = pos.line + 1;
        column = pos.character + 1;
      }
      return {
        file: fileName,
        line,
        column,
        code: d.code,
        message: ts.flattenDiagnosticMessageText(d.messageText, '\n'),
      };
    });

  return { code: result.outputText, diagnostics };
}

function rewriteAlphaSourceForStandalone(fileName: string, source: string): string {
  let out = source;
  if (fileName === 'world.ts') {
    out = out.replace(
      /from\s+['"]\.\.\/file-explorer\/types\/AssetTypes['"]/g,
      `from './media'`
    );
    out = out.replace(
      /from\s+['"]\.\.\/\.\.\/ink-and-bones-main\/src\/index['"]/g,
      `from './vendor/ink-and-bones/index'`
    );
  } else if (fileName === 'index.ts' || fileName === 'inkRig.ts') {
    out = out.replace(
      /from\s+['"]\.\.\/\.\.\/ink-and-bones-main\/src\/index['"]/g,
      `from './vendor/ink-and-bones/index'`
    );
  } else if (fileName === 'box2d.ts') {
    out = out.replace(
      /from\s+['"]\.\.\/\.\.\/phaser-box2d-main\/vite-template\/src\/PhaserBox2D\.js['"]/g,
      `from './vendor/box2d/PhaserBox2D.js'`
    );
  }
  return out;
}

function collectJsExportsFromSource(
  filePath: string,
  code: string,
  resolveModule: (baseDir: string, spec: string) => { path: string; code: string } | null,
  cache: Map<string, Set<string>>,
  visiting: Set<string> = new Set()
): Set<string> {
  const existing = cache.get(filePath);
  if (existing) return existing;
  if (visiting.has(filePath)) return new Set();
  visiting.add(filePath);

  const exported = new Set<string>();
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
          if (ts.isIdentifier(decl.name)) {
            exported.add(decl.name.text);
          }
        }
      }
    }

    if (ts.isExportAssignment(st)) {
      exported.add('default');
    }

    if (ts.isExportDeclaration(st)) {
      if (st.exportClause && ts.isNamedExports(st.exportClause)) {
        for (const el of st.exportClause.elements) {
          exported.add(el.name.text);
        }
      } else if (st.exportClause && ts.isNamespaceExport(st.exportClause)) {
        exported.add(st.exportClause.name.text);
      } else if (st.moduleSpecifier && ts.isStringLiteral(st.moduleSpecifier)) {
        const sub = resolveModule(path.posix.dirname(filePath), st.moduleSpecifier.text);
        if (sub) {
          const subExports = collectJsExportsFromSource(
            sub.path,
            sub.code,
            resolveModule,
            cache,
            visiting
          );
          for (const sym of subExports) {
            if (sym !== 'default') exported.add(sym);
          }
        }
      }
    }
  }

  visiting.delete(filePath);
  cache.set(filePath, exported);
  return exported;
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
    '// Auto-generated ESM TypeScript declarations for PhaserBox2D (Box2D v3)',
    ...sorted.map((name) => `export declare const ${name}: any;`),
    '',
  ];
  return { dts: lines.join('\n'), exportNames: sorted };
}

interface ExportVerificationIssue {
  file: string;
  specifier: string;
  symbol?: string;
  reason: string;
}

function extractDynamicImportSpecs(sf: ts.SourceFile): string[] {
  const specs: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length >= 1 &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      specs.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return specs;
}

export function verifyEsmModuleGraph(
  filesToVerify: Record<string, string>,
  allKnownFiles: Record<string, string>,
  entryPath?: string
): {
  checkedFiles: number;
  checkedImports: number;
  issues: ExportVerificationIssue[];
  warnings: ExportVerificationIssue[];
} {
  const issues: ExportVerificationIssue[] = [];
  const warnings: ExportVerificationIssue[] = [];
  const exportCache = new Map<string, Set<string>>();
  let checkedFiles = 0;
  let checkedImports = 0;

  const resolveModule = (baseDir: string, spec: string): { path: string; code: string } | null => {
    const rawTarget = path.posix.normalize(path.posix.join(baseDir, spec));
    const candidates = [
      rawTarget,
      `${rawTarget}.js`,
      `${rawTarget}/index.js`,
      rawTarget.endsWith('.js') ? rawTarget.slice(0, -3) : null,
    ].filter((c): c is string => Boolean(c));

    for (const cand of candidates) {
      if (allKnownFiles[cand] !== undefined) {
        return { path: cand, code: allKnownFiles[cand] };
      }
    }
    return null;
  };

  const reachableSet = new Set<string>();
  if (entryPath) {
    const queue: string[] = [];
    const directEntry = resolveModule(
      path.posix.dirname(entryPath),
      `./${path.posix.basename(entryPath)}`
    );
    if (directEntry) {
      reachableSet.add(directEntry.path);
      queue.push(directEntry.path);
    } else if (allKnownFiles[entryPath]) {
      reachableSet.add(entryPath);
      queue.push(entryPath);
    }

    while (queue.length > 0) {
      const curr = queue.shift()!;
      const currCode = allKnownFiles[curr];
      if (!currCode) continue;
      const sf = ts.createSourceFile(curr, currCode, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
      for (const st of sf.statements) {
        if (
          (ts.isImportDeclaration(st) || ts.isExportDeclaration(st)) &&
          st.moduleSpecifier &&
          ts.isStringLiteral(st.moduleSpecifier)
        ) {
          const spec = st.moduleSpecifier.text;
          if (spec.startsWith('./') || spec.startsWith('../')) {
            const resolved = resolveModule(path.posix.dirname(curr), spec);
            if (resolved && !reachableSet.has(resolved.path)) {
              reachableSet.add(resolved.path);
              queue.push(resolved.path);
            }
          }
        }
      }
      for (const dynSpec of extractDynamicImportSpecs(sf)) {
        if (dynSpec.startsWith('./') || dynSpec.startsWith('../')) {
          const resolved = resolveModule(path.posix.dirname(curr), dynSpec);
          if (resolved && !reachableSet.has(resolved.path)) {
            reachableSet.add(resolved.path);
            queue.push(resolved.path);
          }
        }
      }
    }
  }

  for (const [filePath, code] of Object.entries(filesToVerify)) {
    if (!filePath.endsWith('.js') || filePath.endsWith('PhaserBox2D.js')) continue;
    checkedFiles++;

    const isReachable = reachableSet.size === 0 || reachableSet.has(filePath);
    const sf = ts.createSourceFile(filePath, code, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);

    const recordIssue = (issue: ExportVerificationIssue) => {
      if (isReachable) issues.push(issue);
      else warnings.push(issue);
    };

    for (const st of sf.statements) {
      if (
        (ts.isImportDeclaration(st) || ts.isExportDeclaration(st)) &&
        st.moduleSpecifier &&
        ts.isStringLiteral(st.moduleSpecifier)
      ) {
        const spec = st.moduleSpecifier.text;
        checkedImports++;

        if (!spec.startsWith('./') && !spec.startsWith('../')) {
          recordIssue({
            file: filePath,
            specifier: spec,
            reason: 'Unresolved bare specifier in browser ESM output.',
          });
          continue;
        }

        const resolved = resolveModule(path.posix.dirname(filePath), spec);
        if (!resolved) {
          recordIssue({
            file: filePath,
            specifier: spec,
            reason: `Target module "${path.posix.normalize(path.posix.join(path.posix.dirname(filePath), spec))}" not found in exported bundle.`,
          });
          continue;
        }

        const targetExports = collectJsExportsFromSource(
          resolved.path,
          resolved.code,
          resolveModule,
          exportCache
        );

        if (ts.isImportDeclaration(st) && st.importClause) {
          if (st.importClause.name && !targetExports.has('default')) {
            recordIssue({
              file: filePath,
              specifier: spec,
              symbol: 'default',
              reason: `Module "${resolved.path}" does not provide a default export.`,
            });
          }
          if (
            st.importClause.namedBindings &&
            ts.isNamedImports(st.importClause.namedBindings)
          ) {
            for (const el of st.importClause.namedBindings.elements) {
              const name = el.propertyName ? el.propertyName.text : el.name.text;
              if (!targetExports.has(name)) {
                recordIssue({
                  file: filePath,
                  specifier: spec,
                  symbol: name,
                  reason: `Module "${resolved.path}" does not provide an export named "${name}".`,
                });
              }
            }
          }
        }

        if (
          ts.isExportDeclaration(st) &&
          st.exportClause &&
          ts.isNamedExports(st.exportClause)
        ) {
          for (const el of st.exportClause.elements) {
            const name = el.propertyName ? el.propertyName.text : el.name.text;
            if (!targetExports.has(name)) {
              recordIssue({
                file: filePath,
                specifier: spec,
                symbol: name,
                reason: `Re-exported symbol "${name}" is missing from "${resolved.path}".`,
              });
            }
          }
        }
      }
    }

    for (const dynSpec of extractDynamicImportSpecs(sf)) {
      checkedImports++;
      if (!dynSpec.startsWith('./') && !dynSpec.startsWith('../')) {
        recordIssue({
          file: filePath,
          specifier: dynSpec,
          reason: `Unresolved bare dynamic import "${dynSpec}" in browser ESM output.`,
        });
        continue;
      }
      const resolved = resolveModule(path.posix.dirname(filePath), dynSpec);
      if (!resolved) {
        recordIssue({
          file: filePath,
          specifier: dynSpec,
          reason: `Dynamic import target "${path.posix.normalize(path.posix.join(path.posix.dirname(filePath), dynSpec))}" not found in exported bundle.`,
        });
      }
    }
  }

  return { checkedFiles, checkedImports, issues, warnings };
}

let cachedLibraryBundle: { mtimeKey: string; bundle: StandaloneLibraryBundle } | null = null;

function computeSourceMtimeKey(projectRoot: string): string {
  const dirs = [
    path.join(projectRoot, 'lib', 'alpha'),
    path.join(projectRoot, 'ink-and-bones-main', 'src'),
  ];
  const parts: string[] = [ENGINE_VERSION];
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).sort()) {
      if (!f.endsWith('.ts')) continue;
      const st = fs.statSync(path.join(dir, f));
      parts.push(`${dir}/${f}:${st.mtimeMs}:${st.size}`);
    }
  }
  const box2dFile = path.join(projectRoot, 'phaser-box2d-main', 'vite-template', 'src', 'PhaserBox2D.js');
  if (fs.existsSync(box2dFile)) {
    const st = fs.statSync(box2dFile);
    parts.push(`box2d:${st.mtimeMs}:${st.size}`);
  }
  const smsFile = path.join(projectRoot, 'lib', 'export', 'standaloneMediaSource.ts');
  if (fs.existsSync(smsFile)) {
    const st = fs.statSync(smsFile);
    parts.push(`sms:${st.mtimeMs}:${st.size}`);
  }
  return parts.join('|');
}

export function buildStandaloneAlphaLibrary(projectRoot: string): StandaloneLibraryBundle {
  const mtimeKey = computeSourceMtimeKey(projectRoot);
  if (cachedLibraryBundle && cachedLibraryBundle.mtimeKey === mtimeKey) {
    return cachedLibraryBundle.bundle;
  }

  const files: Record<string, string> = {};
  const alphaDir = path.join(projectRoot, 'lib', 'alpha');
  const inkDir = path.join(projectRoot, 'ink-and-bones-main', 'src');
  const box2dFile = path.join(projectRoot, 'phaser-box2d-main', 'vite-template', 'src', 'PhaserBox2D.js');

  const alphaFiles = fs
    .readdirSync(alphaDir)
    .filter((f) => f.endsWith('.ts'))
    .sort();

  const inkFiles = fs
    .readdirSync(inkDir)
    .filter((f) => f.endsWith('.ts'))
    .sort();

  const alphaSourceMap = new Map<string, string>();
  for (const fname of alphaFiles) {
    if (fname === 'media.ts') {
      alphaSourceMap.set(fname, getStandaloneMediaSource());
    } else {
      const raw = fs.readFileSync(path.join(alphaDir, fname), 'utf8');
      alphaSourceMap.set(fname, rewriteAlphaSourceForStandalone(fname, raw));
    }
  }

  const inkSourceMap = new Map<string, string>();
  for (const fname of inkFiles) {
    inkSourceMap.set(fname, fs.readFileSync(path.join(inkDir, fname), 'utf8'));
  }

  const box2dSource = fs.readFileSync(box2dFile, 'utf8');
  const box2dDecl = generateBox2DDts(box2dSource);

  const resolveAlphaEsmSpec = (spec: string): string => {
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
  };

  files['alpha-engine/package.json'] = generateAlphaLibraryPackageJson();
  files['alpha-engine/README.md'] = generateAlphaLibraryReadme();
  files['alpha-engine/src/vendor/box2d/PhaserBox2D.js'] = box2dSource;
  files['alpha-engine/dist/vendor/box2d/PhaserBox2D.js'] = box2dSource;
  files['alpha-engine/src/vendor/box2d/PhaserBox2D.d.ts'] = box2dDecl.dts;

  for (const [fname, content] of alphaSourceMap.entries()) {
    files[`alpha-engine/src/${fname}`] = content;
    const jsName = fname.replace(/\.ts$/, '.js');
    const transpiled = transpileToBrowserEsm(
      content,
      `alpha-engine/src/${fname}`,
      resolveAlphaEsmSpec
    );
    files[`alpha-engine/dist/${jsName}`] = transpiled.code;
  }

  for (const [fname, content] of inkSourceMap.entries()) {
    files[`alpha-engine/src/vendor/ink-and-bones/${fname}`] = content;
    const jsName = fname.replace(/\.ts$/, '.js');
    const transpiled = transpileToBrowserEsm(
      content,
      `alpha-engine/src/vendor/ink-and-bones/${fname}`,
      resolveAlphaEsmSpec
    );
    files[`alpha-engine/dist/vendor/ink-and-bones/${jsName}`] = transpiled.code;
  }

  const hash = crypto.createHash('sha256');
  hash.update(`alpha-engine@${ENGINE_VERSION}\n`);
  for (const key of Object.keys(files).sort()) {
    hash.update(`${key}:${files[key].length}\n`);
    hash.update(files[key]);
    hash.update('\n');
  }
  const fingerprint = hash.digest('hex').slice(0, 24);

  const exportCache = new Map<string, Set<string>>();
  const resolveEngineModule = (baseDir: string, spec: string): { path: string; code: string } | null => {
    const raw = path.posix.normalize(path.posix.join(baseDir, spec));
    const candidates = [
      raw,
      `${raw}.js`,
      `${raw}/index.js`,
      raw.endsWith('.js') ? raw.slice(0, -3) : null,
    ].filter((c): c is string => Boolean(c));
    for (const cand of candidates) {
      if (files[cand] !== undefined) return { path: cand, code: files[cand] };
    }
    return null;
  };

  const indexExports = Array.from(
    collectJsExportsFromSource(
      'alpha-engine/dist/index.js',
      files['alpha-engine/dist/index.js'],
      resolveEngineModule,
      exportCache
    )
  ).sort();

  files['alpha-engine/alpha-engine-meta.json'] = JSON.stringify(
    {
      name: 'alpha-engine',
      version: ENGINE_VERSION,
      fingerprint,
      engineModules: alphaFiles.length,
      inkModules: inkFiles.length,
      box2dExports: box2dDecl.exportNames.length,
      exportedSymbolsCount: indexExports.length,
      exportedSymbols: indexExports,
      hasPresets: alphaSourceMap.has('presets.ts'),
      hasBox2D: true,
    },
    null,
    2
  );

  const engineCheck = verifyEsmModuleGraph(files, files);
  if (engineCheck.issues.length > 0) {
    throw new Error(
      `Alpha engine export integrity check failed:\n` +
        engineCheck.issues.map((i) => `  - ${i.file}: ${i.reason}`).join('\n')
    );
  }

  const bundle: StandaloneLibraryBundle = {
    files,
    engineFileCount: alphaFiles.length,
    inkFileCount: inkFiles.length,
    box2dExportCount: box2dDecl.exportNames.length,
    indexExportNames: indexExports,
    fingerprint,
  };

  cachedLibraryBundle = { mtimeKey, bundle };
  return bundle;
}

/**
 * Inspects a TypeScript/JavaScript source file to check if it exports a valid runnable Alpha scene
 * (`build` function, `default` function/World, or `world` World instance) and collects module specifiers.
 */
function inspectSceneAndSpecs(filePath: string, sourceText: string): {
  isScene: boolean;
  hasSyntaxErrors: boolean;
  specifiers: Array<{ spec: string; line: number; column: number }>;
  dynamicAssetRefs: Array<{ ref: string; line: number; column: number }>;
} {
  const sf = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.ES2022, true);
  let hasBuildOrWorldExport = false;
  const specifiers: Array<{ spec: string; line: number; column: number }> = [];
  const dynamicAssetRefs: Array<{ ref: string; line: number; column: number }> = [];

  const pushSpec = (lit: ts.StringLiteral) => {
    const lc = getLineAndCol(sf, lit.getStart(sf));
    specifiers.push({ spec: lit.text, line: lc.line, column: lc.column });
  };

  const pushDynAsset = (lit: ts.StringLiteral) => {
    const val = lit.text.trim();
    if (!val || isDirectExternalUrl(val)) return;
    const lc = getLineAndCol(sf, lit.getStart(sf));
    dynamicAssetRefs.push({ ref: val, line: lc.line, column: lc.column });
  };

  for (const st of sf.statements) {
    const mods = ts.canHaveModifiers(st) ? ts.getModifiers(st) : undefined;
    const isExported = Boolean(mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
    const isDefault = Boolean(mods?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword));

    if (isExported) {
      if (isDefault) hasBuildOrWorldExport = true;
      if (ts.isFunctionDeclaration(st) && st.name && st.name.text === 'build') {
        hasBuildOrWorldExport = true;
      } else if (ts.isVariableStatement(st)) {
        for (const decl of st.declarationList.declarations) {
          if (ts.isIdentifier(decl.name) && (decl.name.text === 'build' || decl.name.text === 'world')) {
            hasBuildOrWorldExport = true;
          }
        }
      }
    }

    if (ts.isExportAssignment(st)) {
      hasBuildOrWorldExport = true;
    }

    if (ts.isExportDeclaration(st) && st.exportClause && ts.isNamedExports(st.exportClause)) {
      for (const el of st.exportClause.elements) {
        const exportedName = el.name.text;
        if (exportedName === 'build' || exportedName === 'world' || exportedName === 'default') {
          hasBuildOrWorldExport = true;
        }
      }
    }
  }

  const ASSET_CALL_ARG0 = new Set([
    'resolveAsset',
    'getImageSync',
    'loadImage',
    'preloadAudio',
    'playAudio',
    'setBackgroundImage',
    'playAudioOnCollision',
  ]);

  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      pushSpec(node.moduleSpecifier);
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      pushSpec(node.moduleSpecifier);
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference) &&
      ts.isStringLiteral(node.moduleReference.expression)
    ) {
      pushSpec(node.moduleReference.expression);
    } else if (ts.isCallExpression(node)) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments.length >= 1 && ts.isStringLiteral(node.arguments[0])) {
        pushSpec(node.arguments[0]);
      } else if (
        ts.isIdentifier(node.expression) &&
        node.expression.text === 'require' &&
        node.arguments.length >= 1 &&
        ts.isStringLiteral(node.arguments[0])
      ) {
        pushSpec(node.arguments[0]);
      } else {
        const calleeName = ts.isIdentifier(node.expression)
          ? node.expression.text
          : ts.isPropertyAccessExpression(node.expression)
          ? node.expression.name.text
          : null;

        if (calleeName === 'playAudioOnCollision') {
          // world.playAudioOnCollision(ref, opts) OR body.playAudioOnCollision(world, ref, opts)
          if (node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
            pushDynAsset(node.arguments[0]);
          } else if (node.arguments[1] && ts.isStringLiteral(node.arguments[1])) {
            pushDynAsset(node.arguments[1]);
          }
        } else if (calleeName === 'playAudioOnCondition') {
          if (node.arguments[1] && ts.isStringLiteral(node.arguments[1])) {
            pushDynAsset(node.arguments[1]);
          }
        } else if (calleeName === 'fetch') {
          if (node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
            const val = node.arguments[0].text.trim();
            if (!isDirectExternalUrl(val) && (ASSET_EXT_RE.test(val) || val.toLowerCase().endsWith('.json'))) {
              pushDynAsset(node.arguments[0]);
            }
          }
        } else if (calleeName && ASSET_CALL_ARG0.has(calleeName)) {
          const arg0 = node.arguments[0];
          if (arg0 && ts.isStringLiteral(arg0)) {
            pushDynAsset(arg0);
          } else if (arg0 && ts.isObjectLiteralExpression(arg0)) {
            for (const prop of arg0.properties) {
              if (
                ts.isPropertyAssignment(prop) &&
                ts.isIdentifier(prop.name) &&
                prop.name.text === 'src' &&
                ts.isStringLiteral(prop.initializer)
              ) {
                pushDynAsset(prop.initializer);
              }
            }
          }
        } else if (calleeName === 'play' || calleeName === 'preload') {
          // audio.play('...') / audio.preload('...')
          if (
            ts.isPropertyAccessExpression(node.expression) &&
            ts.isIdentifier(node.expression.expression) &&
            node.expression.expression.text === 'audio' &&
            node.arguments[0] &&
            ts.isStringLiteral(node.arguments[0])
          ) {
            pushDynAsset(node.arguments[0]);
          }
        }
      }
    } else if (ts.isPropertyAssignment(node)) {
      const propName = ts.isIdentifier(node.name) || ts.isStringLiteral(node.name) ? node.name.text : '';
      if (propName === 'sprite' || propName === 'backgroundImage') {
        if (ts.isStringLiteral(node.initializer)) {
          pushDynAsset(node.initializer);
        } else if (ts.isObjectLiteralExpression(node.initializer)) {
          for (const inner of node.initializer.properties) {
            if (
              ts.isPropertyAssignment(inner) &&
              ts.isIdentifier(inner.name) &&
              inner.name.text === 'src' &&
              ts.isStringLiteral(inner.initializer)
            ) {
              pushDynAsset(inner.initializer);
            }
          }
        }
      } else if (propName === 'sprites' && ts.isObjectLiteralExpression(node.initializer)) {
        for (const partProp of node.initializer.properties) {
          if (!ts.isPropertyAssignment(partProp)) continue;
          if (ts.isStringLiteral(partProp.initializer)) {
            pushDynAsset(partProp.initializer);
          } else if (ts.isObjectLiteralExpression(partProp.initializer)) {
            for (const inner of partProp.initializer.properties) {
              if (
                ts.isPropertyAssignment(inner) &&
                ts.isIdentifier(inner.name) &&
                inner.name.text === 'src' &&
                ts.isStringLiteral(inner.initializer)
              ) {
                pushDynAsset(inner.initializer);
              }
            }
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sf);

  const parseDiagnostics = (sf as unknown as { parseDiagnostics?: ts.Diagnostic[] }).parseDiagnostics ?? [];
  return {
    isScene: hasBuildOrWorldExport,
    hasSyntaxErrors: parseDiagnostics.length > 0,
    specifiers,
    dynamicAssetRefs,
  };
}

function makeSceneId(relPath: string): string {
  return relPath
    .replace(/\.(tsx?|jsx?|mjs|cjs)$/i, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'scene';
}

function makeSceneDisplayName(relPath: string): string {
  const base = path.posix.basename(relPath).replace(/\.(tsx?|jsx?|mjs|cjs)$/i, '');
  return base
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function resolveProjectImportRelative(containingFile: string, spec: string): {
  ok: true;
  relCandidate: string;
} | {
  ok: false;
  reason: string;
} {
  if (spec.startsWith('./') || spec.startsWith('../')) {
    const dir = path.posix.dirname(containingFile);
    const combined = dir === '.' ? spec : `${dir}/${spec}`;
    const check = validateSafeRelativePath(combined);
    if (!check.ok) {
      return { ok: false, reason: `Import "${spec}" in "${containingFile}" escapes project root.` };
    }
    return { ok: true, relCandidate: check.path };
  }
  const check = validateSafeRelativePath(spec);
  if (!check.ok) {
    return { ok: false, reason: `Invalid module path "${spec}" in "${containingFile}": ${check.reason}` };
  }
  return { ok: true, relCandidate: check.path };
}

function isEngineBareSpecifier(spec: string): boolean {
  return (
    spec === 'alpha' ||
    spec === '@/lib/alpha' ||
    spec === 'alpha-engine' ||
    spec === 'alpha-engine/presets' ||
    spec === 'physics' ||
    spec === '@/physics' ||
    spec === '@/lib/physics' ||
    spec === 'ink-and-bones' ||
    spec === '@sero-ai/ink-and-bones'
  );
}

/**
 * Executes the complete 11-stage Alpha Export Pipeline.
 */
export function runExportPipeline(
  body: ExportRequestBody,
  projectRoot: string = process.cwd()
): ExportPipelineResult {
  const stages: PipelineStageReport[] = [];
  const startTimer = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const finishStage = (
    stage: number,
    name: string,
    status: 'pass' | 'fail' | 'warn',
    t0: number,
    details: string,
    warnings?: string[]
  ) => {
    stages.push({
      stage,
      name,
      status,
      durationMs: Math.max(0, Math.round((startTimer() - t0) * 100) / 100),
      details,
      ...(warnings && warnings.length > 0 ? { warnings } : {}),
    });
  };

  const failAt = (
    stageNum: number,
    stageName: string,
    t0: number,
    httpStatus: number,
    error: string,
    diagnostics: ExportDiagnostic[] = []
  ): ExportPipelineFailure => {
    finishStage(stageNum, stageName, 'fail', t0, error);
    return {
      ok: false,
      status: httpStatus,
      error,
      failedStage: stageName,
      diagnostics,
      pipelineReport: { stages },
    };
  };

  // =========================================================================
  // STAGE 1: Project Validation
  // =========================================================================
  let t0 = startTimer();
  const mode: 'project' | 'library' | 'workspace' =
    body.mode === 'library'
      ? 'library'
      : body.mode === 'workspace'
      ? 'workspace'
      : 'project';

  const projectName = sanitizeProjectName(body.projectName);
  const includeAssets = body.includeAssets !== false;
  const knownFingerprint =
    typeof body.knownEngineFingerprint === 'string' ? body.knownEngineFingerprint.trim() : '';
  const forceIncludeEngine = body.forceIncludeEngine === true;

  if (mode === 'library') {
    const libraryVariant: AlphaLibraryVariant =
      body.libraryVariant === 'full' ? 'full' : 'core';
    try {
      const pkg = buildAlphaLibraryPackage(projectRoot, libraryVariant);
      finishStage(
        1,
        'Project Validation',
        'pass',
        t0,
        `Validated standalone Alpha Library export (${libraryVariant === 'full' ? 'Option B: Complete + Optional Integrations' : 'Option A: Complete Core Physics'}).`
      );
      finishStage(
        7,
        'Runtime Bundling',
        'pass',
        startTimer(),
        `Compiled ${pkg.stats.distEsmFiles} ESM JS + ${pkg.stats.distTypeFiles} .d.ts files (${pkg.stats.exportedSymbolsCount} verified root exports) cleanly inside Alpha/.`
      );
      const report: ExportPipelineReport = {
        stages,
        scenes: [],
        dependencies: {
          resolvedModulesCount: pkg.stats.srcFiles,
          reachableFiles: [],
          unusedCodeFiles: pkg.excludedModules,
        },
        assets: {
          totalPackagedAssets: 0,
          referencedAssetCount: 0,
          runtimeJsonAssets: [],
          byCategory: { image: 0, audio: 0, font: 0, json: 0, other: 0 },
          unusedAssets: [],
        },
        verifiedExports: {
          checkedFiles: pkg.stats.distEsmFiles,
          checkedImports: 0,
          missingExports: 0,
          exportedSymbolsCount: pkg.stats.exportedSymbolsCount,
        },
        security: {
          traversalChecksPassed: true,
          externalDevRefsCount: 0,
          backgroundEditingUiRemoved: true,
          objectSpawningUiRemoved: true,
        },
      };
      const variantWarning =
        libraryVariant === 'full'
          ? 'Standalone Alpha 2D Physics Library (Option B: Core Physics + Optional Canvas Renderer & Runtime Integrations). Contains no website, GUI, or playground code.'
          : 'Standalone Alpha 2D Physics Library (Option A: Complete Core Physics Engine). Contains no website, GUI, playground, or DOM canvas adapters.';
      return {
        ok: true,
        status: 200,
        mode: 'library',
        libraryVariant,
        excludedModules: pkg.excludedModules,
        includedIntegrations: pkg.includedIntegrations,
        uncompressedBytes: pkg.stats.uncompressedBytes,
        projectName: 'Alpha',
        entryPath: 'src/index.ts',
        engineVersion: pkg.version,
        engineFingerprint: pkg.fingerprint,
        engineUpToDate: false,
        engineFilesIncluded: true,
        warning: variantWarning,
        files: pkg.files,
        engineFiles: pkg.files,
        binaryAssetPaths: [],
        runtimeJsonAssetPaths: [],
        scenes: [],
        verifiedExports: {
          checkedFiles: pkg.stats.distEsmFiles,
          missingExports: 0,
          exportedSymbolsCount: pkg.stats.exportedSymbolsCount,
        },
        pipelineReport: report,
        stats: {
          totalTextFiles: pkg.stats.totalFiles,
          engineModules: pkg.stats.engineModules,
          inkModules: pkg.stats.inkModules,
          box2dExports: pkg.stats.box2dExports,
          userCodeFiles: 0,
          sceneCount: 0,
          assetCount: 0,
          engineBytesSkipped: 0,
        },
      };
    } catch (err) {
      return failAt(
        1,
        'Project Validation',
        t0,
        500,
        err instanceof Error ? err.message : 'Failed to build standalone Alpha library archive.'
      );
    }
  }

  let library: StandaloneLibraryBundle;
  try {
    library = buildStandaloneAlphaLibrary(projectRoot);
  } catch (err) {
    return failAt(
      1,
      'Project Validation',
      t0,
      500,
      err instanceof Error ? err.message : 'Failed to prepare Alpha engine runtime library.'
    );
  }

  const engineMatchesKnown =
    mode === 'workspace' &&
    !forceIncludeEngine &&
    Boolean(knownFingerprint) &&
    knownFingerprint === library.fingerprint;

  const userCodeFiles = new Map<string, string>();
  let totalBytes = 0;

  if (body.codeFiles !== undefined) {
    if (!body.codeFiles || typeof body.codeFiles !== 'object' || Array.isArray(body.codeFiles)) {
      return failAt(1, 'Project Validation', t0, 400, 'Invalid codeFiles map.');
    }
    const entries = Object.entries(body.codeFiles as Record<string, unknown>);
    if (entries.length > MAX_PROJECT_FILES) {
      return failAt(
        1,
        'Project Validation',
        t0,
        400,
        `Project exceeds ${MAX_PROJECT_FILES} source file limit.`
      );
    }
    for (const [rawPath, rawContent] of entries) {
      if (typeof rawContent !== 'string') continue;
      const pathCheck = validateSafeRelativePath(rawPath);
      if (!pathCheck.ok) {
        return failAt(1, 'Project Validation', t0, 400, pathCheck.reason, [
          { file: rawPath, line: 1, column: 1, code: 400, message: pathCheck.reason, stage: 'Project Validation' },
        ]);
      }
      const norm = pathCheck.path;
      if (rawContent.length > MAX_SINGLE_FILE_BYTES) {
        return failAt(1, 'Project Validation', t0, 413, `File "${norm}" exceeds size limit.`);
      }
      totalBytes += rawContent.length;
      if (totalBytes > MAX_TOTAL_CODE_BYTES) {
        return failAt(1, 'Project Validation', t0, 400, 'Total project source payload exceeds size limit.');
      }
      userCodeFiles.set(norm, rawContent);
    }
  }

  let entryPath = 'virtual-root/scene.ts';
  if (typeof body.entryPath === 'string' && body.entryPath.trim().length > 0) {
    const entryCheck = validateSafeRelativePath(body.entryPath);
    if (!entryCheck.ok) {
      return failAt(1, 'Project Validation', t0, 400, entryCheck.reason);
    }
    entryPath = SCRIPT_EXT_RE.test(entryCheck.path) ? entryCheck.path : `${entryCheck.path}.ts`;
  }

  if (typeof body.entryCode === 'string') {
    if (body.entryCode.length > MAX_SINGLE_FILE_BYTES) {
      return failAt(1, 'Project Validation', t0, 413, 'Entry scene exceeds size limit.');
    }
    userCodeFiles.set(entryPath, body.entryCode);
  }

  if (!userCodeFiles.has(entryPath)) {
    return failAt(
      1,
      'Project Validation',
      t0,
      400,
      `Missing entry script code for "${entryPath}".`
    );
  }

  // Ensure standard physics alias wrapper exists cleanly
  if (!userCodeFiles.has('src/physics.ts') && !userCodeFiles.has('src/physics.js')) {
    userCodeFiles.set(
      'src/physics.ts',
      `/**\n * Auto-generated Alpha physics alias wrapper\n */\nexport * from 'alpha-engine';\nexport { Vec2 as Vector2 } from 'alpha-engine';\nexport type { IVec2 as IVector2 } from 'alpha-engine';\n`
    );
  }

  const assetPaths: string[] = [];
  const assetPathSet = new Set<string>();
  const assetPathLower = new Map<string, string>();
  if (includeAssets && Array.isArray(body.assetPaths)) {
    for (const raw of body.assetPaths) {
      if (typeof raw !== 'string') continue;
      const assetCheck = validateSafeRelativePath(raw);
      if (!assetCheck.ok) {
        return failAt(1, 'Project Validation', t0, 400, assetCheck.reason, [
          { file: raw, line: 1, column: 1, code: 400, message: assetCheck.reason, stage: 'Project Validation' },
        ]);
      }
      const norm = assetCheck.path;
      if (!assetPathSet.has(norm)) {
        assetPathSet.add(norm);
        assetPathLower.set(norm.toLowerCase(), norm);
        assetPaths.push(norm);
      }
    }
  }

  finishStage(
    1,
    'Project Validation',
    'pass',
    t0,
    `Validated ${userCodeFiles.size} source/config files and ${assetPaths.length} asset declarations.`
  );

  // =========================================================================
  // STAGE 2: Scene Discovery & Selection
  // =========================================================================
  t0 = startTimer();
  const astInspectionMap = new Map<string, ReturnType<typeof inspectSceneAndSpecs>>();
  for (const [relPath, content] of userCodeFiles.entries()) {
    if (!SCRIPT_EXT_RE.test(relPath) || relPath.endsWith('.d.ts')) continue;
    astInspectionMap.set(relPath, inspectSceneAndSpecs(relPath, content));
  }

  const isEligibleAutoScenePath = (relPath: string): boolean => {
    const lower = relPath.toLowerCase();
    if (lower === 'src/physics.ts' || lower === 'src/physics.js') return false;
    if (lower.startsWith('alpha-engine/') || lower.startsWith('build/') || lower.startsWith('dist/')) return false;
    if (lower.endsWith('.test.ts') || lower.endsWith('.spec.ts') || lower.endsWith('.d.ts')) return false;
    return true;
  };

  const discoveredScenePaths = Array.from(userCodeFiles.keys())
    .filter((p) => {
      if (!isEligibleAutoScenePath(p)) return false;
      return astInspectionMap.get(p)?.isScene === true;
    })
    .sort();

  const selectedScenePaths: string[] = [];
  if (Array.isArray(body.selectedScenes) && body.selectedScenes.length > 0) {
    for (const rawScene of body.selectedScenes) {
      if (typeof rawScene !== 'string') continue;
      const check = validateSafeRelativePath(rawScene);
      if (!check.ok) {
        return failAt(2, 'Scene Discovery & Selection', t0, 400, check.reason);
      }
      const sp = check.path;
      if (!userCodeFiles.has(sp)) {
        return failAt(
          2,
          'Scene Discovery & Selection',
          t0,
          400,
          `Requested scene "${sp}" does not exist in project files.`
        );
      }
      const insp = astInspectionMap.get(sp);
      if (!insp?.isScene) {
        return failAt(
          2,
          'Scene Discovery & Selection',
          t0,
          422,
          `Requested scene "${sp}" does not export build(), default, or world.`
        );
      }
      if (!selectedScenePaths.includes(sp)) selectedScenePaths.push(sp);
    }
    if (!selectedScenePaths.includes(entryPath) && astInspectionMap.get(entryPath)?.isScene) {
      entryPath = selectedScenePaths[0];
    }
  } else {
    const entryInspection = astInspectionMap.get(entryPath);
    if (!entryInspection?.isScene) {
      return failAt(
        2,
        'Scene Discovery & Selection',
        t0,
        422,
        `Active entry script "${entryPath}" is not a valid scene module (must export build(), default, or world).`
      );
    }
    selectedScenePaths.push(entryPath);
    for (const cand of discoveredScenePaths) {
      if (!selectedScenePaths.includes(cand)) {
        selectedScenePaths.push(cand);
      }
    }
  }

  if (selectedScenePaths.length === 0) {
    return failAt(2, 'Scene Discovery & Selection', t0, 422, 'No runnable scenes selected or discovered.');
  }

  const usedSceneIds = new Set<string>();
  const sceneDescriptors: ExportedSceneDescriptor[] = selectedScenePaths.map((sceneRel) => {
    const baseId = makeSceneId(sceneRel);
    let uniqueId = baseId;
    let suffix = 2;
    while (usedSceneIds.has(uniqueId)) {
      uniqueId = `${baseId}_${suffix++}`;
    }
    usedSceneIds.add(uniqueId);
    const dirRaw = path.posix.dirname(sceneRel);
    return {
      id: uniqueId,
      name: makeSceneDisplayName(sceneRel),
      path: sceneRel,
      dir: dirRaw === '.' ? '' : dirRaw,
      importPath: `../project/${sceneRel.replace(/\.(tsx?|jsx?|mjs|cjs)$/i, '')}`,
      distPath: `./project/${sceneRel.replace(/\.(tsx?|jsx?|mjs|cjs)$/i, '.js')}`,
      isDefault: sceneRel === entryPath,
    };
  });

  finishStage(
    2,
    'Scene Discovery & Selection',
    'pass',
    t0,
    `Selected ${sceneDescriptors.length} runnable scene(s): ${sceneDescriptors.map((s) => s.path).join(', ')}.`
  );

  // =========================================================================
  // STAGE 3: Scene Dependency Analysis
  // =========================================================================
  t0 = startTimer();
  const resolveProjectCodeTarget = (candidateRel: string): string | null => {
    const exact = candidateRel;
    const withoutJs = exact.replace(/\.(mjs|cjs|jsx?)$/i, '');
    const tries = [
      exact,
      `${exact}.ts`,
      `${exact}.tsx`,
      `${exact}.js`,
      `${exact}.jsx`,
      `${exact}.mjs`,
      `${exact}.cjs`,
      `${exact}.json`,
      `${withoutJs}.ts`,
      `${withoutJs}.tsx`,
      `${withoutJs}.js`,
      `${withoutJs}.jsx`,
      `${exact}/index.ts`,
      `${exact}/index.tsx`,
      `${exact}/index.js`,
    ];
    for (const cand of tries) {
      if (userCodeFiles.has(cand)) return cand;
    }
    return null;
  };

  const depDiagnostics: ExportDiagnostic[] = [];
  const perSceneDeps = new Map<string, Set<string>>();
  const allReachableCodeFiles = new Set<string>();
  const dependencyWarnings: string[] = [];

  for (const scene of sceneDescriptors) {
    const sceneVisited = new Set<string>();
    const stack = new Set<string>();

    const walkCode = (filePath: string) => {
      if (stack.has(filePath)) {
        dependencyWarnings.push(`Circular import detected involving "${filePath}".`);
        return;
      }
      if (sceneVisited.has(filePath)) return;
      sceneVisited.add(filePath);
      allReachableCodeFiles.add(filePath);

      if (filePath.toLowerCase().endsWith('.json')) return;
      const insp = astInspectionMap.get(filePath);
      if (!insp) return;

      stack.add(filePath);
      for (const { spec, line, column } of insp.specifiers) {
        if (isDirectExternalUrl(spec)) continue;

        if (FORBIDDEN_IMPORT_PREFIXES.some((prefix) => spec === prefix || spec.startsWith(prefix))) {
          depDiagnostics.push({
            file: filePath,
            line,
            column,
            code: 2307,
            stage: 'Scene Dependency Analysis',
            message: `Forbidden Playground/framework import "${spec}" cannot exist in standalone export.`,
          });
          continue;
        }

        if (isEngineBareSpecifier(spec)) continue;

        if (ASSET_EXT_RE.test(spec)) {
          // Validated cleanly in Stage 4 (Asset Dependency Analysis)
          const resolvedRel = resolveProjectImportRelative(filePath, spec);
          if (!resolvedRel.ok) {
            depDiagnostics.push({
              file: filePath,
              line,
              column,
              code: 2307,
              stage: 'Scene Dependency Analysis',
              message: resolvedRel.reason,
            });
          }
          continue;
        }

        const relRes = resolveProjectImportRelative(filePath, spec);
        if (!relRes.ok) {
          depDiagnostics.push({
            file: filePath,
            line,
            column,
            code: 2307,
            stage: 'Scene Dependency Analysis',
            message: relRes.reason,
          });
          continue;
        }

        const targetCode = resolveProjectCodeTarget(relRes.relCandidate);
        if (targetCode) {
          walkCode(targetCode);
          continue;
        }

        if (
          spec === './physics' ||
          spec === '../physics' ||
          relRes.relCandidate === 'physics' ||
          relRes.relCandidate === 'src/physics' ||
          relRes.relCandidate.endsWith('/physics')
        ) {
          continue;
        }

        depDiagnostics.push({
          file: filePath,
          line,
          column,
          code: 2307,
          stage: 'Scene Dependency Analysis',
          message: `Missing module dependency "${spec}" imported by "${filePath}".`,
        });
      }
      stack.delete(filePath);
    };

    walkCode(scene.path);
    perSceneDeps.set(scene.path, sceneVisited);
  }

  if (depDiagnostics.length > 0) {
    return failAt(
      3,
      'Scene Dependency Analysis',
      t0,
      422,
      `Export halted: ${depDiagnostics[0].message}`,
      depDiagnostics
    );
  }

  const unusedCodeFiles = Array.from(userCodeFiles.keys())
    .filter((f) => !allReachableCodeFiles.has(f) && f !== 'src/physics.ts')
    .sort();

  finishStage(
    3,
    'Scene Dependency Analysis',
    dependencyWarnings.length > 0 ? 'warn' : 'pass',
    t0,
    `Resolved ${allReachableCodeFiles.size} reachable module(s) across ${sceneDescriptors.length} scene(s).`,
    dependencyWarnings
  );

  // =========================================================================
  // STAGE 4: Asset Dependency Analysis
  // =========================================================================
  t0 = startTimer();
  const assetDiagnostics: ExportDiagnostic[] = [];
  const runtimeJsonSet = new Set<string>();
  for (const codePath of userCodeFiles.keys()) {
    if (codePath.toLowerCase().endsWith('.json')) {
      const lower = codePath.toLowerCase();
      if (lower.startsWith('assets/') || lower.startsWith('config/') || lower.startsWith('data/')) {
        runtimeJsonSet.add(codePath);
      }
    }
  }
  const runtimeJsonLower = new Map<string, string>();
  for (const jp of runtimeJsonSet) {
    runtimeJsonLower.set(jp.toLowerCase(), jp);
  }

  const resolveExactOrCaseMismatchAsset = (
    scriptPath: string,
    rawRef: string,
    isStaticImport: boolean
  ): {
    status: 'found' | 'case_mismatch' | 'ambiguous' | 'missing' | 'traversal';
    resolvedPath?: string;
    actualPath?: string;
    message?: string;
  } => {
    const dir = path.posix.dirname(scriptPath);
    const usesRelDot = rawRef.startsWith('./') || rawRef.startsWith('../');
    const combined =
      usesRelDot && dir !== '.' ? `${dir}/${rawRef}` : rawRef;

    const safeCheck = validateSafeRelativePath(combined);
    if (!safeCheck.ok) {
      return {
        status: 'traversal',
        message: `Asset reference "${rawRef}" in "${scriptPath}" escapes project root.`,
      };
    }

    const cand = safeCheck.path;
    const candidates = [cand];

    // Runtime dynamic refs like fetch('./config/level.json') execute relative to index.html root in Vite
    if (!isStaticImport && rawRef.startsWith('./') && dir !== '.') {
      const rootCheck = validateSafeRelativePath(rawRef);
      if (rootCheck.ok && rootCheck.path !== cand) {
        candidates.push(rootCheck.path);
      }
    }

    // 1. Exact path match in binary assets or runtime JSON assets
    for (const c of candidates) {
      if (assetPathSet.has(c) || (c.toLowerCase().endsWith('.json') && userCodeFiles.has(c))) {
        if (c.toLowerCase().endsWith('.json')) runtimeJsonSet.add(c);
        return { status: 'found', resolvedPath: c };
      }
    }

    // 2. Exact path case mismatch check (would break on Linux production hosts!)
    for (const c of candidates) {
      const lowerCand = c.toLowerCase();
      const caseAsset = assetPathLower.get(lowerCand) ?? runtimeJsonLower.get(lowerCand);
      if (caseAsset && caseAsset !== c) {
        return {
          status: 'case_mismatch',
          actualPath: caseAsset,
          message: `Case-sensitivity mismatch for asset "${rawRef}" in "${scriptPath}" (resolved "${c}", actual file is "${caseAsset}"). Exact casing is required for portable builds.`,
        };
      }
    }

    // 3. Unique basename / path-suffix fallback when non-static dynamic ref inside subdirectory
    if (!isStaticImport && !usesRelDot) {
      const baseName = path.posix.basename(cand).toLowerCase();
      const matches = assetPaths.filter((p) => {
        if (cand.includes('/')) {
          return p.toLowerCase() === cand.toLowerCase() || p.toLowerCase().endsWith(`/${cand.toLowerCase()}`);
        }
        return path.posix.basename(p).toLowerCase() === baseName;
      });
      if (matches.length === 1) {
        const matched = matches[0];
        const exactSuffixMatch = cand.includes('/')
          ? matched === cand || matched.endsWith(`/${cand}`)
          : path.posix.basename(matched) === cand;
        if (!exactSuffixMatch) {
          return {
            status: 'case_mismatch',
            actualPath: matched,
            message: `Case-sensitivity mismatch for asset "${rawRef}" in "${scriptPath}" (actual file is "${matched}"). Exact casing is required for portable builds.`,
          };
        }
        return { status: 'found', resolvedPath: matched };
      }
      if (matches.length > 1) {
        return {
          status: 'ambiguous',
          message: `Ambiguous asset filename "${rawRef}" in "${scriptPath}" (matches: ${matches.join(', ')}). Use a specific relative path.`,
        };
      }
    }

    return {
      status: 'missing',
      message: `Missing asset "${rawRef}" (resolved "${cand}") referenced in "${scriptPath}".`,
    };
  };

  const perSceneAssets = new Map<string, Set<string>>();
  const allReferencedAssets = new Set<string>();

  for (const scene of sceneDescriptors) {
    const sceneAssets = new Set<string>();
    const deps = perSceneDeps.get(scene.path) ?? new Set([scene.path]);

    for (const filePath of deps) {
      const insp = astInspectionMap.get(filePath);
      if (!insp) continue;

      for (const { spec, line, column } of insp.specifiers) {
        if (!ASSET_EXT_RE.test(spec) || isDirectExternalUrl(spec)) continue;
        const res = resolveExactOrCaseMismatchAsset(filePath, spec, true);
        if (res.status === 'found' && res.resolvedPath) {
          sceneAssets.add(res.resolvedPath);
          allReferencedAssets.add(res.resolvedPath);
        } else {
          assetDiagnostics.push({
            file: filePath,
            line,
            column,
            code: 2307,
            stage: 'Asset Dependency Analysis',
            message: res.message ?? `Unresolved static asset "${spec}".`,
          });
        }
      }

      for (const { ref, line, column } of insp.dynamicAssetRefs) {
        const res = resolveExactOrCaseMismatchAsset(filePath, ref, false);
        if (res.status === 'found' && res.resolvedPath) {
          sceneAssets.add(res.resolvedPath);
          allReferencedAssets.add(res.resolvedPath);
        } else {
          assetDiagnostics.push({
            file: filePath,
            line,
            column,
            code: 2307,
            stage: 'Asset Dependency Analysis',
            message: res.message ?? `Unresolved dynamic asset "${ref}".`,
          });
        }
      }
    }

    perSceneAssets.set(scene.path, sceneAssets);
  }

  if (assetDiagnostics.length > 0) {
    return failAt(
      4,
      'Asset Dependency Analysis',
      t0,
      422,
      `Export halted: ${assetDiagnostics[0].message}`,
      assetDiagnostics
    );
  }

  const runtimeJsonAssetPaths = Array.from(runtimeJsonSet).sort();
  const unusedAssets = assetPaths.filter((a) => !allReferencedAssets.has(a));
  const categoryCounts = { image: 0, audio: 0, font: 0, json: runtimeJsonAssetPaths.length, other: 0 };
  for (const a of assetPaths) {
    if (IMAGE_ASSET_EXT_RE.test(a)) categoryCounts.image++;
    else if (AUDIO_ASSET_EXT_RE.test(a)) categoryCounts.audio++;
    else if (FONT_ASSET_EXT_RE.test(a)) categoryCounts.font++;
    else categoryCounts.other++;
  }

  finishStage(
    4,
    'Asset Dependency Analysis',
    'pass',
    t0,
    `Verified ${allReferencedAssets.size} referenced asset(s) across ${sceneDescriptors.length} scene(s); ${assetPaths.length} media + ${runtimeJsonAssetPaths.length} JSON runtime asset(s) ready.`
  );

  // =========================================================================
  // STAGE 5: Configuration Validation
  // =========================================================================
  t0 = startTimer();
  const alphaEngineRelPath = mode === 'workspace' ? '../alpha-engine' : './alpha-engine';
  const generatedPackageJson = generateProjectPackageJson(projectName, alphaEngineRelPath);
  const generatedTsConfig = generateProjectTsConfig(alphaEngineRelPath);
  const generatedViteConfig = generateProjectViteConfig(alphaEngineRelPath);
  const generatedEnvDts = generateProjectEnvDts();

  try {
    const pkg = JSON.parse(generatedPackageJson) as { dependencies?: Record<string, string> };
    if (!pkg.dependencies?.['alpha-engine']) {
      throw new Error('Generated package.json is missing alpha-engine dependency.');
    }
    const tsCfg = JSON.parse(generatedTsConfig) as {
      compilerOptions?: { strict?: boolean; noImplicitAny?: boolean };
    };
    if (tsCfg.compilerOptions?.strict !== true || tsCfg.compilerOptions?.noImplicitAny !== true) {
      throw new Error('Generated tsconfig.json must enforce strict: true and noImplicitAny: true.');
    }
  } catch (err) {
    return failAt(
      5,
      'Configuration Validation',
      t0,
      500,
      err instanceof Error ? err.message : 'Invalid generated export configuration.'
    );
  }

  finishStage(
    5,
    'Configuration Validation',
    'pass',
    t0,
    `Validated strict TypeScript config, Vite config, and package.json (${mode} mode).`
  );

  // =========================================================================
  // STAGE 6: Source Compilation (Full Strict TypeScript Program + Browser ESM)
  // =========================================================================
  t0 = startTimer();
  const vfsRoot = path.join(projectRoot, '__alpha_export_check__');
  const alphaLibSrcRoot = path.join(projectRoot, 'lib', 'alpha');
  const inkSrcRoot = path.join(projectRoot, 'ink-and-bones-main', 'src');
  const tsLibDir = path.join(projectRoot, 'node_modules', 'typescript', 'lib');

  const scenesRegistryTs = generateScenesRegistryTs(sceneDescriptors);
  const mainTsContent = generateStandaloneMainTs({
    scenes: sceneDescriptors,
    assetPaths,
    runtimeJsonAssets: runtimeJsonAssetPaths,
    projectName,
    alphaEngineRelPath,
  });

  const virtualSources = new Map<string, string>();
  const virtualToRel = new Map<string, string>();
  const standaloneMediaText = getStandaloneMediaSource();

  const toProjectVirtualPath = (relPath: string) =>
    path.normalize(path.join(vfsRoot, 'project', ...relPath.split('/')));
  const toSrcVirtualPath = (relPath: string) =>
    path.normalize(path.join(vfsRoot, 'src', ...relPath.split('/')));
  const toStubVirtualPath = (relPath: string) =>
    path.normalize(path.join(vfsRoot, '__stubs__', ...`${relPath}.ts`.split('/')));

  // Populate standalone src/ entry & env types inside virtual TS program
  virtualSources.set(toSrcVirtualPath('alpha-env.d.ts'), generatedEnvDts);
  virtualToRel.set(toSrcVirtualPath('alpha-env.d.ts'), 'src/alpha-env.d.ts');
  virtualSources.set(toSrcVirtualPath('scenes.generated.ts'), scenesRegistryTs);
  virtualToRel.set(toSrcVirtualPath('scenes.generated.ts'), 'src/scenes.generated.ts');
  virtualSources.set(toSrcVirtualPath('main.ts'), mainTsContent);
  virtualToRel.set(toSrcVirtualPath('main.ts'), 'src/main.ts');

  const jsonDiagnostics: ExportDiagnostic[] = [];
  for (const [relPath, content] of userCodeFiles.entries()) {
    if (relPath.toLowerCase().endsWith('.json')) {
      try {
        const parsed = JSON.parse(content.trim() || '{}');
        const stubPath = toStubVirtualPath(relPath);
        virtualSources.set(stubPath, `const data = ${JSON.stringify(parsed)};\nexport default data;\n`);
        virtualToRel.set(stubPath, relPath);
      } catch (err) {
        jsonDiagnostics.push({
          file: relPath,
          line: 1,
          column: 1,
          code: 1005,
          stage: 'Source Compilation',
          message: `Invalid JSON in "${relPath}": ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    } else {
      const vp = toProjectVirtualPath(relPath);
      virtualSources.set(vp, content);
      virtualToRel.set(vp, relPath);
    }
  }

  for (const assetRel of assetPaths) {
    const stubPath = toStubVirtualPath(assetRel);
    virtualSources.set(
      stubPath,
      `const assetPath: string = ${JSON.stringify(assetRel)};\nexport default assetPath;\n`
    );
    virtualToRel.set(stubPath, assetRel);
  }

  if (jsonDiagnostics.length > 0) {
    return failAt(
      6,
      'Source Compilation',
      t0,
      422,
      jsonDiagnostics[0].message,
      jsonDiagnostics
    );
  }

  const standaloneMediaVirtualPath = path.normalize(path.join(alphaLibSrcRoot, 'media.ts'));
  const standaloneAssetTypesAliasPath = path.normalize(
    path.join(projectRoot, 'lib', 'file-explorer', 'types', 'AssetTypes.ts')
  );

  const vfsPrefix = vfsRoot.endsWith(path.sep) ? vfsRoot : vfsRoot + path.sep;
  const isInVfs = (absPath: string) => absPath === vfsRoot || absPath.startsWith(vfsPrefix);

  const strictOpts: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Node10,
    strict: true,
    noImplicitAny: true,
    esModuleInterop: true,
    skipLibCheck: true,
    allowJs: true,
    resolveJsonModule: true,
    isolatedModules: true,
    lib: ['lib.es2022.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
    noEmit: true,
  };

  const host = ts.createCompilerHost(strictOpts);
  const diskCache = new Map<string, ts.SourceFile>();

  host.getSourceFile = (fileName, languageVersion) => {
    const norm = path.normalize(fileName);
    if (norm === standaloneMediaVirtualPath) {
      return ts.createSourceFile(norm, standaloneMediaText, languageVersion, true);
    }
    if (virtualSources.has(norm)) {
      return ts.createSourceFile(norm, virtualSources.get(norm)!, languageVersion, true);
    }
    if (!path.isAbsolute(fileName) && fileName.startsWith('lib.')) {
      const libFile = path.join(tsLibDir, fileName);
      if (fs.existsSync(libFile)) {
        const cached = diskCache.get(libFile);
        if (cached) return cached;
        const sf = ts.createSourceFile(libFile, fs.readFileSync(libFile, 'utf8'), languageVersion, true);
        diskCache.set(libFile, sf);
        return sf;
      }
    }
    if (isInVfs(norm)) return undefined;
    if (fs.existsSync(norm) && fs.statSync(norm).isFile()) {
      const cached = diskCache.get(norm);
      if (cached) return cached;
      const sf = ts.createSourceFile(norm, fs.readFileSync(norm, 'utf8'), languageVersion, true);
      diskCache.set(norm, sf);
      return sf;
    }
    return undefined;
  };

  host.fileExists = (fileName) => {
    const norm = path.normalize(fileName);
    if (virtualSources.has(norm) || norm === standaloneMediaVirtualPath) return true;
    if (isInVfs(norm)) return false;
    return fs.existsSync(norm);
  };

  host.readFile = (fileName) => {
    const norm = path.normalize(fileName);
    if (norm === standaloneMediaVirtualPath) return standaloneMediaText;
    if (virtualSources.has(norm)) return virtualSources.get(norm);
    if (isInVfs(norm)) return undefined;
    if (fs.existsSync(norm)) return fs.readFileSync(norm, 'utf8');
    return undefined;
  };

  const resolveTsModule = (
    modName: string,
    containingFile: string
  ): ts.ResolvedModuleFull | undefined => {
    if (
      modName === 'alpha' ||
      modName === 'alpha-engine' ||
      modName === '@/lib/alpha' ||
      modName === 'physics' ||
      modName === '@/physics' ||
      modName === '@/lib/physics'
    ) {
      return {
        resolvedFileName: path.join(alphaLibSrcRoot, 'index.ts'),
        isExternalLibraryImport: false,
        extension: ts.Extension.Ts,
      };
    }
    if (modName === 'alpha-engine/presets') {
      return {
        resolvedFileName: path.join(alphaLibSrcRoot, 'presets.ts'),
        isExternalLibraryImport: false,
        extension: ts.Extension.Ts,
      };
    }
    if (modName === 'ink-and-bones' || modName === '@sero-ai/ink-and-bones') {
      return {
        resolvedFileName: path.join(inkSrcRoot, 'index.ts'),
        isExternalLibraryImport: false,
        extension: ts.Extension.Ts,
      };
    }

    const normContaining = path.normalize(containingFile);

    if (isInVfs(normContaining)) {
      const virtualDir = path.dirname(normContaining);
      const srcBase = path.normalize(path.join(vfsRoot, 'src'));
      const projectBase = path.normalize(path.join(vfsRoot, 'project'));

      // Relative imports inside src/ or project/
      const absCandidate =
        modName.startsWith('./') || modName.startsWith('../')
          ? path.normalize(path.resolve(virtualDir, modName))
          : path.normalize(path.join(projectBase, ...modName.split('/')));

      if (modName.startsWith('./scenes.generated') && normContaining.startsWith(srcBase)) {
        return {
          resolvedFileName: toSrcVirtualPath('scenes.generated.ts'),
          isExternalLibraryImport: false,
          extension: ts.Extension.Ts,
        };
      }

      if (ASSET_EXT_RE.test(modName)) {
        const relFromProj = path.relative(projectBase, absCandidate).replace(/\\/g, '/');
        const stubPath = toStubVirtualPath(relFromProj);
        if (virtualSources.has(stubPath)) {
          return {
            resolvedFileName: stubPath,
            isExternalLibraryImport: false,
            extension: ts.Extension.Ts,
          };
        }
        return undefined;
      }

      const codeTries = [
        absCandidate,
        `${absCandidate}.ts`,
        `${absCandidate}.tsx`,
        `${absCandidate}.js`,
        `${absCandidate}.jsx`,
        `${absCandidate}.mjs`,
        path.join(absCandidate, 'index.ts'),
        path.join(absCandidate, 'index.tsx'),
        path.join(absCandidate, 'index.js'),
      ];
      for (const cand of codeTries) {
        if (virtualSources.has(cand)) {
          return {
            resolvedFileName: cand,
            isExternalLibraryImport: false,
            extension: cand.endsWith('.tsx')
              ? ts.Extension.Tsx
              : cand.endsWith('.js') || cand.endsWith('.mjs')
              ? ts.Extension.Js
              : ts.Extension.Ts,
          };
        }
      }

      const jsonCand = absCandidate.endsWith('.json') ? absCandidate : `${absCandidate}.json`;
      const jsonRel = path.relative(projectBase, jsonCand).replace(/\\/g, '/');
      const jsonStub = toStubVirtualPath(jsonRel);
      if (virtualSources.has(jsonStub)) {
        return {
          resolvedFileName: jsonStub,
          isExternalLibraryImport: false,
          extension: ts.Extension.Ts,
        };
      }

      if (
        modName === './physics' ||
        modName === '../physics' ||
        modName.endsWith('/physics')
      ) {
        return {
          resolvedFileName: path.join(alphaLibSrcRoot, 'index.ts'),
          isExternalLibraryImport: false,
          extension: ts.Extension.Ts,
        };
      }

      return undefined;
    }

    // Engine files on disk
    const dir = path.dirname(normContaining);
    if (normContaining === path.join(alphaLibSrcRoot, 'world.ts') && modName === '../file-explorer/types/AssetTypes') {
      return {
        resolvedFileName: standaloneAssetTypesAliasPath,
        isExternalLibraryImport: false,
        extension: ts.Extension.Ts,
      };
    }

    const candidates = [
      path.resolve(dir, `${modName}.ts`),
      path.resolve(dir, `${modName}.d.ts`),
      path.resolve(dir, modName),
      path.resolve(dir, `${modName}.js`),
      path.resolve(dir, modName, 'index.ts'),
      path.resolve(dir, modName, 'index.d.ts'),
    ];
    for (const cand of candidates) {
      if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
        return {
          resolvedFileName: cand,
          isExternalLibraryImport: false,
          extension: cand.endsWith('.d.ts')
            ? ts.Extension.Dts
            : cand.endsWith('.js')
            ? ts.Extension.Js
            : ts.Extension.Ts,
        };
      }
    }
    return undefined;
  };

  host.resolveModuleNames = (moduleNames, containingFile) =>
    moduleNames.map((m) => resolveTsModule(m, containingFile));

  const rootProgramFiles: string[] = [
    toSrcVirtualPath('alpha-env.d.ts'),
    toSrcVirtualPath('scenes.generated.ts'),
    toSrcVirtualPath('main.ts'),
    ...Array.from(allReachableCodeFiles)
      .filter((rel) => !rel.toLowerCase().endsWith('.json'))
      .map((rel) => toProjectVirtualPath(rel)),
  ];

  const program = ts.createProgram(rootProgramFiles, strictOpts, host);
  const tsCheckDiagnostics: ExportDiagnostic[] = [];
  for (const vp of rootProgramFiles) {
    const sf = program.getSourceFile(vp);
    if (!sf) continue;
    const raw = [
      ...program.getSyntacticDiagnostics(sf),
      ...program.getSemanticDiagnostics(sf),
    ];
    for (const d of raw) {
      if (d.category !== ts.DiagnosticCategory.Error) continue;
      let line = 1;
      let column = 1;
      let file = virtualToRel.get(vp) ?? vp;
      if (d.file) {
        const vn = path.normalize(d.file.fileName);
        file = virtualToRel.get(vn) ?? vn;
        if (d.start !== undefined) {
          const pos = d.file.getLineAndCharacterOfPosition(d.start);
          line = pos.line + 1;
          column = pos.character + 1;
        }
      }
      tsCheckDiagnostics.push({
        file,
        line,
        column,
        code: d.code,
        stage: 'Source Compilation',
        message: ts.flattenDiagnosticMessageText(d.messageText, '\n'),
      });
    }
  }

  if (tsCheckDiagnostics.length > 0) {
    return failAt(
      6,
      'Source Compilation',
      t0,
      422,
      `Strict TypeScript compilation failed (${tsCheckDiagnostics.length} error(s)):\n` +
        tsCheckDiagnostics.slice(0, 5).map((d) => `${d.file} (${d.line}:${d.column}): TS${d.code} ${d.message}`).join('\n'),
      tsCheckDiagnostics
    );
  }

  // Transpile project source files & entry modules to browser ESM (`dist/`)
  const projectFiles: Record<string, string> = {};
  const transpileErrors: ExportDiagnostic[] = [];
  const emittedAssetShims = new Set<string>();

  const distAlphaIndexTarget =
    mode === 'workspace' ? '../alpha-engine/dist/index.js' : 'alpha-engine/dist/index.js';
  const distAlphaPresetsTarget =
    mode === 'workspace' ? '../alpha-engine/dist/presets.js' : 'alpha-engine/dist/presets.js';
  const distInkIndexTarget =
    mode === 'workspace'
      ? '../alpha-engine/dist/vendor/ink-and-bones/index.js'
      : 'alpha-engine/dist/vendor/ink-and-bones/index.js';

  const toDistJsPath = (relPath: string): string => {
    if (relPath.toLowerCase().endsWith('.json')) {
      return `dist/project/${relPath}.js`;
    }
    return `dist/project/${relPath.replace(/\.(tsx?|jsx?|mjs|cjs)$/i, '.js')}`;
  };

  const resolveAssetTarget = (candidateRel: string): string | null => {
    const check = validateSafeRelativePath(candidateRel);
    if (!check.ok) return null;
    if (assetPathSet.has(check.path)) return check.path;
    return assetPathLower.get(check.path.toLowerCase()) ?? null;
  };

  for (const [relPath, content] of userCodeFiles.entries()) {
    projectFiles[`project/${relPath}`] = content;

    if (relPath.toLowerCase().endsWith('.json')) {
      const jsonLiteral = JSON.stringify(JSON.parse(content.trim() || '{}'), null, 2);
      projectFiles[toDistJsPath(relPath)] = `const data = ${jsonLiteral};\nexport default data;\n`;
      continue;
    }

    if (!SCRIPT_EXT_RE.test(relPath) || relPath.endsWith('.d.ts')) continue;

    const currentDistPath = toDistJsPath(relPath);
    const currentDir = path.posix.dirname(relPath);

    const transpiled = transpileToBrowserEsm(content, relPath, (spec) => {
      if (
        spec === 'alpha' ||
        spec === '@/lib/alpha' ||
        spec === 'alpha-engine' ||
        spec === 'physics' ||
        spec === '@/physics' ||
        spec === '@/lib/physics'
      ) {
        return toPosixRelative(currentDistPath, distAlphaIndexTarget);
      }
      if (spec === 'alpha-engine/presets') {
        return toPosixRelative(currentDistPath, distAlphaPresetsTarget);
      }
      if (spec === 'ink-and-bones' || spec === '@sero-ai/ink-and-bones') {
        return toPosixRelative(currentDistPath, distInkIndexTarget);
      }

      const relCandidate =
        spec.startsWith('./') || spec.startsWith('../')
          ? validateSafeRelativePath(currentDir === '.' ? spec : `${currentDir}/${spec}`)
          : validateSafeRelativePath(spec);

      if (!relCandidate.ok) return spec;

      if (ASSET_EXT_RE.test(spec)) {
        const assetRel = resolveAssetTarget(relCandidate.path) ?? relCandidate.path;
        const shimDistPath = `dist/project/${assetRel}.asset.js`;
        if (!emittedAssetShims.has(shimDistPath)) {
          emittedAssetShims.add(shimDistPath);
          projectFiles[shimDistPath] = `export default ${JSON.stringify(assetRel)};\n`;
        }
        return toPosixRelative(currentDistPath, shimDistPath);
      }

      const codeTarget = resolveProjectCodeTarget(relCandidate.path);
      if (codeTarget) {
        return toPosixRelative(currentDistPath, toDistJsPath(codeTarget));
      }

      if (
        spec === './physics' ||
        spec === '../physics' ||
        relCandidate.path === 'physics' ||
        relCandidate.path === 'src/physics' ||
        relCandidate.path.endsWith('/physics')
      ) {
        return toPosixRelative(currentDistPath, distAlphaIndexTarget);
      }

      return spec;
    });

    projectFiles[currentDistPath] = transpiled.code;
    transpileErrors.push(...transpiled.diagnostics);
  }

  if (transpileErrors.length > 0) {
    return failAt(
      6,
      'Source Compilation',
      t0,
      422,
      'ESM transpilation failed with syntax errors.',
      transpileErrors
    );
  }

  finishStage(
    6,
    'Source Compilation',
    'pass',
    t0,
    `Strict typecheck (strict + noImplicitAny) and browser ESM transpilation succeeded across ${rootProgramFiles.length} modules.`
  );

  // =========================================================================
  // STAGE 7: Runtime Bundling & Export Integrity Verification
  // =========================================================================
  t0 = startTimer();
  projectFiles['src/alpha-env.d.ts'] = generatedEnvDts;
  projectFiles['src/scenes.generated.ts'] = scenesRegistryTs;
  projectFiles['src/main.ts'] = mainTsContent;

  const sceneDistImportMap = new Map<string, string>();
  for (const s of sceneDescriptors) {
    sceneDistImportMap.set(s.importPath, toPosixRelative('dist/scenes.generated.js', toDistJsPath(s.path)));
  }

  const scenesRegistryDist = transpileToBrowserEsm(
    scenesRegistryTs,
    'src/scenes.generated.ts',
    (spec) => sceneDistImportMap.get(spec) ?? spec
  );
  projectFiles['dist/scenes.generated.js'] = scenesRegistryDist.code;

  const mainDistTranspiled = transpileToBrowserEsm(mainTsContent, 'src/main.ts', (spec) => {
    if (spec === 'alpha-engine' || spec === 'alpha' || spec === '@/lib/alpha') {
      return toPosixRelative('dist/main.js', distAlphaIndexTarget);
    }
    if (spec === './scenes.generated') {
      return './scenes.generated.js';
    }
    return spec;
  });
  projectFiles['dist/main.js'] = mainDistTranspiled.code;

  const virtualVerifyMap: Record<string, string> = {};
  if (mode === 'workspace') {
    for (const [k, v] of Object.entries(library.files)) {
      virtualVerifyMap[k] = v;
    }
    for (const [k, v] of Object.entries(projectFiles)) {
      virtualVerifyMap[`${projectName}/${k}`] = v;
    }
  } else {
    Object.assign(virtualVerifyMap, library.files, projectFiles);
  }

  const projectToCheck: Record<string, string> = {};
  for (const [k, v] of Object.entries(projectFiles)) {
    if (k.endsWith('.js')) {
      projectToCheck[mode === 'workspace' ? `${projectName}/${k}` : k] = v;
    }
  }

  const mainEntryDist = mode === 'workspace' ? `${projectName}/dist/main.js` : 'dist/main.js';
  const verification = verifyEsmModuleGraph(projectToCheck, virtualVerifyMap, mainEntryDist);
  if (verification.issues.length > 0) {
    return failAt(
      7,
      'Runtime Bundling',
      t0,
      500,
      'Export halted by ESM export integrity checker to prevent runtime missing-export errors.',
      verification.issues.map((i) => ({
        file: i.file,
        line: 1,
        column: 1,
        code: 2305,
        stage: 'Runtime Bundling',
        message: i.reason,
      }))
    );
  }

  finishStage(
    7,
    'Runtime Bundling',
    'pass',
    t0,
    `Bundled Alpha runtime (${library.indexExportNames.length} root exports) and verified ${verification.checkedFiles} JS modules (${verification.checkedImports} imports, 0 missing exports).`
  );

  // =========================================================================
  // STAGE 8: Asset Packaging
  // =========================================================================
  t0 = startTimer();
  const sceneSummaries: ExportedSceneSummary[] = sceneDescriptors.map((s) => ({
    id: s.id,
    name: s.name,
    path: s.path,
    isDefault: s.isDefault,
    dependencies: Array.from(perSceneDeps.get(s.path) ?? []).sort(),
    assets: Array.from(perSceneAssets.get(s.path) ?? []).sort(),
  }));

  projectFiles['alpha-assets-manifest.json'] = JSON.stringify(
    {
      schemaVersion: 2,
      projectName,
      engineDependency: `alpha-engine (file:${alphaEngineRelPath})`,
      engineVersion: ENGINE_VERSION,
      engineFingerprint: library.fingerprint,
      warning: ALPHA_LIBRARY_WARNING_SHORT,
      entryPath,
      scenes: sceneSummaries,
      assets: assetPaths,
      runtimeJsonAssets: runtimeJsonAssetPaths,
    },
    null,
    2
  );

  finishStage(
    8,
    'Asset Packaging',
    'pass',
    t0,
    `Generated v2 manifest with ${assetPaths.length} media assets and ${runtimeJsonAssetPaths.length} runtime JSON files.`
  );

  // =========================================================================
  // STAGE 9: Output Generation
  // =========================================================================
  t0 = startTimer();
  projectFiles['package.json'] = generatedPackageJson;
  projectFiles['tsconfig.json'] = generatedTsConfig;
  projectFiles['vite.config.ts'] = generatedViteConfig;
  projectFiles['scripts/alpha-cli.mjs'] = generateProjectCliScript();
  for (const [vsPath, vsContent] of Object.entries(generateProjectVsCodeFiles())) {
    projectFiles[vsPath] = vsContent;
  }
  projectFiles['index.html'] = generateProjectIndexHtml(
    projectName,
    entryPath,
    alphaEngineRelPath,
    sceneDescriptors.length
  );
  projectFiles['README.md'] = generateProjectReadme(projectName, entryPath, alphaEngineRelPath);
  projectFiles['ALPHA_DEPENDENCY_WARNING.txt'] = generateDependencyWarningFile(
    projectName,
    alphaEngineRelPath
  );

  const workspaceFiles: Record<string, string> | undefined =
    mode === 'workspace'
      ? {
          'package.json': generateWorkspacePackageJson(),
          'scripts/workspace-cli.mjs': generateWorkspaceCliScript(),
          ...generateWorkspaceVsCodeFiles(),
          'README.md': generateWorkspaceReadme(ENGINE_VERSION, library.fingerprint),
        }
      : undefined;

  finishStage(
    9,
    'Output Generation',
    'pass',
    t0,
    `Emitted ${Object.keys(projectFiles).length} project files cleanly.`
  );

  // =========================================================================
  // STAGE 10: Production Validation
  // =========================================================================
  t0 = startTimer();
  const leakPatterns = ['/api/compile', '/api/export', 'AlphaWorkbench', 'ProjectAssetHub', projectRoot];
  let externalDevRefsCount = 0;
  const prodIssues: ExportDiagnostic[] = [];

  for (const [outPath, content] of Object.entries(projectFiles)) {
    if (outPath === 'alpha-assets-manifest.json' || outPath.endsWith('.md') || outPath.endsWith('.txt')) continue;
    for (const pat of leakPatterns) {
      if (pat && content.includes(pat)) {
        externalDevRefsCount++;
        prodIssues.push({
          file: outPath,
          line: 1,
          column: 1,
          code: 500,
          stage: 'Production Validation',
          message: `Exported artifact "${outPath}" contains dev/playground reference "${pat}".`,
        });
      }
    }
  }

  for (const s of sceneDescriptors) {
    const projKey = `project/${s.path}`;
    const distKey = toDistJsPath(s.path);
    if (!projectFiles[projKey] || !projectFiles[distKey]) {
      prodIssues.push({
        file: projKey,
        line: 1,
        column: 1,
        code: 500,
        stage: 'Production Validation',
        message: `Scene "${s.path}" missing from generated project/dist output.`,
      });
    }
  }

  const htmlOutLower = (projectFiles['index.html'] ?? '').toLowerCase();
  if (
    htmlOutLower.includes('data-alpha-tool') ||
    htmlOutLower.includes('type="color"') ||
    htmlOutLower.includes('background color')
  ) {
    prodIssues.push({
      file: 'index.html',
      line: 1,
      column: 1,
      code: 500,
      stage: 'Production Validation',
      message: 'Exported index.html must not contain object-spawning or background-color editing UI.',
    });
  }

  if (prodIssues.length > 0) {
    return failAt(
      10,
      'Production Validation',
      t0,
      500,
      prodIssues[0].message,
      prodIssues
    );
  }

  finishStage(
    10,
    'Production Validation',
    'pass',
    t0,
    'Verified zero workspace/playground leaks, strict isolation, and complete scene artifacts.'
  );

  // =========================================================================
  // STAGE 11: Export Completion Report
  // =========================================================================
  t0 = startTimer();
  let totalEngineBytes = 0;
  for (const content of Object.values(library.files)) {
    totalEngineBytes += Buffer.byteLength(content, 'utf8');
  }

  const finalFiles: Record<string, string> =
    mode === 'workspace'
      ? projectFiles
      : {
          ...library.files,
          ...projectFiles,
        };

  finishStage(
    11,
    'Export Completion Report',
    'pass',
    t0,
    `Export ready (${Object.keys(finalFiles).length} text files, ${sceneDescriptors.length} scenes, ${assetPaths.length} assets).`
  );

  const pipelineReport: ExportPipelineReport = {
    stages,
    scenes: sceneSummaries,
    dependencies: {
      resolvedModulesCount: allReachableCodeFiles.size,
      reachableFiles: Array.from(allReachableCodeFiles).sort(),
      unusedCodeFiles,
    },
    assets: {
      totalPackagedAssets: assetPaths.length + runtimeJsonAssetPaths.length,
      referencedAssetCount: allReferencedAssets.size,
      runtimeJsonAssets: runtimeJsonAssetPaths,
      byCategory: categoryCounts,
      unusedAssets,
    },
    verifiedExports: {
      checkedFiles: verification.checkedFiles,
      checkedImports: verification.checkedImports,
      missingExports: 0,
      exportedSymbolsCount: library.indexExportNames.length,
    },
    security: {
      traversalChecksPassed: true,
      externalDevRefsCount,
      backgroundEditingUiRemoved: true,
      objectSpawningUiRemoved: true,
    },
  };

  return {
    ok: true,
    status: 200,
    mode,
    projectName,
    entryPath,
    engineVersion: ENGINE_VERSION,
    engineFingerprint: library.fingerprint,
    engineUpToDate: engineMatchesKnown,
    engineFilesIncluded: mode === 'workspace' ? !engineMatchesKnown : true,
    warning: ALPHA_LIBRARY_WARNING_SHORT,
    files: finalFiles,
    engineFiles: mode === 'workspace' ? (engineMatchesKnown ? {} : library.files) : {},
    ...(workspaceFiles
      ? {
          workspaceFiles,
          workspaceReadme: workspaceFiles['README.md'],
        }
      : {}),
    binaryAssetPaths: assetPaths,
    runtimeJsonAssetPaths,
    scenes: sceneSummaries,
    verifiedExports: {
      checkedFiles: verification.checkedFiles,
      missingExports: 0,
      exportedSymbolsCount: library.indexExportNames.length,
    },
    pipelineReport,
    stats: {
      totalTextFiles: Object.keys(finalFiles).length,
      engineModules: library.engineFileCount,
      inkModules: library.inkFileCount,
      box2dExports: library.box2dExportCount,
      userCodeFiles: userCodeFiles.size,
      sceneCount: sceneDescriptors.length,
      assetCount: assetPaths.length + runtimeJsonAssetPaths.length,
      engineBytesSkipped: engineMatchesKnown ? totalEngineBytes : 0,
    },
  };
}
