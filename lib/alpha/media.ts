import { projectAssetHub, type ResolvedMediaAsset } from '../file-explorer/assets/ProjectAssetHub';
import type { AssetCategory, AssetFile } from '../file-explorer/types/AssetTypes';
import type { AudioPlayOptions } from './types';

export type { AssetCategory, AssetFile, ResolvedMediaAsset };

export interface AudioHandle {
  id: string;
  ref: string;
  stop: () => void;
  setVolume: (volume: number) => void;
  setRate: (rate: number) => void;
  isPlaying: () => boolean;
}

let assetBaseUrl = '';
let activeScriptDir = '';
const registeredStandaloneAssets = new Map<string, AssetFile & { url?: string }>();

/**
 * Configures the URL prefix used when resolving relative project asset paths.
 * Active in standalone exports and harmlessly stored inside the Playground.
 */
export function setAssetBaseUrl(baseUrl: string): void {
  assetBaseUrl = baseUrl;
}

/**
 * Sets the active script directory used to resolve relative `./` and `../` asset references.
 */
export function setActiveScriptDirectory(dir: string): void {
  activeScriptDir = dir.replace(/\\/g, '/').trim().replace(/^\/+/, '');
}

/**
 * Registers project asset paths for standalone exports.
 * Inside the Alpha Playground, assets are automatically synced via the Asset Explorer,
 * so this helper records metadata safely without overwriting Explorer files.
 */
export function registerAssets(
  entries: Array<string | (Partial<AssetFile> & { relativePath: string; url?: string })>,
  baseUrl?: string
): void {
  if (baseUrl !== undefined) {
    assetBaseUrl = baseUrl;
  }
  for (const item of entries) {
    const rawPath = typeof item === 'string' ? item : item.relativePath;
    const norm = rawPath.replace(/\\/g, '/').trim().replace(/^\/+/, '');
    if (!norm) continue;
    const parts = norm.split('/');
    const name = typeof item === 'string' ? parts[parts.length - 1] : (item.name ?? parts[parts.length - 1]);
    const dotIdx = name.lastIndexOf('.');
    const ext = typeof item === 'string'
      ? (dotIdx === -1 ? '' : name.slice(dotIdx + 1).toLowerCase())
      : (item.extension ?? (dotIdx === -1 ? '' : name.slice(dotIdx + 1).toLowerCase()));
    registeredStandaloneAssets.set(norm, {
      id: typeof item === 'string' ? norm : (item.id ?? norm),
      name,
      extension: ext,
      relativePath: norm,
      parentPath: parts.slice(0, -1).join('/'),
      mimeType: typeof item === 'string' ? 'application/octet-stream' : (item.mimeType ?? 'application/octet-stream'),
      size: typeof item === 'string' ? 0 : (item.size ?? 0),
      category: typeof item === 'string' ? 'other' : (item.category ?? 'other'),
      lastModified: typeof item === 'string' ? Date.now() : (item.lastModified ?? Date.now()),
      url: typeof item === 'string'
        ? (assetBaseUrl ? `${assetBaseUrl.replace(/\/+$/, '')}/${norm}` : `./${norm}`)
        : item.url,
    });
  }
}

/**
 * Clears manually registered standalone assets (does not remove Asset Explorer files).
 */
export function clearRegisteredAssets(): void {
  registeredStandaloneAssets.clear();
  activeScriptDir = '';
}

export function getAssetBaseUrl(): string {
  return assetBaseUrl;
}

export function getActiveScriptDirectory(): string {
  return activeScriptDir;
}

const activeAudioById = new Map<string, HTMLAudioElement>();
const activeAudioPool: HTMLAudioElement[] = [];
const lastPlayedAtByKey = new Map<string, number>();
const MAX_POLYPHONY = 18;
let nextAudioHandleId = 1;

function canUseHtmlAudio(): boolean {
  return typeof Audio !== 'undefined';
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/**
 * Resolves an Asset Explorer reference (ID, relative path like 'assets/sounds/coin.wav',
 * unique filename, or direct URL/data URI) into a playable/renderable URL.
 */
export function resolveAsset(ref: string): ResolvedMediaAsset {
  return projectAssetHub.resolveMedia(ref);
}

/**
 * Lists all assets available in the Asset Explorer, optionally filtered by category ('image' | 'audio' | 'code' | 'other').
 */
export function listAssets(category?: AssetCategory): AssetFile[] {
  return projectAssetHub.listAssets(category);
}

/**
 * Synchronously retrieves a cached HTMLImageElement for 60fps canvas rendering.
 * Starts loading automatically on first call.
 */
export function getImageSync(ref: string): HTMLImageElement | null {
  return projectAssetHub.getImage(ref);
}

/**
 * Asynchronously loads and caches an image from the Asset Explorer or a URL.
 */
export function loadImage(ref: string): Promise<HTMLImageElement | null> {
  return projectAssetHub.loadImage(ref);
}

/**
 * Preloads an audio file from the Asset Explorer so the first trigger plays without delay.
 */
export function preloadAudio(ref: string): ResolvedMediaAsset {
  const resolved = projectAssetHub.resolveMedia(ref);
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

/**
 * Plays an audio asset imported into the Asset Explorer (or a direct URL/data URI).
 * Includes per-sound cooldown throttling and polyphony capping so rapid physics collisions stay clean.
 */
export function playAudio(ref: string, options: AudioPlayOptions = {}): AudioHandle | null {
  if (!canUseHtmlAudio()) return null;

  const cooldownMs = options.cooldownMs ?? 60;
  const key = options.id ? `id:${options.id}` : `ref:${ref.trim().toLowerCase()}`;
  const now = nowMs();
  if (cooldownMs > 0 && !options.loop) {
    const prev = lastPlayedAtByKey.get(key) ?? -Infinity;
    if (now - prev < cooldownMs) {
      return null;
    }
  }

  const resolved = projectAssetHub.resolveMedia(ref);
  if (!resolved.ok || !resolved.url) {
    return null;
  }

  lastPlayedAtByKey.set(key, now);

  const handleId = options.id ?? `audio_${nextAudioHandleId++}`;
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

  // Enforce max polyphony by recycling the oldest non-looping sound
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
    if (activeAudioById.get(handleId) === el) {
      activeAudioById.delete(handleId);
    }
    const poolIdx = activeAudioPool.indexOf(el);
    if (poolIdx >= 0) activeAudioPool.splice(poolIdx, 1);
  };

  el.addEventListener('ended', cleanup);
  el.addEventListener('error', cleanup);

  try {
    const promise = el.play();
    if (promise && typeof promise.catch === 'function') {
      promise.catch(() => {
        // Gracefully swallow browser autoplay policy rejections until user interaction
        cleanup();
      });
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
      if (Number.isFinite(volume)) {
        el.volume = Math.max(0, Math.min(1, volume));
      }
    },
    setRate: (rate: number) => {
      if (Number.isFinite(rate)) {
        el.playbackRate = Math.max(0.25, Math.min(4, rate));
      }
    },
    isPlaying: () => !el.paused && !el.ended,
  };
}

/**
 * Stops a specific playing audio handle by its ID.
 */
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

/**
 * Stops all currently playing audio triggered by the simulation.
 */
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

/**
 * Convenient grouped helper matching the Playground API style.
 */
export const audio = {
  play: playAudio,
  stop: stopAudio,
  stopAll: stopAllAudio,
  preload: preloadAudio,
};
