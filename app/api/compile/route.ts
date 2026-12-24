import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import ts from 'typescript';

export const runtime = 'nodejs';

interface CachedFileEntry {
  mtime: number;
  sourceFile: ts.SourceFile;
}

export interface CompileDiagnostic {
  file?: string;
  line: number;
  column: number;
  code: number;
  message: string;
  category: 'error' | 'warning';
}

interface CompileRequestBody {
  code?: unknown;
  entryPath?: unknown;
  files?: unknown;
  assetPaths?: unknown;
}

const sourceFileCache = new Map<string, CachedFileEntry>();

const ASSET_EXT_RE = /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif|wav|mp3|ogg|m4a|aac|flac|weba|webm|opus)$/i;
const SCRIPT_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'];
const MAX_SINGLE_FILE_BYTES = 16_000_000;
const MAX_TOTAL_FILES = Number.POSITIVE_INFINITY;
const MAX_TOTAL_PAYLOAD_BYTES = 64_000_000;

/** Detect unambiguous JSX syntax so unsaved playground scripts with HTML5/React tags compile as TSX automatically. */
function containsJsxSyntax(code: string): boolean {
  const withoutComments = code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  if (/<\s*>\s*[\s\S]*?<\s*\/\s*>/.test(withoutComments)) return true;
  if (/<\/[A-Za-z][A-Za-z0-9._-]*\s*>/.test(withoutComments)) return true;
  if (/<[A-Za-z][A-Za-z0-9._-]*(?:\s+[^<>]*?)?\/>/.test(withoutComments)) return true;
  return false;
}

function getCachedSourceFile(
  fileName: string,
  languageVersion: ts.ScriptTarget | ts.CreateSourceFileOptions
): ts.SourceFile | undefined {
  if (!fs.existsSync(fileName)) return undefined;
  try {
    const stat = fs.statSync(fileName);
    const cached = sourceFileCache.get(fileName);
    if (cached && cached.mtime === stat.mtimeMs) {
      return cached.sourceFile;
    }

    const text = fs.readFileSync(fileName, 'utf8');
    const sf = ts.createSourceFile(fileName, text, languageVersion, true);
    sourceFileCache.set(fileName, { mtime: stat.mtimeMs, sourceFile: sf });
    return sf;
  } catch {
    return undefined;
  }
}

function normalizePosix(raw: string): string {
  const cleaned = raw.replace(/\\/g, '/').trim().replace(/^\/+/, '');
  const out: string[] = [];
  for (const seg of cleaned.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (out.length > 0) out.pop();
      continue;
    }
    out.push(seg);
  }
  return out.join('/');
}

function isWithinVfs(targetPath: string, vfsRoot: string): boolean {
  const rel = path.relative(vfsRoot, targetPath);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function isRelativeSpec(spec: string): boolean {
  return spec.startsWith('./') || spec.startsWith('../');
}

function extractModuleSpecifiers(sourceFile: ts.SourceFile): string[] {
  const specs: string[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      specs.push(node.moduleSpecifier.text);
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      specs.push(node.moduleSpecifier.text);
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference) &&
      ts.isStringLiteral(node.moduleReference.expression)
    ) {
      specs.push(node.moduleReference.expression.text);
    } else if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'require' &&
      node.arguments.length >= 1 &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      specs.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return specs;
}

