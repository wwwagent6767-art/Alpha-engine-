'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { AssetFile } from '../types/AssetTypes';
import { FileValidation } from '../filesystem/FileValidation';

interface CodeViewerProps {
  asset: AssetFile;
  readFile: (path: string) => Promise<Blob>;
  writeFile?: (path: string, content: string) => Promise<void>;
  onRegisterSave?: (handler: (() => Promise<void>) | null) => void;
  onNavigatePrev?: () => void;
  onNavigateNext?: () => void;
}

export const CodeViewer: React.FC<CodeViewerProps> = ({
  asset,
  readFile,
  writeFile,
  onRegisterSave,
  onNavigatePrev,
  onNavigateNext,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lineNumbersRef = useRef<HTMLDivElement | null>(null);

  const [code, setCode] = useState<string>('');
  const [originalCode, setOriginalCode] = useState<string>('');
  const [isModified, setIsModified] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [wordWrap, setWordWrap] = useState(true);
  const [isReadOnly, setIsReadOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load file content
  useEffect(() => {
    let active = true;

    const loadText = async () => {
      try {
        const blob = asset.blob || (await readFile(asset.relativePath));
        const text = await blob.text();
        if (active) {
          setCode(text);
          setOriginalCode(text);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to read file content');
        }
      }
    };

    loadText();
    return () => {
      active = false;
    };
  }, [asset, readFile]);

  // Synchronize textarea scroll with line numbers gutter
  const handleScroll = () => {
    if (textareaRef.current && lineNumbersRef.current) {
      lineNumbersRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  const handleCodeChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setCode(val);
    setIsModified(val !== originalCode);
    setSaveSuccess(false);
  };

  const handleSave = React.useCallback(async () => {
    if (!writeFile) return;
    setIsSaving(true);
    setError(null);
    try {
      await writeFile(asset.relativePath, code);
      setOriginalCode(code);
      setIsModified(false);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save changes');
    } finally {
      setIsSaving(false);
    }
  }, [asset.relativePath, code, writeFile]);

  useEffect(() => {
    if (!onRegisterSave) return;
    onRegisterSave(handleSave);
    return () => {
      onRegisterSave(null);
    };
  }, [onRegisterSave, handleSave]);

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      handleSave();
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Fallback
      if (textareaRef.current) {
        textareaRef.current.select();
        document.execCommand('copy');
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }
    }
  };

  const lines = code.split('\n');
  const lineCount = lines.length;

  // Search match statistics
  const searchMatches = searchQuery.trim()
    ? (code.match(new RegExp(searchQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')) || []).length
    : 0;

  return (
    <div className="flex flex-col h-full bg-slate-950 text-slate-100 font-sans">
      {/* Top Action Bar */}
      <div className="flex items-center justify-between px-3 py-2 bg-slate-900 border-b border-slate-800 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-300 truncate max-w-48">{asset.name}</span>
          {isModified && (
            <span className="px-1.5 py-0.5 rounded bg-amber-950 text-amber-400 border border-amber-800 text-[10px]">
              Modified
            </span>
          )}
          {saveSuccess && (
            <span className="px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-400 border border-emerald-800 text-[10px]">
              Saved!
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* Quick Search */}
          <div className="relative flex items-center">
            <input
              type="text"
              placeholder="Find..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded px-2 py-0.5 text-xs text-slate-200 placeholder-slate-500 w-28 focus:w-40 transition-all focus:outline-none focus:border-cyan-500"
            />
            {searchQuery && (
              <span className="absolute right-1 text-[10px] text-slate-400 font-mono">
                {searchMatches}
              </span>
            )}
          </div>

          {/* Wrap Toggle */}
          <button
            onClick={() => setWordWrap(!wordWrap)}
            className={`px-2 py-0.5 rounded text-[11px] border ${
              wordWrap
                ? 'bg-slate-800 border-slate-700 text-slate-200'
                : 'bg-transparent border-slate-800 text-slate-500'
            }`}
            title="Toggle Word Wrap"
          >
            Wrap
          </button>

          {/* Copy Button */}
          <button
            onClick={handleCopy}
            className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-white"
            title="Copy to Clipboard"
          >
            {copied ? (
              <svg className="w-4 h-4 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            ) : (
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
              </svg>
            )}
          </button>

          {/* Save File Button */}
          {writeFile && (
            <button
              onClick={handleSave}
              disabled={isSaving}
              title="Save File permanently to Local Storage (Ctrl+S)"
              className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1 transition-all ${
                isModified
                  ? 'bg-cyan-600 hover:bg-cyan-500 text-white shadow-sm'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
              }`}
            >
              {isSaving ? 'Saving...' : 'Save File'}
            </button>
          )}

          <div className="h-4 w-px bg-slate-800 mx-0.5" />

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

      {error && (
        <div className="px-3 py-1.5 bg-red-950/60 border-b border-red-800 text-red-300 text-xs">
          {error}
        </div>
      )}

      {/* Editor Body with Synchronized Line Numbers */}
      <div className="flex-1 flex overflow-hidden font-mono text-[13px] leading-relaxed relative bg-slate-950">
        {/* Line Numbers Gutter */}
        <div
          ref={lineNumbersRef}
          aria-hidden="true"
          className="w-12 bg-slate-900/70 border-r border-slate-800/80 text-slate-600 select-none py-3 text-right pr-2.5 overflow-hidden flex flex-col"
        >
          {Array.from({ length: lineCount }).map((_, idx) => (
            <div key={idx} className="h-5 text-[12px] leading-5 font-mono">
              {idx + 1}
            </div>
          ))}
        </div>

        {/* Native Textarea */}
        <textarea
          ref={textareaRef}
          value={code}
          onChange={handleCodeChange}
          onKeyDown={handleEditorKeyDown}
          onScroll={handleScroll}
          readOnly={isReadOnly}
          spellCheck={false}
          className={`flex-1 bg-transparent text-slate-200 p-3 pt-3 outline-none resize-none leading-5 font-mono text-[12px] ${
            wordWrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre overflow-x-auto'
          }`}
          style={{ tabSize: 2 }}
        />
      </div>

      {/* Bottom Status Bar */}
      <div className="px-3 py-1 bg-slate-900 border-t border-slate-800 text-[11px] text-slate-400 flex items-center justify-between font-mono">
        <div className="flex items-center gap-3">
          <span>{lineCount} lines</span>
          <span>{code.length} chars</span>
          <span>{FileValidation.formatBytes(asset.size)}</span>
        </div>
        <div className="flex items-center gap-2">
          <span>{asset.mimeType}</span>
          <button
            onClick={() => setIsReadOnly(!isReadOnly)}
            className="hover:underline text-slate-500 hover:text-slate-300"
          >
            {isReadOnly ? 'Read-only' : 'Editable'}
          </button>
        </div>
      </div>
    </div>
  );
};
