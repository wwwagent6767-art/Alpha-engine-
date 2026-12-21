'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Package,
  FolderArchive,
  X,
  Loader2,
} from 'lucide-react';
import { projectAssetHub } from '@/lib/file-explorer/assets/ProjectAssetHub';
import {
  FileExporter,
  type StandaloneExportResult,
} from '@/lib/file-explorer/filesystem/FileExporter';

interface ExportProjectModalProps {
  open: boolean;
  onClose: () => void;
  activePresetId: string;
  activeFilePath: string | null;
  code: string;
}

export default function ExportProjectModal({
  open,
  onClose,
  activePresetId,
  activeFilePath,
  code,
}: ExportProjectModalProps) {
  const defaultName = activeFilePath
    ? activeFilePath.split('/').pop()?.replace(/\.(tsx?|jsx?|mjs|cjs)$/i, '') || 'alpha-project'
    : activePresetId || 'alpha-project';

  const [mode, setMode] = useState<'project' | 'library'>('project');
  const [projectName, setProjectName] = useState<string>(defaultName);
  const [includeAssets, setIncludeAssets] = useState<boolean>(true);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<StandaloneExportResult | null>(null);

  if (!open) return null;

  const handleExport = async () => {
    setIsExporting(true);
    setErrorMsg(null);
    setResult(null);

    try {
      await projectAssetHub.sync();
      const { codeFiles } = await projectAssetHub.readAllProjectFiles();
      const allAssets = projectAssetHub.registry.getAllAssets();
      const mediaAssets = allAssets.filter(
        (a) => !['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'json'].includes((a.extension || '').toLowerCase())
      );

      const entryPath = activeFilePath || `virtual-root/${activePresetId || 'scene'}.ts`;

      const exportRes = await FileExporter.exportStandaloneProject({
        mode,
        projectName: projectName.trim() || defaultName,
        entryPath,
        entryCode: code,
        codeFiles,
        assets: mediaAssets,
        readAssetBlob: async (relPath) => {
          const existing = projectAssetHub.registry.getAssetByPath(relPath);
          if (existing?.blob) return existing.blob;
          return projectAssetHub.registry.getAdapter().readFile(relPath);
        },
        includeAssets,
      });

      setResult(exportRes);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Export Alpha Project"
    >
      <div className="w-full max-w-xl rounded-xl border border-slate-700 bg-[#0F172A] text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-800 bg-slate-900/80">
          <div className="flex items-center gap-2.5">
            <FolderArchive className="w-5 h-5 text-sky-400" />
            <div>
              <h2 className="text-sm font-bold text-white">Export Outside Playground</h2>
              <p className="text-[11px] text-slate-400">
                Bundle Alpha 2D Physics Engine as a real standalone library dependency
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Close export modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto text-xs">
          {/* Mandatory Clear Dependency Warning */}
          <div className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-amber-100">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1 leading-relaxed">
              <div className="font-bold text-amber-300">
                Library Dependency Warning
              </div>
              <p className="text-[11.5px] text-amber-100/90">
                When exported as a ZIP, <strong>Alpha is bundled and imported as a local library
                dependency inside <code className="font-mono bg-slate-950/60 px-1 py-0.5 rounded">./alpha-engine</code></strong>.
                Do <strong>not</strong> delete, rename, or move the{' '}
                <code className="font-mono bg-slate-950/60 px-1 py-0.5 rounded">./alpha-engine</code>{' '}
                folder after unzipping, or the exported project will stop working.
              </p>
            </div>
          </div>

          {/* Export Mode Picker */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setMode('project');
                setResult(null);
              }}
              className={`text-left p-3 rounded-lg border transition-colors ${
                mode === 'project'
                  ? 'border-sky-500 bg-sky-500/10 text-white'
                  : 'border-slate-700/80 bg-slate-900/60 text-slate-300 hover:border-slate-600'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold">
                <FolderArchive className="w-4 h-4 text-sky-400" />
                <span>Full Standalone Project</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                Exports your code, media assets, <code className="font-mono">./alpha-engine</code>,
                precompiled browser ESM (<code className="font-mono">dist/</code>), Vite/TS configs,
                and interactive HTML5 host with all 13 tools.
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('library');
                setResult(null);
              }}
              className={`text-left p-3 rounded-lg border transition-colors ${
                mode === 'library'
                  ? 'border-sky-500 bg-sky-500/10 text-white'
                  : 'border-slate-700/80 bg-slate-900/60 text-slate-300 hover:border-slate-600'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold">
                <Package className="w-4 h-4 text-emerald-400" />
                <span>Alpha Engine Library Only</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                Exports the clean <code className="font-mono">alpha-engine</code> package alone
                (source + compiled ESM + Box2D v3 + Ink &amp; Bones + object builders) for any
                external JS/TS app.
              </p>
            </button>
          </div>

          {mode === 'project' && (
            <div className="space-y-3 pt-1">
              <div>
                <label
                  htmlFor="export-project-name"
                  className="block text-[11px] font-medium text-slate-300 mb-1"
                >
                  Export Folder / Package Name
                </label>
                <input
                  id="export-project-name"
                  type="text"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="my-alpha-game"
                  className="w-full rounded-md bg-slate-950 border border-slate-700 px-3 py-2 font-mono text-xs text-slate-100 focus:outline-none focus:border-sky-500"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Active entry script:{' '}
                  <span className="font-mono text-sky-300">
                    {activeFilePath || `virtual-root/${activePresetId || 'scene'}.ts`}
                  </span>
                </p>
              </div>

              <label className="flex items-center gap-2 cursor-pointer select-none text-slate-200">
                <input
                  type="checkbox"
                  checked={includeAssets}
                  onChange={(e) => setIncludeAssets(e.target.checked)}
                  className="accent-sky-500"
                />
                <span>Include project images, audio &amp; media assets from Asset Explorer</span>
              </label>
            </div>
          )}

          {/* Preserved Features Info */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-[11px] text-slate-300 space-y-1">
            <div className="font-semibold text-slate-100">
              Zero features removed — all objects available via code:
            </div>
            <div className="font-mono text-[10.5px] text-slate-400 leading-relaxed">
              createRagdoll · createVortex · createSoftBlob · createSoftGrid · createSoftRope ·
              createSpinner · createChain · createWheeledVehicle · createGun · createTerrainChain ·
              spawn.* · mountAlpha() · Ink &amp; Bones · Box2D v3 · All 16+ Physical Laws
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-rose-500/50 bg-rose-950/40 p-3 text-rose-200 font-mono text-[11px] whitespace-pre-wrap">
              {errorMsg}
            </div>
          )}

          {result && (
            <div className="rounded-lg border border-emerald-500/50 bg-emerald-950/35 p-3.5 text-emerald-100 space-y-2">
              <div className="flex items-center gap-2 font-semibold text-emerald-300">
                <CheckCircle2 className="w-4 h-4" />
                <span>Downloaded {result.archiveName}</span>
              </div>
              <div className="text-[11px] text-emerald-100/85 font-mono">
                {result.stats.totalTextFiles} files bundled · {result.stats.engineModules} Alpha
                modules · {result.stats.inkModules} Ink &amp; Bones modules ·{' '}
                {result.stats.userCodeFiles} project scripts · {result.stats.assetCount} assets
              </div>
              {mode === 'project' && (
                <div className="text-[11px] text-slate-200 bg-slate-950/60 rounded p-2 font-mono space-y-1">
                  <div># Instant launch (no npm install): npx serve .</div>
                  <div># TypeScript + Vite dev: npm install &amp;&amp; npm run dev</div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-slate-800 bg-slate-900/70">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-md border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800 text-xs font-medium"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={isExporting}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 text-xs font-bold transition-colors"
          >
            {isExporting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Bundling Alpha Library…</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>
                  {mode === 'library' ? 'Download alpha-engine.zip' : 'Export Standalone ZIP'}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
