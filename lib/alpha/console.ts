export type ConsoleLevel = 'log' | 'info' | 'debug' | 'warn' | 'error';

export type ConsoleSource =
  | 'app'
  | 'physics'
  | 'runtime'
  | 'destruction'
  | 'fluid'
  | 'nature'
  | 'compiler'
  | 'export'
  | 'native';

export interface ConsoleInspectedValue {
  type:
    | 'string'
    | 'number'
    | 'boolean'
    | 'undefined'
    | 'null'
    | 'symbol'
    | 'bigint'
    | 'function'
    | 'error'
    | 'array'
    | 'object'
    | 'map'
    | 'set'
    | 'date'
    | 'regexp'
    | 'circular'
    | 'truncated';
  summary: string;
  entries?: Array<{ key: string; value: ConsoleInspectedValue }>;
  stack?: string;
}

export interface ConsoleEntry {
  id: number;
  level: ConsoleLevel;
  source: ConsoleSource;
  timestamp: number;
  isoTime: string;
  message: string;
  args: ConsoleInspectedValue[];
  stack?: string;
  count: number;
}

export interface ConsoleFilter {
  levels?: ConsoleLevel[];
  source?: ConsoleSource | 'all';
  query?: string;
}

export interface AlphaConsoleOptions {
  maxEntries?: number;
  mirrorToNative?: boolean;
  collapseRepeats?: boolean;
}

const DEFAULT_MAX_ENTRIES = Number.POSITIVE_INFINITY;

function formatShortTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

/**
 * Safely inspects any JavaScript value (including circular graphs, Errors, Maps, Sets,
 * TypedArrays, and getters that throw) into a serializable tree for console UI display.
 */