export async function POST(req: NextRequest) {
  try {
    let body: CompileRequestBody;
    try {
      body = (await req.json()) as CompileRequestBody;
    } catch {
      return NextResponse.json(
        {
          ok: false,
          diagnostics: [
            {
              line: 1,
              column: 1,
              code: 400,
              message: 'Invalid JSON request payload.',
              category: 'error',
            },
          ],
        },
        { status: 400 }
      );
    }

    if (!body || typeof body.code !== 'string') {
      return NextResponse.json(
        {
          ok: false,
          diagnostics: [
            {
              line: 1,
              column: 1,
              code: 400,
              message: 'Missing TypeScript code payload.',
              category: 'error',
            },
          ],
        },
        { status: 400 }
      );
    }

    const userCode = body.code;
    if (userCode.length > MAX_SINGLE_FILE_BYTES) {
      return NextResponse.json(
        {
          ok: false,
          diagnostics: [
            {
              line: 1,
              column: 1,
              code: 413,
              message: `Entry script exceeds ${Math.round(MAX_SINGLE_FILE_BYTES / 1000)} KB limit.`,
              category: 'error',
            },
          ],
        },
        { status: 413 }
      );
    }

    const rawEntryPath =
      typeof body.entryPath === 'string' && body.entryPath.trim().length > 0
        ? normalizePosix(body.entryPath)
        : '__playground_user__.ts';
    const entryPath =
      rawEntryPath === '__playground_user__.ts' && containsJsxSyntax(userCode)
        ? '__playground_user__.tsx'
        : rawEntryPath;

    if (!entryPath) {
      return NextResponse.json(
        {
          ok: false,
          diagnostics: [
            {
              line: 1,
              column: 1,
              code: 400,
              message: 'Invalid entry script path.',
              category: 'error',
            },
          ],
        },
        { status: 400 }
      );
    }

    const entryLower = entryPath.toLowerCase();
    const isRunnableScript = SCRIPT_EXTENSIONS.some((ext) => entryLower.endsWith(ext));
    if (!isRunnableScript) {
      return NextResponse.json(
        {
          ok: false,
          diagnostics: [
            {
              line: 1,
              column: 1,
              code: 400,
              message: `File "${entryPath}" is not an executable TypeScript or JavaScript module.`,
              category: 'error',
            },
          ],
        },
        { status: 400 }
      );
    }

    // Build sanitized in-memory project file map
    const projectCodeFiles = new Map<string, string>();
    let totalBytes = userCode.length;

    if (body.files && typeof body.files === 'object' && !Array.isArray(body.files)) {
      const entries = Object.entries(body.files as Record<string, unknown>);
      if (Number.isFinite(MAX_TOTAL_FILES) && entries.length > MAX_TOTAL_FILES) {
        return NextResponse.json(
          {
            ok: false,
            diagnostics: [
              {
                line: 1,
                column: 1,
                code: 0,
                message: `Project exceeds ${MAX_TOTAL_FILES} source file limit.`,
                category: 'error',
              },
            ],
          },
          { status: 400 }
        );
      }
      for (const [rawRel, content] of entries) {
        if (typeof content !== 'string') continue;
        const normRel = normalizePosix(rawRel);
        if (!normRel) continue;
        totalBytes += content.length;
        if (totalBytes > MAX_TOTAL_PAYLOAD_BYTES) {
          return NextResponse.json(
            {
              ok: false,
              diagnostics: [
                {
                  line: 1,
                  column: 1,
                  code: 0,
                  message: 'Project source payload exceeds size limit.',
                  category: 'error',
                },
              ],
            },
            { status: 400 }
          );
        }
        projectCodeFiles.set(normRel, content);
      }
    }

    // Entry script always reflects the latest editor buffer
    projectCodeFiles.set(entryPath, userCode);

    // Build lookup of known non-code project assets (images, audio, etc.)
    const assetPathSet = new Set<string>();
    const assetPathLowerMap = new Map<string, string>();
    if (Array.isArray(body.assetPaths)) {
      for (const rawAsset of body.assetPaths) {
        if (typeof rawAsset !== 'string') continue;
        const norm = normalizePosix(rawAsset);
        if (!norm) continue;
        assetPathSet.add(norm);
        assetPathLowerMap.set(norm.toLowerCase(), norm);
      }
    }

    const projectRoot = process.cwd();
    const vfsRoot = path.join(projectRoot, '__alpha_vfs__');
    const alphaIndexPath = path.join(projectRoot, 'lib', 'alpha', 'index.ts');
    const inkAndBonesIndexPath = path.join(projectRoot, 'ink-and-bones-main', 'src', 'index.ts');
    const tsLibDir = path.join(projectRoot, 'node_modules', 'typescript', 'lib');
    const externalTypeMap: Record<string, string> = {
      react: path.join(projectRoot, 'node_modules', '@types', 'react', 'index.d.ts'),
      'react/jsx-runtime': path.join(projectRoot, 'node_modules', '@types', 'react', 'jsx-runtime.d.ts'),
      'react/jsx-dev-runtime': path.join(projectRoot, 'node_modules', '@types', 'react', 'jsx-dev-runtime.d.ts'),
      'react-dom': path.join(projectRoot, 'node_modules', '@types', 'react-dom', 'index.d.ts'),
      'react-dom/client': path.join(projectRoot, 'node_modules', '@types', 'react-dom', 'client.d.ts'),
    };

    // Map virtual TypeScript file paths -> source text (and real rel path if applicable)
    const virtualSources = new Map<string, string>();
    const virtualToRel = new Map<string, string>();
    const syntheticAssetModules = new Map<string, string>(); // virtualStubPath -> normalizedAssetPath
    const syntheticJsonModules = new Map<string, string>(); // virtualStubPath -> normalizedJsonPath

    const toVirtualPath = (relPath: string): string =>
      path.normalize(path.join(vfsRoot, ...relPath.split('/')));

    const toStubPath = (relPath: string): string =>
      path.normalize(path.join(vfsRoot, ...`${relPath}.__stub__.ts`.split('/')));

    // Populate code files (JSON files get wrapped into synthetic default-export modules when imported)
    for (const [relPath, content] of projectCodeFiles.entries()) {
      const vPath = toVirtualPath(relPath);
      if (relPath.toLowerCase().endsWith('.json')) {
        const stubPath = toStubPath(relPath);
        const safeJson = content.trim().length > 0 ? content : '{}';
        let stubText: string;
        try {
          const parsed = JSON.parse(safeJson);
          stubText = `const data = ${JSON.stringify(parsed)};\nexport default data;\n`;
        } catch {
          stubText = `const data: Record<string, unknown> = {};\nexport default data;\n`;
        }
        virtualSources.set(stubPath, stubText);
        virtualToRel.set(stubPath, relPath);
        syntheticJsonModules.set(stubPath, relPath);
      } else {
        virtualSources.set(vPath, content);
        virtualToRel.set(vPath, relPath);
      }
    }

    const resolveVfsRelative = (containingFile: string, spec: string): string | null => {
      const normContaining = path.normalize(containingFile);
      const isContainingVfs = isWithinVfs(normContaining, vfsRoot);
      const baseDir = isContainingVfs ? path.dirname(normContaining) : vfsRoot;

      if (isRelativeSpec(spec)) {
        const candidateAbs = path.normalize(path.resolve(baseDir, spec));
        if (!isWithinVfs(candidateAbs, vfsRoot)) {
          return null;
        }
        return normalizePosix(path.relative(vfsRoot, candidateAbs));
      }

      // Root-relative project import (e.g. 'assets/sprites/bird_hero.svg' or 'scenes/folderA/helpers')
      return normalizePosix(spec);
    };

    const resolveProjectCodeTarget = (relCandidate: string): { vPath: string; relPath: string } | null => {
      const exact = normalizePosix(relCandidate);
      const tries: string[] = [exact];

      // Strip JS extension when TS maps './helpers.js' -> './helpers.ts'
      const withoutJs = exact.replace(/\.(mjs|cjs|jsx?)$/i, '');
      if (withoutJs !== exact) {
        for (const ext of SCRIPT_EXTENSIONS) {
          tries.push(`${withoutJs}${ext}`);
        }
      } else {
        for (const ext of SCRIPT_EXTENSIONS) {
          tries.push(`${exact}${ext}`);
        }
        tries.push(`${exact}.json`);
      }

      for (const ext of ['/index.ts', '/index.tsx', '/index.js', '/index.jsx', '/index.mjs']) {
        tries.push(`${exact}${ext}`);
      }

      for (const candidateRel of tries) {
        if (!projectCodeFiles.has(candidateRel)) continue;
        if (candidateRel.toLowerCase().endsWith('.json')) {
          return { vPath: toStubPath(candidateRel), relPath: candidateRel };
        }
        return { vPath: toVirtualPath(candidateRel), relPath: candidateRel };
      }

      return null;
    };

    const resolveAssetTarget = (relCandidate: string): string | null => {
      if (assetPathSet.has(relCandidate)) return relCandidate;
      const lowerMatch = assetPathLowerMap.get(relCandidate.toLowerCase());
      if (lowerMatch) return lowerMatch;
      return null;
    };

    const ensureAssetStub = (assetRelPath: string): string => {
      const stubPath = toStubPath(assetRelPath);
      if (!virtualSources.has(stubPath)) {
        // Synthetic module so ANY existing image or audio file can be imported without needing an export
        const stubCode = `const assetPath: string = ${JSON.stringify(assetRelPath)};\nexport default assetPath;\n`;
        virtualSources.set(stubPath, stubCode);
        virtualToRel.set(stubPath, assetRelPath);
        syntheticAssetModules.set(stubPath, assetRelPath);
      }
      return stubPath;
    };

    const entryVirtualPath = toVirtualPath(entryPath);

    const resolveSingleModule = (
      modName: string,
      containingFile: string
    ): ts.ResolvedModuleFull | undefined => {
      if (modName === 'alpha' || modName === '@/lib/alpha') {
        return {
          resolvedFileName: alphaIndexPath,
          isExternalLibraryImport: false,
          extension: ts.Extension.Ts,
        };
      }
      if (modName === 'ink-and-bones' || modName === '@sero-ai/ink-and-bones') {
        return {
          resolvedFileName: inkAndBonesIndexPath,
          isExternalLibraryImport: false,
          extension: ts.Extension.Ts,
        };
      }
      const mappedTypeFile = externalTypeMap[modName];
      if (mappedTypeFile && fs.existsSync(mappedTypeFile)) {
        return {
          resolvedFileName: mappedTypeFile,
          isExternalLibraryImport: true,
          extension: ts.Extension.Dts,
        };
      }

      const normContaining = path.normalize(containingFile);
      const fromVfs = isWithinVfs(normContaining, vfsRoot);

      if (fromVfs) {
        // 1. Direct media/asset import (image, audio, etc.) — no export required inside the asset file
        if (ASSET_EXT_RE.test(modName)) {
          const relCandidate = resolveVfsRelative(normContaining, modName);
          if (!relCandidate) return undefined;
          const resolvedAsset = resolveAssetTarget(relCandidate);
          if (!resolvedAsset) {
            return undefined; // Let TS emit TS2307 because the asset file doesn't exist
          }
          const stubPath = ensureAssetStub(resolvedAsset);
          return {
            resolvedFileName: stubPath,
            isExternalLibraryImport: false,
            extension: ts.Extension.Ts,
          };
        }

        // 2. Relative or project-root virtual module import (strictly inside VFS)
        const relCandidate = resolveVfsRelative(normContaining, modName);
        if (relCandidate) {
          const codeTarget = resolveProjectCodeTarget(relCandidate);
          if (codeTarget) {
            return {
              resolvedFileName: codeTarget.vPath,
              isExternalLibraryImport: false,
              extension: codeTarget.vPath.endsWith('.tsx')
                ? ts.Extension.Tsx
                : codeTarget.vPath.endsWith('.jsx')
                ? ts.Extension.Jsx
                : codeTarget.vPath.endsWith('.js') || codeTarget.vPath.endsWith('.mjs') || codeTarget.vPath.endsWith('.cjs')
                ? ts.Extension.Js
                : ts.Extension.Ts,
            };
          }
        }

        return undefined;
      }

      // Real disk files (e.g. lib/alpha/* and ink-and-bones-main/src/*)
      const dir = path.dirname(normContaining);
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
      const nodeResolved = ts.resolveModuleName(
        modName,
        normContaining,
        {
          moduleResolution: ts.ModuleResolutionKind.Node10,
          esModuleInterop: true,
          baseUrl: projectRoot,
        },
        ts.sys
      );
      if (nodeResolved.resolvedModule) {
        return nodeResolved.resolvedModule;
      }
      return undefined;
    };

    const compilerOptions: ts.CompilerOptions = {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      moduleResolution: ts.ModuleResolutionKind.Node10,
      strict: true,
      noImplicitAny: true,
      esModuleInterop: true,
      allowSyntheticDefaultImports: true,
      skipLibCheck: true,
      allowJs: true,
      jsx: ts.JsxEmit.ReactJSX,
      jsxImportSource: 'react',
      lib: ['lib.es2023.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
      noEmitOnError: true,
    };

    const host = ts.createCompilerHost(compilerOptions);

    host.getSourceFile = (fileName, languageVersion) => {
      const normalized = path.normalize(fileName);
      if (virtualSources.has(normalized)) {
        return ts.createSourceFile(normalized, virtualSources.get(normalized)!, languageVersion, true);
      }
      if (!path.isAbsolute(fileName) && fileName.startsWith('lib.')) {
        return getCachedSourceFile(path.join(tsLibDir, fileName), languageVersion);
      }
      if (isWithinVfs(normalized, vfsRoot)) {
        return undefined;
      }
      return getCachedSourceFile(normalized, languageVersion);
    };

    host.fileExists = (fileName) => {
      const normalized = path.normalize(fileName);
      if (virtualSources.has(normalized)) return true;
      if (isWithinVfs(normalized, vfsRoot)) return false;
      return fs.existsSync(normalized);
    };

    host.readFile = (fileName) => {
      const normalized = path.normalize(fileName);
      if (virtualSources.has(normalized)) return virtualSources.get(normalized);
      if (isWithinVfs(normalized, vfsRoot)) return undefined;
      if (fs.existsSync(normalized)) return fs.readFileSync(normalized, 'utf8');
      return undefined;
    };

    host.resolveModuleNames = (moduleNames, containingFile) => {
      return moduleNames.map((modName) => resolveSingleModule(modName, containingFile));
    };

    const emittedByVirtualJs = new Map<string, string>();
    host.writeFile = (fileName, data) => {
      emittedByVirtualJs.set(path.normalize(fileName), data);
    };

    const program = ts.createProgram([entryVirtualPath], compilerOptions, host);

    // Strict dependency-graph reachability walk starting ONLY from entryVirtualPath
    const reachableVirtualPaths = new Set<string>();
    const reachableAssetPaths = new Set<string>();
    const queue: string[] = [entryVirtualPath];

    while (queue.length > 0) {
      const currentVPath = queue.shift()!;
      if (reachableVirtualPaths.has(currentVPath)) continue;
      reachableVirtualPaths.add(currentVPath);

      const sf = program.getSourceFile(currentVPath);
      if (!sf) continue;

      const specs = extractModuleSpecifiers(sf);
      for (const spec of specs) {
        const resolved = resolveSingleModule(spec, currentVPath);
        if (!resolved) continue;
        const target = path.normalize(resolved.resolvedFileName);
        if (syntheticAssetModules.has(target)) {
          reachableAssetPaths.add(syntheticAssetModules.get(target)!);
          reachableVirtualPaths.add(target);
        } else if (isWithinVfs(target, vfsRoot) && !reachableVirtualPaths.has(target)) {
          queue.push(target);
        }
      }
    }

    // Collect diagnostics across ONLY reachable project modules (never unimported folders like Folder B)
    const rawDiagnostics: ts.Diagnostic[] = [];
    for (const vPath of reachableVirtualPaths) {
      if (syntheticAssetModules.has(vPath) || syntheticJsonModules.has(vPath)) continue;
      const sf = program.getSourceFile(vPath);
      if (!sf) continue;
      rawDiagnostics.push(
        ...program.getSyntacticDiagnostics(sf),
        ...program.getSemanticDiagnostics(sf)
      );
    }

    const diagnostics: CompileDiagnostic[] = rawDiagnostics.map((d) => {
      let line = 1;
      let column = 1;
      let file: string | undefined;
      if (d.file) {
        const vName = path.normalize(d.file.fileName);
        file =
          virtualToRel.get(vName) ??
          (entryPath === '__playground_user__.ts' || entryPath === '__playground_user__.tsx'
            ? 'Editor'
            : entryPath);
        if (d.start !== undefined) {
          const pos = d.file.getLineAndCharacterOfPosition(d.start);
          line = pos.line + 1;
          column = pos.character + 1;
        }
      }
      return {
        file,
        line,
        column,
        code: d.code,
        message: ts.flattenDiagnosticMessageText(d.messageText, '\n'),
        category: d.category === ts.DiagnosticCategory.Warning ? 'warning' : 'error',
      };
    });

    const hasErrors = diagnostics.some((d) => d.category === 'error');
    if (hasErrors) {
      return NextResponse.json({ ok: false, diagnostics, js: null });
    }

    // Emit ONLY reachable project modules (strict scoping)
    const modules: Record<string, string> = {};
    const executedFiles: string[] = [];

    for (const vPath of reachableVirtualPaths) {
      if (syntheticAssetModules.has(vPath)) continue;
      const relPath = virtualToRel.get(vPath);
      if (!relPath) continue;

      const sf = program.getSourceFile(vPath);
      if (!sf) continue;

      const beforeKeys = new Set(emittedByVirtualJs.keys());
      program.emit(sf);

      let emittedJs = '';
      for (const [outKey, outCode] of emittedByVirtualJs.entries()) {
        if (!beforeKeys.has(outKey)) {
          emittedJs = outCode;
          break;
        }
      }

      if (!emittedJs) {
        const expectedJs = vPath.replace(/\.(tsx?|jsx?|mjs|cjs)$/i, '.js');
        emittedJs = emittedByVirtualJs.get(expectedJs) ?? '';
      }

      if (!emittedJs) {
        const srcText = virtualSources.get(vPath) ?? '';
        const fallback = ts.transpileModule(srcText, { compilerOptions });
        emittedJs = fallback.outputText;
      }

      modules[relPath] = emittedJs;
      executedFiles.push(relPath);
    }

    const assetModules: Record<string, string> = {};
    for (const assetRel of reachableAssetPaths) {
      assetModules[assetRel] = assetRel;
    }

    return NextResponse.json({
      ok: true,
      diagnostics,
      entryModule: entryPath,
      modules,
      assetModules,
      executedFiles,
      js: modules[entryPath] ?? '',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected compiler error.';
    return NextResponse.json(
      {
        ok: false,
        diagnostics: [{ line: 1, column: 1, code: 422, message, category: 'error' }],
      },
      { status: 422 }
    );
  }
}
