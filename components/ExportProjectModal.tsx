'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FolderArchive,
  FolderCheck,
  FolderOpen,
  Info,
  Loader2,
  Package,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { projectAssetHub } from '@/lib/file-explorer/assets/ProjectAssetHub';
import {
  FileExporter,
  type StandaloneExportResult,
} from '@/lib/file-explorer/filesystem/FileExporter';
import {
  clearLastExportedEngineInfo,
  clearWorkspaceRootHandle,
  ensureReadWritePermission,
  getLastExportedEngineInfo,
  isDirectoryPickerSupported,
  isLikelyCrossOriginFrame,
  loadWorkspaceRootHandle,
  pickWorkspaceRootHandle,
  readInstalledEngineMeta,
  type StoredEngineMeta,
} from '@/lib/export/workspaceDirStore';

interface ExportProjectModalProps {
  open: boolean;
  onClose: () => void;
  activePresetId: string;
  activeFilePath: string | null;
  code: string;
}

interface ServerEngineInfo {
  version: string;
  fingerprint: string;
  engineModules: number;
  inkModules: number;
  box2dExports: number;
  exportedSymbolsCount: number;
  hasPresets: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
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

  const [mode, setMode] = useState<'workspace' | 'project' | 'library'>('workspace');
  const [libraryVariant, setLibraryVariant] = useState<'core' | 'full'>('core');
  const [projectName, setProjectName] = useState<string>(defaultName);
  const [includeAssets, setIncludeAssets] = useState<boolean>(true);
  const [forceIncludeEngine, setForceIncludeEngine] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pickerNotice, setPickerNotice] = useState<string | null>(null);
  const [result, setResult] = useState<StandaloneExportResult | null>(null);

  const [serverEngine, setServerEngine] = useState<ServerEngineInfo | null>(null);
  const [rootHandle, setRootHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [diskEngineMeta, setDiskEngineMeta] = useState<StoredEngineMeta | null>(null);
  const [lastZipEngine, setLastZipEngine] = useState<{ fingerprint: string; version: string } | null>(() =>
    getLastExportedEngineInfo()
  );
  const [pickerSupported] = useState<boolean>(() => isDirectoryPickerSupported());
  const [inFrame] = useState<boolean>(() => isLikelyCrossOriginFrame());
  const [discoveredScenes, setDiscoveredScenes] = useState<string[]>([]);
  const [selectedScenes, setSelectedScenes] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    fetch('/api/export')
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled && data?.ok) {
          setServerEngine({
            version: data.version,
            fingerprint: data.fingerprint,
            engineModules: data.engineModules,
            inkModules: data.inkModules,
            box2dExports: data.box2dExports,
            exportedSymbolsCount: data.exportedSymbolsCount,
            hasPresets: Boolean(data.hasPresets),
          });
        }
      })
      .catch(() => {
        // Non-fatal: POST /api/export will still run and verify everything
      });

    if (isDirectoryPickerSupported()) {
      loadWorkspaceRootHandle()
        .then(async (saved) => {
          if (cancelled || !saved) return;
          setRootHandle(saved);
          const hasPerm = await ensureReadWritePermission(saved, false);
          if (hasPerm) {
            const meta = await readInstalledEngineMeta(saved);
            if (!cancelled) setDiskEngineMeta(meta);
          }
        })
        .catch(() => {
          // Ignore IDB restore failures
        });
    }

    projectAssetHub
      .sync()
      .then(() => projectAssetHub.readAllProjectFiles())
      .then(({ codeFiles }) => {
        if (cancelled) return;
        const entry = activeFilePath || `virtual-root/${activePresetId || 'scene'}.ts`;
        const candidates = new Set<string>([entry]);
        for (const [filePath, src] of Object.entries(codeFiles)) {
          if (!/\.(tsx?|jsx?|mjs|cjs)$/i.test(filePath)) continue;
          if (/^src\/physics\./i.test(filePath)) continue;
          if (/export\s+(default|async\s+function\s+build|function\s+build|const\s+build|let\s+build|const\s+world)\b/.test(src)) {
            candidates.add(filePath);
          }
        }
        const sorted = Array.from(candidates).sort((a, b) => (a === entry ? -1 : b === entry ? 1 : a.localeCompare(b)));
        setDiscoveredScenes(sorted);
        setSelectedScenes(sorted);
      })
      .catch(() => {
        const entry = activeFilePath || `virtual-root/${activePresetId || 'scene'}.ts`;
        setDiscoveredScenes([entry]);
        setSelectedScenes([entry]);
      });

    return () => {
      cancelled = true;
    };
  }, [open, activeFilePath, activePresetId]);

  if (!open) return null;

  const isDiskEngineCurrent =
    Boolean(serverEngine && diskEngineMeta) &&
    diskEngineMeta!.fingerprint === serverEngine!.fingerprint;

  const isZipEngineCurrent =
    Boolean(serverEngine && lastZipEngine) &&
    lastZipEngine!.fingerprint === serverEngine!.fingerprint;

  const willSkipEngine =
    mode === 'workspace' &&
    !forceIncludeEngine &&
    (rootHandle ? isDiskEngineCurrent : isZipEngineCurrent);

  const handleSelectRootFolder = async () => {
    setPickerNotice(null);
    setErrorMsg(null);
    try {
      const handle = await pickWorkspaceRootHandle();
      setRootHandle(handle);
      const meta = await readInstalledEngineMeta(handle);
      setDiskEngineMeta(meta);
      setForceIncludeEngine(false);
    } catch (err) {
      const e = err as { name?: string; message?: string };
      if (e?.name === 'AbortError') return;
      setPickerNotice(
        e?.name === 'SecurityError'
          ? 'Direct folder picking is blocked inside embedded preview frames. Open the app in its own browser tab for direct folder sync, or use the smart workspace ZIP fallback below.'
          : e?.message || 'Could not open folder picker. Using ZIP fallback instead.'
      );
    }
  };

  const handleDisconnectFolder = async () => {
    await clearWorkspaceRootHandle();
    setRootHandle(null);
    setDiskEngineMeta(null);
    setPickerNotice(null);
  };

  const handleResetZipCache = () => {
    clearLastExportedEngineInfo();
    setLastZipEngine(null);
    setForceIncludeEngine(true);
  };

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

      let activeDirHandle: FileSystemDirectoryHandle | null = null;
      let knownFingerprint = '';

      if (mode === 'workspace') {
        if (rootHandle) {
          const granted = await ensureReadWritePermission(rootHandle, true);
          if (!granted) {
            throw new Error(
              'Write permission to the selected workspace root folder was denied. Re-select the folder or disconnect it to download a ZIP instead.'
            );
          }
          activeDirHandle = rootHandle;
          const meta = await readInstalledEngineMeta(rootHandle);
          setDiskEngineMeta(meta);
          if (meta?.fingerprint && !forceIncludeEngine) {
            knownFingerprint = meta.fingerprint;
          }
        } else if (!forceIncludeEngine && lastZipEngine?.fingerprint) {
          knownFingerprint = lastZipEngine.fingerprint;
        }
      }

      const exportRes = await FileExporter.exportStandaloneProject({
        mode,
        libraryVariant: mode === 'library' ? libraryVariant : undefined,
        projectName: mode === 'library' ? 'Alpha' : projectName.trim() || defaultName,
        entryPath,
        entryCode: code,
        selectedScenes: selectedScenes.length > 0 ? selectedScenes : [entryPath],
        codeFiles,
        assets: mediaAssets,
        readAssetBlob: async (relPath) => {
          const existing = projectAssetHub.registry.getAssetByPath(relPath);
          if (existing?.blob) return existing.blob;
          return projectAssetHub.registry.getAdapter().readFile(relPath);
        },
        includeAssets,
        knownEngineFingerprint: knownFingerprint,
        forceIncludeEngine,
        targetDirHandle: activeDirHandle,
      });

      setResult(exportRes);
      setLastZipEngine(getLastExportedEngineInfo());
      if (activeDirHandle) {
        const refreshedMeta = await readInstalledEngineMeta(activeDirHandle);
        setDiskEngineMeta(refreshedMeta);
      }
      setForceIncludeEngine(false);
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
      <div className="w-full max-w-2xl rounded-xl border border-slate-700 bg-[#0F172A] text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-800 bg-slate-900/80">
          <div className="flex items-center gap-2.5">
            <FolderArchive className="w-5 h-5 text-sky-400" />
            <div>
              <h2 className="text-sm font-bold text-white">Export Outside Playground</h2>
              <p className="text-[11px] text-slate-400">
                Complete Alpha Engine package with verified ESM exports &amp; one-time shared root sync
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
          {/* Live Complete Engine Status Strip */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2 text-slate-200">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                <strong>Complete Alpha Engine</strong>
                {serverEngine
                  ? ` v${serverEngine.version} · ${serverEngine.engineModules} physics files · ${serverEngine.inkModules} Ink & Bones · ${serverEngine.box2dExports} Box2D exports · ${serverEngine.exportedSymbolsCount} verified root exports`
                  : ' (loading bundle metadata…)'}
              </span>
            </div>
            {serverEngine && (
              <span className="font-mono text-[10px] text-sky-300 bg-sky-500/10 border border-sky-500/30 px-2 py-0.5 rounded">
                #{serverEngine.fingerprint.slice(0, 8)}
              </span>
            )}
          </div>

          {/* Export Mode Picker */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setMode('workspace');
                setResult(null);
              }}
              className={`text-left p-3 rounded-lg border transition-colors ${
                mode === 'workspace'
                  ? 'border-sky-500 bg-sky-500/10 text-white'
                  : 'border-slate-700/80 bg-slate-900/60 text-slate-300 hover:border-slate-600'
              }`}
            >
              <div className="flex items-center gap-1.5 font-semibold">
                <FolderCheck className="w-4 h-4 text-sky-400 shrink-0" />
                <span>Shared Root Folder</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                Installs <code className="font-mono">alpha-engine/</code> <strong>once</strong> at
                your root folder. Later exports write only the project folder.
              </p>
            </button>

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
              <div className="flex items-center gap-1.5 font-semibold">
                <FolderArchive className="w-4 h-4 text-indigo-400 shrink-0" />
                <span>Full Standalone ZIP</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                Self-contained ZIP with <code className="font-mono">./alpha-engine</code> bundled
                inside. Best for sharing one project.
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
              <div className="flex items-center gap-1.5 font-semibold">
                <Package className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Export as Alpha Library</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                Complete standalone <code className="font-mono">Alpha.zip</code> (<code className="font-mono">Alpha/</code>) with <code className="font-mono">src/</code>, ESM <code className="font-mono">dist/</code>, <code className="font-mono">.d.ts</code> types &amp; docs.
              </p>
            </button>
          </div>

          {mode === 'library' && (
            <div className="rounded-lg border border-slate-700/90 bg-slate-900/70 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-slate-100">Standalone Library Export Option</div>
                <span className="font-mono text-[10px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded">
                  Downloads Alpha.zip → Alpha/
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setLibraryVariant('core');
                    setResult(null);
                  }}
                  className={`text-left p-2.5 rounded-md border transition-colors ${
                    libraryVariant === 'core'
                      ? 'border-emerald-500 bg-emerald-500/10 text-white'
                      : 'border-slate-700/80 bg-slate-950/60 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <div className="font-semibold text-[11.5px]">Option A: Complete Alpha Library (Default)</div>
                  <p className="text-[10.5px] text-slate-400 mt-1 leading-snug">
                    100% of core physics, bodies, fluid, destruction, laws, collision/SAT, joints, assemblies, nature, math, console, Ink &amp; Bones &amp; Box2D. Excludes DOM canvas adapters.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setLibraryVariant('full');
                    setResult(null);
                  }}
                  className={`text-left p-2.5 rounded-md border transition-colors ${
                    libraryVariant === 'full'
                      ? 'border-sky-500 bg-sky-500/10 text-white'
                      : 'border-slate-700/80 bg-slate-950/60 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <div className="font-semibold text-[11.5px]">Option B: Complete + Optional Integrations</div>
                  <p className="text-[10.5px] text-slate-400 mt-1 leading-snug">
                    Complete physics library plus standalone <code className="font-mono">CanvasRenderer2D</code> &amp; <code className="font-mono">mountAlpha()</code> browser integrations. Zero playground UI.
                  </p>
                </button>
              </div>

              <div className="rounded-md border border-slate-800 bg-slate-950/70 px-3 py-2 text-[10.5px] text-slate-300 leading-relaxed">
                Unzips cleanly to a single <code className="font-mono text-sky-300">Alpha/</code> root directory (<code className="font-mono">src/</code>, <code className="font-mono">dist/esm/</code>, <code className="font-mono">dist/types/</code>, <code className="font-mono">examples/</code>, <code className="font-mono">docs/</code>, <code className="font-mono">tests/</code>, <code className="font-mono">API_REFERENCE.md</code>). Import with zero website or NPM dependencies.
              </div>
            </div>
          )}

          {/* Shared Workspace Root Controls */}
          {mode === 'workspace' && (
            <div className="rounded-lg border border-slate-700/90 bg-slate-900/70 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="font-semibold text-slate-100 flex items-center gap-1.5">
                    <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
                    <span>Local Export Root Directory</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {rootHandle
                      ? `Connected to "${rootHandle.name}/" — subsequent exports skip alpha-engine/ when up to date.`
                      : pickerSupported && !inFrame
                      ? 'Pick a root folder once to write alpha-engine/ and projects directly without redownloading.'
                      : 'Smart ZIP mode active — tracks your downloaded engine version so later exports omit alpha-engine/.'}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  {pickerSupported && (
                    <button
                      type="button"
                      onClick={handleSelectRootFolder}
                      className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] font-medium text-slate-100"
                    >
                      {rootHandle ? 'Change Folder' : 'Choose Root Folder'}
                    </button>
                  )}
                  {rootHandle && (
                    <button
                      type="button"
                      onClick={handleDisconnectFolder}
                      className="px-2.5 py-1.5 rounded-md bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-300"
                    >
                      Disconnect
                    </button>
                  )}
                </div>
              </div>

              {pickerNotice && (
                <div className="rounded border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] text-amber-200">
                  {pickerNotice}
                </div>
              )}

              {/* Engine Install Status Indicator */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-800 bg-slate-950/70 px-3 py-2 text-[11px]">
                <div className="flex items-center gap-2">
                  {willSkipEngine ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span className="text-emerald-200">
                        Engine v{serverEngine?.version} already present —{' '}
                        <strong>skipping alpha-engine/ download &amp; rewrite</strong>
                      </span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="text-amber-100">
                        {rootHandle
                          ? diskEngineMeta
                            ? `Update detected (${diskEngineMeta.fingerprint.slice(0, 8)} → ${serverEngine?.fingerprint.slice(0, 8)}) — will update alpha-engine/`
                            : 'First export to this folder — will install alpha-engine/ once'
                          : lastZipEngine
                          ? forceIncludeEngine
                            ? 'Force re-bundle enabled — will include alpha-engine/ at ZIP root'
                            : 'Engine hash changed — will include updated alpha-engine/'
                          : 'First workspace export — includes alpha-engine/ + project + root launcher'}
                      </span>
                    </>
                  )}
                </div>

                <label className="inline-flex items-center gap-1.5 text-[10.5px] text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={forceIncludeEngine}
                    onChange={(e) => setForceIncludeEngine(e.target.checked)}
                    className="accent-sky-500"
                  />
                  <span>Force re-sync engine</span>
                </label>
              </div>

              {!rootHandle && lastZipEngine && (
                <div className="flex items-center justify-between text-[10.5px] text-slate-400">
                  <span>
                    Last downloaded engine: <code className="font-mono">v{lastZipEngine.version} (#{lastZipEngine.fingerprint.slice(0, 8)})</code>
                  </span>
                  <button
                    type="button"
                    onClick={handleResetZipCache}
                    className="text-sky-400 hover:text-sky-300 underline"
                  >
                    Include engine again
                  </button>
                </div>
              )}

              {/* Honest Technical Caveat */}
              <div className="flex items-start gap-2 rounded-md border border-sky-500/30 bg-sky-500/5 p-2.5 text-[11px] text-sky-100/90 leading-relaxed">
                <Info className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                <div>
                  <strong>Important check on shared root mode:</strong> workspace projects import from{' '}
                  <code className="font-mono bg-slate-950/60 px-1 rounded">../alpha-engine</code>.
                  Always start your local HTTP server from the <strong>parent workspace root</strong>{' '}
                  (e.g. <code className="font-mono">npx serve .</code> in the root, then open{' '}
                  <code className="font-mono">/index.html</code>) — serving a subfolder alone causes
                  404s. To send one project to someone else, use <strong>Full Standalone ZIP</strong>.
                </div>
              </div>
            </div>
          )}

          {mode === 'project' && (
            <div className="rounded-lg border border-amber-500/45 bg-amber-500/10 p-3 flex items-start gap-2.5 text-amber-100">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <p className="text-[11px] leading-relaxed text-amber-100/90">
                Bundles the full <strong>Alpha 2D Physics Engine</strong> inside{' '}
                <code className="font-mono bg-slate-950/60 px-1 py-0.5 rounded">./alpha-engine</code>.
                Do <strong>not</strong> delete or rename that folder after unzipping.
              </p>
            </div>
          )}

          {mode !== 'library' && (
            <div className="space-y-3 pt-1">
              <div>
                <label
                  htmlFor="export-project-name"
                  className="block text-[11px] font-medium text-slate-300 mb-1"
                >
                  Project Subfolder / Package Name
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

              {discoveredScenes.length > 1 && (
                <div className="rounded-md border border-slate-800 bg-slate-950/70 p-2.5 space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-300">
                    Scenes to Package ({selectedScenes.length}/{discoveredScenes.length})
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {discoveredScenes.map((scenePath) => {
                      const entry = activeFilePath || `virtual-root/${activePresetId || 'scene'}.ts`;
                      const isEntry = scenePath === entry;
                      const checked = selectedScenes.includes(scenePath);
                      return (
                        <label
                          key={scenePath}
                          className="inline-flex items-center gap-1.5 rounded border border-slate-700/80 bg-slate-900 px-2 py-1 text-[11px] font-mono text-slate-200 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={isEntry}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedScenes((prev) => Array.from(new Set([...prev, scenePath])));
                              } else if (!isEntry) {
                                setSelectedScenes((prev) => prev.filter((p) => p !== scenePath));
                              }
                            }}
                            className="accent-sky-500"
                          />
                          <span>{scenePath}{isEntry ? ' (default)' : ''}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2 cursor-pointer select-none text-slate-200">
                <input
                  type="checkbox"
                  checked={includeAssets}
                  onChange={(e) => setIncludeAssets(e.target.checked)}
                  className="accent-sky-500"
                />
                <span>Include project images, audio, fonts &amp; media assets from Asset Explorer</span>
              </label>
            </div>
          )}

          {/* Included Features Summary */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-[11px] text-slate-300 space-y-1">
            <div className="font-semibold text-slate-100">
              All physics files, functions, types &amp; presets included (not tree-shaken):
            </div>
            <div className="font-mono text-[10.5px] text-slate-400 leading-relaxed">
              Rigid/Soft/Particle/Joint/Law solvers · createRagdoll · createVortex · createSoftBlob ·
              createSoftGrid · createSoftRope · createSpinner · createChain · createWheeledVehicle ·
              createGun · createTerrainChain · spawn.* · registerAssets · setActiveScriptDirectory ·
              mountAlpha() · alpha-engine/presets · Ink &amp; Bones (+ namespace) · Box2D v3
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
                <span>
                  {result.writtenToDirectory
                    ? `Synced directly to ${result.archiveName}`
                    : `Downloaded ${result.archiveName}`}
                </span>
              </div>
              <div className="text-[11px] text-emerald-100/90 font-mono space-y-1">
                <div>
                  {result.stats.totalTextFiles} files packaged
                  {result.zipByteSize ? ` (${formatBytes(result.zipByteSize)} ZIP)` : ''}
                  {result.mode === 'library'
                    ? ` · ${result.libraryVariant === 'full' ? 'Option B (+ Integrations)' : 'Option A (Core Library)'}`
                    : ` · ${result.stats.sceneCount ?? 1} scene(s) · ${result.stats.userCodeFiles} scripts · ${result.stats.assetCount} assets`}
                  {' · '}
                  {result.verifiedExports.missingExports === 0
                    ? `Verified ${result.verifiedExports.checkedFiles} ESM modules (${result.verifiedExports.exportedSymbolsCount} exports)`
                    : `${result.verifiedExports.missingExports} export issues`}
                </div>
                {result.pipelineReport && (
                  <div className="text-emerald-200/80">
                    Strict TS + .d.ts emission + ESM graph + zero-GUI isolation verified
                  </div>
                )}
                {result.engineUpToDate && result.stats.engineBytesSkipped > 0 && (
                  <div className="text-sky-300">
                    Reused existing alpha-engine/ — skipped {formatBytes(result.stats.engineBytesSkipped)} of engine source!
                  </div>
                )}
              </div>
              {result.mode === 'library' ? (
                <div className="text-[11px] text-slate-200 bg-slate-950/60 rounded p-2.5 font-mono space-y-1">
                  <div className="text-emerald-300 font-sans font-semibold text-[11px] mb-1">
                    Unzip Alpha.zip, then run inside Alpha/:
                  </div>
                  <div># Run self-verification tests: node tests/verify-alpha-library.mjs</div>
                  <div># Run physics demo: node examples/runnable-node-demo.js</div>
                  <div># TS/JS import: import &#123; World, createGravityLaw, RigidBody &#125; from &apos;./src/index&apos;</div>
                </div>
              ) : (
                <div className="text-[11px] text-slate-200 bg-slate-950/60 rounded p-2.5 font-mono space-y-1">
                  <div className="text-sky-300 font-sans font-semibold text-[11px] mb-1">
                    Open folder in VS Code and press Ctrl+Shift+B (Cmd+Shift+B on Mac) to build &amp; view output:
                  </div>
                  {mode === 'workspace' ? (
                    <>
                      <div># From workspace root or project subfolder: npm start</div>
                      <div># Or typecheck &amp; bundle all projects: npm run build</div>
                    </>
                  ) : (
                    <>
                      <div># Auto-install, typecheck, build &amp; open browser: npm start</div>
                      <div># Or build bundle only into ./build: npm run build</div>
                    </>
                  )}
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
                <span>Verifying &amp; Exporting…</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>
                  {mode === 'library'
                    ? 'Export as Alpha Library'
                    : mode === 'workspace'
                    ? rootHandle
                      ? willSkipEngine
                        ? 'Sync Project Only to Root'
                        : 'Install Engine + Sync Project'
                      : willSkipEngine
                      ? 'Download Project-Only ZIP'
                      : 'Download Workspace Starter ZIP'
                    : 'Export Standalone ZIP'}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
