'use client';

import React, { useState } from 'react';
import type { AssetFile } from '../types/AssetTypes';
import { ImageViewer } from './ImageViewer';
import { AudioViewer } from './AudioViewer';
import { CodeViewer } from './CodeViewer';
import { MetadataViewer } from './MetadataViewer';

interface PreviewControllerProps {
  asset: AssetFile | null;
  readFile: (path: string) => Promise<Blob>;
  writeFile?: (path: string, content: string) => Promise<void>;
  onRegisterSave?: (handler: (() => Promise<void>) | null) => void;
  onDownload?: (asset: AssetFile) => void;
  onClose?: () => void;
  onNavigatePrev?: () => void;
  onNavigateNext?: () => void;
}

export const PreviewController: React.FC<PreviewControllerProps> = ({
  asset,
  readFile,
  writeFile,
  onRegisterSave,
  onDownload,
  onClose,
  onNavigatePrev,
  onNavigateNext,
}) => {
  const [viewTab, setViewTab] = useState<'preview' | 'properties'>('preview');

  if (!asset) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-6 text-center text-slate-500 bg-slate-950 select-none">
        <svg className="w-12 h-12 mb-3 text-slate-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
        <p className="text-sm font-medium text-slate-400 mb-1">No Asset Selected</p>
        <p className="text-xs text-slate-600 max-w-xs">
          Select an image, audio clip, script, or data file from the file browser to inspect its content and waveform.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-slate-950 border-l border-slate-800">
      {/* Top Preview Header */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-slate-900/90 border-b border-slate-800 text-xs">
        <div className="flex items-center gap-1">
          <button
            onClick={() => setViewTab('preview')}
            className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
              viewTab === 'preview'
                ? 'bg-slate-800 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Preview
          </button>
          <button
            onClick={() => setViewTab('properties')}
            className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
              viewTab === 'properties'
                ? 'bg-slate-800 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Properties & Hex
          </button>
        </div>

        <div className="flex items-center gap-1">
          {onDownload && (
            <button
              onClick={() => onDownload(asset)}
              className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-white"
              title="Download Asset"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
            </button>
          )}

          {onClose && (
            <button
              onClick={onClose}
              className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-white"
              title="Close Preview Panel"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* Main Viewer Body */}
      <div className="flex-1 overflow-hidden">
        {viewTab === 'properties' ? (
          <MetadataViewer
            key={asset.id}
            asset={asset}
            readFile={readFile}
            onNavigatePrev={onNavigatePrev}
            onNavigateNext={onNavigateNext}
          />
        ) : (
          (() => {
            switch (asset.category) {
              case 'image':
                return (
                  <ImageViewer
                    key={asset.id}
                    asset={asset}
                    readFile={readFile}
                    onNavigatePrev={onNavigatePrev}
                    onNavigateNext={onNavigateNext}
                  />
                );
              case 'audio':
                return (
                  <AudioViewer
                    key={asset.id}
                    asset={asset}
                    readFile={readFile}
                    onNavigatePrev={onNavigatePrev}
                    onNavigateNext={onNavigateNext}
                  />
                );
              case 'code':
                return (
                  <CodeViewer
                    key={asset.id}
                    asset={asset}
                    readFile={readFile}
                    writeFile={writeFile}
                    onRegisterSave={onRegisterSave}
                    onNavigatePrev={onNavigatePrev}
                    onNavigateNext={onNavigateNext}
                  />
                );
              default:
                return (
                  <MetadataViewer
                    key={asset.id}
                    asset={asset}
                    readFile={readFile}
                    onNavigatePrev={onNavigatePrev}
                    onNavigateNext={onNavigateNext}
                  />
                );
            }
          })()
        )}
      </div>
    </div>
  );
};
