'use client';

import React, { useMemo, useRef } from 'react';
import { Play, AlertTriangle, CheckCircle2, RotateCcw, FileCode2, X } from 'lucide-react';
import type { AlphaPreset } from '@/lib/alpha/presets';

export interface CompilerDiagnosticItem {
  file?: string;
  line: number;
  column: number;
  code: number;
  message: string;
  category: 'error' | 'warning';
}

interface CodePlaygroundProps {
  presets: AlphaPreset[];
  activePresetId: string;
  activeFilePath?: string | null;
  executedFiles?: string[];
  assetImportCount?: number;
  code: string;
  onCodeChange: (next: string) => void;
  onSelectPreset: (preset: AlphaPreset) => void;
  onCloseFile?: () => void;
  onCompileAndRun: () => void;
  isCompiling: boolean;
  diagnostics: CompilerDiagnosticItem[];
  runtimeError: string | null;
  lastCompileMs: number | null;
}

export default function CodePlayground({
  presets,
  activePresetId,
  activeFilePath = null,
  executedFiles = [],
  assetImportCount = 0,
  code,
  onCodeChange,
  onSelectPreset,
  onCloseFile,
  onCompileAndRun,
  isCompiling,
  diagnostics,
  runtimeError,
  lastCompileMs,
}: CodePlaygroundProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lineCount = useMemo(() => code.split('\n').length, [code]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      onCompileAndRun();
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const updated = code.substring(0, start) + '  ' + code.substring(end);
      onCodeChange(updated);
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = start + 2;
          textareaRef.current.selectionEnd = start + 2;
        }
      });
    }
  };

  const activePreset = presets.find((p) => p.id === activePresetId);

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Active file or Preset selector strip */}
      <div className="flex flex-col gap-2 pb-3 border-b border-slate-800/80">
        {activeFilePath ? (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 bg-slate-900/90 border border-sky-500/40 rounded-md px-2.5 py-1.5">
              <div className="flex items-center gap-2 min-w-0">
                <FileCode2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span
                  className="font-mono text-xs text-sky-200 truncate"
                  title={activeFilePath}
                >
                  {activeFilePath}
                </span>
              </div>
              {onCloseFile && (
                <button
                  type="button"
                  onClick={onCloseFile}
                  title="Close file and return to template"
                  className="p-0.5 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100 shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-400 leading-snug">
              Auto-saved to project. Runs only this file, its imports, and referenced images/audio.
              {executedFiles.length > 0 && (
                <span className="text-sky-300 font-mono">
                  {' '}
                  ({executedFiles.length} module{executedFiles.length === 1 ? '' : 's'}
                  {assetImportCount > 0
                    ? ` · ${assetImportCount} asset${assetImportCount === 1 ? '' : 's'}`
                    : ''}
                  )
                </span>
              )}
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="preset-select"
                className="text-xs font-medium text-slate-400 whitespace-nowrap"
              >
                Template
              </label>
              <div className="flex items-center gap-2 min-w-0">
                <select
                  id="preset-select"
                  value={activePresetId}
                  onChange={(e) => {
                    const found = presets.find((p) => p.id === e.target.value);
                    if (found) onSelectPreset(found);
                  }}
                  className="bg-slate-900 border border-slate-700/80 text-slate-200 text-xs rounded-md px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-sky-500/50 truncate max-w-[240px]"
                >
                  {presets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                {activePreset && (
                  <button
                    type="button"
                    onClick={() => onSelectPreset(activePreset)}
                    title="Restore preset code"
                    className="p-1.5 rounded-md border border-slate-700/80 text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
            {activePreset && (
              <p className="text-xs text-slate-400 leading-relaxed">{activePreset.summary}</p>
            )}
          </>
        )}
      </div>

      {/* TypeScript Editor */}
      <div className="relative flex-1 min-h-[280px] my-3 flex rounded-md border border-slate-800 bg-[#080D18] overflow-hidden focus-within:ring-1 focus-within:ring-sky-500/60">
        <div
          aria-hidden="true"
          className="select-none py-3 px-2.5 text-right font-mono text-[11px] leading-[1.6] text-slate-600 bg-slate-950/60 border-r border-slate-800/80 overflow-hidden"
        >
          {Array.from({ length: lineCount }, (_, idx) => (
            <div key={idx}>{idx + 1}</div>
          ))}
        </div>
        <textarea
          ref={textareaRef}
          value={code}
          onChange={(e) => onCodeChange(e.target.value)}
          onKeyDown={handleKeyDown}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          aria-label="TypeScript physics code editor"
          className="flex-1 w-full h-full resize-none bg-transparent py-3 px-3 font-mono text-[12px] leading-[1.6] text-slate-100 focus:outline-none overflow-auto whitespace-pre"
        />
      </div>

      {/* Action & Status Bar */}
      <div className="flex items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-2 text-xs text-slate-400 min-w-0">
          {diagnostics.length === 0 && !runtimeError ? (
            <span className="flex items-center gap-1.5 text-emerald-400 truncate">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                TypeScript ready
                {lastCompileMs !== null ? ` · ${Math.round(lastCompileMs)} ms` : ''}
              </span>
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-rose-400 truncate">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {diagnostics.length > 0
                  ? `${diagnostics.length} TypeScript diagnostic${diagnostics.length > 1 ? 's' : ''}`
                  : 'Runtime error'}
              </span>
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onCompileAndRun}
          disabled={isCompiling}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 font-semibold text-xs transition-colors whitespace-nowrap shrink-0"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span>{isCompiling ? 'Compiling…' : 'Compile & Run'}</span>
        </button>
      </div>

      {/* Diagnostics / Runtime Error Box */}
      {(diagnostics.length > 0 || runtimeError) && (
        <div className="mt-3 max-h-36 overflow-y-auto rounded-md border border-rose-500/40 bg-rose-950/25 p-2.5 space-y-1.5">
          {runtimeError && (
            <div className="text-xs font-mono text-rose-300">Runtime: {runtimeError}</div>
          )}
          {diagnostics.map((d, i) => (
            <div key={i} className="text-xs font-mono text-rose-200 leading-snug">
              <span className="text-rose-400">
                {d.file ? `${d.file} ` : ''}Line {d.line}:{d.column} (TS{d.code})
              </span>{' '}
              — {d.message}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
