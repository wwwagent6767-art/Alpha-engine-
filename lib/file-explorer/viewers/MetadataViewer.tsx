'use client';

import React, { useEffect, useState } from 'react';
import type { AssetFile } from '../types/AssetTypes';
import { FileValidation } from '../filesystem/FileValidation';

interface MetadataViewerProps {
  asset: AssetFile;
  readFile: (path: string) => Promise<Blob>;
  onNavigatePrev?: () => void;
  onNavigateNext?: () => void;
}

export const MetadataViewer: React.FC<MetadataViewerProps> = ({
  asset,
  readFile,
  onNavigatePrev,
  onNavigateNext,
}) => {
  const [hexDump, setHexDump] = useState<string[]>([]);
  const [jsonText, setJsonText] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const inspect = async () => {
      try {
        const blob = asset.blob || (await readFile(asset.relativePath));

        // If it's a JSON file, parse for pretty display
        if (asset.extension === 'json' || asset.mimeType === 'application/json') {
          const text = await blob.text();
          try {
            const parsed = JSON.parse(text);
            if (active) setJsonText(JSON.stringify(parsed, null, 2));
          } catch {
            if (active) setJsonText(text);
          }
        }

        // Generate hex dump of first 256 bytes
        const slice = blob.slice(0, 256);
        const arrayBuf = await slice.arrayBuffer();
        const bytes = new Uint8Array(arrayBuf);
        const lines: string[] = [];

        for (let i = 0; i < bytes.length; i += 16) {
          const chunk = bytes.slice(i, i + 16);
          const offsetHex = i.toString(16).padStart(4, '0').toUpperCase();
          const hexParts: string[] = [];
          let ascii = '';

          for (let j = 0; j < 16; j++) {
            if (j < chunk.length) {
              const b = chunk[j];
              hexParts.push(b.toString(16).padStart(2, '0').toUpperCase());
              ascii += b >= 32 && b <= 126 ? String.fromCharCode(b) : '.';
            } else {
              hexParts.push('  ');
              ascii += ' ';
            }
          }

          const hexStr = hexParts.slice(0, 8).join(' ') + '  ' + hexParts.slice(8).join(' ');
          lines.push(`${offsetHex}  ${hexStr}  |${ascii}|`);
        }

        if (active) {
          setHexDump(lines);
        }
      } catch (err) {
        console.warn('Metadata inspection failed:', err);
      }
    };

    inspect();
    return () => {
      active = false;
    };
  }, [asset, readFile]);

  return (
    <div className="flex flex-col h-full bg-slate-950 text-slate-100 select-none overflow-y-auto">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 bg-slate-900 border-b border-slate-800 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-300 truncate max-w-48">{asset.name}</span>
          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 font-mono text-[10px]">
            {asset.category.toUpperCase()}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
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

      <div className="p-4 space-y-4">
        {/* Core Attributes Table */}
        <div className="bg-slate-900/60 rounded-lg border border-slate-800 p-3">
          <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
            File Properties
          </h4>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
            <div>
              <dt className="text-slate-500">Asset ID</dt>
              <dd className="font-mono text-cyan-400 break-all">{asset.id}</dd>
            </div>
            <div>
              <dt className="text-slate-500">MIME Type</dt>
              <dd className="font-mono text-slate-300">{asset.mimeType}</dd>
            </div>
            <div>
              <dt className="text-slate-500">File Size</dt>
              <dd className="font-mono text-slate-300">
                {FileValidation.formatBytes(asset.size)} ({asset.size.toLocaleString()} bytes)
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Last Modified</dt>
              <dd className="text-slate-300">{FileValidation.formatDate(asset.lastModified)}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-slate-500">Project Path</dt>
              <dd className="font-mono text-slate-300 bg-slate-950 px-2 py-1 rounded border border-slate-800 mt-0.5">
                {asset.relativePath}
              </dd>
            </div>
          </dl>
        </div>

        {/* JSON Tree View if JSON */}
        {jsonText && (
          <div className="bg-slate-900/60 rounded-lg border border-slate-800 p-3">
            <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
              JSON Structure
            </h4>
            <pre className="bg-slate-950 p-3 rounded font-mono text-xs text-emerald-400 overflow-x-auto max-h-64">
              {jsonText}
            </pre>
          </div>
        )}

        {/* Hex / Byte Dump Preview */}
        {hexDump.length > 0 && (
          <div className="bg-slate-900/60 rounded-lg border border-slate-800 p-3">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Hex Dump (First 256 bytes)
              </h4>
              <span className="text-[10px] text-slate-500 font-mono">16 bytes / row</span>
            </div>
            <div className="bg-slate-950 p-2.5 rounded font-mono text-[11px] leading-5 text-slate-400 overflow-x-auto select-text">
              {hexDump.map((line, idx) => (
                <div key={idx} className="whitespace-pre">
                  {line}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
