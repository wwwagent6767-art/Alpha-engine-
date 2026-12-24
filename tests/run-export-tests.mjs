import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ts from 'typescript';

const repoRoot = process.cwd();
const tmpBuildDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alpha-test-runner-'));

function createExtensionRewriter() {
  return (context) => {
    const { factory } = context;
    const rewriteSpec = (spec) => {
      if (!spec.startsWith('./') && !spec.startsWith('../')) return spec;
      if (/\.(?:mjs|cjs|js|json)$/i.test(spec)) return spec;
      return `${spec}.js`;
    };
    const visit = (node) => {
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
        const next = rewriteSpec(node.moduleSpecifier.text);
        if (next !== node.moduleSpecifier.text) {
          return factory.updateImportDeclaration(
            node,
            node.modifiers,
            node.importClause,
            factory.createStringLiteral(next),
            node.attributes
          );
        }
      }
      if (
        ts.isExportDeclaration(node) &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        const next = rewriteSpec(node.moduleSpecifier.text);
        if (next !== node.moduleSpecifier.text) {
          return factory.updateExportDeclaration(
            node,
            node.modifiers,
            node.isTypeOnly,
            node.exportClause,
            factory.createStringLiteral(next),
            node.attributes
          );
        }
      }
      return ts.visitEachChild(node, visit, context);
    };
    return (sf) => ts.visitNode(sf, visit);
  };
}

function compileTreeForNodeEsm(entryFiles) {
  const host = ts.createCompilerHost({
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    esModuleInterop: true,
    skipLibCheck: true,
  });

  const program = ts.createProgram(entryFiles, {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    noImplicitAny: true,
    esModuleInterop: true,
    skipLibCheck: true,
    outDir: tmpBuildDir,
    rootDir: repoRoot,
  }, host);

  const emitResult = program.emit(undefined, (fileName, data) => {
    fs.mkdirSync(path.dirname(fileName), { recursive: true });
    fs.writeFileSync(fileName, data, 'utf8');
  }, undefined, undefined, {
    after: [createExtensionRewriter()],
  });

  const allDiags = ts.getPreEmitDiagnostics(program).concat(emitResult.diagnostics);
  const errors = allDiags.filter((d) => d.category === ts.DiagnosticCategory.Error);
  if (errors.length > 0) {
    for (const d of errors) {
      const msg = ts.flattenDiagnosticMessageText(d.messageText, '\n');
      const loc = d.file && d.start !== undefined
        ? (() => {
            const p = d.file.getLineAndCharacterOfPosition(d.start);
            return `${d.file.fileName}:${p.line + 1}:${p.character + 1}`;
          })()
        : '';
      console.error(`${loc} TS${d.code}: ${msg}`);
    }
    process.exit(1);
  }
}

try {
  fs.writeFileSync(path.join(tmpBuildDir, 'package.json'), JSON.stringify({ type: 'module' }), 'utf8');
  fs.symlinkSync(path.join(repoRoot, 'node_modules'), path.join(tmpBuildDir, 'node_modules'), 'dir');
  const exportTestTs = path.join(repoRoot, 'tests', 'export-pipeline.test.ts');
  const systemsTestTs = path.join(repoRoot, 'tests', 'engine-systems.test.ts');
  const libraryTestTs = path.join(repoRoot, 'tests', 'alpha-library-export.test.ts');
  compileTreeForNodeEsm([exportTestTs, systemsTestTs, libraryTestTs]);

  const allCompiledTests = [
    path.join(tmpBuildDir, 'tests', 'export-pipeline.test.js'),
    path.join(tmpBuildDir, 'tests', 'engine-systems.test.js'),
    path.join(tmpBuildDir, 'tests', 'alpha-library-export.test.js'),
  ];
  const filterArg = process.argv[2];
  const compiledTests = filterArg
    ? allCompiledTests.filter((p) => path.basename(p).includes(filterArg))
    : allCompiledTests;
  const runRes = spawnSync('node', ['--test', ...compiledTests], {
    cwd: repoRoot,
    stdio: 'inherit',
  });

  process.exitCode = runRes.status ?? 1;
} finally {
  fs.rmSync(tmpBuildDir, { recursive: true, force: true });
}
