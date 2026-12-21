'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import type {
  AssetFile,
  FileSystemAdapter,
  DirectoryNode,
} from '../../lib/file-explorer/types/AssetTypes';
import { projectAssetHub } from '../../lib/file-explorer/assets/ProjectAssetHub';
import { BrowserFileSystem } from '../../lib/file-explorer/filesystem/BrowserFileSystem';
import { AssetRegistry } from '../../lib/file-explorer/assets/AssetRegistry';
import { AssetIndex } from '../../lib/file-explorer/assets/AssetIndex';
import { FileOperations } from '../../lib/file-explorer/filesystem/FileOperations';
import { FileImporter, type ImportCandidate } from '../../lib/file-explorer/filesystem/FileImporter';
import { FileExporter } from '../../lib/file-explorer/filesystem/FileExporter';
import { ProjectTree } from './ProjectTree';
import { FileBrowser } from './FileBrowser';
import { PreviewController } from '../../lib/file-explorer/viewers/PreviewController';
import { AmbiguityModal, ConflictModal, TextInputModal } from './Modals';
import { ExplorerTestSuite, type TestResultItem } from '../../lib/file-explorer/tests/ExplorerTestSuite';

interface FileExplorerProps {
  onClose?: () => void;
  onOpenScript?: (asset: AssetFile) => void;
  initialAssetPath?: string | null;
}

