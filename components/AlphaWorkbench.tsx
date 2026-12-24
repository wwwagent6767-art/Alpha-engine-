'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as ReactDOM from 'react-dom';
import * as ReactDOMClient from 'react-dom/client';
import * as ReactJsxRuntime from 'react/jsx-runtime';
import * as ReactJsxDevRuntime from 'react/jsx-dev-runtime';
import {
  Play,
  Pause,
  SkipForward,
  RotateCcw,
  Hand,
  Flame,
  Square,
  Circle,
  RectangleHorizontal,
  Hexagon,
  Link2,
  User,
  RefreshCw,
  Droplets,
  Grid3x3,
  Wind,
  Sparkles,
  FolderOpen,
  PanelLeftOpen,
  X,
  Download,
  Terminal,
  Monitor,
  Smartphone,
} from 'lucide-react';
import * as alphaRuntime from '@/lib/alpha';
import * as inkAndBonesRuntime from '@sero-ai/ink-and-bones';
import {
  AlphaGame,
  DEFAULT_DEBUG_OPTIONS,
  DebugRenderOptions,
  SimulationMetrics,
  World,
  WorldOrientationMode,
  alphaConsole,
  getSafeWorldMode,
} from '@/lib/alpha';
import { ALPHA_PRESETS, AlphaPreset } from '@/lib/alpha/presets';
import type { AssetFile } from '@/lib/file-explorer/types/AssetTypes';
import { projectAssetHub } from '@/lib/file-explorer/assets/ProjectAssetHub';
import { PathResolver } from '@/lib/file-explorer/filesystem/PathResolver';
import SimulationCanvas, { CanvasTool, SceneOverlayUI } from './SimulationCanvas';
import CodePlayground, { CompilerDiagnosticItem } from './CodePlayground';
import LawsPanel from './LawsPanel';
import ObjectsPanel from './ObjectsPanel';
import RigPanel from './RigPanel';
import SystemsPanel from './SystemsPanel';
import DevConsoleDrawer from './DevConsoleDrawer';
import ApiReferencePanel from './ApiReferencePanel';
import ProjectFilesSidebar from './ProjectFilesSidebar';
import { FileExplorer } from './FileExplorer/FileExplorer';
import ExportProjectModal from './ExportProjectModal';

type DeckTab = 'code' | 'assets' | 'laws' | 'rig' | 'systems' | 'objects' | 'api';

const BG_QUICK_SWATCHES = ['#0B111E', '#111827', '#1E1B4B', '#052E16', '#F8FAFC'];

const TOOL_ITEMS: Array<{ id: CanvasTool; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'drag', label: 'Drag', icon: Hand },
  { id: 'explode', label: 'Explode', icon: Flame },
  { id: 'box', label: 'Box', icon: Square },
  { id: 'circle', label: 'Circle', icon: Circle },
  { id: 'capsule', label: 'Capsule', icon: RectangleHorizontal },
  { id: 'polygon', label: 'Polygon', icon: Hexagon },
  { id: 'chain', label: 'Chain', icon: Link2 },
  { id: 'ragdoll', label: 'Ragdoll', icon: User },
  { id: 'spinner', label: 'Spinner', icon: RefreshCw },
  { id: 'soft_blob', label: 'Soft Blob', icon: Droplets },
  { id: 'soft_grid', label: 'Soft Grid', icon: Grid3x3 },
  { id: 'vortex', label: 'Vortex', icon: Wind },
  { id: 'particles', label: 'Particles', icon: Sparkles },
];

