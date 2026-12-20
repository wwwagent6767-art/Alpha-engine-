'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { AssetFile } from '../types/AssetTypes';
import { FileValidation } from '../filesystem/FileValidation';

interface ImageViewerProps {
  asset: AssetFile;
  readFile: (path: string) => Promise<Blob>;
  onNavigatePrev?: () => void;
  onNavigateNext?: () => void;
}

export const ImageViewer: React.FC<ImageViewerProps> = ({
  asset,
  readFile,
  onNavigatePrev,
  onNavigateNext,
}) => {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Load image blob as Object URL
  useEffect(() => {
    let active = true;
    let currentUrl: string | null = null;

    const load = async () => {
      try {
        const blob = asset.blob || (await readFile(asset.relativePath));
        currentUrl = URL.createObjectURL(blob);
        if (active) {
          setObjectUrl(currentUrl);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load image');
        }
      }
    };

    load();

    return () => {
      active = false;
      if (currentUrl) {
        URL.revokeObjectURL(currentUrl);
      }
    };
  }, [asset, readFile]);

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    setDimensions({ width: img.naturalWidth, height: img.naturalHeight });
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    setIsDragging(true);
    setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    setPan({
      x: e.clientX - dragStart.x,
      y: e.clientY - dragStart.y,
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 0.85;
    setZoom((z) => Math.max(0.1, Math.min(10, z * factor)));
  };

  const handleZoomIn = () => setZoom((z) => Math.min(10, z * 1.25));
  const handleZoomOut = () => setZoom((z) => Math.max(0.1, z / 1.25));
  const handleResetZoom = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  return (
    <div className="flex flex-col h-full bg-slate-950 text-slate-100 select-none">
      {/* Top Viewer Control Bar */}
      <div className="flex items-center justify-between px-3 py-2 bg-slate-900 border-b border-slate-800 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-300 truncate max-w-48">{asset.name}</span>
          {dimensions && (
            <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
              {dimensions.width} &times; {dimensions.height} px
            </span>
          )}
          <span className="text-slate-500">({FileValidation.formatBytes(asset.size)})</span>
        </div>

        {/* Zoom & Navigation Actions */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={handleZoomOut}
            className="p-1 hover:bg-slate-800 rounded text-slate-300 hover:text-white"
            title="Zoom Out (-)"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
            </svg>
          </button>
          <span className="min-w-10 text-center font-mono text-slate-400">
            {Math.round(zoom * 100)}%
          </span>
          <button
            onClick={handleZoomIn}
            className="p-1 hover:bg-slate-800 rounded text-slate-300 hover:text-white"
            title="Zoom In (+)"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
          </button>
          <button
            onClick={handleResetZoom}
            className="px-2 py-0.5 bg-slate-800 hover:bg-slate-700 rounded text-slate-300 hover:text-white"
            title="Reset to 100%"
          >
            Reset
          </button>

          <div className="h-4 w-px bg-slate-800 mx-1" />

          {onNavigatePrev && (
            <button
              onClick={onNavigatePrev}
              className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-white"
              title="Previous Asset"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
          )}
          {onNavigateNext && (
            <button
              onClick={onNavigateNext}
              className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-white"
              title="Next Asset"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* Main Image Stage with Checkerboard Canvas */}
      <div
        className="flex-1 relative overflow-hidden flex items-center justify-center cursor-grab active:cursor-grabbing"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onWheel={handleWheel}
        style={{
          backgroundImage: `
            linear-gradient(45deg, #18181b 25%, transparent 25%),
            linear-gradient(-45deg, #18181b 25%, transparent 25%),
            linear-gradient(45deg, transparent 75%, #18181b 75%),
            linear-gradient(-45deg, transparent 75%, #18181b 75%)
          `,
          backgroundSize: '16px 16px',
          backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
          backgroundColor: '#09090b',
        }}
      >
        {error ? (
          <div className="p-4 bg-red-950/50 border border-red-800 rounded-lg text-red-300 text-xs text-center max-w-sm">
            <p className="font-bold mb-1">Image Preview Error</p>
            <p>{error}</p>
          </div>
        ) : objectUrl ? (
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
              transition: isDragging ? 'none' : 'transform 0.05s ease-out',
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={objectUrl}
              alt={asset.name}
              onLoad={handleImageLoad}
              className="max-h-[70vh] max-w-[70vw] object-contain shadow-2xl pointer-events-none rounded select-none"
              draggable={false}
            />
          </div>
        ) : (
          <div className="text-slate-500 text-xs">Loading image asset...</div>
        )}
      </div>

      {/* Bottom Metadata Summary */}
      <div className="px-3 py-1.5 bg-slate-900/90 border-t border-slate-800 text-[11px] text-slate-400 flex items-center justify-between">
        <span className="truncate">Path: {asset.relativePath}</span>
        <span className="font-mono text-slate-500">{asset.mimeType}</span>
      </div>
    </div>
  );
};