export function inspectValue(
  value: unknown,
  maxDepth: number = 3,
  maxItems: number = 40,
  depth: number = 0,
  seen: WeakSet<object> = new WeakSet()
): ConsoleInspectedValue {
  if (value === null) return { type: 'null', summary: 'null' };
  const t = typeof value;
  if (t === 'undefined') return { type: 'undefined', summary: 'undefined' };
  if (t === 'string') {
    const s = value as string;
    const clipped = s.length > 500 ? `${s.slice(0, 500)}…` : s;
    return { type: 'string', summary: depth === 0 ? clipped : JSON.stringify(clipped) };
  }
  if (t === 'number') {
    const n = value as number;
    return { type: 'number', summary: Object.is(n, -0) ? '-0' : String(n) };
  }
  if (t === 'boolean') return { type: 'boolean', summary: String(value) };
  if (t === 'bigint') return { type: 'bigint', summary: `${String(value)}n` };
  if (t === 'symbol') return { type: 'symbol', summary: String(value) };
  if (t === 'function') {
    const fn = value as (...a: unknown[]) => unknown;
    return { type: 'function', summary: `[Function ${fn.name || 'anonymous'}]` };
  }

  const obj = value as object;
  if (seen.has(obj)) {
    return { type: 'circular', summary: '[Circular]' };
  }

  if (value instanceof Error) {
    return {
      type: 'error',
      summary: `${value.name || 'Error'}: ${value.message}`,
      stack: value.stack,
    };
  }
  if (value instanceof Date) {
    const iso = Number.isFinite(value.getTime()) ? value.toISOString() : 'Invalid Date';
    return { type: 'date', summary: `Date(${iso})` };
  }
  if (value instanceof RegExp) {
    return { type: 'regexp', summary: value.toString() };
  }

  if (depth >= maxDepth) {
    if (Array.isArray(value)) return { type: 'array', summary: `Array(${value.length})` };
    if (value instanceof Map) return { type: 'map', summary: `Map(${value.size})` };
    if (value instanceof Set) return { type: 'set', summary: `Set(${value.size})` };
    const ctorName = obj.constructor?.name || 'Object';
    return { type: 'truncated', summary: `[${ctorName}]` };
  }

  seen.add(obj);
  try {
    if (Array.isArray(value)) {
      const entries: Array<{ key: string; value: ConsoleInspectedValue }> = [];
      const limit = Math.min(value.length, maxItems);
      for (let i = 0; i < limit; i++) {
        entries.push({
          key: String(i),
          value: inspectValue(value[i], maxDepth, maxItems, depth + 1, seen),
        });
      }
      if (value.length > limit) {
        entries.push({
          key: '…',
          value: { type: 'truncated', summary: `+${value.length - limit} more items` },
        });
      }
      const preview =
        entries
          .slice(0, 4)
          .map((e) => e.value.summary)
          .join(', ') + (value.length > 4 ? ', …' : '');
      return {
        type: 'array',
        summary: `Array(${value.length}) [${preview}]`,
        entries,
      };
    }

    if (ArrayBuffer.isView(value) && !(value instanceof DataView)) {
      const arr = value as unknown as { length: number; [i: number]: number };
      const ctorName = obj.constructor?.name || 'TypedArray';
      const limit = Math.min(arr.length, maxItems);
      const entries: Array<{ key: string; value: ConsoleInspectedValue }> = [];
      for (let i = 0; i < limit; i++) {
        entries.push({ key: String(i), value: { type: 'number', summary: String(arr[i]) } });
      }
      if (arr.length > limit) {
        entries.push({
          key: '…',
          value: { type: 'truncated', summary: `+${arr.length - limit} more` },
        });
      }
      return {
        type: 'array',
        summary: `${ctorName}(${arr.length})`,
        entries,
      };
    }

    if (value instanceof Map) {
      const entries: Array<{ key: string; value: ConsoleInspectedValue }> = [];
      let i = 0;
      for (const [k, v] of value.entries()) {
        if (i >= maxItems) {
          entries.push({
            key: '…',
            value: { type: 'truncated', summary: `+${value.size - i} more entries` },
          });
          break;
        }
        entries.push({
          key: inspectValue(k, 1, 8, depth + 1, seen).summary,
          value: inspectValue(v, maxDepth, maxItems, depth + 1, seen),
        });
        i++;
      }
      return { type: 'map', summary: `Map(${value.size})`, entries };
    }

    if (value instanceof Set) {
      const entries: Array<{ key: string; value: ConsoleInspectedValue }> = [];
      let i = 0;
      for (const v of value.values()) {
        if (i >= maxItems) {
          entries.push({
            key: '…',
            value: { type: 'truncated', summary: `+${value.size - i} more items` },
          });
          break;
        }
        entries.push({
          key: String(i),
          value: inspectValue(v, maxDepth, maxItems, depth + 1, seen),
        });
        i++;
      }
      return { type: 'set', summary: `Set(${value.size})`, entries };
    }

    const keys = Object.keys(obj);
    const ctorName = obj.constructor?.name && obj.constructor.name !== 'Object' ? `${obj.constructor.name} ` : '';
    const entries: Array<{ key: string; value: ConsoleInspectedValue }> = [];
    const limit = Math.min(keys.length, maxItems);
    for (let i = 0; i < limit; i++) {
      const k = keys[i];
      let propVal: unknown;
      try {
        propVal = (obj as Record<string, unknown>)[k];
      } catch (err) {
        propVal = `[Thrown: ${err instanceof Error ? err.message : String(err)}]`;
      }
      entries.push({
        key: k,
        value: inspectValue(propVal, maxDepth, maxItems, depth + 1, seen),
      });
    }
    if (keys.length > limit) {
      entries.push({
        key: '…',
        value: { type: 'truncated', summary: `+${keys.length - limit} more keys` },
      });
    }
    const previewKeys = entries
      .slice(0, 3)
      .map((e) => `${e.key}: ${e.value.summary}`)
      .join(', ');
    return {
      type: 'object',
      summary: `${ctorName}{ ${previewKeys}${keys.length > 3 ? ', …' : ''} }`,
      entries,
    };
  } finally {
    seen.delete(obj);
  }
}

export class AlphaConsole {
  private entries: ConsoleEntry[] = [];
  private listeners = new Set<(entries: readonly ConsoleEntry[]) => void>();
  private nextId = 1;
  private maxEntries: number;
  private mirrorToNative: boolean;
  private collapseRepeats: boolean;

  private nativeMethods: Partial<Record<ConsoleLevel, (...args: unknown[]) => void>> | null = null;
  private isForwardingNative = false;
  private errorHandler: ((event: ErrorEvent) => void) | null = null;
  private rejectionHandler: ((event: PromiseRejectionEvent) => void) | null = null;

  constructor(options: AlphaConsoleOptions = {}) {
    this.maxEntries = this.clampMaxEntries(options.maxEntries ?? DEFAULT_MAX_ENTRIES);
    this.mirrorToNative = options.mirrorToNative ?? false;
    this.collapseRepeats = options.collapseRepeats ?? true;
  }

  private clampMaxEntries(limit: number): number {
    if (!Number.isFinite(limit) || limit <= 0) return Number.POSITIVE_INFINITY;
    return Math.max(1, Math.floor(limit));
  }

  getMaxEntries(): number {
    return this.maxEntries;
  }