export const FileExplorer: React.FC<FileExplorerProps> = ({
  onClose,
  onOpenScript,
  initialAssetPath,
}) => {
  // Underlying filesystem and registry instances (bound to shared projectAssetHub singleton)
  const browserFsRef = useRef<BrowserFileSystem | null>(null);
  const registryRef = useRef<AssetRegistry>(projectAssetHub.registry);
  const opsRef = useRef<FileOperations>(projectAssetHub.ops);

  // UI state
  const [activeAdapterType, setActiveAdapterType] = useState<'virtual' | 'browser'>(() =>
    projectAssetHub.getAdapterType()
  );
  const [currentDirectory, setCurrentDirectory] = useState<string>('');
  const [assets, setAssets] = useState<AssetFile[]>(() => projectAssetHub.registry.getAllAssets());
  const [directories, setDirectories] = useState<string[]>(() =>
    projectAssetHub.registry.getAllDirectories()
  );
  const [selectedAssetIds, setSelectedAssetIds] = useState<Set<string>>(new Set());
  const [activeAsset, setActiveAsset] = useState<AssetFile | null>(null);

  // Layout panels
  const [showLeftTree, setShowLeftTree] = useState(true);
  const [showRightPreview, setShowRightPreview] = useState(true);

  // Hidden file input refs for imports
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const pendingTargetDirRef = useRef<string>('');

  // Modals state
  const [ambiguityData, setAmbiguityData] = useState<{ query: string; candidates: AssetFile[] } | null>(null);
  const [conflictQueue, setConflictQueue] = useState<{
    pending: ImportCandidate[];
    current: ImportCandidate;
    existing: AssetFile;
  } | null>(null);
  const [textInputModal, setTextInputModal] = useState<{
    title: string;
    message?: string;
    defaultValue?: string;
    placeholder?: string;
    submitLabel?: string;
    onSubmit: (val: string) => void;
  } | null>(null);
  const [diagnosticsData, setDiagnosticsData] = useState<{
    running: boolean;
    results: TestResultItem[];
    passedCount: number;
    totalCount: number;
  } | null>(null);
  const codeSaveHandlerRef = useRef<(() => Promise<void>) | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);

  const showStatus = useCallback((type: 'success' | 'error', text: string) => {
    setStatusMessage({ type, text });
    setTimeout(() => {
      setStatusMessage((prev) => (prev?.text === text ? null : prev));
    }, 3000);
  }, []);

  // Subscribe to shared projectAssetHub registry
  useEffect(() => {
    const registry = projectAssetHub.registry;
    registryRef.current = registry;
    opsRef.current = projectAssetHub.ops;

    const unsubscribe = registry.subscribe(() => {
      setAssets(registry.getAllAssets());
      setDirectories(registry.getAllDirectories());
    });

    projectAssetHub.sync().then(() => {
      const currentAssets = registry.getAllAssets();
      setAssets(currentAssets);
      setDirectories(registry.getAllDirectories());
      const preferred = initialAssetPath
        ? currentAssets.find((a) => a.relativePath === initialAssetPath)
        : undefined;
      if (preferred) {
        setCurrentDirectory(preferred.parentPath);
        setActiveAsset(preferred);
        setSelectedAssetIds(new Set([preferred.id]));
        setShowRightPreview(true);
      } else {
        setActiveAsset((prev) => prev ?? currentAssets[0] ?? null);
        setSelectedAssetIds((prev) =>
          prev.size > 0 ? prev : currentAssets[0] ? new Set([currentAssets[0].id]) : prev
        );
      }
    });

    return () => {
      unsubscribe();
    };
  }, [initialAssetPath]);

  // Compute directory tree
  const rootDirectoryNode: DirectoryNode = useMemo(() => {
    return AssetIndex.buildTree(directories, assets);
  }, [directories, assets]);

  // Assets in current directory
  const currentDirAssets = useMemo(() => {
    return assets.filter((a) => a.parentPath === currentDirectory);
  }, [assets, currentDirectory]);

  // File system adapters switching
  const handleMountBrowserDirectory = async () => {
    if (!BrowserFileSystem.isSupported()) {
      console.warn(
        'The File System Access API is not supported in this browser. Please use Google Chrome or Microsoft Edge.'
      );
      return;
    }
    try {
      const bfs = new BrowserFileSystem();
      await bfs.initialize();
      browserFsRef.current = bfs;
      projectAssetHub.setAdapter(bfs, 'browser');
      await projectAssetHub.sync();
      setActiveAdapterType('browser');
      setCurrentDirectory('');
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      console.warn('Failed to mount browser directory:', err);
    }
  };

  const handleSwitchToVirtual = async () => {
    await projectAssetHub.resetToVirtual();
    setActiveAdapterType('virtual');
    setCurrentDirectory('');
  };

  const handleResetDemoProject = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      setTimeout(() => setConfirmReset(false), 3500);
      return;
    }
    setConfirmReset(false);
    await projectAssetHub.resetStorageToDefault();
    setActiveAdapterType('virtual');
    setCurrentDirectory('');
    showStatus('success', 'Restored default project & virtual-root in localStorage');
  };

  // Safe file reader and writer functions passed down to viewers
  const handleReadFile = useCallback(async (path: string): Promise<Blob> => {
    if (!registryRef.current) throw new Error('Registry not ready');
    const asset = registryRef.current.getAssetByPath(path);
    if (asset?.blob) return asset.blob;
    return registryRef.current.getAdapter().readFile(path);
  }, []);

  const handleWriteFile = useCallback(
    async (path: string, content: string): Promise<void> => {
      if (!opsRef.current || !registryRef.current) return;
      try {
        await registryRef.current.getAdapter().writeFile(path, content);
        await registryRef.current.sync();
        showStatus('success', `Saved "${path}" to localStorage`);
      } catch (err) {
        showStatus('error', err instanceof Error ? err.message : `Failed to save "${path}"`);
        throw err;
      }
    },
    [showStatus]
  );

  const handleRegisterSave = useCallback((handler: (() => Promise<void>) | null) => {
    codeSaveHandlerRef.current = handler;
  }, []);

  const handleSaveFileAction = async () => {
    if (!registryRef.current) return;
    if (activeAsset) {
      if (activeAsset.category === 'code' && codeSaveHandlerRef.current) {
        await codeSaveHandlerRef.current();
        return;
      }
      try {
        const blob = activeAsset.blob || (await handleReadFile(activeAsset.relativePath));
        await registryRef.current.getAdapter().writeFile(activeAsset.relativePath, blob);
        await registryRef.current.sync();
        showStatus('success', `Saved "${activeAsset.relativePath}" permanently to localStorage`);
      } catch (err) {
        showStatus('error', err instanceof Error ? err.message : 'Failed to save asset');
      }
      return;
    }
    promptCreateTextFile(currentDirectory || 'virtual-root');
  };

  // Selection handlers
  const handleSelectAsset = (asset: AssetFile, isMulti: boolean, isRange: boolean) => {
    setActiveAsset(asset);
    if (isMulti) {
      const next = new Set(selectedAssetIds);
      if (next.has(asset.id)) {
        next.delete(asset.id);
      } else {
        next.add(asset.id);
      }
      setSelectedAssetIds(next);
    } else if (isRange && currentDirAssets.length > 0) {
      // Range selection
      const activeIdx = currentDirAssets.findIndex((a) => a.id === activeAsset?.id);
      const targetIdx = currentDirAssets.findIndex((a) => a.id === asset.id);
      if (activeIdx !== -1 && targetIdx !== -1) {
        const [start, end] = [Math.min(activeIdx, targetIdx), Math.max(activeIdx, targetIdx)];
        const next = new Set(selectedAssetIds);
        for (let i = start; i <= end; i++) {
          next.add(currentDirAssets[i].id);
        }
        setSelectedAssetIds(next);
      }
    } else {
      setSelectedAssetIds(new Set([asset.id]));
    }
  };

  // Preview navigation
  const handleNavigateAsset = (direction: -1 | 1) => {
    if (!activeAsset || currentDirAssets.length <= 1) return;
    const curIdx = currentDirAssets.findIndex((a) => a.id === activeAsset.id);
    if (curIdx === -1) return;
    const nextIdx = (curIdx + direction + currentDirAssets.length) % currentDirAssets.length;
    const nextAsset = currentDirAssets[nextIdx];
    setActiveAsset(nextAsset);
    setSelectedAssetIds(new Set([nextAsset.id]));
  };

  // Operations: Create folder, rename, move, delete
  const promptCreateFolder = (parentPath: string) => {
    setTextInputModal({
      title: 'Create New Folder',
      message: `Create a directory inside "${parentPath || '/'}"`,
      placeholder: 'folder_name',
      submitLabel: 'Create Folder',
      onSubmit: async (folderName) => {
        setTextInputModal(null);
        if (!opsRef.current) return;
        const res = await opsRef.current.createFolder(parentPath, folderName);
        if (res.success) {
          await registryRef.current?.sync();
        }
      },
    });
  };

  const promptCreateTextFile = (parentPath: string) => {
    const targetDir = parentPath || 'virtual-root';
    setTextInputModal({
      title: 'Save New File',
      message: `Save a file inside Real Root → "${targetDir}" (stored permanently in localStorage)`,
      defaultValue: 'script.ts',
      submitLabel: 'Save File',
      onSubmit: async (filename) => {
        setTextInputModal(null);
        if (!opsRef.current || !registryRef.current) return;
        const starter = filename.endsWith('.json')
          ? '{\n  "saved": true\n}\n'
          : filename.endsWith('.svg')
          ? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96">\n  <circle cx="48" cy="48" r="36" fill="#38bdf8" />\n</svg>\n'
          : '// New source file\n';
        const res = await opsRef.current.createTextFile(targetDir, filename, starter);
        if (res.success) {
          await registryRef.current.sync();
          const savedPath = res.affectedPaths[0];
          const saved = savedPath ? registryRef.current.getAssetByPath(savedPath) : undefined;
          if (saved) {
            setCurrentDirectory(saved.parentPath);
            setActiveAsset(saved);
            setSelectedAssetIds(new Set([saved.id]));
            setShowRightPreview(true);
          }
          showStatus('success', `Saved "${savedPath || filename}" to localStorage`);
        } else if (res.error) {
          showStatus('error', res.error);
        }
      },
    });
  };

  const promptRenameItem = (path: string, currentName: string) => {
    setTextInputModal({
      title: 'Rename Item',
      defaultValue: currentName,
      submitLabel: 'Rename',
      onSubmit: async (newName) => {
        setTextInputModal(null);
        if (!opsRef.current) return;
        const res = await opsRef.current.renameItem(path, newName);
        if (res.success) {
          await registryRef.current?.sync();
        }
      },
    });
  };

  const handleDeleteFolder = async (path: string) => {
    if (!opsRef.current) return;
    const res = await opsRef.current.deleteItems([{ path, isDirectory: true }]);
    if (res.success) {
      if (currentDirectory === path || currentDirectory.startsWith(`${path}/`)) {
        setCurrentDirectory('');
      }
      await registryRef.current?.sync();
    }
  };

  const handleDeleteAssets = async (assetsToDelete: AssetFile[]) => {
    if (!opsRef.current || assetsToDelete.length === 0) return;
    const items = assetsToDelete.map((a) => ({ path: a.relativePath, isDirectory: false }));
    const res = await opsRef.current.deleteItems(items);
    if (res.success) {
      await registryRef.current?.sync();
      setActiveAsset(null);
      setSelectedAssetIds(new Set());
    }
  };

  const handleDuplicateAsset = async (asset: AssetFile) => {
    if (!opsRef.current) return;
    const res = await opsRef.current.duplicateFile(asset.relativePath);
    if (res.success) {
      await registryRef.current?.sync();
    }
  };

  // Import handling
  const triggerImportFiles = (targetDir: string) => {
    pendingTargetDirRef.current = targetDir;
    fileInputRef.current?.click();
  };

  const triggerImportFolder = (targetDir: string) => {
    pendingTargetDirRef.current = targetDir;
    folderInputRef.current?.click();
  };

  const processCandidates = async (candidates: ImportCandidate[]) => {
    if (!registryRef.current) return;
    const adapter = registryRef.current.getAdapter();

    try {
      for (let i = 0; i < candidates.length; i++) {
        const candidate = candidates[i];
        const existing = registryRef.current.getAssetByPath(candidate.targetRelativePath);
        if (existing) {
          // Halt and prompt conflict resolution
          setConflictQueue({
            pending: candidates.slice(i + 1),
            current: candidate,
            existing,
          });
          return;
        }
        // Write file
        await adapter.writeFile(candidate.targetRelativePath, candidate.file);
      }
      await registryRef.current.sync();
      if (candidates.length > 0) {
        showStatus('success', `Imported ${candidates.length} file${candidates.length === 1 ? '' : 's'} to localStorage`);
      }
    } catch (err) {
      await registryRef.current.sync();
      showStatus('error', err instanceof Error ? err.message : 'Failed to import files to localStorage');
    }
  };

  const handleConflictResolve = async (resolution: 'overwrite' | 'rename' | 'skip') => {
    if (!conflictQueue || !registryRef.current) return;
    const { current, pending, existing } = conflictQueue;
    const adapter = registryRef.current.getAdapter();

    try {
      if (resolution === 'overwrite') {
        await adapter.writeFile(existing.relativePath, current.file);
      } else if (resolution === 'rename') {
        const existingPaths = new Set(registryRef.current.getAllAssets().map((a) => a.relativePath));
        const res = FileImporter.resolveConflict(current.targetRelativePath, existingPaths, 'rename');
        if (res.finalPath) {
          await adapter.writeFile(res.finalPath, current.file);
        }
      }
      // skip = no-op

      setConflictQueue(null);
      if (pending.length > 0) {
        await processCandidates(pending);
      } else {
        await registryRef.current.sync();
      }
    } catch (err) {
      setConflictQueue(null);
      showStatus('error', err instanceof Error ? err.message : 'Failed to save conflicting file');
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const candidates = FileImporter.fromFileList(e.target.files, pendingTargetDirRef.current);
    e.target.value = '';
    await processCandidates(candidates);
  };

  const handleDropFiles = async (dataTransfer: DataTransfer, targetDirectory: string) => {
    const candidates = await FileImporter.extractDroppedItems(dataTransfer, targetDirectory);
    if (candidates.length > 0) {
      await processCandidates(candidates);
    }
  };

  // Export handlers
  const handleExportSingle = (asset: AssetFile) => {
    FileExporter.downloadAsset(asset, handleReadFile);
  };

  const handleExportZip = async () => {
    try {
      const codeAssets = assets.filter((a) =>
        ['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'json'].includes((a.extension || '').toLowerCase())
      );
      const runnableScripts = codeAssets.filter((a) =>
        ['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs'].includes((a.extension || '').toLowerCase())
      );
      const mediaAssets = assets.filter(
        (a) => !['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'json'].includes((a.extension || '').toLowerCase())
      );

      if (runnableScripts.length > 0) {
        const preferredEntry =
          (activeAsset && runnableScripts.some((s) => s.id === activeAsset.id)
            ? activeAsset
            : runnableScripts.find((s) => /(^|\/)(main|scene|index|game)\.(ts|tsx|js|jsx)$/i.test(s.relativePath)) ??
              runnableScripts[0]);

        const codeFiles: Record<string, string> = {};
        for (const ca of codeAssets) {
          try {
            const blob = ca.blob || (await handleReadFile(ca.relativePath));
            codeFiles[ca.relativePath] = await blob.text();
          } catch {
            // Skip unreadable text file
          }
        }

        const entryCode = codeFiles[preferredEntry.relativePath] ?? '';
        const res = await FileExporter.exportStandaloneProject({
          mode: 'project',
          projectName: 'alpha-project',
          entryPath: preferredEntry.relativePath,
          entryCode,
          codeFiles,
          assets: mediaAssets,
          readAssetBlob: handleReadFile,
          includeAssets: true,
        });
        showStatus(
          'success',
          `Exported ${res.archiveName} (WARNING: depends on bundled ./alpha-engine library folder)`
        );
        return;
      }

      await FileExporter.exportZip(assets, handleReadFile, 'project-assets.zip');
      showStatus(
        'success',
        'Exported project-assets.zip (WARNING: raw assets only — no scripts found)'
      );
    } catch (err) {
      showStatus('error', err instanceof Error ? err.message : 'Failed to export ZIP archive');
    }
  };

  // Interactive Test Runner
  const handleRunDiagnostics = async () => {
    setDiagnosticsData({
      running: true,
      results: [],
      passedCount: 0,
      totalCount: 0,
    });
    const suiteResult = await ExplorerTestSuite.runAllTests();
    setDiagnosticsData({
      running: false,
      results: suiteResult.results,
      passedCount: suiteResult.passedCount,
      totalCount: suiteResult.totalCount,
    });
  };

  // Interactive Duplicate Filename Ambiguity Test
  const handleTestAmbiguityModal = () => {
    if (!registryRef.current) return;
    const res = registryRef.current.resolve('jump.wav');
    if (!res.success && res.candidates && res.candidates.length > 0) {
      setAmbiguityData({
        query: 'jump.wav',
        candidates: res.candidates,
      });
    }
  };

  return (
    <div className="flex flex-col h-full w-full bg-slate-950 text-slate-100 select-none overflow-hidden">
      {/* Hidden File Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={handleFileInputChange}
      />
      <input
        ref={folderInputRef}
        type="file"
        webkitdirectory="true"
        multiple
        className="hidden"
        onChange={handleFileInputChange}
      />

      {/* Top Application Toolbar */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-900 border-b border-slate-800 text-xs shrink-0">
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
        {/* Left: Branding & Storage Mode */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 font-bold text-white tracking-wide">
            <svg className="w-4 h-4 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
            </svg>
            <span>ASSET EXPLORER</span>
          </div>

          <div className="h-4 w-px bg-slate-800 mx-1" />

          {/* Drive Badge */}
          <span
            className={`px-2 py-0.5 rounded text-[11px] font-mono border ${
              activeAdapterType === 'browser'
                ? 'bg-emerald-950/80 text-emerald-300 border-emerald-800'
                : 'bg-indigo-950/80 text-indigo-300 border-indigo-800'
            }`}
          >
            {activeAdapterType === 'browser' ? 'Local Folder Mounted' : 'Real Root · LocalStorage'}
          </span>

          {/* Drive Mode Selector Buttons */}
          <button
            onClick={handleMountBrowserDirectory}
            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
            title="Mount local project directory using File System Access API"
          >
            Open Local Folder
          </button>
          {activeAdapterType === 'browser' ? (
            <button
              onClick={handleSwitchToVirtual}
              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"
            >
              Return to Storage
            </button>
          ) : (
            <button
              onClick={handleResetDemoProject}
              className={`px-2 py-1 rounded transition-colors ${
                confirmReset
                  ? 'bg-rose-900/80 border border-rose-500 text-rose-100'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white'
              }`}
              title="Reset saved localStorage changes back to default demo workspace"
            >
              {confirmReset ? 'Confirm Reset?' : 'Reset Demo'}
            </button>
          )}
        </div>

        {/* Center/Right Toolbar Actions */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => promptCreateFolder(currentDirectory)}
            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center gap-1"
            title="New Folder"
          >
            <svg className="w-3.5 h-3.5 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Folder
          </button>
          <button
            onClick={() => promptCreateTextFile(currentDirectory || 'virtual-root')}
            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center gap-1"
            title="New File (saves to virtual-root when at Real Root)"
          >
            <svg className="w-3.5 h-3.5 text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 13h6m-3-3v6m5 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            File
          </button>
          <button
            onClick={handleSaveFileAction}
            className="px-2.5 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-semibold flex items-center gap-1 shadow-sm transition-colors"
            title={
              activeAsset
                ? `Save "${activeAsset.relativePath}" permanently to localStorage`
                : 'Save a new file inside virtual-root'
            }
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 21H7a2 2 0 01-2-2V5a2 2 0 012-2h8l4 4v12a2 2 0 01-2 2zM12 17v-5m-2.5 2.5L12 12l2.5 2.5" />
            </svg>
            Save File
          </button>

          <div className="h-4 w-px bg-slate-800 mx-0.5" />

          {/* Import Dropdown */}
          <button
            onClick={() => triggerImportFiles(currentDirectory)}
            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center gap-1"
          >
            <svg className="w-3.5 h-3.5 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
            </svg>
            Import
          </button>
          <button
            onClick={() => triggerImportFolder(currentDirectory)}
            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white text-[11px]"
            title="Import Entire Folder Structure"
          >
            Folder Drop
          </button>

          {/* Export Zip */}
          <button
            onClick={handleExportZip}
            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center gap-1"
            title="Export standalone project ZIP with ./alpha-engine bundled as a local library dependency (do not delete ./alpha-engine)"
          >
            <svg className="w-3.5 h-3.5 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            Export ZIP
          </button>

          <div className="h-4 w-px bg-slate-800 mx-0.5" />

          {/* Test Suite / Diagnostics */}
          <button
            onClick={handleRunDiagnostics}
            className="px-2 py-1 rounded bg-cyan-950/70 border border-cyan-800/80 hover:bg-cyan-900 text-cyan-300 text-[11px] font-medium flex items-center gap-1"
            title="Run PathResolver & FileOperations Self-Test Suite"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            Self-Tests
          </button>

          {/* Test Duplicate Ambiguity Modal Button */}
          <button
            onClick={handleTestAmbiguityModal}
            className="px-2 py-1 rounded bg-amber-950/60 border border-amber-800/80 hover:bg-amber-900 text-amber-300 text-[11px] font-medium"
            title="Test Ambiguous Filename Resolution Modal"
          >
            Ambiguity Test
          </button>

          <div className="h-4 w-px bg-slate-800 mx-0.5" />

          {/* Panel toggles */}
          <button
            onClick={() => setShowLeftTree(!showLeftTree)}
            className={`p-1 rounded ${showLeftTree ? 'text-cyan-400 bg-slate-800' : 'text-slate-500 hover:text-slate-300'}`}
            title="Toggle Directory Tree"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h8m-8 6h16" />
            </svg>
          </button>
          <button
            onClick={() => setShowRightPreview(!showRightPreview)}
            className={`p-1 rounded ${showRightPreview ? 'text-cyan-400 bg-slate-800' : 'text-slate-500 hover:text-slate-300'}`}
            title="Toggle File Preview Panel"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2" />
            </svg>
          </button>
        </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-rose-500/20 hover:bg-rose-500/35 border border-rose-500/40 text-rose-200 hover:text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            title="Close Asset Explorer (Esc)"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
            <span>Close</span>
          </button>
        )}
      </div>

      {statusMessage && (
        <div
          className={`px-3 py-1.5 text-xs font-mono border-b flex items-center justify-between shrink-0 ${
            statusMessage.type === 'error'
              ? 'bg-rose-950/70 border-rose-800 text-rose-200'
              : 'bg-emerald-950/60 border-emerald-800 text-emerald-300'
          }`}
        >
          <span>{statusMessage.text}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-xs opacity-70 hover:opacity-100 px-1"
          >
            &times;
          </button>
        </div>
      )}

      {/* 3-Zone Workspace Body */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left: Directory Tree */}
        {showLeftTree && (
          <ProjectTree
            rootNode={rootDirectoryNode}
            currentDirectory={currentDirectory}
            onSelectDirectory={(path) => setCurrentDirectory(path)}
            onCreateFolder={promptCreateFolder}
            onRenameFolder={(path) => promptRenameItem(path, path.split('/').pop() || '')}
            onDeleteFolder={handleDeleteFolder}
            onImportToDirectory={triggerImportFiles}
          />
        )}

        {/* Center: File Browser */}
        <div className="flex-1 overflow-hidden">
          <FileBrowser
            assets={currentDirAssets}
            currentDirectory={currentDirectory}
            selectedAssetIds={selectedAssetIds}
            activeAsset={activeAsset}
            onSelectAsset={handleSelectAsset}
            onOpenAsset={(asset) => {
              const ext = (asset.extension || '').toLowerCase();
              if (onOpenScript && ['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs'].includes(ext)) {
                onOpenScript(asset);
                return;
              }
              setActiveAsset(asset);
              setShowRightPreview(true);
            }}
            onNavigateDirectory={(path) => setCurrentDirectory(path)}
            onRenameAsset={(asset) => promptRenameItem(asset.relativePath, asset.name)}
            onDeleteAssets={handleDeleteAssets}
            onDuplicateAsset={handleDuplicateAsset}
            onDownloadAsset={handleExportSingle}
            onDropFiles={handleDropFiles}
          />
        </div>

        {/* Right: File Preview Panel */}
        {showRightPreview && (
          <div className="w-80 md:w-96 xl:w-[420px] flex-shrink-0 h-full overflow-hidden">
            <PreviewController
              asset={activeAsset}
              readFile={handleReadFile}
              writeFile={handleWriteFile}
              onRegisterSave={handleRegisterSave}
              onDownload={handleExportSingle}
              onClose={() => setShowRightPreview(false)}
              onNavigatePrev={() => handleNavigateAsset(-1)}
              onNavigateNext={() => handleNavigateAsset(1)}
            />
          </div>
        )}
      </div>

      {/* Ambiguity Modal */}
      {ambiguityData && (
        <AmbiguityModal
          query={ambiguityData.query}
          candidates={ambiguityData.candidates}
          onSelect={(selected) => {
            setActiveAsset(selected);
            setAmbiguityData(null);
            setShowRightPreview(true);
          }}
          onCancel={() => setAmbiguityData(null)}
        />
      )}

      {/* Conflict Modal */}
      {conflictQueue && (
        <ConflictModal
          filename={conflictQueue.current.file.name}
          targetPath={conflictQueue.current.targetRelativePath}
          onResolve={handleConflictResolve}
          onCancel={() => setConflictQueue(null)}
        />
      )}

      {/* Prompt / Input Modal */}
      {textInputModal && (
        <TextInputModal
          title={textInputModal.title}
          message={textInputModal.message}
          defaultValue={textInputModal.defaultValue}
          submitLabel={textInputModal.submitLabel}
          onSubmit={textInputModal.onSubmit}
          onCancel={() => setTextInputModal(null)}
        />
      )}

      {/* Diagnostics / Test Suite Report Modal */}
      {diagnosticsData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl max-w-2xl w-full p-6 text-slate-100 flex flex-col gap-4 max-h-[85vh]">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <svg className="w-5 h-5 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <h3 className="text-sm font-bold text-white">Self-Test Suite Results</h3>
              </div>
              <span className="px-2.5 py-0.5 rounded text-xs font-mono bg-emerald-950 text-emerald-400 border border-emerald-800">
                {diagnosticsData.passedCount} / {diagnosticsData.totalCount} Passed
              </span>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1 text-xs">
              {diagnosticsData.results.map((res) => (
                <div
                  key={res.id}
                  className={`p-3 rounded-lg border flex items-start gap-3 ${
                    res.passed
                      ? 'bg-slate-950/70 border-emerald-900/60 text-slate-300'
                      : 'bg-red-950/40 border-red-800 text-red-200'
                  }`}
                >
                  <span className={`font-bold text-sm ${res.passed ? 'text-emerald-400' : 'text-red-400'}`}>
                    {res.passed ? '✓' : '✗'}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">{res.name}</span>
                      <span className="font-mono text-[10px] text-slate-500 uppercase">{res.category}</span>
                    </div>
                    <p className="text-slate-400 mt-0.5">{res.message}</p>
                    {res.details && <p className="text-slate-500 font-mono text-[10px] mt-1">{res.details}</p>}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-800">
              <button
                onClick={() => setDiagnosticsData(null)}
                className="px-4 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-medium"
              >
                Close Report
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