export default function AlphaWorkbench() {
  const initialPreset = ALPHA_PRESETS[0];
  const initialBuild = useMemo(() => {
    const b = initialPreset.build();
    alphaRuntime.ensureWorldCompatibility(b.world);
    return b;
  }, [initialPreset]);

  const [activePresetId, setActivePresetId] = useState<string>(initialPreset.id);
  const [activeFilePath, setActiveFilePath] = useState<string | null>(null);
  const [code, setCode] = useState<string>(initialPreset.code);
  const [world, setWorld] = useState<World>(() => {
    alphaRuntime.ensureWorldCompatibility(initialBuild.world);
    return initialBuild.world;
  });
  const [game, setGame] = useState<AlphaGame | null>(initialBuild.game ?? null);
  const [overlayUI, setOverlayUI] = useState<SceneOverlayUI>(null);
  const [metrics, setMetrics] = useState<SimulationMetrics>(() => initialBuild.world.getMetrics());

  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [timeScale, setTimeScale] = useState<number>(1);
  const [worldMode, setWorldMode] = useState<WorldOrientationMode>(() =>
    getSafeWorldMode(initialBuild.world)
  );
  const [projectAssetPaths, setProjectAssetPaths] = useState<string[]>(() =>
    projectAssetHub.listAssets().map((a) => a.relativePath)
  );
  const [stepTrigger, setStepTrigger] = useState<number>(0);
  const [tool, setTool] = useState<CanvasTool>('drag');
  const [deckTab, setDeckTab] = useState<DeckTab>('code');
  const [debugOptions, setDebugOptions] = useState<DebugRenderOptions>(DEFAULT_DEBUG_OPTIONS);
  const [showSidebar, setShowSidebar] = useState<boolean>(true);
  const [isAssetExplorerExpanded, setIsAssetExplorerExpanded] = useState<boolean>(false);
  const [explorerFocusPath, setExplorerFocusPath] = useState<string | null>(null);

  const [isCompiling, setIsCompiling] = useState<boolean>(false);
  const [diagnostics, setDiagnostics] = useState<CompilerDiagnosticItem[]>([]);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [lastCompileMs, setLastCompileMs] = useState<number | null>(null);
  const [executedFiles, setExecutedFiles] = useState<string[]>([]);
  const [assetImportCount, setAssetImportCount] = useState<number>(0);
  const [isSavingFile, setIsSavingFile] = useState<boolean>(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [isExportModalOpen, setIsExportModalOpen] = useState<boolean>(false);
  const [isConsoleOpen, setIsConsoleOpen] = useState<boolean>(false);
  const [consoleCounts, setConsoleCounts] = useState<{ warn: number; error: number }>({
    warn: 0,
    error: 0,
  });

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isCompilingRef = useRef<boolean>(false);

  // Hydrate persisted localStorage files/folders cleanly on client mount & subscribe asset paths for editor autocomplete
  useEffect(() => {
    const syncAssetPaths = () => {
      setProjectAssetPaths(projectAssetHub.listAssets().map((a) => a.relativePath));
    };
    const unsubRegistry = projectAssetHub.registry.subscribe(syncAssetPaths);
    projectAssetHub
      .hydrateFromStorage()
      .then(syncAssetPaths)
      .catch((err) => {
        alphaConsole.warn('Failed to hydrate persisted workspace', err);
      });
    return () => {
      unsubRegistry();
    };
  }, []);

  // Attach Alpha Developer Console to native console & global error handlers
  useEffect(() => {
    let active = true;
    alphaConsole.attachNativeConsole();
    alphaConsole.attachGlobalErrorHandlers();
    const unsub = alphaConsole.subscribe(() => {
      if (!active) return;
      const c = alphaConsole.getCounts();
      setConsoleCounts({ warn: c.warn, error: c.error });
    });
    queueMicrotask(() => {
      if (!active) return;
      const initC = alphaConsole.getCounts();
      setConsoleCounts({ warn: initC.warn, error: initC.error });
    });
    return () => {
      active = false;
      unsub();
      alphaConsole.detachGlobalErrorHandlers();
      alphaConsole.detachNativeConsole();
    };
  }, []);

  // Close fullscreen Asset Explorer on Escape
  useEffect(() => {
    if (!isAssetExplorerExpanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsAssetExplorerExpanded(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAssetExplorerExpanded]);

  // Clean up any pending debounced file save timer on unmount
  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
      if (saveFeedbackTimerRef.current) {
        clearTimeout(saveFeedbackTimerRef.current);
      }
    };
  }, []);

  const refreshMetrics = useCallback(() => {
    setMetrics(world.getMetrics());
    setWorldMode(getSafeWorldMode(world));
  }, [world]);

  const applyBuiltResult = useCallback(
    (built: { world: World; game?: AlphaGame; ui?: SceneOverlayUI }) => {
      alphaRuntime.stopAllAudio();
      alphaRuntime.ensureWorldCompatibility(built.world);
      built.world.setTimeScale(1);
      setTimeScale(1);
      setWorldMode(getSafeWorldMode(built.world));
      setWorld(built.world);
      setGame(built.game ?? null);
      setOverlayUI(built.ui ?? null);
      setMetrics(built.world.getMetrics());
      setIsPlaying(true);
    },
    []
  );

  const handleCodeChange = useCallback(
    (next: string) => {
      setCode(next);
      if (activeFilePath) {
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        const pathSnapshot = activeFilePath;
        saveTimerRef.current = setTimeout(() => {
          projectAssetHub.writeTextFile(pathSnapshot, next).catch((err) => {
            console.warn(`[Alpha Files] Failed to auto-save "${pathSnapshot}":`, err);
          });
        }, 250);
      }
    },
    [activeFilePath]
  );

  const handleSelectPreset = useCallback(
    (preset: AlphaPreset) => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      projectAssetHub.setActiveScriptDirectory('');
      setActiveFilePath(null);
      setActivePresetId(preset.id);
      setCode(preset.code);
      setDiagnostics([]);
      setRuntimeError(null);
      setLastCompileMs(null);
      setExecutedFiles([]);
      setAssetImportCount(0);
      const built = preset.build();
      applyBuiltResult(built);
    },
    [applyBuiltResult]
  );

  const handleCloseActiveFile = useCallback(() => {
    const preset = ALPHA_PRESETS.find((p) => p.id === activePresetId) ?? ALPHA_PRESETS[0];
    handleSelectPreset(preset);
  }, [activePresetId, handleSelectPreset]);

  const handleSaveFile = useCallback(
    async (targetRelativePath?: string): Promise<boolean> => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      const rawTarget = (targetRelativePath || activeFilePath || `virtual-root/${activePresetId || 'scene'}.ts`).trim();
      const targetPath = PathResolver.normalize(rawTarget);
      if (!targetPath) {
        setRuntimeError('Invalid file path for saving.');
        return false;
      }

      setIsSavingFile(true);
      setRuntimeError(null);
      try {
        await projectAssetHub.writeTextFile(targetPath, code);
        setActiveFilePath(targetPath);
        projectAssetHub.setActiveScriptDirectory(PathResolver.getParent(targetPath));
        setSaveFeedback(`Saved ${PathResolver.getFilename(targetPath)}`);
        if (saveFeedbackTimerRef.current) clearTimeout(saveFeedbackTimerRef.current);
        saveFeedbackTimerRef.current = setTimeout(() => setSaveFeedback(null), 2500);
        return true;
      } catch (err) {
        setRuntimeError(
          err instanceof Error ? err.message : `Failed to save "${targetPath}" to localStorage.`
        );
        return false;
      } finally {
        setIsSavingFile(false);
      }
    },
    [activeFilePath, activePresetId, code]
  );

  const handleCompileAndRun = useCallback(
    async (overrideEntryPath?: string, overrideCode?: string) => {
      if (isCompilingRef.current) return;
      isCompilingRef.current = true;
      setIsCompiling(true);
      setDiagnostics([]);
      setRuntimeError(null);
      const t0 = performance.now();

      const targetEntry = overrideEntryPath ?? activeFilePath ?? '__playground_user__.ts';
      const targetCode = overrideCode ?? code;

      try {
        if (activeFilePath && overrideEntryPath === undefined && saveTimerRef.current) {
          clearTimeout(saveTimerRef.current);
          saveTimerRef.current = null;
          await projectAssetHub.writeTextFile(activeFilePath, targetCode);
        }

        const { codeFiles, assetPaths } = await projectAssetHub.readAllProjectFiles();
        codeFiles[targetEntry] = targetCode;

        let res: Response | null = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            res = await fetch('/api/compile', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                code: targetCode,
                entryPath: targetEntry,
                files: codeFiles,
                assetPaths,
              }),
            });
            if (res.status !== 502 && res.status !== 503 && res.status !== 504) {
              break;
            }
          } catch (fetchErr) {
            if (attempt === 2) throw fetchErr;
          }
          await new Promise((r) => setTimeout(r, 250));
        }

        if (!res) {
          throw new Error('Unable to connect to compiler service.');
        }

        let data: {
          ok: boolean;
          diagnostics?: CompilerDiagnosticItem[];
          entryModule?: string;
          modules?: Record<string, string>;
          assetModules?: Record<string, string>;
          executedFiles?: string[];
          js?: string | null;
        };

        try {
          data = (await res.json()) as typeof data;
        } catch {
          const statusMsg =
            res.status === 502
              ? 'Compiler server is currently restarting or reloading. Please try running again in a few seconds.'
              : `Compiler request failed with status ${res.status}.`;
          data = {
            ok: false,
            diagnostics: [
              {
                line: 1,
                column: 1,
                code: res.status || 0,
                message: statusMsg,
                category: 'error',
              },
            ],
          };
        }

        if (!res.ok || !data.ok || (!data.modules && !data.js)) {
          setDiagnostics(
            data.diagnostics && data.diagnostics.length > 0
              ? data.diagnostics
              : [
                  {
                    line: 1,
                    column: 1,
                    code: res.status || 0,
                    message: `Compilation failed (HTTP ${res.status}).`,
                    category: 'error',
                  },
                ]
          );
          return;
        }

        const entryKey = data.entryModule ?? targetEntry;
        const compiledModules: Record<string, string> = data.modules ?? {
          [entryKey]: data.js ?? '',
        };
        const assetModules: Record<string, string> = data.assetModules ?? {};
        const moduleCache = new Map<string, { exports: Record<string, unknown> }>();

        const isUnsavedPlaygroundEntry = (p: string) =>
          p === '__playground_user__.ts' || p === '__playground_user__.tsx';

        // Point runtime string-path asset lookup at the executed script's folder
        const entryDir = isUnsavedPlaygroundEntry(entryKey) ? '' : PathResolver.getParent(entryKey);
        projectAssetHub.setActiveScriptDirectory(entryDir);

        const resolveCompiledKey = (rawSpec: string, fromModule: string): string | null => {
          const fromDir = isUnsavedPlaygroundEntry(fromModule) ? '' : PathResolver.getParent(fromModule);
          const candidate =
            rawSpec.startsWith('./') || rawSpec.startsWith('../')
              ? PathResolver.normalize(fromDir ? `${fromDir}/${rawSpec}` : rawSpec)
              : PathResolver.normalize(rawSpec);

          if (candidate in compiledModules) return candidate;

          const withoutJs = candidate.replace(/\.(mjs|cjs|jsx?)$/i, '');
          const exts = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json'];
          for (const ext of exts) {
            if (`${candidate}${ext}` in compiledModules) return `${candidate}${ext}`;
            if (`${withoutJs}${ext}` in compiledModules) return `${withoutJs}${ext}`;
          }
          for (const idx of ['/index.ts', '/index.tsx', '/index.js', '/index.jsx', '/index.mjs']) {
            if (`${candidate}${idx}` in compiledModules) return `${candidate}${idx}`;
          }
          return null;
        };

        const resolveAssetKey = (rawSpec: string, fromModule: string): string | null => {
          const fromDir = isUnsavedPlaygroundEntry(fromModule) ? '' : PathResolver.getParent(fromModule);
          const candidate =
            rawSpec.startsWith('./') || rawSpec.startsWith('../')
              ? PathResolver.normalize(fromDir ? `${fromDir}/${rawSpec}` : rawSpec)
              : PathResolver.normalize(rawSpec);

          if (candidate in assetModules) return assetModules[candidate];
          const lower = candidate.toLowerCase();
          for (const [key, val] of Object.entries(assetModules)) {
            if (key.toLowerCase() === lower) return val;
          }
          return null;
        };

        const loadModule = (modKey: string): Record<string, unknown> => {
          const cached = moduleCache.get(modKey);
          if (cached) return cached.exports;

          const source = compiledModules[modKey];
          if (typeof source !== 'string') {
            throw new Error(`Module "${modKey}" was not compiled in the active scope.`);
          }

          const exportsObj: Record<string, unknown> = {};
          const moduleObj: { exports: Record<string, unknown> } = { exports: exportsObj };
          moduleCache.set(modKey, moduleObj);

          const sandboxRequire = (modId: string) => {
            if (modId === 'alpha' || modId === '@/lib/alpha') {
              return alphaRuntime;
            }
            if (modId === 'ink-and-bones' || modId === '@sero-ai/ink-and-bones') {
              return inkAndBonesRuntime;
            }
            if (modId === 'react') {
              return { __esModule: true, default: React, ...React };
            }
            if (modId === 'react/jsx-runtime') {
              return ReactJsxRuntime;
            }
            if (modId === 'react/jsx-dev-runtime') {
              return ReactJsxDevRuntime;
            }
            if (modId === 'react-dom') {
              return { __esModule: true, default: ReactDOM, ...ReactDOM };
            }
            if (modId === 'react-dom/client') {
              return { __esModule: true, default: ReactDOMClient, ...ReactDOMClient };
            }
            const assetPath = resolveAssetKey(modId, modKey);
            if (assetPath) {
              return { __esModule: true, default: assetPath };
            }
            const targetKey = resolveCompiledKey(modId, modKey);
            if (targetKey) {
              return loadModule(targetKey);
            }
            throw new Error(
              `Cannot resolve import "${modId}" from "${modKey}". Make sure the file exists and the path/extension is correct.`
            );
          };

          const sandboxConsole: Console = Object.create(globalThis.console);
          sandboxConsole.log = (...args: unknown[]) => {
            alphaConsole.log(...args);
          };
          sandboxConsole.info = (...args: unknown[]) => {
            alphaConsole.info(...args);
          };
          sandboxConsole.debug = (...args: unknown[]) => {
            alphaConsole.debug(...args);
          };
          sandboxConsole.warn = (...args: unknown[]) => {
            alphaConsole.warn(...args);
          };
          sandboxConsole.error = (...args: unknown[]) => {
            alphaConsole.error(...args);
          };
          sandboxConsole.clear = () => {
            alphaConsole.clear();
          };

          const fn = new Function('require', 'exports', 'module', 'console', 'React', source);
          fn(sandboxRequire, exportsObj, moduleObj, sandboxConsole, React);
          return moduleObj.exports;
        };

        const modExports = loadModule(entryKey);

        let output: unknown = null;
        if (typeof modExports.build === 'function') {
          output = (modExports.build as () => unknown)();
        } else if (typeof modExports.default === 'function') {
          output = (modExports.default as () => unknown)();
        } else if (modExports.default instanceof World) {
          output = modExports.default;
        } else if (modExports.world instanceof World) {
          output = { world: modExports.world, game: modExports.game };
        }

        const exportedOverlay = (modExports.Overlay ??
          modExports.UI ??
          modExports.ui ??
          modExports.overlay ??
          null) as SceneOverlayUI;

        if (output instanceof World) {
          applyBuiltResult({ world: output, ui: exportedOverlay });
        } else if (
          output &&
          typeof output === 'object' &&
          'world' in output &&
          (output as { world: unknown }).world instanceof World
        ) {
          const typed = output as {
            world: World;
            game?: AlphaGame;
            ui?: SceneOverlayUI;
            overlay?: SceneOverlayUI;
            react?: SceneOverlayUI;
            component?: SceneOverlayUI;
            html?: SceneOverlayUI;
            dom?: SceneOverlayUI;
            element?: SceneOverlayUI;
          };
          const resolvedUI =
            typed.ui ??
            typed.overlay ??
            typed.react ??
            typed.component ??
            typed.html ??
            typed.dom ??
            typed.element ??
            exportedOverlay ??
            null;
          applyBuiltResult({ world: typed.world, game: typed.game, ui: resolvedUI });
        } else {
          setRuntimeError(
            'Your TypeScript/TSX module must export a build() function returning a World or { world, game, ui? }.'
          );
          setIsCompiling(false);
          return;
        }

        setExecutedFiles(data.executedFiles ?? [entryKey]);
        setAssetImportCount(Object.keys(assetModules).length);
        setLastCompileMs(performance.now() - t0);
      } catch (err) {
        alphaConsole.reportPhysicsError('runtime', err, 'Playground execution failed');
        setRuntimeError(err instanceof Error ? err.message : 'Execution failed.');
      } finally {
        isCompilingRef.current = false;
        setIsCompiling(false);
      }
    },
    [activeFilePath, applyBuiltResult, code]
  );

  const handleOpenProjectFile = useCallback(async (asset: AssetFile) => {
    try {
      const content = await projectAssetHub.readTextFile(asset.relativePath);
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      setActiveFilePath(asset.relativePath);
      setCode(content);
      setDiagnostics([]);
      setRuntimeError(null);
      setExecutedFiles([]);
      setAssetImportCount(0);
      setDeckTab('code');
      setIsAssetExplorerExpanded(false);
    } catch (err) {
      setRuntimeError(
        err instanceof Error ? err.message : `Failed to open "${asset.relativePath}".`
      );
    }
  }, []);

  const handleRunProjectFile = useCallback(
    async (asset: AssetFile) => {
      try {
        const content = await projectAssetHub.readTextFile(asset.relativePath);
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        setActiveFilePath(asset.relativePath);
        setCode(content);
        setDeckTab('code');
        setIsAssetExplorerExpanded(false);
        await handleCompileAndRun(asset.relativePath, content);
      } catch (err) {
        setRuntimeError(
          err instanceof Error ? err.message : `Failed to run "${asset.relativePath}".`
        );
      }
    },
    [handleCompileAndRun]
  );

  const handleInspectMedia = useCallback((asset: AssetFile) => {
    setExplorerFocusPath(asset.relativePath);
    setDeckTab('assets');
  }, []);

  const handleReset = useCallback(() => {
    if (game) {
      game.reset();
      setMetrics(world.getMetrics());
      return;
    }
    if (activeFilePath) {
      handleCompileAndRun(activeFilePath, code);
      return;
    }
    const preset = ALPHA_PRESETS.find((p) => p.id === activePresetId);
    if (preset) {
      const built = preset.build();
      applyBuiltResult(built);
    }
  }, [activeFilePath, activePresetId, applyBuiltResult, code, game, handleCompileAndRun, world]);

  const openPresetById = useCallback(
    (id: string) => {
      const preset = ALPHA_PRESETS.find((p) => p.id === id);
      if (preset) {
        handleSelectPreset(preset);
        setDeckTab('code');
      }
    },
    [handleSelectPreset]
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#0B111E] text-slate-100">
      {/* Top Navigation Bar — 3-Zone Contract */}
      <header className="h-14 border-b border-slate-800/90 px-6 flex items-center justify-between gap-6 shrink-0 bg-[#0D1424]">
        <a
          href="#"
          onClick={(e) => {
            e.preventDefault();
            setDeckTab('code');
          }}
          className="font-display text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0 flex items-center gap-2"
        >
          <span className="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block shadow-sm shadow-sky-400/50" />
          <span>Alpha 2D</span>
        </a>

        <nav className="hidden md:flex items-center gap-4 text-sm font-medium text-slate-400 overflow-x-auto">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              setDeckTab('code');
            }}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
              deckTab === 'code' &&
              activePresetId !== 'flappy_bird_game' &&
              activePresetId !== 'orbital_lander_game' &&
              activePresetId !== 'box2d_assemblies_lab'
                ? 'text-slate-100 border-b border-sky-400'
                : 'hover:text-slate-200'
            }`}
          >
            Playground
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              setDeckTab('laws');
            }}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
              deckTab === 'laws'
                ? 'text-slate-100 border-b border-sky-400'
                : 'hover:text-slate-200'
            }`}
          >
            Laws &amp; Forces
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              openPresetById('box2d_assemblies_lab');
            }}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
              activePresetId === 'box2d_assemblies_lab'
                ? 'text-slate-100 border-b border-sky-400'
                : 'hover:text-slate-200'
            }`}
          >
            Box2D Rover
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              openPresetById('rig_animation_studio');
              setDeckTab('rig');
            }}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
              activePresetId === 'rig_animation_studio'
                ? 'text-slate-100 border-b border-sky-400'
                : 'hover:text-slate-200'
            }`}
          >
            Rig Studio
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              openPresetById('flappy_bird_game');
            }}
            className={`py-1 px-2.5 rounded transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              activePresetId === 'flappy_bird_game'
                ? 'bg-amber-500/20 text-amber-300 font-semibold border border-amber-500/40'
                : 'text-amber-400/90 hover:text-amber-300 hover:bg-amber-500/10'
            }`}
          >
            <span>Flappy Bird</span>
            <span className="px-1.5 py-0.2 text-[10px] rounded bg-amber-500/30 text-amber-200 font-bold">2D Game</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              openPresetById('orbital_lander_game');
            }}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
              activePresetId === 'orbital_lander_game'
                ? 'text-slate-100 border-b border-sky-400'
                : 'hover:text-slate-200'
            }`}
          >
            Lunar Lander
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              setDeckTab('api');
            }}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
              deckTab === 'api'
                ? 'text-slate-100 border-b border-sky-400'
                : 'hover:text-slate-200'
            }`}
          >
            TypeScript API
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              setIsAssetExplorerExpanded(true);
            }}
            className="py-1 px-2.5 rounded transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 bg-slate-800/90 hover:bg-slate-700 text-cyan-300 border border-slate-700/80 text-xs font-medium"
            title="Open Fullscreen Project Asset Explorer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-cyan-400" />
            <span>Asset Explorer</span>
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              setIsExportModalOpen(true);
            }}
            title="Export standalone ZIP using Alpha as a bundled ./alpha-engine library dependency"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-200 hover:text-amber-100 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-amber-400" />
            <span>Export ZIP</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              handleCompileAndRun();
            }}
            disabled={isCompiling}
            className="px-4 py-2 rounded-md bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            {isCompiling ? 'Compiling…' : 'Compile & Run'}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              setIsConsoleOpen((v) => !v);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              isConsoleOpen
                ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
            }`}
            title="Toggle Developer Console"
          >
            <Terminal className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Console</span>
            {(consoleCounts.error > 0 || consoleCounts.warn > 0) && (
              <span
                className={`font-mono text-[10px] px-1 rounded ${
                  consoleCounts.error > 0
                    ? 'bg-rose-500/30 text-rose-200'
                    : 'bg-amber-500/30 text-amber-200'
                }`}
              >
                {consoleCounts.error > 0 ? consoleCounts.error : consoleCounts.warn}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Main Three-Zone Workbench: Project Files Sidebar + Simulation Stage + Code/Inspector Deck */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto p-3 lg:p-5 flex flex-col lg:flex-row gap-4 items-stretch min-h-0">
        {showSidebar && (
          <ProjectFilesSidebar
            activeFilePath={activeFilePath}
            onSelectFile={handleOpenProjectFile}
            onRunFile={handleRunProjectFile}
            onInspectMedia={handleInspectMedia}
            onOpenAssetExplorer={() => {
              setExplorerFocusPath(null);
              setIsAssetExplorerExpanded(true);
            }}
            onCollapse={() => setShowSidebar(false)}
          />
        )}

        {/* Center Zone: Interactive Simulation Stage */}
        <section className="flex-1 flex flex-col gap-3 min-w-0">
          {/* Header & Spawn Tools */}
          <div className="flex flex-col gap-2">
            <div className="flex items-start justify-between gap-3 min-w-0">
              <div className="min-w-0">
                <h1 className="font-display text-xl font-semibold text-slate-100 tracking-tight truncate">
                  {activeFilePath
                    ? PathResolver.getFilename(activeFilePath)
                    : game
                    ? game.title
                    : '2D TypeScript Physics Simulation'}
                </h1>
                <p className="text-xs text-slate-400 mt-0.5 truncate">
                  {activeFilePath
                    ? `Running scoped script: ${activeFilePath}`
                    : game
                    ? game.controlsHint
                    : 'Drag rigid bodies or soft-body nodes directly, or select an object tool to spawn into the world.'}
                </p>
              </div>
              {!showSidebar && (
                <button
                  type="button"
                  onClick={() => setShowSidebar(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-medium whitespace-nowrap shrink-0"
                  title="Show Project Files sidebar"
                >
                  <PanelLeftOpen className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Files</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 p-1 rounded-md border border-slate-800 bg-slate-900/70 overflow-x-auto">
              {TOOL_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = tool === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setTool(item.id);
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Canvas Stage */}
          <SimulationCanvas
            world={world}
            game={game}
            overlayUI={overlayUI}
            isPlaying={isPlaying}
            tool={tool}
            debugOptions={debugOptions}
            stepTrigger={stepTrigger}
            onMetricsUpdate={refreshMetrics}
          />

          {/* Playback & Vector Debug Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 py-2 border-b border-slate-800/80">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setIsPlaying((p) => !p);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium border border-slate-700 transition-colors whitespace-nowrap"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isPlaying ? 'Pause' : 'Play'}</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setIsPlaying(false);
                  setStepTrigger((n) => n + 1);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-medium border border-slate-800 transition-colors whitespace-nowrap"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span>Step</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleReset();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-medium border border-slate-800 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>

              <div className="flex items-center gap-0.5 p-0.5 bg-slate-900 border border-slate-800 rounded-md ml-1">
                {[0.25, 0.5, 1, 2].map((scale) => (
                  <button
                    key={scale}
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      world.setTimeScale(scale);
                      setTimeScale(scale);
                    }}
                    className={`px-2 py-1 rounded text-[11px] font-mono tabular-nums transition-colors ${
                      timeScale === scale
                        ? 'bg-slate-700 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {scale}x
                  </button>
                ))}
              </div>

              <div
                className="flex items-center gap-0.5 p-0.5 bg-slate-900 border border-slate-800 rounded-md ml-1"
                title="World orientation mode (world.setMode('landscape' | 'portrait'))"
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    world.setMode('landscape');
                    setWorldMode('landscape');
                  }}
                  aria-pressed={worldMode === 'landscape'}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                    worldMode === 'landscape'
                      ? 'bg-sky-500/25 text-sky-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Monitor className="w-3 h-3" />
                  <span>Landscape</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    world.setMode('portrait');
                    setWorldMode('portrait');
                  }}
                  aria-pressed={worldMode === 'portrait'}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                    worldMode === 'portrait'
                      ? 'bg-sky-500/25 text-sky-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Smartphone className="w-3 h-3" />
                  <span>Portrait</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
              {(
                [
                  ['showRigs', 'Rigs'],
                  ['showVelocities', 'Velocities'],
                  ['showContacts', 'Contacts'],
                  ['showAABBs', 'AABBs'],
                  ['showSoftStrain', 'Strain'],
                  ['showFluidDebug', 'Fluid'],
                  ['showDestructionDebug', 'Destruct'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(debugOptions[key])}
                    onChange={(e) => {
                      e.currentTarget.blur();
                      setDebugOptions((prev) => ({ ...prev, [key]: e.target.checked }));
                    }}
                    className="accent-sky-500 rounded"
                  />
                  <span>{label}</span>
                </label>
              ))}

              <div className="flex items-center gap-1 pl-2 border-l border-slate-800">
                <span className="text-[11px] text-slate-400 mr-0.5">BG</span>
                {BG_QUICK_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    title={`World BG ${hex}`}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      world.setBackgroundColor(hex);
                      refreshMetrics();
                    }}
                    style={{ backgroundColor: hex }}
                    className={`w-3.5 h-3.5 rounded-sm border ${
                      world.backgroundColor.toLowerCase() === hex.toLowerCase()
                        ? 'border-sky-400 scale-110'
                        : 'border-slate-600'
                    }`}
                  />
                ))}
                <input
                  type="color"
                  aria-label="World background color"
                  value={/^#[0-9a-fA-F]{6}$/.test(world.backgroundColor) ? world.backgroundColor : '#0B111E'}
                  onChange={(e) => {
                    world.setBackgroundColor(e.target.value);
                    refreshMetrics();
                  }}
                  className="w-5 h-5 rounded cursor-pointer bg-transparent border border-slate-700"
                />
              </div>
            </div>
          </div>

          {/* Live Physics Metrics Strip (Tabular Numerals, No Pill Badges) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4 pt-1">
            <MetricCell label="Sim Time" value={`${metrics.time.toFixed(2)} s`} />
            <MetricCell
              label="Bodies / Nodes"
              value={`${metrics.rigidBodyCount} / ${metrics.softNodeCount}`}
            />
            <MetricCell label="Particles" value={`${metrics.particleCount}`} />
            <MetricCell label="Collisions" value={`${metrics.activeCollisionCount}`} />
            <MetricCell label="Kinetic Energy" value={`${metrics.kineticEnergy.toFixed(1)} J`} />
            <MetricCell
              label="Soft Pressure"
              value={
                metrics.averageSoftPressure > 0
                  ? `${Math.round(metrics.averageSoftPressure)} Pa`
                  : `${metrics.lastStepMs.toFixed(2)} ms`
              }
            />
          </div>
        </section>

        {/* Right Zone: Control & TypeScript Deck */}
        <aside className="w-full lg:w-[370px] xl:w-[430px] shrink-0 flex flex-col rounded-lg border border-slate-800 bg-[#0F172A]/75 overflow-hidden min-h-[560px]">
          <div className="grid grid-cols-7 border-b border-slate-800 bg-slate-900/60">
            {(
              [
                ['code', 'Code'],
                ['assets', 'Assets'],
                ['rig', 'Rig'],
                ['systems', 'Systems'],
                ['laws', 'Laws'],
                ['objects', 'Objects'],
                ['api', 'API'],
              ] as const
            ).map(([tabId, label]) => (
              <button
                key={tabId}
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setDeckTab(tabId);
                }}
                className={`py-2.5 px-1 text-[11px] font-medium transition-colors whitespace-nowrap text-center ${
                  deckTab === tabId
                    ? 'text-sky-300 bg-slate-900 border-b-2 border-sky-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 p-4 overflow-y-auto min-h-0 flex flex-col">
            {deckTab === 'code' && (
              <CodePlayground
                presets={ALPHA_PRESETS}
                activePresetId={activePresetId}
                activeFilePath={activeFilePath}
                executedFiles={executedFiles}
                assetImportCount={assetImportCount}
                assetPaths={projectAssetPaths}
                code={code}
                onCodeChange={handleCodeChange}
                onSelectPreset={handleSelectPreset}
                onCloseFile={handleCloseActiveFile}
                onSaveFile={handleSaveFile}
                isSavingFile={isSavingFile}
                saveFeedback={saveFeedback}
                onCompileAndRun={() => handleCompileAndRun()}
                isCompiling={isCompiling}
                diagnostics={diagnostics}
                runtimeError={runtimeError}
                lastCompileMs={lastCompileMs}
              />
            )}

            {deckTab === 'assets' && (
              <div className="flex-1 min-h-[520px] flex flex-col -m-4 overflow-hidden rounded-b-lg">
                <FileExplorer
                  initialAssetPath={explorerFocusPath}
                  onOpenScript={handleOpenProjectFile}
                  onClose={() => setDeckTab('code')}
                />
              </div>
            )}

            {deckTab === 'rig' && (
              <RigPanel
                world={world}
                showRigs={debugOptions.showRigs}
                onToggleShowRigs={(val) =>
                  setDebugOptions((prev) => ({ ...prev, showRigs: val }))
                }
                onWorldMutated={refreshMetrics}
              />
            )}

            {deckTab === 'systems' && (
              <SystemsPanel world={world} onWorldMutated={refreshMetrics} />
            )}

            {deckTab === 'laws' && (
              <LawsPanel world={world} onWorldMutated={refreshMetrics} />
            )}

            {deckTab === 'objects' && (
              <ObjectsPanel world={world} onWorldMutated={refreshMetrics} />
            )}

            {deckTab === 'api' && <ApiReferencePanel />}
          </div>
        </aside>
      </main>

      {/* Fullscreen Asset Explorer Overlay with pinned Close header & Escape support */}
      {isAssetExplorerExpanded && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-slate-950"
          role="dialog"
          aria-modal="true"
          aria-label="Asset Explorer"
        >
          <div className="flex items-center justify-between gap-4 px-4 py-2 bg-[#0D1424] border-b border-slate-700 shrink-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 min-w-0">
              <FolderOpen className="w-4 h-4 text-cyan-400 shrink-0" />
              <span className="truncate">Project Asset Explorer — Import &amp; Preview Media</span>
            </div>
            <button
              type="button"
              onClick={() => setIsAssetExplorerExpanded(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-rose-500/20 hover:bg-rose-500/35 border border-rose-500/50 text-rose-100 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              <span>Close Explorer (Esc)</span>
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-hidden">
            <FileExplorer
              initialAssetPath={explorerFocusPath}
              onOpenScript={handleOpenProjectFile}
              onClose={() => setIsAssetExplorerExpanded(false)}
            />
          </div>
        </div>
      )}

      <ExportProjectModal
        open={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        activePresetId={activePresetId}
        activeFilePath={activeFilePath}
        code={code}
      />

      <DevConsoleDrawer open={isConsoleOpen} onClose={() => setIsConsoleOpen(false)} />
    </div>
  );
}

function MetricCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] text-slate-400 truncate">{label}</div>
      <div className="font-mono tabular-nums text-sm font-semibold text-slate-100 mt-0.5 truncate">
        {value}
      </div>
    </div>
  );
}
