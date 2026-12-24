import { NextRequest, NextResponse } from 'next/server';
import { buildAlphaLibraryPackage } from '@/lib/export/alphaLibraryExporter';
import {
  buildStandaloneAlphaLibrary,
  ENGINE_VERSION,
  type ExportRequestBody,
  runExportPipeline,
} from '@/lib/export/exportPipeline';

export const runtime = 'nodejs';

/**
 * Returns current Alpha Engine metadata (version, fingerprint, module & export counts)
 * so clients can check whether a local shared root folder already has the latest engine.
 */
export async function GET() {
  try {
    const library = buildStandaloneAlphaLibrary(process.cwd());
    const alphaCore = buildAlphaLibraryPackage(process.cwd(), 'core');
    return NextResponse.json({
      ok: true,
      version: ENGINE_VERSION,
      fingerprint: library.fingerprint,
      engineModules: library.engineFileCount,
      inkModules: library.inkFileCount,
      box2dExports: library.box2dExportCount,
      exportedSymbolsCount: alphaCore.stats.exportedSymbolsCount,
      libraryArchiveName: 'Alpha.zip',
      libraryRootFolder: 'Alpha/',
      hasPresets: true,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to inspect Alpha engine bundle.';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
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

    const result = runExportPipeline(body, process.cwd());
    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: result.error,
          failedStage: result.failedStage,
          diagnostics: result.diagnostics,
          pipelineReport: result.pipelineReport,
        },
        { status: result.status }
      );
    }

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected export failure.';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
