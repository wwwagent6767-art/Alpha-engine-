'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  Play,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  FileCode2,
  X,
  Save,
  Wand2,
  Braces,
  Sparkles,
} from 'lucide-react';
import type { AlphaPreset } from '@/lib/alpha/presets';
import {
  ALPHA_CODE_SNIPPETS,
  runAlphaCodeCorrections,
} from '@/lib/editor/alphaMonacoSupport';
import MonacoCodeEditor, { MonacoCodeEditorHandle } from './MonacoCodeEditor';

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
  assetPaths?: string[];
  code: string;
  onCodeChange: (next: string) => void;
  onSelectPreset: (preset: AlphaPreset) => void;
  onCloseFile?: () => void;
  onSaveFile?: (targetRelativePath?: string) => Promise<boolean>;
  isSavingFile?: boolean;
  saveFeedback?: string | null;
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
  assetPaths = [],
  code,
  onCodeChange,
  onSelectPreset,
  onCloseFile,
  onSaveFile,
  isSavingFile = false,
  saveFeedback = null,
  onCompileAndRun,
  isCompiling,
  diagnostics,
  runtimeError,
  lastCompileMs,
}: CodePlaygroundProps) {
  const editorRef = useRef<MonacoCodeEditorHandle | null>(null);
  const [showSaveAsPrompt, setShowSaveAsPrompt] = useState(false);
  const [saveFileName, setSaveFileName] = useState('');
  const [snippetValue, setSnippetValue] = useState('');
  const [fixFeedback, setFixFeedback] = useState<string | null>(null);
  const fixFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const correctionPreview = useMemo(() => runAlphaCodeCorrections(code), [code]);

  const showTemporaryFixFeedback = (msg: string) => {
    setFixFeedback(msg);
    if (fixFeedbackTimerRef.current) clearTimeout(fixFeedbackTimerRef.current);
    fixFeedbackTimerRef.current = setTimeout(() => setFixFeedback(null), 3000);
  };

  const triggerSave = async () => {
    if (!onSaveFile) return;
    if (activeFilePath) {
      await onSaveFile(activeFilePath);
      return;
    }
    const defaultName = `${activePresetId || 'scene'}.ts`;
    setSaveFileName(defaultName);
    setShowSaveAsPrompt(true);
  };

  const confirmSaveToVirtualRoot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveFile) return;
    const trimmed = saveFileName.trim();
    if (!trimmed) return;
    const cleaned = trimmed.replace(/^\/+/, '');
    const targetPath = cleaned.includes('/') ? cleaned : `virtual-root/${cleaned}`;
    const ok = await onSaveFile(targetPath);
    if (ok) {
      setShowSaveAsPrompt(false);
    }
  };

  const handleAutoFix = () => {
    const res = runAlphaCodeCorrections(code);
    if (!res.changed) {
      showTemporaryFixFeedback('No auto-fix issues found');
      return;
    }
    editorRef.current?.replaceWithAutoFix(res.code);
    onCodeChange(res.code);
    showTemporaryFixFeedback(res.fixesApplied[0] || 'Applied code fixes');
  };

  const activePreset = presets.find((p) => p.id === activePresetId);

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Active file or Preset selector strip */}
      <div className="flex flex-col gap-2 pb-2.5 border-b border-slate-800/80">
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
              Persisted in Local Storage under Real Root. Runs this module, its imports, and media.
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

        {showSaveAsPrompt && (
          <form
            onSubmit={confirmSaveToVirtualRoot}
            className="flex items-center gap-1.5 bg-slate-900/95 border border-indigo-500/50 rounded-md p-1.5 mt-1"
          >
            <span className="text-[10px] font-mono text-indigo-300 shrink-0 pl-1">
              virtual-root/
            </span>
            <input
              type="text"
              autoFocus
              value={saveFileName}
              onChange={(e) => setSaveFileName(e.target.value)}
              placeholder="my_scene.ts"
              className="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs font-mono text-slate-100 focus:outline-none focus:border-indigo-400"
            />
            <button
              type="submit"
              disabled={!saveFileName.trim() || isSavingFile}
              className="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-[11px] font-medium shrink-0"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setShowSaveAsPrompt(false)}
              className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 shrink-0"
              title="Cancel"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </form>
        )}

        {/* Monaco IDE Tools: Snippets, Auto-Fix, Format, Autocomplete */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <select
              aria-label="Insert Alpha code snippet"
              value={snippetValue}
              onChange={(e) => {
                const chosen = ALPHA_CODE_SNIPPETS.find((s) => s.id === e.target.value);
                if (chosen) {
                  editorRef.current?.insertSnippet(chosen.plainText);
                }
                setSnippetValue('');
              }}
              className="bg-slate-900 border border-slate-700/80 text-slate-300 text-[11px] rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-sky-500/50 max-w-[165px]"
            >
              <option value="">Insert Snippet…</option>
              {ALPHA_CODE_SNIPPETS.map((snippet) => (
                <option key={snippet.id} value={snippet.id}>
                  {snippet.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleAutoFix}
              title={
                correctionPreview.changed
                  ? `Auto-fix: ${correctionPreview.fixesApplied.join('; ')}`
                  : 'Run Alpha code auto-correction (missing imports, export build, World.mode)'
              }
              className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-medium transition-colors whitespace-nowrap ${
                correctionPreview.changed
                  ? 'bg-amber-500/20 border-amber-500/50 text-amber-200 hover:bg-amber-500/30'
                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Wand2 className="w-3 h-3" />
              <span>Auto-Fix</span>
            </button>

            <button
              type="button"
              onClick={() => editorRef.current?.formatDocument()}
              title="Format code"
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 text-[11px] font-medium transition-colors whitespace-nowrap"
            >
              <Braces className="w-3 h-3" />
              <span>Format</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => editorRef.current?.triggerSuggest()}
            title="Trigger IntelliSense autocomplete (Ctrl+Space)"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-800 bg-slate-900 hover:bg-slate-800 text-sky-300 text-[11px] font-medium transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-3 h-3" />
            <span>Complete</span>
          </button>
        </div>
      </div>

      {/* Monaco TypeScript / TSX Editor */}
      <div className="relative flex-1 min-h-[300px] my-2.5 flex rounded-md border border-slate-800 bg-[#080D18] overflow-hidden focus-within:ring-1 focus-within:ring-sky-500/60">
        <MonacoCodeEditor
          ref={editorRef}
          value={code}
          filePath={activeFilePath}
          assetPaths={assetPaths}
          diagnostics={diagnostics}
          onChange={onCodeChange}
          onCompileAndRun={onCompileAndRun}
          onSaveFile={onSaveFile ? triggerSave : undefined}
        />
      </div>

      {/* Action & Status Bar */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2 text-xs text-slate-400 min-w-0">
          {saveFeedback || fixFeedback ? (
            <span className="flex items-center gap-1 text-cyan-300 truncate font-mono text-[11px]">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{saveFeedback ?? fixFeedback}</span>
            </span>
          ) : diagnostics.length === 0 && !runtimeError ? (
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

        <div className="flex items-center gap-1.5 shrink-0">
          {onSaveFile && (
            <button
              type="button"
              onClick={triggerSave}
              disabled={isSavingFile}
              title={
                activeFilePath
                  ? `Save "${activeFilePath}" permanently to Local Storage (Ctrl+S)`
                  : 'Save File to virtual-root in Local Storage (Ctrl+S)'
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-semibold text-xs transition-colors whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5 text-cyan-400" />
              <span>{isSavingFile ? 'Saving…' : 'Save File'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onCompileAndRun}
            disabled={isCompiling}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 font-semibold text-xs transition-colors whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>{isCompiling ? 'Compiling…' : 'Compile & Run'}</span>
          </button>
        </div>
      </div>

      {/* Clickable Diagnostics / Runtime Error Box */}
      {(diagnostics.length > 0 || runtimeError) && (
        <div className="mt-2.5 max-h-36 overflow-y-auto rounded-md border border-rose-500/40 bg-rose-950/25 p-2.5 space-y-1.5">
          {runtimeError && (
            <div className="text-xs font-mono text-rose-300">Runtime: {runtimeError}</div>
          )}
          {diagnostics.map((d, i) => (
            <button
              key={i}
              type="button"
              onClick={() => editorRef.current?.focusLocation(d.line, d.column)}
              className="block w-full text-left text-xs font-mono text-rose-200 hover:text-white leading-snug rounded px-1 py-0.5 hover:bg-rose-500/15 transition-colors"
            >
              <span className="text-rose-400">
                {d.file ? `${d.file} ` : ''}Line {d.line}:{d.column} (TS{d.code})
              </span>{' '}
              — {d.message}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
