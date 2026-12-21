'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  FileJson,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  Music2,
  PanelLeftClose,
  Play,
  Trash2,
  Maximize2,
} from 'lucide-react';
import type { AssetFile, DirectoryNode } from '@/lib/file-explorer/types/AssetTypes';
import { projectAssetHub } from '@/lib/file-explorer/assets/ProjectAssetHub';
import { AssetIndex } from '@/lib/file-explorer/assets/AssetIndex';

interface ProjectFilesSidebarProps {
  activeFilePath: string | null;
  onSelectFile: (asset: AssetFile) => void;
  onRunFile: (asset: AssetFile) => void;
  onInspectMedia: (asset: AssetFile) => void;
  onOpenAssetExplorer: () => void;
  onCollapse: () => void;
}

const RUNNABLE_EXTS = new Set(['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs']);
const DEFAULT_EXPANDED = new Set([
  '',
  'virtual-root',
  'scenes',
  'scenes/folderA',
  'scenes/folderB',
  'assets',
  'assets/sprites',
  'assets/sounds',
]);

function isRunnableScript(asset: AssetFile): boolean {
  return RUNNABLE_EXTS.has((asset.extension || '').toLowerCase());
}

function isEditableText(asset: AssetFile): boolean {
  return asset.category === 'code' || (asset.extension || '').toLowerCase() === 'json';
}

function FileTypeIcon({ asset }: { asset: AssetFile }) {
  const ext = (asset.extension || '').toLowerCase();
  if (asset.category === 'image') {
    return <ImageIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
  }
  if (asset.category === 'audio') {
    return <Music2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
  }
  if (ext === 'json') {
    return <FileJson className="w-3.5 h-3.5 text-yellow-300 shrink-0" />;
  }
  if (RUNNABLE_EXTS.has(ext)) {
    return <FileCode2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />;
  }
  return <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
}

