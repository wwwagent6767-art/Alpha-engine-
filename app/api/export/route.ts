import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import ts from 'typescript';
import { getStandaloneMediaSource } from '@/lib/export/standaloneMediaSource';
import {
  ALPHA_LIBRARY_WARNING_SHORT,
  generateAlphaLibraryPackageJson,
  generateAlphaLibraryReadme,
  generateDependencyWarningFile,
  generateProjectIndexHtml,
  generateProjectPackageJson,
  generateProjectReadme,
  generateProjectTsConfig,
  generateProjectViteConfig,
  generateStandaloneMainTs,
} from '@/lib/export/standaloneTemplates';

export const runtime = 'nodejs';

interface ExportRequestBody {
  mode?: unknown;
  projectName?: unknown;
  entryPath?: unknown;
  entryCode?: unknown;
  codeFiles?: unknown;
  assetPaths?: unknown;
  includeAssets?: unknown;
}

const MAX_PROJECT_FILES = 500;
const MAX_SINGLE_FILE_BYTES = 400_000;
const MAX_TOTAL_CODE_BYTES = 4_000_000;
const ASSET_EXT_RE = /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif|wav|mp3|ogg|m4a|aac|flac|weba|webm|opus)$/i;
const SCRIPT_EXT_RE = /\.(tsx?|jsx?|mjs|cjs)$/i;

function normalizePosix(raw: string): string {
  const cleaned = raw.replace(/\\/g, '/').trim().replace(/^\/+/, '');
  const out: string[] = [];
  for (const seg of cleaned.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      // Strictly disallow traversal escaping above root
      if (out.length > 0) out.pop();
      continue;
    }
    out.push(seg);
  }
  return out.join('/');
}

