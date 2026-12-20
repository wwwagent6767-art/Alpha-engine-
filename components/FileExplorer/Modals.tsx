'use client';

import React, { useState } from 'react';
import type { AssetFile, FileConflictResolution } from '../../lib/file-explorer/types/AssetTypes';
import { FileValidation } from '../../lib/file-explorer/filesystem/FileValidation';

interface AmbiguityModalProps {
  query: string;
  candidates: AssetFile[];
  onSelect: (selectedAsset: AssetFile) => void;
  onCancel: () => void;
}

export const AmbiguityModal: React.FC<AmbiguityModalProps> = ({
  query,
  candidates,
  onSelect,
  onCancel,
}) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl max-w-lg w-full p-5 text-slate-100 flex flex-col gap-4">
        <div className="flex items-center gap-3 text-amber-400">
          <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          <div>
            <h3 className="text-sm font-bold text-white">Ambiguous Filename Reference</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Multiple files share the name &quot;<span className="font-mono text-amber-300">{query}</span>&quot;.
              Select the intended asset:
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2 max-h-60 overflow-y-auto pr-1">
          {candidates.map((asset) => (
            <div
              key={asset.id}
              onClick={() => onSelect(asset)}
              className="group p-3 rounded-lg bg-slate-950 border border-slate-800 hover:border-cyan-500 hover:bg-slate-850 cursor-pointer transition-all flex items-center justify-between"
            >
              <div className="flex flex-col min-w-0">
                <span className="text-xs font-semibold text-slate-200 group-hover:text-cyan-300 truncate">
                  {asset.relativePath}
                </span>
                <span className="text-[11px] text-slate-500 font-mono mt-0.5">
                  ID: {asset.id} &bull; {FileValidation.formatBytes(asset.size)}
                </span>
              </div>
              <button
                className="px-2.5 py-1 rounded bg-cyan-950 text-cyan-300 border border-cyan-800 text-xs font-medium group-hover:bg-cyan-600 group-hover:text-white transition-colors"
              >
                Select
              </button>
            </div>
          ))}
        </div>

        <div className="flex justify-end pt-2 border-t border-slate-800">
          <button
            onClick={onCancel}
            className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};

interface ConflictModalProps {
  filename: string;
  targetPath: string;
  onResolve: (resolution: FileConflictResolution) => void;
  onCancel: () => void;
}

export const ConflictModal: React.FC<ConflictModalProps> = ({
  filename,
  targetPath,
  onResolve,
  onCancel,
}) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl max-w-md w-full p-5 text-slate-100 flex flex-col gap-4">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <svg className="w-5 h-5 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          File Already Exists
        </h3>
        <p className="text-xs text-slate-400">
          A file named &quot;<span className="font-mono text-slate-200">{filename}</span>&quot; already exists at &quot;
          <span className="font-mono text-cyan-400">{targetPath}</span>&quot;.
        </p>

        <div className="flex flex-col gap-2 pt-2">
          <button
            onClick={() => onResolve('rename')}
            className="w-full text-left p-2.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium flex flex-col"
          >
            <span className="text-cyan-300 font-semibold">Keep Both (Auto-Rename)</span>
            <span className="text-slate-400 text-[11px]">Save as &quot;{filename.replace(/(\.[^.]+)$/, ' (1)$1')}&quot;</span>
          </button>
          <button
            onClick={() => onResolve('overwrite')}
            className="w-full text-left p-2.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium flex flex-col"
          >
            <span className="text-amber-300 font-semibold">Overwrite Existing File</span>
            <span className="text-slate-400 text-[11px]">Replace destination with incoming file bytes</span>
          </button>
          <button
            onClick={() => onResolve('skip')}
            className="w-full text-left p-2.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium flex flex-col"
          >
            <span className="text-slate-300 font-semibold">Skip File</span>
            <span className="text-slate-400 text-[11px]">Do not import this item</span>
          </button>
        </div>

        <div className="flex justify-end pt-2 border-t border-slate-800">
          <button
            onClick={onCancel}
            className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white text-xs font-medium"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};

interface TextInputModalProps {
  title: string;
  message?: string;
  defaultValue?: string;
  placeholder?: string;
  submitLabel?: string;
  onSubmit: (val: string) => void;
  onCancel: () => void;
}

export const TextInputModal: React.FC<TextInputModalProps> = ({
  title,
  message,
  defaultValue = '',
  placeholder = '',
  submitLabel = 'Confirm',
  onSubmit,
  onCancel,
}) => {
  const [val, setVal] = useState(defaultValue);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (val.trim()) {
      onSubmit(val.trim());
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl max-w-sm w-full p-5 text-slate-100 flex flex-col gap-3"
      >
        <h3 className="text-sm font-bold text-white">{title}</h3>
        {message && <p className="text-xs text-slate-400">{message}</p>}

        <input
          type="text"
          value={val}
          onChange={(e) => setVal(e.target.value)}
          placeholder={placeholder}
          autoFocus
          className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
        />

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white text-xs font-medium"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!val.trim()}
            className="px-3.5 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-medium shadow-sm"
          >
            {submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
};
