'use client';

import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import type * as Monaco from 'monaco-editor';
import {
  ALPHA_MONACO_THEME_ID,
  containsJsxSyntax,
  registerAlphaMonacoSupport,
  updateMonacoAssetPaths,
} from '@/lib/editor/alphaMonacoSupport';

export interface MonacoDiagnosticInput {
  file?: string;
  line: number;
  column: number;
  code: number;
  message: string;
  category: 'error' | 'warning';
}

export interface MonacoCodeEditorHandle {
  insertSnippet: (plainText: string) => void;
  replaceWithAutoFix: (nextCode: string) => void;
  formatDocument: () => Promise<void>;
  focusLocation: (line: number, column?: number) => void;
  triggerSuggest: () => void;
}

interface MonacoCodeEditorProps {
  value: string;
  filePath?: string | null;
  assetPaths?: string[];
  diagnostics?: MonacoDiagnosticInput[];
  onChange: (next: string) => void;
  onCompileAndRun: () => void;
  onSaveFile?: () => void;
}

let monacoEnvInitialized = false;

function ensureMonacoEnvironment(): void {
  if (typeof window === 'undefined' || monacoEnvInitialized) return;
  monacoEnvInitialized = true;
  const win = window as Window & {
    MonacoEnvironment?: {
      getWorker: (_workerId: string, label: string) => Worker;
    };
  };
  if (win.MonacoEnvironment) return;

  win.MonacoEnvironment = {
    getWorker(_workerId: string, label: string) {
      if (label === 'typescript' || label === 'javascript') {
        return new Worker(
          new URL('monaco-editor/language/typescript/ts.worker.js', import.meta.url),
          { type: 'module' }
        );
      }
      return new Worker(
        new URL('monaco-editor/editor/editor.worker.js', import.meta.url),
        { type: 'module' }
      );
    },
  };
}

function resolveModelPath(filePath: string | null | undefined, code: string): string {
  const isTsx = containsJsxSyntax(code);
  if (filePath && filePath.trim().length > 0) {
    const clean = filePath.replace(/^\/+/, '');
    if (/\.(ts|tsx|js|jsx|mjs|cjs|json)$/i.test(clean)) {
      return `file:///alpha-project/${clean}`;
    }
    return `file:///alpha-project/${clean}${isTsx ? '.tsx' : '.ts'}`;
  }
  return isTsx
    ? 'file:///alpha-project/__playground_user__.tsx'
    : 'file:///alpha-project/__playground_user__.ts';
}