export default function ProjectFilesSidebar({
  activeFilePath,
  onSelectFile,
  onRunFile,
  onInspectMedia,
  onOpenAssetExplorer,
  onCollapse,
}: ProjectFilesSidebarProps) {
  const [assets, setAssets] = useState<AssetFile[]>(() => projectAssetHub.registry.getAllAssets());
  const [directories, setDirectories] = useState<string[]>(() =>
    projectAssetHub.registry.getAllDirectories()
  );
  const [expandedDirs, setExpandedDirs] = useState<Set<string>>(() => new Set(DEFAULT_EXPANDED));
  const [creating, setCreating] = useState<{
    type: 'file' | 'folder';
    parentPath: string;
    value: string;
  } | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [confirmDeletePath, setConfirmDeletePath] = useState<string | null>(null);

  useEffect(() => {
    const registry = projectAssetHub.registry;
    const unsubscribe = registry.subscribe(() => {
      setAssets(registry.getAllAssets());
      setDirectories(registry.getAllDirectories());
    });
    projectAssetHub.hydrateFromStorage().then(() => {
      setAssets(registry.getAllAssets());
      setDirectories(registry.getAllDirectories());
    });
    return () => {
      unsubscribe();
    };
  }, []);

  const rootNode: DirectoryNode = useMemo(
    () => AssetIndex.buildTree(directories, assets),
    [directories, assets]
  );

  const assetById = useMemo(() => {
    const map = new Map<string, AssetFile>();
    for (const a of assets) map.set(a.id, a);
    return map;
  }, [assets]);

  const toggleDir = (path: string) => {
    setExpandedDirs((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const startCreate = (type: 'file' | 'folder', parentPath: string) => {
    setCreateError(null);
    setExpandedDirs((prev) => {
      const next = new Set(prev);
      next.add(parentPath);
      return next;
    });
    setCreating({
      type,
      parentPath,
      value: type === 'file' ? 'newScene.ts' : 'newFolder',
    });
  };

  const submitCreate = async () => {
    if (!creating) return;
    const trimmed = creating.value.trim();
    if (!trimmed) {
      setCreateError('Name cannot be empty.');
      return;
    }

    if (creating.type === 'folder') {
      const res = await projectAssetHub.ops.createFolder(creating.parentPath, trimmed);
      if (!res.success) {
        setCreateError(res.error ?? 'Could not create folder.');
        return;
      }
      await projectAssetHub.sync();
      const newDirPath = creating.parentPath ? `${creating.parentPath}/${trimmed}` : trimmed;
      setExpandedDirs((prev) => {
        const next = new Set(prev);
        next.add(newDirPath);
        return next;
      });
    } else {
      const starter = trimmed.endsWith('.json')
        ? '{\n  "name": "config"\n}\n'
        : `import { World } from 'alpha';\n\nexport function build() {\n  const world = new World({\n    width: 900,\n    height: 540,\n    gravity: { x: 0, y: 500 },\n  });\n\n  world.addRigidBody({\n    label: 'Floor',\n    shape: 'box',\n    position: { x: 450, y: 512 },\n    width: 860,\n    height: 36,\n    isStatic: true,\n    color: '#1E293B',\n  });\n\n  return world;\n}\n`;
      const res = await projectAssetHub.ops.createTextFile(creating.parentPath, trimmed, starter);
      if (!res.success) {
        setCreateError(res.error ?? 'Could not create file.');
        return;
      }
      await projectAssetHub.sync();
      const relPath = creating.parentPath ? `${creating.parentPath}/${trimmed}` : trimmed;
      const createdAsset = projectAssetHub.registry.getAssetByPath(relPath);
      if (createdAsset) {
        onSelectFile(createdAsset);
      }
    }

    setCreating(null);
    setCreateError(null);
  };

  const handleDeleteFile = async (asset: AssetFile) => {
    if (confirmDeletePath !== asset.relativePath) {
      setConfirmDeletePath(asset.relativePath);
      return;
    }
    setConfirmDeletePath(null);
    await projectAssetHub.ops.deleteItems([{ path: asset.relativePath, isDirectory: false }]);
    await projectAssetHub.sync();
  };

  const renderNode = (node: DirectoryNode, depth: number): React.ReactNode => {
    const isRoot = node.path === '';
    const isVirtualRoot = node.path === 'virtual-root';
    const isExpanded = isRoot || expandedDirs.has(node.path);
    const padLeft = isRoot ? 8 : depth * 12 + 8;

    return (
      <div key={node.path || '__root__'}>
        {!isRoot && (
          <div
            style={{ paddingLeft: `${padLeft}px` }}
            className="group flex items-center justify-between gap-1 pr-1.5 py-1 text-[12px] text-slate-300 hover:bg-slate-800/70 rounded cursor-pointer select-none"
            onClick={() => toggleDir(node.path)}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {isExpanded ? (
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              )}
              {isExpanded ? (
                <FolderOpen className={`w-3.5 h-3.5 shrink-0 ${isVirtualRoot ? 'text-indigo-400' : 'text-cyan-400/90'}`} />
              ) : (
                <Folder className={`w-3.5 h-3.5 shrink-0 ${isVirtualRoot ? 'text-indigo-400' : 'text-cyan-400/80'}`} />
              )}
              <span className="truncate font-medium">{node.name}</span>
              {isVirtualRoot && (
                <span className="text-[9px] font-mono uppercase px-1 rounded bg-indigo-950 text-indigo-300 border border-indigo-800/70 shrink-0">
                  virtual
                </span>
              )}
            </div>
            <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                title={`New file in ${node.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  startCreate('file', node.path);
                }}
                className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-sky-300"
              >
                <FilePlus2 className="w-3 h-3" />
              </button>
              <button
                type="button"
                title={`New folder in ${node.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  startCreate('folder', node.path);
                }}
                className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-cyan-300"
              >
                <FolderPlus className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}

        {isExpanded && (
          <div>
            {creating && creating.parentPath === node.path && (
              <div
                style={{ paddingLeft: `${isRoot ? 12 : (depth + 1) * 12 + 12}px` }}
                className="pr-2 py-1"
              >
                <div className="flex items-center gap-1 bg-slate-950 border border-sky-500/60 rounded px-1.5 py-1">
                  {creating.type === 'folder' ? (
                    <FolderPlus className="w-3 h-3 text-cyan-400 shrink-0" />
                  ) : (
                    <FilePlus2 className="w-3 h-3 text-sky-400 shrink-0" />
                  )}
                  <input
                    autoFocus
                    type="text"
                    value={creating.value}
                    onChange={(e) => {
                      setCreateError(null);
                      setCreating((prev) => (prev ? { ...prev, value: e.target.value } : null));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        submitCreate();
                      } else if (e.key === 'Escape') {
                        setCreating(null);
                        setCreateError(null);
                      }
                    }}
                    onBlur={() => {
                      setCreating(null);
                      setCreateError(null);
                    }}
                    className="flex-1 min-w-0 bg-transparent text-[11px] text-slate-100 focus:outline-none font-mono"
                    placeholder={creating.type === 'folder' ? 'folderName' : 'script.ts'}
                  />
                </div>
                {createError && (
                  <p className="text-[10px] text-rose-400 mt-0.5 truncate">{createError}</p>
                )}
              </div>
            )}

            {node.children.map((childDir) => renderNode(childDir, isRoot ? 0 : depth + 1))}

            {node.fileIds
              .map((id) => assetById.get(id))
              .filter((a): a is AssetFile => Boolean(a))
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((asset) => {
              const isActive = activeFilePath === asset.relativePath;
              const runnable = isRunnableScript(asset);
              const editable = isEditableText(asset);
              const isConfirmingDelete = confirmDeletePath === asset.relativePath;
              const filePad = isRoot ? 14 : (depth + 1) * 12 + 18;

              return (
                <div
                  key={asset.id}
                  style={{ paddingLeft: `${filePad}px` }}
                  className={`group flex items-center justify-between gap-1 pr-1.5 py-1 text-[12px] rounded cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-sky-500/20 text-sky-200 border border-sky-500/40'
                      : 'text-slate-300 hover:bg-slate-800/70 border border-transparent'
                  }`}
                  title={
                    runnable
                      ? `${asset.relativePath} — Click to edit, Play to run`
                      : asset.relativePath
                  }
                  onClick={() => {
                    setConfirmDeletePath(null);
                    if (editable) {
                      onSelectFile(asset);
                    } else {
                      onInspectMedia(asset);
                    }
                  }}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <FileTypeIcon asset={asset} />
                    <span className="truncate font-mono text-[11px]">{asset.name}</span>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    {runnable && (
                      <button
                        type="button"
                        title={`Run ${asset.relativePath}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onRunFile(asset);
                        }}
                        className={`p-1 rounded transition-colors ${
                          isActive
                            ? 'text-emerald-300 hover:bg-emerald-500/20'
                            : 'opacity-0 group-hover:opacity-100 text-emerald-400 hover:bg-emerald-500/20'
                        }`}
                      >
                        <Play className="w-3 h-3 fill-current" />
                      </button>
                    )}
                    <button
                      type="button"
                      title={isConfirmingDelete ? 'Click again to confirm delete' : `Delete ${asset.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteFile(asset);
                      }}
                      onBlur={() => {
                        if (isConfirmingDelete) setConfirmDeletePath(null);
                      }}
                      className={`p-0.5 rounded transition-colors ${
                        isConfirmingDelete
                          ? 'opacity-100 bg-rose-500/25 text-rose-300'
                          : 'opacity-0 group-hover:opacity-100 text-slate-500 hover:text-rose-300 hover:bg-slate-700/70'
                      }`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <aside className="flex flex-col w-full lg:w-[230px] xl:w-[250px] shrink-0 rounded-lg border border-slate-800 bg-[#0F172A]/85 overflow-hidden min-h-[260px] lg:min-h-[560px]">
      {/* Sidebar Header */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-slate-800 bg-slate-900/80">
        <span className="text-[11px] font-semibold tracking-wider uppercase text-slate-300 truncate">
          Project Files
        </span>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            title="New script file in virtual-root"
            onClick={() => startCreate('file', 'virtual-root')}
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-sky-300 transition-colors"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="New folder"
            onClick={() => startCreate('folder', '')}
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-cyan-300 transition-colors"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Collapse sidebar"
            onClick={onCollapse}
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition-colors"
          >
            <PanelLeftClose className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable File Tree */}
      <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5 min-h-0">
        {renderNode(rootNode, 0)}
      </div>

      {/* Sidebar Footer: Open Full Explorer for Media Import/Preview */}
      <div className="p-2 border-t border-slate-800 bg-slate-900/60">
        <button
          type="button"
          onClick={onOpenAssetExplorer}
          className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-800/90 hover:bg-slate-700 text-cyan-300 border border-slate-700/80 text-[11px] font-medium transition-colors"
        >
          <Maximize2 className="w-3 h-3 shrink-0" />
          <span className="truncate">Import &amp; Preview Media</span>
        </button>
      </div>
    </aside>
  );
}