function sanitizeProjectName(raw: unknown): string {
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
): { code: string; diagnostics: Array<{ file: string; line: number; column: number; code: number; message: string }> } {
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

  const diagnostics = (result.diagnostics ?? [])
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

/**
 * Rewrites Alpha engine internal source imports so the exported `alpha-engine/src`
 * folder is 100% standalone with zero links back to the Playground repository.
 */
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

function buildStandaloneAlphaLibrary(projectRoot: string): {
  files: Record<string, string>;
  engineFileCount: number;
  inkFileCount: number;
} {
  const files: Record<string, string> = {};
  const alphaDir = path.join(projectRoot, 'lib', 'alpha');
  const inkDir = path.join(projectRoot, 'ink-and-bones-main', 'src');
  const box2dFile = path.join(projectRoot, 'phaser-box2d-main', 'vite-template', 'src', 'PhaserBox2D.js');

  const alphaFiles = fs
    .readdirSync(alphaDir)
    .filter((f) => f.endsWith('.ts') && f !== 'presets.ts')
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

  // Helper to resolve relative imports inside alpha-engine/dist/**
  const resolveAlphaEsmSpec = (spec: string): string => {
    if (!spec.startsWith('./') && !spec.startsWith('../')) return spec;
    if (spec.endsWith('.js') || spec.endsWith('.mjs') || spec.endsWith('.cjs') || spec.endsWith('.json')) {
      return spec;
    }
    return `${spec}.js`;
  };

  // Write alpha-engine metadata
  files['alpha-engine/package.json'] = generateAlphaLibraryPackageJson();
  files['alpha-engine/README.md'] = generateAlphaLibraryReadme();
  files['alpha-engine/src/vendor/box2d/PhaserBox2D.js'] = box2dSource;
  files['alpha-engine/dist/vendor/box2d/PhaserBox2D.js'] = box2dSource;
  files['alpha-engine/src/vendor/box2d/PhaserBox2D.d.ts'] =
    `declare const B2: Record<string, any>;\nexport = B2;\n`;

  // Write & transpile all Alpha core TypeScript files
  for (const [fname, content] of alphaSourceMap.entries()) {
    files[`alpha-engine/src/${fname}`] = content;
    const jsName = fname.replace(/\.ts$/, '.js');
    const transpiled = transpileToBrowserEsm(content, `alpha-engine/src/${fname}`, resolveAlphaEsmSpec);
    files[`alpha-engine/dist/${jsName}`] = transpiled.code;
  }

  // Write & transpile all Ink & Bones TypeScript files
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

  return {
    files,
    engineFileCount: alphaFiles.length,
    inkFileCount: inkFiles.length,
  };
}

export async function POST(req: NextRequest) {
  try {
    let body: ExportRequestBody;
    try {
      body = (await req.json()) as ExportRequestBody;
    } catch {
      return NextResponse.json(
        { ok: false, error: 'Invalid JSON request payload.' },
        { status: 400 }
      );
    }

    const mode = body.mode === 'library' ? 'library' : 'project';
    const projectName = sanitizeProjectName(body.projectName);
    const includeAssets = body.includeAssets !== false;
    const projectRoot = process.cwd();

    // 1. Always build the full, self-contained Alpha 2D Engine library package
    const library = buildStandaloneAlphaLibrary(projectRoot);
    const outputFiles: Record<string, string> = { ...library.files };

    if (mode === 'library') {
      outputFiles['ALPHA_DEPENDENCY_WARNING.txt'] = generateDependencyWarningFile('alpha-engine');
      return NextResponse.json({
        ok: true,
        mode: 'library',
        projectName: 'alpha-engine',
        warning: ALPHA_LIBRARY_WARNING_SHORT,
        files: outputFiles,
        binaryAssetPaths: [],
        stats: {
          totalTextFiles: Object.keys(outputFiles).length,
          engineModules: library.engineFileCount,
          inkModules: library.inkFileCount,
          userCodeFiles: 0,
          assetCount: 0,
        },
      });
    }

    // 2. Validate & sanitize user project source files
    const userCodeFiles = new Map<string, string>();
    let totalBytes = 0;

    if (body.codeFiles && typeof body.codeFiles === 'object' && !Array.isArray(body.codeFiles)) {
      const entries = Object.entries(body.codeFiles as Record<string, unknown>);
      if (entries.length > MAX_PROJECT_FILES) {
        return NextResponse.json(
          { ok: false, error: `Project exceeds ${MAX_PROJECT_FILES} source file limit.` },
          { status: 400 }
        );
      }
      for (const [rawPath, rawContent] of entries) {
        if (typeof rawContent !== 'string') continue;
        const norm = normalizePosix(rawPath);
        if (!norm) continue;
        if (rawContent.length > MAX_SINGLE_FILE_BYTES) {
          return NextResponse.json(
            { ok: false, error: `File "${norm}" exceeds size limit.` },
            { status: 413 }
          );
        }
        totalBytes += rawContent.length;
        if (totalBytes > MAX_TOTAL_CODE_BYTES) {
          return NextResponse.json(
            { ok: false, error: 'Total project source payload exceeds size limit.' },
            { status: 413 }
          );
        }
        userCodeFiles.set(norm, rawContent);
      }
    }

    // Resolve entry path and ensure entryCode overrides editor buffer cleanly
    const rawEntry =
      typeof body.entryPath === 'string' && body.entryPath.trim().length > 0
        ? normalizePosix(body.entryPath)
        : 'virtual-root/scene.ts';
    const entryPath = SCRIPT_EXT_RE.test(rawEntry) ? rawEntry : `${rawEntry}.ts`;

    if (typeof body.entryCode === 'string') {
      if (body.entryCode.length > MAX_SINGLE_FILE_BYTES) {
        return NextResponse.json(
          { ok: false, error: 'Entry scene exceeds size limit.' },
          { status: 413 }
        );
      }
      userCodeFiles.set(entryPath, body.entryCode);
    }

    if (!userCodeFiles.has(entryPath)) {
      return NextResponse.json(
        { ok: false, error: `Missing entry script code for "${entryPath}".` },
        { status: 400 }
      );
    }

    // 3. Validate asset paths list (actual binary blobs are merged client-side into the ZIP)
    const assetPaths: string[] = [];
    const assetPathSet = new Set<string>();
    const assetPathLower = new Map<string, string>();
    if (includeAssets && Array.isArray(body.assetPaths)) {
      for (const raw of body.assetPaths) {
        if (typeof raw !== 'string') continue;
        const norm = normalizePosix(raw);
        if (!norm || assetPathSet.has(norm)) continue;
        assetPathSet.add(norm);
        assetPathLower.set(norm.toLowerCase(), norm);
        assetPaths.push(norm);
      }
    }

    // 4. Write original user source files under `project/` and compile them to `dist/project/`
    const compileErrors: Array<{ file: string; line: number; column: number; code: number; message: string }> = [];
    const emittedAssetShims = new Set<string>();

    const resolveProjectCodeTarget = (candidateRel: string): string | null => {
      const exact = normalizePosix(candidateRel);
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

    const resolveAssetTarget = (candidateRel: string): string | null => {
      const exact = normalizePosix(candidateRel);
      if (assetPathSet.has(exact)) return exact;
      return assetPathLower.get(exact.toLowerCase()) ?? null;
    };

    const toDistJsPath = (relPath: string): string => {
      if (relPath.toLowerCase().endsWith('.json')) {
        return `dist/project/${relPath}.js`;
      }
      return `dist/project/${relPath.replace(/\.(tsx?|jsx?|mjs|cjs)$/i, '.js')}`;
    };

    for (const [relPath, content] of userCodeFiles.entries()) {
      outputFiles[`project/${relPath}`] = content;

      if (relPath.toLowerCase().endsWith('.json')) {
        let jsonLiteral = '{}';
        try {
          jsonLiteral = JSON.stringify(JSON.parse(content.trim() || '{}'), null, 2);
        } catch {
          jsonLiteral = '{}';
        }
        outputFiles[toDistJsPath(relPath)] = `const data = ${jsonLiteral};\nexport default data;\n`;
        continue;
      }

      if (!SCRIPT_EXT_RE.test(relPath)) continue;

      const currentDistPath = toDistJsPath(relPath);
      const currentDir = path.posix.dirname(relPath);

      const transpiled = transpileToBrowserEsm(content, relPath, (spec) => {
        if (spec === 'alpha' || spec === '@/lib/alpha' || spec === 'alpha-engine') {
          return toPosixRelative(currentDistPath, 'alpha-engine/dist/index.js');
        }
        if (spec === 'ink-and-bones' || spec === '@sero-ai/ink-and-bones') {
          return toPosixRelative(
            currentDistPath,
            'alpha-engine/dist/vendor/ink-and-bones/index.js'
          );
        }

        const relCandidate =
          spec.startsWith('./') || spec.startsWith('../')
            ? normalizePosix(currentDir === '.' ? spec : `${currentDir}/${spec}`)
            : normalizePosix(spec);

        // Media asset import -> emit synthetic ESM default-export shim
        if (ASSET_EXT_RE.test(spec)) {
          const assetRel = resolveAssetTarget(relCandidate) ?? relCandidate;
          const shimDistPath = `dist/project/${assetRel}.asset.js`;
          if (!emittedAssetShims.has(shimDistPath)) {
            emittedAssetShims.add(shimDistPath);
            outputFiles[shimDistPath] = `export default ${JSON.stringify(assetRel)};\n`;
          }
          return toPosixRelative(currentDistPath, shimDistPath);
        }

        // Internal project module / JSON import
        const codeTarget = resolveProjectCodeTarget(relCandidate);
        if (codeTarget) {
          return toPosixRelative(currentDistPath, toDistJsPath(codeTarget));
        }

        return spec;
      });

      outputFiles[currentDistPath] = transpiled.code;
      compileErrors.push(...transpiled.diagnostics);
    }

    if (compileErrors.length > 0) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Export halted because one or more scripts contain syntax errors.',
          diagnostics: compileErrors,
        },
        { status: 422 }
      );
    }

    // 5. Generate standalone app entry, configs, HTML5 runner, manifest, and explicit warnings
    const entryDirRaw = path.posix.dirname(entryPath);
    const entryDir = entryDirRaw === '.' ? '' : entryDirRaw;
    const entryImportForVite = `../project/${entryPath.replace(/\.(tsx?|jsx?)$/i, '')}`;
    const entryDistPath = toDistJsPath(entryPath);
    const mainTsContent = generateStandaloneMainTs({
      entryImportPath: entryImportForVite,
      entryDir,
      assetPaths,
      projectName,
    });

    outputFiles['src/main.ts'] = mainTsContent;

    const mainDistTranspiled = transpileToBrowserEsm(mainTsContent, 'src/main.ts', (spec) => {
      if (spec === 'alpha-engine' || spec === 'alpha' || spec === '@/lib/alpha') {
        return '../alpha-engine/dist/index.js';
      }
      if (spec === entryImportForVite) {
        return toPosixRelative('dist/main.js', entryDistPath);
      }
      return spec;
    });
    outputFiles['dist/main.js'] = mainDistTranspiled.code;

    outputFiles['package.json'] = generateProjectPackageJson(projectName);
    outputFiles['tsconfig.json'] = generateProjectTsConfig();
    outputFiles['vite.config.ts'] = generateProjectViteConfig();
    outputFiles['index.html'] = generateProjectIndexHtml(projectName, entryPath);
    outputFiles['README.md'] = generateProjectReadme(projectName, entryPath);
    outputFiles['ALPHA_DEPENDENCY_WARNING.txt'] = generateDependencyWarningFile(projectName);
    outputFiles['alpha-assets-manifest.json'] = JSON.stringify(
      {
        projectName,
        engineDependency: 'alpha-engine (file:./alpha-engine)',
        warning: ALPHA_LIBRARY_WARNING_SHORT,
        entryPath,
        assets: assetPaths,
      },
      null,
      2
    );

    return NextResponse.json({
      ok: true,
      mode: 'project',
      projectName,
      entryPath,
      warning: ALPHA_LIBRARY_WARNING_SHORT,
      files: outputFiles,
      binaryAssetPaths: assetPaths,
      stats: {
        totalTextFiles: Object.keys(outputFiles).length,
        engineModules: library.engineFileCount,
        inkModules: library.inkFileCount,
        userCodeFiles: userCodeFiles.size,
        assetCount: assetPaths.length,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected export failure.';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
