'use client';

import React, { useState } from 'react';
import type { DirectoryNode } from '../../lib/file-explorer/types/AssetTypes';

interface ProjectTreeProps {
  rootNode: DirectoryNode;
  currentDirectory: string;
  onSelectDirectory: (path: string) => void;
  onCreateFolder: (parentPath: string) => void;
  onRenameFolder: (path: string) => void;
  onDeleteFolder: (path: string) => void;
  onImportToDirectory: (parentPath: string) => void;
}

export const ProjectTree: React.FC<ProjectTreeProps> = ({
  rootNode,
  currentDirectory,
  onSelectDirectory,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onImportToDirectory,
}) => {
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(
    new Set(['', 'virtual-root', 'assets', 'assets/sprites', 'assets/sounds'])
  );
  const [filterQuery, setFilterQuery] = useState('');
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; path: string } | null>(null);

  const toggleExpand = (path: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = new Set(expandedPaths);
    if (next.has(path)) {
      next.delete(path);
    } else {
      next.add(path);
    }
    setExpandedPaths(next);
  };

  const handleContextMenu = (e: React.MouseEvent, path: string) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({ x: e.clientX, y: e.clientY, path });
  };

  const closeContextMenu = () => {
    setContextMenu(null);
  };

  const renderNode = (node: DirectoryNode, depth = 0) => {
    const isRoot = node.path === '';
    const isVirtualRoot = node.path === 'virtual-root';
    const isSelected = currentDirectory === node.path;
    const isExpanded = expandedPaths.has(node.path);
    const hasChildren = node.children.length > 0;

    // Filter check
    if (filterQuery.trim()) {
      const q = filterQuery.toLowerCase();
      const matchesSelf = node.name.toLowerCase().includes(q);
      const matchesChild = node.children.some((c) => c.name.toLowerCase().includes(q));
      if (!matchesSelf && !matchesChild && !isRoot) return null;
    }

    return (
      <div key={node.id} className="select-none text-xs">
        <div
          onClick={() => onSelectDirectory(node.path)}
          onContextMenu={(e) => handleContextMenu(e, node.path)}
          className={`group flex items-center justify-between px-2 py-1 rounded cursor-pointer transition-colors ${
            isSelected
              ? 'bg-cyan-950/80 text-cyan-300 font-medium'
              : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
          }`}
          style={{ paddingLeft: `${Math.max(8, depth * 14 + 6)}px` }}
        >
          <div className="flex items-center gap-1.5 truncate">
            {/* Expand / Collapse Chevron */}
            {hasChildren ? (
              <button
                onClick={(e) => toggleExpand(node.path, e)}
                className="p-0.5 text-slate-500 hover:text-slate-200 rounded"
              >
                <svg
                  className={`w-3.5 h-3.5 transition-transform duration-150 ${isExpanded ? 'rotate-90' : ''}`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
            ) : (
              <span className="w-3.5 h-3.5 inline-block" />
            )}

            {/* Folder Icon */}
            <svg
              className={`w-4 h-4 shrink-0 ${
                isSelected ? 'text-cyan-400' : isVirtualRoot ? 'text-indigo-400' : 'text-amber-400/90'
              }`}
              fill="currentColor"
              viewBox="0 0 24 24"
            >
              {isExpanded ? (
                <path d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h4l2 2h8a2 2 0 012 2v2H6a2 2 0 00-2 2v6a2 2 0 002 2h13a2 2 0 002-2v-4a2 2 0 00-2-2h-1" />
              ) : (
                <path d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
              )}
            </svg>

            <span className="truncate">{node.name}</span>
            {isVirtualRoot && (
              <span className="text-[9px] font-mono uppercase px-1 py-0.2 rounded bg-indigo-950 text-indigo-300 border border-indigo-800/80 shrink-0">
                Virtual
              </span>
            )}
          </div>

          {/* Quick Hover Actions */}
          <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 pr-1">
            <button
              onClick={(e) => {
                e.stopPropagation();
                onCreateFolder(node.path);
              }}
              title="New folder inside"
              className="p-0.5 hover:bg-slate-700 rounded text-slate-400 hover:text-slate-200"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
            </button>
          </div>
        </div>

        {/* Recursive Sub-tree */}
        {isExpanded && node.children.length > 0 && (
          <div className="flex flex-col">
            {node.children.map((child) => renderNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="flex flex-col h-full bg-slate-900/60 border-r border-slate-800 text-slate-200 w-64 select-none relative"
      onClick={closeContextMenu}
    >
      {/* Search Filter Header */}
      <div className="p-2.5 border-b border-slate-800 flex items-center gap-2">
        <div className="relative flex-1">
          <input
            type="text"
            placeholder="Filter folders..."
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded px-2.5 py-1 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
          />
          {filterQuery && (
            <button
              onClick={() => setFilterQuery('')}
              className="absolute right-2 top-1.5 text-slate-400 hover:text-white text-xs"
            >
              &times;
            </button>
          )}
        </div>
        <button
          onClick={() => onCreateFolder(currentDirectory)}
          className="p-1 hover:bg-slate-800 rounded text-slate-300 hover:text-white border border-slate-800"
          title="Create New Folder in Current Directory"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 13h6m-3-3v6m-9 1V7a2 2 0 012-2h6l2 2h6a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
          </svg>
        </button>
      </div>

      {/* Directory Hierarchy Tree */}
      <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
        {renderNode(rootNode)}
      </div>

      {/* Context Menu Popup */}
      {contextMenu && (
        <div
          className="fixed z-50 bg-slate-900 border border-slate-700 shadow-xl rounded-md py-1 w-44 text-xs text-slate-200"
          style={{ top: `${contextMenu.y}px`, left: `${contextMenu.x}px` }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={() => {
              onCreateFolder(contextMenu.path);
              closeContextMenu();
            }}
            className="w-full text-left px-3 py-1.5 hover:bg-slate-800 flex items-center gap-2"
          >
            <svg className="w-3.5 h-3.5 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            New Folder
          </button>
          <button
            onClick={() => {
              onImportToDirectory(contextMenu.path);
              closeContextMenu();
            }}
            className="w-full text-left px-3 py-1.5 hover:bg-slate-800 flex items-center gap-2"
          >
            <svg className="w-3.5 h-3.5 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
            </svg>
            Import Files Here
          </button>
          {contextMenu.path !== '' && contextMenu.path !== 'virtual-root' && (
            <>
              <div className="h-px bg-slate-800 my-1" />
              <button
                onClick={() => {
                  onRenameFolder(contextMenu.path);
                  closeContextMenu();
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-slate-800 flex items-center gap-2"
              >
                <svg className="w-3.5 h-3.5 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
                Rename Folder
              </button>
              <button
                onClick={() => {
                  onDeleteFolder(contextMenu.path);
                  closeContextMenu();
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-red-950/80 text-red-300 flex items-center gap-2"
              >
                <svg className="w-3.5 h-3.5 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
                Delete Folder
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
