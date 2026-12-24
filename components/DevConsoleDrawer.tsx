'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Terminal,
  Trash2,
  X,
  Search,
  ChevronRight,
  ChevronDown,
  AlertTriangle,
  AlertCircle,
  Info,
  Bug,
} from 'lucide-react';
import {
  ConsoleEntry,
  ConsoleLevel,
  ConsoleSource,
  alphaConsole,
} from '@/lib/alpha/console';

interface DevConsoleDrawerProps {
  open: boolean;
  onClose: () => void;
}

const LEVELS: Array<{ id: ConsoleLevel; label: string; color: string; activeBg: string }> = [
  { id: 'log', label: 'Log', color: 'text-slate-300', activeBg: 'bg-slate-700/80 text-white' },
  { id: 'info', label: 'Info', color: 'text-sky-300', activeBg: 'bg-sky-500/20 text-sky-200 border-sky-500/40' },
  { id: 'debug', label: 'Debug', color: 'text-violet-300', activeBg: 'bg-violet-500/20 text-violet-200 border-violet-500/40' },
  { id: 'warn', label: 'Warn', color: 'text-amber-300', activeBg: 'bg-amber-500/20 text-amber-200 border-amber-500/40' },
  { id: 'error', label: 'Error', color: 'text-rose-300', activeBg: 'bg-rose-500/20 text-rose-200 border-rose-500/40' },
];

const SOURCES: Array<{ id: ConsoleSource | 'all'; label: string }> = [
  { id: 'all', label: 'All Sources' },
  { id: 'app', label: 'App' },
  { id: 'physics', label: 'Physics' },
  { id: 'runtime', label: 'Runtime' },
  { id: 'destruction', label: 'Destruction' },
  { id: 'fluid', label: 'Fluid' },
  { id: 'nature', label: 'Nature' },
  { id: 'compiler', label: 'Compiler' },
  { id: 'export', label: 'Export' },
  { id: 'native', label: 'Native' },
];

