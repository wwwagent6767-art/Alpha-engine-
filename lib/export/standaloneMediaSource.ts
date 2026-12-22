/**
 * Returns the self-contained standalone `media.ts` source used inside exported
 * `alpha-engine` library packages so zero dependencies on the Playground's
 * React/FileExplorer AssetHub remain.
 */
export function getStandaloneMediaSource(): string {
  return `import type { AudioPlayOptions } from './types';

export type AssetCategory = 'image' | 'audio' | 'code' | 'other';

export interface AssetFile {
  id: string;
  name: string;
  extension: string;
  relativePath: string;
  parentPath: string;
  mimeType: string;
  size: number;
  category: AssetCategory;
  lastModified: number;
  url?: string;
}

export interface ResolvedMediaAsset {
  ok: boolean;
  ref: string;
  url: string | null;
  asset?: AssetFile;
  reason?: 'not_found' | 'ambiguous' | 'empty';
  candidates?: AssetFile[];
}

export interface AudioHandle {
  id: string;
  ref: string;
  stop: () => void;
  setVolume: (volume: number) => void;
  setRate: (rate: number) => void;
  isPlaying: () => boolean;
}

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico', 'avif']);
const AUDIO_EXTS = new Set(['wav', 'mp3', 'ogg', 'm4a', 'aac', 'flac', 'weba', 'webm', 'opus']);
const CODE_EXTS = new Set(['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'json']);
const DIRECT_URL_PREFIXES = ['http://', 'https://', 'data:', 'blob:', '/'];

function isDirectUrl(ref: string): boolean {
  const trimmed = ref.trim();
  return DIRECT_URL_PREFIXES.some((prefix) => trimmed.startsWith(prefix));
}

function normalizePosixSafe(raw: string): { path: string; escaped: boolean } {
  const cleaned = raw.replace(/\\\\/g, '/').trim().replace(/^\\/+/, '');
  const out: string[] = [];
  for (const seg of cleaned.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (out.length === 0) {
        return { path: '', escaped: true };
      }
      out.pop();
      continue;
    }
    if (seg.includes('\\0')) {
      return { path: '', escaped: true };
    }
    out.push(seg);
  }
  return { path: out.join('/'), escaped: false };
}

function normalizePosix(raw: string): string {
  return normalizePosixSafe(raw).path;
}

function getExt(path: string): string {
  const idx = path.lastIndexOf('.');
  if (idx === -1 || idx === path.length - 1) return '';
  return path.slice(idx + 1).toLowerCase();
}

function getBaseName(path: string): string {
  const idx = path.lastIndexOf('/');
  return idx === -1 ? path : path.slice(idx + 1);
}

function getParentPath(path: string): string {
  const idx = path.lastIndexOf('/');
  return idx === -1 ? '' : path.slice(0, idx);
}

function detectCategory(ext: string): AssetCategory {
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (AUDIO_EXTS.has(ext)) return 'audio';
  if (CODE_EXTS.has(ext)) return 'code';
  return 'other';
}

function detectMimeType(ext: string): string {
  switch (ext) {
    case 'png': return 'image/png';
    case 'jpg':
    case 'jpeg': return 'image/jpeg';
    case 'gif': return 'image/gif';
    case 'webp': return 'image/webp';
    case 'svg': return 'image/svg+xml';
    case 'bmp': return 'image/bmp';
    case 'ico': return 'image/x-icon';
    case 'avif': return 'image/avif';
    case 'wav': return 'audio/wav';
    case 'mp3': return 'audio/mpeg';
    case 'ogg': return 'audio/ogg';
    case 'm4a': return 'audio/mp4';
    case 'aac': return 'audio/aac';
    case 'flac': return 'audio/flac';
    case 'weba':
    case 'webm': return 'audio/webm';
    case 'opus': return 'audio/opus';
    case 'woff': return 'font/woff';
    case 'woff2': return 'font/woff2';
    case 'ttf': return 'font/ttf';
    case 'otf': return 'font/otf';
    case 'eot': return 'application/vnd.ms-fontobject';
    case 'json': return 'application/json';
    default: return 'application/octet-stream';
  }
}

function encodeAssetUrl(relPath: string, baseUrl: string): string {
  const encodedPath = relPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const cleanBase = baseUrl.replace(/\\/+$/, '');
  if (!cleanBase || cleanBase === '.') {
    return \`./\${encodedPath}\`;
  }
  return \`\${cleanBase}/\${encodedPath}\`;
}

// Standalone registry state
let assetBaseUrl = '.';
let activeScriptDir = '';
let hasRegisteredManifest = false;
const registeredAssets = new Map<string, AssetFile>();
const imageCache = new Map<string, { url: string; img: HTMLImageElement; loaded: boolean; failed: boolean }>();
const activeAudioById = new Map<string, HTMLAudioElement>();
const activeAudioPool: HTMLAudioElement[] = [];
const lastPlayedAtByKey = new Map<string, number>();
const MAX_POLYPHONY = 18;
let nextAudioHandleId = 1;

function canUseHtmlAudio(): boolean {
  return typeof Audio !== 'undefined';
}

function canUseHtmlImage(): boolean {
  return typeof Image !== 'undefined';
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/**
 * Configures the URL prefix used when resolving relative project asset paths in standalone apps.
 */
export function setAssetBaseUrl(baseUrl: string): void {
  assetBaseUrl = baseUrl;
}

/**
 * Sets the active script directory used to resolve relative \`./\` and \`../\` asset references.
 */
export function setActiveScriptDirectory(dir: string): void {
  activeScriptDir = normalizePosix(dir);
}

export function getAssetBaseUrl(): string {
  return assetBaseUrl;
}

export function getActiveScriptDirectory(): string {
  return activeScriptDir;
}

/**
 * Registers project asset paths (from \`alpha-assets-manifest.json\` or custom URLs)
 * so \`resolveAsset()\`, \`getImageSync()\`, \`playAudio()\`, and \`world.listAssets()\` work identically
 * outside the Alpha Playground.
 */
export function registerAssets(
  entries: Array<string | Partial<AssetFile> & { relativePath: string }>,
  baseUrl?: string
): void {
  hasRegisteredManifest = true;
  if (baseUrl !== undefined) {
    assetBaseUrl = baseUrl;
  }
  for (const item of entries) {
    const rawPath = typeof item === 'string' ? item : item.relativePath;
    const normCheck = normalizePosixSafe(rawPath);
    if (normCheck.escaped || !normCheck.path) continue;
    const norm = normCheck.path;
    const ext = typeof item === 'string' ? getExt(norm) : (item.extension ?? getExt(norm));
    const name = typeof item === 'string' ? getBaseName(norm) : (item.name ?? getBaseName(norm));
    const url =
      typeof item === 'string'
        ? encodeAssetUrl(norm, assetBaseUrl)
        : (item.url ?? encodeAssetUrl(norm, assetBaseUrl));
    const entry: AssetFile = {
      id: typeof item === 'string' ? norm : (item.id ?? norm),
      name,
      extension: ext,
      relativePath: norm,
      parentPath: getParentPath(norm),
      mimeType: typeof item === 'string' ? detectMimeType(ext) : (item.mimeType ?? detectMimeType(ext)),
      size: typeof item === 'string' ? 0 : (item.size ?? 0),
      category: typeof item === 'string' ? detectCategory(ext) : (item.category ?? detectCategory(ext)),
      lastModified: typeof item === 'string' ? Date.now() : (item.lastModified ?? Date.now()),
      url,
    };
    registeredAssets.set(norm, entry);
  }
}

export function clearRegisteredAssets(): void {
  hasRegisteredManifest = false;
  registeredAssets.clear();
  imageCache.clear();
}

export function resolveAsset(ref: string): ResolvedMediaAsset {
  const trimmed = (ref ?? '').trim();
  if (!trimmed) {
    return { ok: false, ref: trimmed, url: null, reason: 'empty' };
  }
  if (isDirectUrl(trimmed)) {
    return { ok: true, ref: trimmed, url: trimmed };
  }

  const candidateRaw =
    activeScriptDir && (trimmed.startsWith('./') || trimmed.startsWith('../'))
      ? \`\${activeScriptDir}/\${trimmed}\`
      : trimmed;
  const normResult = normalizePosixSafe(candidateRaw);
  if (normResult.escaped || !normResult.path) {
    return { ok: false, ref: trimmed, url: null, reason: 'not_found' };
  }
  const norm = normResult.path;

  const exact = registeredAssets.get(norm);
  if (exact) {
    return {
      ok: true,
      ref: trimmed,
      url: exact.url ?? encodeAssetUrl(exact.relativePath, assetBaseUrl),
      asset: exact,
    };
  }

  const lower = norm.toLowerCase();
  for (const asset of registeredAssets.values()) {
    if (asset.relativePath.toLowerCase() === lower || asset.id.toLowerCase() === lower) {
      return {
        ok: true,
        ref: trimmed,
        url: asset.url ?? encodeAssetUrl(asset.relativePath, assetBaseUrl),
        asset,
      };
    }
  }

  // Unique filename lookup (same behavior as Playground AssetRegistry)
  const targetName = getBaseName(norm).toLowerCase();
  const matches: AssetFile[] = [];
  for (const asset of registeredAssets.values()) {
    if (asset.name.toLowerCase() === targetName) {
      matches.push(asset);
    }
  }
  if (matches.length === 1) {
    const asset = matches[0];
    return {
      ok: true,
      ref: trimmed,
      url: asset.url ?? encodeAssetUrl(asset.relativePath, assetBaseUrl),
      asset,
    };
  }
  if (matches.length > 1) {
    return { ok: false, ref: trimmed, url: null, reason: 'ambiguous', candidates: matches };
  }

  // When an exported manifest was registered, report missing assets accurately
  if (hasRegisteredManifest) {
    return { ok: false, ref: trimmed, url: null, reason: 'not_found' };
  }

  // Library-only fallback before registerAssets() is called
  return {
    ok: true,
    ref: trimmed,
    url: encodeAssetUrl(norm, assetBaseUrl),
  };
}

export function listAssets(category?: AssetCategory): AssetFile[] {
  const all = Array.from(registeredAssets.values());
  if (!category) return all;
  return all.filter((a) => a.category === category);
}

export function getImageSync(ref: string): HTMLImageElement | null {
  if (!canUseHtmlImage()) return null;
  const resolved = resolveAsset(ref);
  if (!resolved.ok || !resolved.url) return null;

  const existing = imageCache.get(resolved.url);
  if (existing) {
    return existing.loaded && !existing.failed ? existing.img : null;
  }

  const img = new Image();
  img.crossOrigin = 'anonymous';
  const entry = { url: resolved.url, img, loaded: false, failed: false };
  imageCache.set(resolved.url, entry);

  img.onload = () => {
    entry.loaded = true;
    entry.failed = false;
  };
  img.onerror = () => {
    entry.failed = true;
  };
  img.src = resolved.url;

  return entry.loaded && !entry.failed ? img : null;
}

export function loadImage(ref: string): Promise<HTMLImageElement | null> {
  if (!canUseHtmlImage()) return Promise.resolve(null);
  const resolved = resolveAsset(ref);
  if (!resolved.ok || !resolved.url) return Promise.resolve(null);

  const existing = imageCache.get(resolved.url);
  if (existing) {
    if (existing.loaded) return Promise.resolve(existing.img);
    if (existing.failed) return Promise.resolve(null);
  }

  return new Promise((resolvePromise) => {
    const img = existing?.img ?? new Image();
    if (!existing) {
      img.crossOrigin = 'anonymous';
      imageCache.set(resolved.url!, { url: resolved.url!, img, loaded: false, failed: false });
      img.src = resolved.url!;
    }
    const onLoad = () => {
      const e = imageCache.get(resolved.url!);
      if (e) e.loaded = true;
      cleanup();
      resolvePromise(img);
    };
    const onError = () => {
      const e = imageCache.get(resolved.url!);
      if (e) e.failed = true;
      cleanup();
      resolvePromise(null);
    };
    const cleanup = () => {
      img.removeEventListener('load', onLoad);
      img.removeEventListener('error', onError);
    };
    img.addEventListener('load', onLoad);
    img.addEventListener('error', onError);
  });
}

export function preloadAudio(ref: string): ResolvedMediaAsset {
  const resolved = resolveAsset(ref);
  if (resolved.ok && resolved.url && canUseHtmlAudio()) {
    try {
      const el = new Audio();
      el.preload = 'auto';
      el.src = resolved.url;
      el.load();
    } catch {
      // Ignore preload errors in headless environments
    }
  }
  return resolved;
}

export function playAudio(ref: string, options: AudioPlayOptions = {}): AudioHandle | null {
  if (!canUseHtmlAudio()) return null;

  const cooldownMs = options.cooldownMs ?? 60;
  const key = options.id ? \`id:\${options.id}\` : \`ref:\${ref.trim().toLowerCase()}\`;
  const now = nowMs();
  if (cooldownMs > 0 && !options.loop) {
    const prev = lastPlayedAtByKey.get(key) ?? -Infinity;
    if (now - prev < cooldownMs) return null;
  }

  const resolved = resolveAsset(ref);
  if (!resolved.ok || !resolved.url) return null;

  lastPlayedAtByKey.set(key, now);

  const handleId = options.id ?? \`audio_\${nextAudioHandleId++}\`;
  if (options.id && activeAudioById.has(options.id)) {
    const existing = activeAudioById.get(options.id)!;
    try {
      existing.pause();
      existing.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudioById.delete(options.id);
  }

  if (activeAudioPool.length >= MAX_POLYPHONY) {
    const idx = activeAudioPool.findIndex((el) => !el.loop || el.paused || el.ended);
    if (idx >= 0) {
      const evicted = activeAudioPool.splice(idx, 1)[0];
      try {
        evicted.pause();
      } catch {
        // ignore
      }
    }
  }

  const safeVol = typeof options.volume === 'number' && Number.isFinite(options.volume) ? options.volume : 0.8;
  const safeRate = typeof options.rate === 'number' && Number.isFinite(options.rate) ? options.rate : 1.0;

  const el = new Audio(resolved.url);
  el.volume = Math.max(0, Math.min(1, safeVol));
  el.playbackRate = Math.max(0.25, Math.min(4, safeRate));
  el.loop = Boolean(options.loop);

  activeAudioById.set(handleId, el);
  activeAudioPool.push(el);

  const cleanup = () => {
    if (activeAudioById.get(handleId) === el) activeAudioById.delete(handleId);
    const poolIdx = activeAudioPool.indexOf(el);
    if (poolIdx >= 0) activeAudioPool.splice(poolIdx, 1);
  };

  el.addEventListener('ended', cleanup);
  el.addEventListener('error', cleanup);

  try {
    const promise = el.play();
    if (promise && typeof promise.catch === 'function') {
      promise.catch(() => cleanup());
    }
  } catch {
    cleanup();
    return null;
  }

  return {
    id: handleId,
    ref,
    stop: () => {
      try {
        el.pause();
        el.currentTime = 0;
      } catch {
        // ignore
      }
      cleanup();
    },
    setVolume: (volume: number) => {
      if (Number.isFinite(volume)) el.volume = Math.max(0, Math.min(1, volume));
    },
    setRate: (rate: number) => {
      if (Number.isFinite(rate)) el.playbackRate = Math.max(0.25, Math.min(4, rate));
    },
    isPlaying: () => !el.paused && !el.ended,
  };
}

export function stopAudio(id: string): boolean {
  const el = activeAudioById.get(id);
  if (!el) return false;
  try {
    el.pause();
    el.currentTime = 0;
  } catch {
    // ignore
  }
  activeAudioById.delete(id);
  const idx = activeAudioPool.indexOf(el);
  if (idx >= 0) activeAudioPool.splice(idx, 1);
  return true;
}

export function stopAllAudio(): void {
  for (const el of activeAudioById.values()) {
    try {
      el.pause();
      el.currentTime = 0;
    } catch {
      // ignore
    }
  }
  activeAudioById.clear();
  activeAudioPool.length = 0;
}

export const audio = {
  play: playAudio,
  stop: stopAudio,
  stopAll: stopAllAudio,
  preload: preloadAudio,
};
`;
}