const MonacoCodeEditor = forwardRef<MonacoCodeEditorHandle, MonacoCodeEditorProps>(
  function MonacoCodeEditor(
    {
      value,
      filePath = null,
      assetPaths = [],
      diagnostics = [],
      onChange,
      onCompileAndRun,
      onSaveFile,
    },
    ref
  ) {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const monacoRef = useRef<typeof Monaco | null>(null);
    const editorRef = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);
    const modelRef = useRef<Monaco.editor.ITextModel | null>(null);
    const isApplyingExternalRef = useRef(false);
    const [ready, setReady] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);

    const latestValueRef = useRef(value);
    const latestFilePathRef = useRef(filePath);
    const latestAssetPathsRef = useRef(assetPaths);
    const onChangeRef = useRef(onChange);
    const onCompileRef = useRef(onCompileAndRun);
    const onSaveRef = useRef(onSaveFile);

    useEffect(() => {
      latestValueRef.current = value;
      latestFilePathRef.current = filePath;
      latestAssetPathsRef.current = assetPaths;
      onChangeRef.current = onChange;
      onCompileRef.current = onCompileAndRun;
      onSaveRef.current = onSaveFile;
    }, [value, filePath, assetPaths, onChange, onCompileAndRun, onSaveFile]);

    useEffect(() => {
      updateMonacoAssetPaths(assetPaths);
    }, [assetPaths]);

    useImperativeHandle(ref, () => ({
      insertSnippet(plainText: string) {
        const ed = editorRef.current;
        const monaco = monacoRef.current;
        if (!ed || !monaco) {
          onChangeRef.current(`${latestValueRef.current}\n${plainText}`);
          return;
        }
        const selection = ed.getSelection() ?? new monaco.Range(1, 1, 1, 1);
        ed.executeEdits('alpha-snippet', [
          {
            range: selection,
            text: plainText,
            forceMoveMarkers: true,
          },
        ]);
        ed.focus();
      },
      replaceWithAutoFix(nextCode: string) {
        const ed = editorRef.current;
        const model = modelRef.current;
        if (!ed || !model) {
          onChangeRef.current(nextCode);
          return;
        }
        if (model.getValue() === nextCode) return;
        ed.executeEdits('alpha-autofix', [
          {
            range: model.getFullModelRange(),
            text: nextCode,
            forceMoveMarkers: true,
          },
        ]);
        ed.focus();
      },
      async formatDocument() {
        const ed = editorRef.current;
        if (!ed) return;
        const action = ed.getAction('editor.action.formatDocument');
        if (action) {
          await action.run();
        }
        ed.focus();
      },
      focusLocation(line: number, column = 1) {
        const ed = editorRef.current;
        if (!ed) return;
        const safeLine = Math.max(1, line);
        const safeCol = Math.max(1, column);
        ed.revealLineInCenter(safeLine);
        ed.setPosition({ lineNumber: safeLine, column: safeCol });
        ed.focus();
      },
      triggerSuggest() {
        const ed = editorRef.current;
        if (!ed) return;
        ed.focus();
        ed.trigger('toolbar', 'editor.action.triggerSuggest', {});
      },
    }));

    useEffect(() => {
      let disposed = false;

      async function boot() {
        try {
          ensureMonacoEnvironment();
          const monaco = await import('monaco-editor');
          if (disposed || !hostRef.current) return;

          monacoRef.current = monaco;
          registerAlphaMonacoSupport(monaco, latestAssetPathsRef.current);

          const modelUri = monaco.Uri.parse(
            resolveModelPath(latestFilePathRef.current, latestValueRef.current)
          );
          const existing = monaco.editor.getModel(modelUri);
          const model =
            existing ??
            monaco.editor.createModel(latestValueRef.current, 'typescript', modelUri);
          if (model.getValue() !== latestValueRef.current) {
            model.setValue(latestValueRef.current);
          }
          modelRef.current = model;

          const editor = monaco.editor.create(hostRef.current, {
            model,
            theme: ALPHA_MONACO_THEME_ID,
            automaticLayout: true,
            fontSize: 12,
            lineHeight: 19,
            fontFamily:
              '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
            tabSize: 2,
            insertSpaces: true,
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            wordWrap: 'off',
            lineNumbersMinChars: 3,
            glyphMargin: false,
            folding: true,
            bracketPairColorization: { enabled: true },
            autoClosingBrackets: 'always',
            autoClosingQuotes: 'always',
            autoIndent: 'full',
            formatOnPaste: true,
            quickSuggestions: { other: true, comments: false, strings: true },
            suggestOnTriggerCharacters: true,
            parameterHints: { enabled: true },
            lightbulb: {
              enabled: monaco.editor.ShowLightbulbIconMode.On,
            },
            padding: { top: 10, bottom: 10 },
          });

          editorRef.current = editor;

          editor.onDidChangeModelContent(() => {
            if (isApplyingExternalRef.current) return;
            const currentModel = modelRef.current;
            if (!currentModel) return;
            onChangeRef.current(currentModel.getValue());
          });

          editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
            onCompileRef.current();
          });

          editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
            onSaveRef.current?.();
          });

          setReady(true);
        } catch (err) {
          if (!disposed) {
            setLoadError(err instanceof Error ? err.message : 'Failed to initialize Monaco Editor.');
          }
        }
      }

      boot();

      return () => {
        disposed = true;
        if (editorRef.current) {
          editorRef.current.dispose();
          editorRef.current = null;
        }
        if (modelRef.current) {
          modelRef.current.dispose();
          modelRef.current = null;
        }
      };
    }, []);

    useEffect(() => {
      const monaco = monacoRef.current;
      const editor = editorRef.current;
      const currentModel = modelRef.current;
      if (!monaco || !editor || !currentModel) return;

      const targetUriStr = resolveModelPath(filePath, value);
      if (currentModel.uri.toString() !== targetUriStr) {
        const nextUri = monaco.Uri.parse(targetUriStr);
        const existing = monaco.editor.getModel(nextUri);
        const nextModel = existing ?? monaco.editor.createModel(value, 'typescript', nextUri);
        isApplyingExternalRef.current = true;
        if (nextModel.getValue() !== value) {
          nextModel.setValue(value);
        }
        editor.setModel(nextModel);
        if (currentModel !== nextModel) {
          currentModel.dispose();
        }
        modelRef.current = nextModel;
        isApplyingExternalRef.current = false;
        return;
      }

      if (currentModel.getValue() !== value) {
        isApplyingExternalRef.current = true;
        const viewState = editor.saveViewState();
        currentModel.setValue(value);
        if (viewState) {
          editor.restoreViewState(viewState);
        }
        isApplyingExternalRef.current = false;
      }
    }, [value, filePath]);

    useEffect(() => {
      const monaco = monacoRef.current;
      const model = modelRef.current;
      if (!monaco || !model) return;

      const activeNorm = (filePath ?? '').replace(/^\/+/, '');
      const markers: Monaco.editor.IMarkerData[] = diagnostics
        .filter((d) => {
          if (!d.file || d.file === 'Editor') return true;
          if (!activeNorm) return d.file.startsWith('__playground_user__');
          return d.file === activeNorm;
        })
        .map((d) => {
          const line = Math.max(1, Math.min(model.getLineCount(), d.line || 1));
          const maxCol = model.getLineMaxColumn(line);
          const startCol = Math.max(1, Math.min(maxCol, d.column || 1));
          return {
            severity:
              d.category === 'warning'
                ? monaco.MarkerSeverity.Warning
                : monaco.MarkerSeverity.Error,
            message: `TS${d.code}: ${d.message}`,
            startLineNumber: line,
            startColumn: startCol,
            endLineNumber: line,
            endColumn: maxCol,
            code: d.code ? `TS${d.code}` : undefined,
          };
        });

      monaco.editor.setModelMarkers(model, 'alpha-compiler', markers);
    }, [diagnostics, filePath, ready]);

    return (
      <div className="relative flex-1 w-full h-full min-h-[300px] bg-[#080D18]">
        <div
          ref={hostRef}
          className={`w-full h-full ${ready && !loadError ? 'block' : 'hidden'}`}
          aria-label="TypeScript Monaco code editor"
        />
        {(!ready || loadError) && (
          <textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            spellCheck={false}
            aria-label="TypeScript physics code editor"
            className="w-full h-full min-h-[300px] resize-none bg-[#080D18] py-3 px-3 font-mono text-[12px] leading-[1.6] text-slate-100 focus:outline-none overflow-auto whitespace-pre"
          />
        )}
      </div>
    );
  }
);

export default MonacoCodeEditor;