  setMaxEntries(limit: number): void {
    this.maxEntries = this.clampMaxEntries(limit);
    if (Number.isFinite(this.maxEntries) && this.entries.length > this.maxEntries) {
      this.entries.splice(0, this.entries.length - this.maxEntries);
      this.notify();
    }
  }

  private push(
    level: ConsoleLevel,
    source: ConsoleSource,
    rawArgs: unknown[],
    explicitStack?: string
  ): ConsoleEntry {
    const inspected = rawArgs.map((arg) => inspectValue(arg));
    const message = inspected.map((item) => item.summary).join(' ');
    const stackFromArg = rawArgs.find((a): a is Error => a instanceof Error)?.stack;
    const stack =
      explicitStack ??
      stackFromArg ??
      (level === 'error' ? this.captureSyntheticStack() : undefined);

    const now = Date.now();
    const last = this.entries[this.entries.length - 1];
    if (
      this.collapseRepeats &&
      last &&
      last.level === level &&
      last.source === source &&
      last.message === message &&
      last.stack === stack
    ) {
      last.count += 1;
      last.timestamp = now;
      last.isoTime = formatShortTime(now);
      this.notify();
      return last;
    }

    const entry: ConsoleEntry = {
      id: this.nextId++,
      level,
      source,
      timestamp: now,
      isoTime: formatShortTime(now),
      message,
      args: inspected,
      stack,
      count: 1,
    };

    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.splice(0, this.entries.length - this.maxEntries);
    }

    if (this.mirrorToNative && !this.isForwardingNative) {
      const nativeFn = this.nativeMethods?.[level] ?? globalThis.console?.[level];
      if (typeof nativeFn === 'function') {
        this.isForwardingNative = true;
        try {
          nativeFn.apply(globalThis.console, rawArgs);
        } catch {
          // Ignore mirroring failures in restricted environments
        } finally {
          this.isForwardingNative = false;
        }
      }
    }

