'use client';

import React, { useState } from 'react';
import type {
  AssetFile,
  AssetCategory,
  SortField,
  SortDirection,
  ViewMode,
} from '../../lib/file-explorer/types/AssetTypes';
import { FileValidation } from '../../lib/file-explorer/filesystem/FileValidation';
import { AssetIndex, type BreadcrumbItem } from '../../lib/file-explorer/assets/AssetIndex';

interface FileBrowserProps {
  assets: AssetFile[];
  currentDirectory: string;
  selectedAssetIds: Set<string>;
  activeAsset: AssetFile | null;
  onSelectAsset: (asset: AssetFile, isMulti: boolean, isRange: boolean) => void;
  onOpenAsset: (asset: AssetFile) => void;
  onNavigateDirectory: (path: string) => void;
  onRenameAsset: (asset: AssetFile) => void;
  onDeleteAssets: (assets: AssetFile[]) => void;
  onDuplicateAsset: (asset: AssetFile) => void;
  onDownloadAsset: (asset: AssetFile) => void;
  onDropFiles: (dataTransfer: DataTransfer, targetDirectory: string) => void;
}

export const FileBrowser: React.FC<FileBrowserProps> = ({
  assets,
  currentDirectory,
  selectedAssetIds,
  activeAsset,
  onSelectAsset,
  onOpenAsset,
  onNavigateDirectory,
  onRenameAsset,
  onDeleteAssets,
  onDuplicateAsset,
  onDownloadAsset,
  onDropFiles,
}) => {
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<AssetCategory | 'all'>('all');
  const [isDragOver, setIsDragOver] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    asset: AssetFile;
  } | null>(null);

  // Filter and sort current directory assets
  const filtered = AssetIndex.filter(assets, {
    searchQuery,
    category: categoryFilter,
  });
  const sorted = AssetIndex.sort(filtered, sortField, sortDirection);
  const breadcrumbs = AssetIndex.getBreadcrumbs(currentDirectory);

  const toggleSortDirection = () => {
    setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
  };

  const handleContextMenu = (e: React.MouseEvent, asset: AssetFile) => {
    e.preventDefault();
    e.stopPropagation();
    if (!selectedAssetIds.has(asset.id)) {
      onSelectAsset(asset, false, false);
    }
    setContextMenu({ x: e.clientX, y: e.clientY, asset });
  };

  const closeContextMenu = () => {
    setContextMenu(null);
  };

  // Drag and drop handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (e.dataTransfer) {
      onDropFiles(e.dataTransfer, currentDirectory);
    }
  };

  const getCategoryIcon = (category: AssetCategory) => {
    switch (category) {
      case 'image':
        return (
          <svg className="w-5 h-5 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
        );
      case 'audio':
        return (
          <svg className="w-5 h-5 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3" />
          </svg>
        );
      case 'code':
        return (
          <svg className="w-5 h-5 text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
          </svg>
        );
      default:
        return (
          <svg className="w-5 h-5 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
        );
    }
  };

  return (
    <div
      className={`flex flex-col h-full bg-slate-950 text-slate-200 select-none relative transition-colors ${
        isDragOver ? 'ring-2 ring-inset ring-cyan-500 bg-cyan-950/20' : ''
      }`}
      onClick={closeContextMenu}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Top Breadcrumbs & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-slate-900 border-b border-slate-800 text-xs">
        {/* Breadcrumb Path */}
        <div className="flex items-center gap-1 overflow-x-auto py-0.5">
          {breadcrumbs.map((crumb, idx) => (
            <React.Fragment key={crumb.path}>
              {idx > 0 && <span className="text-slate-600">/</span>}
              <button
                onClick={() => onNavigateDirectory(crumb.path)}
                className={`px-1.5 py-0.5 rounded transition-colors ${
                  idx === breadcrumbs.length - 1
                    ? 'font-semibold text-white bg-slate-800/80'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-850'
                }`}
              >
                {crumb.name}
              </button>
            </React.Fragment>
          ))}
        </div>

        {/* Search & View Mode Switcher */}
        <div className="flex items-center gap-2">
          <div className="relative">
            <input
              type="text"
              placeholder="Search assets..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded px-2.5 py-1 text-xs text-slate-200 placeholder-slate-500 w-36 focus:w-48 transition-all focus:outline-none focus:border-cyan-500"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1 text-slate-400 hover:text-white"
              >
                &times;
              </button>
            )}
          </div>

          {/* View Mode Toggle */}
          <div className="flex items-center bg-slate-950 border border-slate-800 rounded p-0.5">
            <button
              onClick={() => setViewMode('grid')}
              className={`p-1 rounded ${viewMode === 'grid' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'}`}
              title="Grid View"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
              </svg>
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`p-1 rounded ${viewMode === 'list' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'}`}
              title="List View"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* Filter Category Pills & Sort Controls */}
      <div className="flex items-center justify-between px-4 py-2 bg-slate-900/50 border-b border-slate-800 text-xs">
        {/* Category Filter Pills */}
        <div className="flex items-center gap-1.5">
          {(['all', 'image', 'audio', 'code', 'other'] as const).map((cat) => (
            <button
              key={cat}
              onClick={() => setCategoryFilter(cat)}
              className={`px-2 py-0.5 rounded-full capitalize text-[11px] font-medium transition-colors ${
                categoryFilter === cat
                  ? 'bg-cyan-600 text-white shadow-sm'
                  : 'bg-slate-800/80 text-slate-400 hover:text-slate-200 hover:bg-slate-800'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Sorting Dropdown & Order */}
        <div className="flex items-center gap-1 text-[11px] text-slate-400">
          <span>Sort:</span>
          <select
            value={sortField}
            onChange={(e) => setSortField(e.target.value as SortField)}
            className="bg-slate-950 border border-slate-800 rounded px-2 py-0.5 text-slate-300 focus:outline-none"
          >
            <option value="name">Name</option>
            <option value="extension">Type</option>
            <option value="size">Size</option>
            <option value="modified">Modified</option>
          </select>
          <button
            onClick={toggleSortDirection}
            className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-white"
            title={sortDirection === 'asc' ? 'Ascending' : 'Descending'}
          >
            {sortDirection === 'asc' ? '↑' : '↓'}
          </button>
        </div>
      </div>

      {/* Main Files Display Area */}
      <div className="flex-1 overflow-y-auto p-4">
        {sorted.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64 text-slate-500 text-center">
            <svg className="w-10 h-10 mb-2 text-slate-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
            </svg>
            <p className="text-sm font-medium text-slate-400">No assets in this folder</p>
            <p className="text-xs text-slate-600 mt-1 max-w-xs">
              Drag and drop files here, or use the Import button in the toolbar.
            </p>
          </div>
        ) : viewMode === 'grid' ? (
          /* GRID VIEW */
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
            {sorted.map((asset) => {
              const isSelected = selectedAssetIds.has(asset.id);
              const isActive = activeAsset?.id === asset.id;

              return (
                <div
                  key={asset.id}
                  onClick={(e) => onSelectAsset(asset, e.metaKey || e.ctrlKey, e.shiftKey)}
                  onDoubleClick={() => onOpenAsset(asset)}
                  onContextMenu={(e) => handleContextMenu(e, asset)}
                  className={`group relative flex flex-col p-2.5 rounded-lg border cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-cyan-950/60 border-cyan-500 shadow-md shadow-cyan-950/20'
                      : isActive
                      ? 'bg-slate-900 border-slate-700'
                      : 'bg-slate-900/50 border-slate-800/80 hover:bg-slate-900 hover:border-slate-700'
                  }`}
                >
                  {/* Thumbnail / Icon Stage */}
                  <div className="w-full aspect-square rounded bg-slate-950/80 border border-slate-800/60 flex items-center justify-center overflow-hidden mb-2 relative">
                    {asset.category === 'image' && asset.blob ? (
                      /* Thumbnail rendering */
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={URL.createObjectURL(asset.blob)}
                        alt={asset.name}
                        className="w-full h-full object-contain p-1"
                        onLoad={(e) => URL.revokeObjectURL(e.currentTarget.src)}
                      />
                    ) : (
                      getCategoryIcon(asset.category)
                    )}

                    {/* Extension Badge */}
                    <span className="absolute bottom-1 right-1 px-1 py-0.2 rounded bg-slate-900/90 text-[9px] font-mono text-slate-400 uppercase">
                      {asset.extension || 'file'}
                    </span>
                  </div>

                  {/* Asset Name & Size */}
                  <div className="flex flex-col min-w-0">
                    <span className="text-xs text-slate-200 font-medium truncate" title={asset.name}>
                      {asset.name}
                    </span>
                    <span className="text-[11px] text-slate-500 font-mono mt-0.5">
                      {FileValidation.formatBytes(asset.size)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* LIST VIEW */
          <div className="overflow-x-auto border border-slate-800 rounded-lg">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-900 text-slate-400 uppercase text-[10px] font-semibold border-b border-slate-800">
                <tr>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2">Size</th>
                  <th className="px-3 py-2">Modified</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-850">
                {sorted.map((asset) => {
                  const isSelected = selectedAssetIds.has(asset.id);
                  return (
                    <tr
                      key={asset.id}
                      onClick={(e) => onSelectAsset(asset, e.metaKey || e.ctrlKey, e.shiftKey)}
                      onDoubleClick={() => onOpenAsset(asset)}
                      onContextMenu={(e) => handleContextMenu(e, asset)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-cyan-950/70 text-cyan-200 font-medium'
                          : 'hover:bg-slate-900/80'
                      }`}
                    >
                      <td className="px-3 py-2 flex items-center gap-2 truncate max-w-xs">
                        {getCategoryIcon(asset.category)}
                        <span className="truncate">{asset.name}</span>
                      </td>
                      <td className="px-3 py-2 font-mono uppercase text-[11px] text-slate-400">
                        {asset.extension || 'FILE'}
                      </td>
                      <td className="px-3 py-2 font-mono text-slate-400">
                        {FileValidation.formatBytes(asset.size)}
                      </td>
                      <td className="px-3 py-2 text-slate-500">
                        {FileValidation.formatDate(asset.lastModified)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Item Context Menu */}
      {contextMenu && (
        <div
          className="fixed z-50 bg-slate-900 border border-slate-700 shadow-xl rounded-md py-1 w-44 text-xs text-slate-200"
          style={{ top: `${contextMenu.y}px`, left: `${contextMenu.x}px` }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={() => {
              onOpenAsset(contextMenu.asset);
              closeContextMenu();
            }}
            className="w-full text-left px-3 py-1.5 hover:bg-slate-800 flex items-center gap-2"
          >
            <svg className="w-3.5 h-3.5 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
            </svg>
            Preview / Open
          </button>
          <button
            onClick={() => {
              onDownloadAsset(contextMenu.asset);
              closeContextMenu();
            }}
            className="w-full text-left px-3 py-1.5 hover:bg-slate-800 flex items-center gap-2"
          >
            <svg className="w-3.5 h-3.5 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            Download File
          </button>
          <button
            onClick={() => {
              navigator.clipboard.writeText(contextMenu.asset.relativePath);
              closeContextMenu();
            }}
            className="w-full text-left px-3 py-1.5 hover:bg-slate-800 flex items-center gap-2"
          >
            <svg className="w-3.5 h-3.5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
            </svg>
            Copy Relative Path
          </button>
          {contextMenu.asset.category === 'image' && (
            <>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(
                    `world.setBackgroundImage('${contextMenu.asset.relativePath}', { fit: 'cover' });`
                  );
                  closeContextMenu();
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-slate-800 flex items-center gap-2 text-cyan-300"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14" />
                </svg>
                Copy Bg Snippet
              </button>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(
                    `body.setSprite('${contextMenu.asset.relativePath}');`
                  );
                  closeContextMenu();
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-slate-800 flex items-center gap-2 text-emerald-300"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                </svg>
                Copy Sprite Snippet
              </button>
            </>
          )}
          {contextMenu.asset.category === 'audio' && (
            <button
              onClick={() => {
                navigator.clipboard.writeText(
                  `world.playAudioOnCollision('${contextMenu.asset.relativePath}', { minSpeed: 80, volume: 0.7 });`
                );
                closeContextMenu();
              }}
              className="w-full text-left px-3 py-1.5 hover:bg-slate-800 flex items-center gap-2 text-cyan-300"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M9 12H5v4h4l5 4V8l-5 4z" />
              </svg>
              Copy Audio Snippet
            </button>
          )}
          <div className="h-px bg-slate-800 my-1" />
          <button
            onClick={() => {
              onRenameAsset(contextMenu.asset);
              closeContextMenu();
            }}
            className="w-full text-left px-3 py-1.5 hover:bg-slate-800 flex items-center gap-2"
          >
            <svg className="w-3.5 h-3.5 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
            Rename
          </button>
          <button
            onClick={() => {
              onDuplicateAsset(contextMenu.asset);
              closeContextMenu();
            }}
            className="w-full text-left px-3 py-1.5 hover:bg-slate-800 flex items-center gap-2"
          >
            <svg className="w-3.5 h-3.5 text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7v8a2 2 0 002 2h6M8 7V5a2 2 0 012-2h4.586a1 1 0 01.707.293l4.414 4.414a1 1 0 01.293.707V15a2 2 0 01-2 2h-2M8 7H6a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2v-2" />
            </svg>
            Duplicate
          </button>
          <div className="h-px bg-slate-800 my-1" />
          <button
            onClick={() => {
              onDeleteAssets([contextMenu.asset]);
              closeContextMenu();
            }}
            className="w-full text-left px-3 py-1.5 hover:bg-red-950/80 text-red-300 flex items-center gap-2"
          >
            <svg className="w-3.5 h-3.5 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
            Delete
          </button>
        </div>
      )}
    </div>
  );
};