function formatTime(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const ms = String(d.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

function levelIcon(level: ConsoleLevel) {
  switch (level) {
    case 'error':
      return <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />;
    case 'warn':
      return <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
    case 'info':
      return <Info className="w-3.5 h-3.5 text-sky-400 shrink-0" />;
    case 'debug':
      return <Bug className="w-3.5 h-3.5 text-violet-400 shrink-0" />;
    default:
      return <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />;
  }
}

export default function DevConsoleDrawer({ open, onClose }: DevConsoleDrawerProps) {
  const [entries, setEntries] = useState<ConsoleEntry[]>(() => alphaConsole.getEntries());
  const [enabledLevels, setEnabledLevels] = useState<Set<ConsoleLevel>>(
    () => new Set<ConsoleLevel>(['log', 'info', 'debug', 'warn', 'error'])
  );
  const [source, setSource] = useState<ConsoleSource | 'all'>('all');
  const [search, setSearch] = useState('');
  const [maxEntries, setMaxEntries] = useState<number>(() => alphaConsole.getMaxEntries());
  const [expandedIds, setExpandedIds] = useState<Set<number>>(() => new Set());
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const sync = () => setEntries(alphaConsole.getEntries());
    sync();
    return alphaConsole.subscribe(sync);
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (!enabledLevels.has(entry.level)) return false;
      if (source !== 'all' && entry.source !== source) return false;
      if (!q) return true;
      return (
        entry.message.toLowerCase().includes(q) ||
        entry.source.toLowerCase().includes(q) ||
        entry.args.some((a) => a.summary.toLowerCase().includes(q)) ||
        (entry.stack ? entry.stack.toLowerCase().includes(q) : false)
      );
    });
  }, [entries, enabledLevels, source, search]);

  useEffect(() => {
    if (!open || !scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [filtered.length, open]);

  if (!open) return null;

  const counts = alphaConsole.getCounts();

  const toggleLevel = (lvl: ConsoleLevel) => {
    setEnabledLevels((prev) => {
      const next = new Set(prev);
      if (next.has(lvl)) {
        next.delete(lvl);
      } else {
        next.add(lvl);
      }
      return next;
    });
  };

  const toggleExpand = (id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  return (
    <section
      aria-label="Developer Console"
      className="fixed bottom-0 left-0 right-0 z-40 h-[280px] bg-[#0B111E] border-t border-slate-700/90 shadow-2xl flex flex-col font-mono text-[11px]"
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-[#0F172A] border-b border-slate-800 shrink-0">
        <div className="flex items-center gap-2">
          <Terminal className="w-3.5 h-3.5 text-cyan-400" />
          <span className="font-sans text-xs font-semibold text-slate-100">Developer Console</span>
          <div className="flex items-center gap-1 ml-1">
            {LEVELS.map((lvl) => {
              const active = enabledLevels.has(lvl.id);
              const count = counts[lvl.id] ?? 0;
              return (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => toggleLevel(lvl.id)}
                  className={`px-1.5 py-0.5 rounded border text-[10px] transition-colors ${
                    active
                      ? lvl.activeBg + ' border-slate-600'
                      : 'bg-slate-900/50 text-slate-500 border-slate-800 hover:text-slate-300'
                  }`}
                >
                  {lvl.label} ({count})
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={source}
            onChange={(e) => setSource(e.target.value as ConsoleSource | 'all')}
            className="bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-[10px] text-slate-200 font-sans"
          >
            {SOURCES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>

          <label className="relative flex items-center">
            <Search className="w-3 h-3 text-slate-500 absolute left-2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter logs..."
              className="pl-6 pr-2 py-0.5 w-36 sm:w-44 rounded bg-slate-900 border border-slate-700 text-[10px] text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
            />
          </label>

          <div className="hidden md:inline-flex items-center gap-1 text-[10px] text-slate-400 font-sans">
            <span>Max</span>
            <button
              type="button"
              onClick={() => {
                if (Number.isFinite(maxEntries)) {
                  setMaxEntries(Number.POSITIVE_INFINITY);
                  alphaConsole.setMaxEntries(Number.POSITIVE_INFINITY);
                } else {
                  setMaxEntries(500);
                  alphaConsole.setMaxEntries(500);
                }
              }}
              className={`px-1.5 py-0.5 rounded border text-[10px] ${
                !Number.isFinite(maxEntries)
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-slate-200'
              }`}
              title="Toggle unlimited console entries"
            >
              ∞
            </button>
            {Number.isFinite(maxEntries) && (
              <input
                type="number"
                min={1}
                step={50}
                value={maxEntries}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && v >= 0) {
                    const next = v === 0 ? Number.POSITIVE_INFINITY : v;
                    setMaxEntries(next);
                    alphaConsole.setMaxEntries(next);
                  }
                }}
                className="w-16 rounded bg-slate-900 border border-slate-700 px-1 py-0.5 text-[10px] text-slate-200"
              />
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              alphaConsole.clear();
              setExpandedIds(new Set());
            }}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[10px] font-sans"
            title="Clear console"
          >
            <Trash2 className="w-3 h-3" />
            Clear
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white"
            title="Close console"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Log Stream */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto divide-y divide-slate-800/70">
        {filtered.length === 0 ? (
          <div className="h-full flex items-center justify-center text-slate-500 font-sans text-xs">
            No console entries match the current filter.
          </div>
        ) : (
          filtered.map((entry) => {
            const hasDetails = entry.args.length > 0 || Boolean(entry.stack);
            const isExpanded = expandedIds.has(entry.id);
            const rowBg =
              entry.level === 'error'
                ? 'bg-rose-950/20 hover:bg-rose-950/35'
                : entry.level === 'warn'
                  ? 'bg-amber-950/15 hover:bg-amber-950/25'
                  : 'hover:bg-slate-900/60';
            const textColor =
              entry.level === 'error'
                ? 'text-rose-200'
                : entry.level === 'warn'
                  ? 'text-amber-200'
                  : entry.level === 'info'
                    ? 'text-sky-200'
                    : entry.level === 'debug'
                      ? 'text-violet-200'
                      : 'text-slate-200';

            return (
              <div key={entry.id} className={`px-3 py-1.5 ${rowBg}`}>
                <button
                  type="button"
                  onClick={() => hasDetails && toggleExpand(entry.id)}
                  className={`w-full flex items-start gap-2 text-left ${hasDetails ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  {hasDetails ? (
                    isExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                    )
                  ) : (
                    <span className="w-3.5 shrink-0" />
                  )}
                  <span className="mt-0.5">{levelIcon(entry.level)}</span>
                  <span className="text-slate-500 shrink-0 tabular-nums">
                    {formatTime(entry.timestamp)}
                  </span>
                  <span className="text-[10px] px-1 rounded bg-slate-800/80 text-slate-400 shrink-0">
                    {entry.source}
                  </span>
                  {entry.count > 1 && (
                    <span className="text-[10px] px-1 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 shrink-0 tabular-nums">
                      ×{entry.count}
                    </span>
                  )}
                  <span className={`flex-1 break-words whitespace-pre-wrap ${textColor}`}>
                    {entry.message}
                  </span>
                </button>

                {isExpanded && hasDetails && (
                  <div className="mt-1.5 ml-8 space-y-1.5 border-l-2 border-slate-700 pl-3">
                    {entry.args.length > 0 && (
                      <pre className="text-[10px] text-slate-300 whitespace-pre-wrap break-words bg-slate-950/70 p-2 rounded border border-slate-800">
                        {entry.args.map((a) => JSON.stringify(a, null, 2)).join('\n\n')}
                      </pre>
                    )}
                    {entry.stack && (
                      <pre className="text-[10px] text-rose-300/90 whitespace-pre-wrap break-words bg-rose-950/30 p-2 rounded border border-rose-900/50">
                        {entry.stack}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