    this.notify();
    return entry;
  }

  private captureSyntheticStack(): string | undefined {
    try {
      const err = new Error();
      if (!err.stack) return undefined;
      const lines = err.stack.split('\n');
      return lines.slice(3).join('\n').trim() || undefined;
    } catch {
      return undefined;
    }
  }

  log(...args: unknown[]): ConsoleEntry {
    return this.push('log', 'app', args);
  }

  info(...args: unknown[]): ConsoleEntry {
    return this.push('info', 'app', args);
  }

  debug(...args: unknown[]): ConsoleEntry {
    return this.push('debug', 'app', args);
  }

  warn(...args: unknown[]): ConsoleEntry {
    return this.push('warn', 'app', args);
  }

  error(...args: unknown[]): ConsoleEntry {
    return this.push('error', 'app', args);
  }

  /**
   * Reports an error or warning from an engine subsystem (physics, fluid, destruction, nature, runtime).
   */
  report(
    source: ConsoleSource,
    level: ConsoleLevel,
    messageOrError: unknown,
    ...details: unknown[]
  ): ConsoleEntry {
    const args = details.length > 0 ? [messageOrError, ...details] : [messageOrError];
    const stack = messageOrError instanceof Error ? messageOrError.stack : undefined;
    return this.push(level, source, args, stack);
  }

  reportPhysicsError(source: ConsoleSource, error: unknown, context?: string): ConsoleEntry {
    if (error instanceof Error) {
      const msg = context ? `[${context}] ${error.message}` : error.message;
      return this.push('error', source, [msg, error], error.stack);
    }
    const text = context ? `[${context}] ${String(error)}` : String(error);
    return this.push('error', source, [text]);
  }

  getEntries(filter?: ConsoleFilter): ConsoleEntry[] {
    if (!filter) return this.entries.slice();
    const levelSet = filter.levels && filter.levels.length > 0 ? new Set(filter.levels) : null;
    const sourceFilter = filter.source && filter.source !== 'all' ? filter.source : null;
    const query = filter.query ? filter.query.trim().toLowerCase() : '';

    return this.entries.filter((entry) => {
      if (levelSet && !levelSet.has(entry.level)) return false;
      if (sourceFilter && entry.source !== sourceFilter) return false;
      if (query) {
        const hay = `${entry.message} ${entry.source} ${entry.level} ${entry.stack ?? ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }

  getCounts(): Record<ConsoleLevel, number> & { total: number } {
    const counts: Record<ConsoleLevel, number> & { total: number } = {
      log: 0,
      info: 0,
      debug: 0,
      warn: 0,
      error: 0,
      total: this.entries.length,
    };
    for (const e of this.entries) {
      counts[e.level] += e.count;
    }
    return counts;
  }

  clear(): void {
    if (this.entries.length === 0) return;
    this.entries.length = 0;
    this.notify();
  }

  subscribe(listener: (entries: readonly ConsoleEntry[]) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    if (this.listeners.size === 0) return;
    const snapshot = this.entries.slice();
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch {
        // Never allow a UI subscriber bug to break engine execution
      }
    }
  }

  /**
   * Hooks the global `console.{log,info,debug,warn,error}` methods so calls inside user scripts
   * appear in Alpha's Developer Console while still printing to the browser DevTools console.
   */
  attachNativeConsole(): void {
    if (this.nativeMethods || typeof globalThis.console === 'undefined') return;
    const c = globalThis.console;
    this.nativeMethods = {
      log: c.log.bind(c),
      info: c.info.bind(c),
      debug: c.debug.bind(c),
      warn: c.warn.bind(c),
      error: c.error.bind(c),
    };
    const levels: ConsoleLevel[] = ['log', 'info', 'debug', 'warn', 'error'];
    for (const level of levels) {
      const orig = this.nativeMethods[level]!;
      c[level] = (...args: unknown[]) => {
        if (!this.isForwardingNative) {
          this.isForwardingNative = true;
          try {
            this.push(level, 'native', args);
          } finally {
            this.isForwardingNative = false;
          }
        }
        orig(...args);
      };
    }
  }

  detachNativeConsole(): void {
    if (!this.nativeMethods || typeof globalThis.console === 'undefined') return;
    const c = globalThis.console;
    const levels: ConsoleLevel[] = ['log', 'info', 'debug', 'warn', 'error'];
    for (const level of levels) {
      const orig = this.nativeMethods[level];
      if (orig) c[level] = orig;
    }
    this.nativeMethods = null;
  }

  attachGlobalErrorHandlers(): void {
    if (typeof window === 'undefined') return;
    if (!this.errorHandler) {
      this.errorHandler = (event: ErrorEvent) => {
        const msg = event.message || String(event.error ?? 'Uncaught error');
        const loc = event.filename ? ` (${event.filename}:${event.lineno}:${event.colno})` : '';
        const stack = event.error instanceof Error ? event.error.stack : undefined;
        this.push('error', 'runtime', [`${msg}${loc}`], stack);
      };
      window.addEventListener('error', this.errorHandler);
    }
    if (!this.rejectionHandler) {
      this.rejectionHandler = (event: PromiseRejectionEvent) => {
        const reason = event.reason;
        const stack = reason instanceof Error ? reason.stack : undefined;
        this.push('error', 'runtime', ['Unhandled promise rejection:', reason], stack);
      };
      window.addEventListener('unhandledrejection', this.rejectionHandler);
    }
  }

  detachGlobalErrorHandlers(): void {
    if (typeof window === 'undefined') return;
    if (this.errorHandler) {
      window.removeEventListener('error', this.errorHandler);
      this.errorHandler = null;
    }
    if (this.rejectionHandler) {
      window.removeEventListener('unhandledrejection', this.rejectionHandler);
      this.rejectionHandler = null;
    }
  }

  /**
   * Returns a safe plain object matching standard console methods for injection into scripts.
   */
  toConsoleLike(): {
    log: (...args: unknown[]) => void;
    info: (...args: unknown[]) => void;
    debug: (...args: unknown[]) => void;
    warn: (...args: unknown[]) => void;
    error: (...args: unknown[]) => void;
    clear: () => void;
  } {
    return {
      log: (...args: unknown[]) => {
        this.log(...args);
      },
      info: (...args: unknown[]) => {
        this.info(...args);
      },
      debug: (...args: unknown[]) => {
        this.debug(...args);
      },
      warn: (...args: unknown[]) => {
        this.warn(...args);
      },
      error: (...args: unknown[]) => {
        this.error(...args);
      },
      clear: () => {
        this.clear();
      },
    };
  }

  destroy(): void {
    this.detachGlobalErrorHandlers();
    this.detachNativeConsole();
    this.listeners.clear();
  }
}

export function createConsole(options: AlphaConsoleOptions = {}): AlphaConsole {
  return new AlphaConsole(options);
}

/** Shared global Alpha Developer Console instance */
export const alphaConsole = new AlphaConsole({
  maxEntries: Number.POSITIVE_INFINITY,
  mirrorToNative: false,
});

export function installGlobalConsole(): AlphaConsole {
  alphaConsole.attachNativeConsole();
  alphaConsole.attachGlobalErrorHandlers();
  if (typeof globalThis !== 'undefined') {
    (globalThis as Record<string, unknown>).alphaConsole = alphaConsole;
  }
  return alphaConsole;
}
