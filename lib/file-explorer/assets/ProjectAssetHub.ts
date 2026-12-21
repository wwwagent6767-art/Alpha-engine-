import type {
  AssetCategory,
  AssetFile,
  FileSystemAdapter,
  PathResolutionResult,
} from '../types/AssetTypes';
import { VirtualFileSystem } from '../filesystem/VirtualFileSystem';
import { FileOperations } from '../filesystem/FileOperations';
import { PathResolver } from '../filesystem/PathResolver';
import { FileValidation } from '../filesystem/FileValidation';
import { AssetRegistry } from './AssetRegistry';

const SOURCE_FILE_EXTENSIONS = new Set(['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'json']);

export interface ResolvedMediaAsset {
  ok: boolean;
  ref: string;
  url: string | null;
  asset?: AssetFile;
  reason?: 'not_found' | 'ambiguous' | 'empty';
  candidates?: AssetFile[];
}

interface CachedImageEntry {
  url: string;
  img: HTMLImageElement;
  loaded: boolean;
  failed: boolean;
}

const DIRECT_URL_PREFIXES = ['http://', 'https://', 'data:', 'blob:', '/'];

function isDirectUrl(ref: string): boolean {
  const trimmed = ref.trim();
  return DIRECT_URL_PREFIXES.some((prefix) => trimmed.startsWith(prefix));
}

function canUseBrowserUrls(): boolean {
  return typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
}

function canUseHtmlImage(): boolean {
  return typeof Image !== 'undefined';
}

/**
 * Shared singleton bridging the Asset Explorer filesystem with the Alpha physics engine runtime.
 * All files imported or edited in the Asset Explorer are immediately available to simulation scripts.
 */
export class ProjectAssetHub {
  public readonly vfs: VirtualFileSystem;
  public readonly registry: AssetRegistry;
  public readonly ops: FileOperations;

  private activeAdapterType: 'virtual' | 'browser' = 'virtual';
  private activeScriptDir: string = '';
  private hydrationPromise: Promise<void> | null = null;
  private objectUrlCache = new Map<string, { url: string; blob: Blob }>();
  private imageCache = new Map<string, CachedImageEntry>();
  private warnedAmbiguous = new Set<string>();
  private warnedMissing = new Set<string>();
  private unsubscribeRegistry: () => void;

  constructor() {
    this.vfs = new VirtualFileSystem({ persist: true, autoHydrate: false });
    this.registry = new AssetRegistry(this.vfs);
    this.ops = new FileOperations(this.vfs);

    // Synchronously seed registry with initial virtual assets so frame-1 scripts resolve immediately
    this.seedFromVirtualSync();

    this.unsubscribeRegistry = this.registry.subscribe(() => {
      this.pruneStaleCaches();
    });
  }

  private seedFromVirtualSync(): void {
    const initialAssets = this.vfs.getAllFiles();
    for (const asset of initialAssets) {
      this.registry.registerAsset(asset, false);
    }
  }

  /**
   * Hydrates persisted files & folders from browser localStorage after client mount
   * so Next.js SSR markup matches initial client render with zero hydration mismatch.
   */
  public async hydrateFromStorage(): Promise<void> {
    if (this.activeAdapterType !== 'virtual') return;
    if (this.hydrationPromise) {
      return this.hydrationPromise;
    }
    this.hydrationPromise = (async () => {
      const changed = this.vfs.hydrateFromStorage();
      if (changed) {
        await this.registry.sync();
      }
    })();
    return this.hydrationPromise;
  }

  public getAdapterType(): 'virtual' | 'browser' {
    return this.activeAdapterType;
  }

  public setAdapter(adapter: FileSystemAdapter, type: 'virtual' | 'browser'): void {
    this.activeAdapterType = type;
    this.registry.setAdapter(adapter);
    this.ops.setAdapter(adapter);
    this.clearObjectUrls();
    this.warnedAmbiguous.clear();
    this.warnedMissing.clear();
  }

  public async resetToVirtual(): Promise<void> {
    this.setAdapter(this.vfs, 'virtual');
    this.vfs.hydrateFromStorage();
    await this.registry.sync();
  }

  public async resetStorageToDefault(): Promise<void> {
    this.vfs.resetStorageToDefault();
    this.setAdapter(this.vfs, 'virtual');
    await this.registry.sync();
  }

  public async sync(): Promise<void> {
    this.warnedMissing.clear();
    await this.hydrateFromStorage();
    await this.registry.sync();
  }

  public setActiveScriptDirectory(dir: string): void {
    this.activeScriptDir = PathResolver.normalize(dir);
  }

  public getActiveScriptDirectory(): string {
    return this.activeScriptDir;
  }

  /**
   * Lists assets currently registered in the Asset Explorer, optionally filtered by category.
   */
  public listAssets(category?: AssetCategory): AssetFile[] {
    const all = this.registry.getAllAssets();
    if (!category) return all;
    return all.filter((a) => a.category === category);
  }

  /**
   * Resolves an asset reference (Asset ID, relative path, unique filename, or direct URL/data URI).
   * Relative "./" and "../" references are evaluated against currentDirectory (or activeScriptDir)
   * so assets in sibling/parent folders inside the project root resolve cleanly.
   */
  public resolve(ref: string, currentDirectory?: string): PathResolutionResult | null {
    const trimmed = ref.trim();
    if (!trimmed) return null;
    if (isDirectUrl(trimmed)) return null;

    const effectiveDir = PathResolver.normalize(
      currentDirectory !== undefined ? currentDirectory : this.activeScriptDir
    );

    if (effectiveDir && (trimmed.startsWith('./') || trimmed.startsWith('../'))) {
      const combinedRaw = `${effectiveDir}/${trimmed}`;
      if (!PathResolver.isTraversalSafe(combinedRaw)) {
        return {
          success: false,
          ambiguityType: 'invalid_path',
          error: `Path traversal violation: reference "${trimmed}" escapes above project root from "${effectiveDir}".`,
          requestedPath: ref,
        };
      }
      const normalizedTarget = PathResolver.normalize(combinedRaw);
      return this.registry.resolve(normalizedTarget, effectiveDir);
    }

    return this.registry.resolve(trimmed, effectiveDir);
  }

  /**
   * Returns a usable browser URL for an AssetFile, creating and caching an object URL from its Blob.
   */
  public getObjectUrlForAsset(asset: AssetFile): string | null {
    const cached = this.objectUrlCache.get(asset.id);
    if (cached && (!asset.blob || cached.blob === asset.blob)) {
      return cached.url;
    }

    if (cached) {
      if (canUseBrowserUrls()) URL.revokeObjectURL(cached.url);
      this.objectUrlCache.delete(asset.id);
    }

    if (!asset.blob || !canUseBrowserUrls()) {
      return null;
    }

    const url = URL.createObjectURL(asset.blob);
    this.objectUrlCache.set(asset.id, { url, blob: asset.blob });
    return url;
  }

  /**
   * Resolves an asset reference to a playable/renderable URL (object URL for explorer files, or direct URL).
   */
  public resolveMedia(ref: string, currentDirectory?: string): ResolvedMediaAsset {
    const trimmed = (ref ?? '').trim();
    if (!trimmed) {
      return { ok: false, ref: trimmed, url: null, reason: 'empty' };
    }

    if (isDirectUrl(trimmed)) {
      return { ok: true, ref: trimmed, url: trimmed };
    }

    const res = this.resolve(trimmed, currentDirectory);
    if (!res) {
      return { ok: false, ref: trimmed, url: null, reason: 'empty' };
    }
    if (res.success && res.asset) {
      const url = this.getObjectUrlForAsset(res.asset);
      if (url) {
        return { ok: true, ref: trimmed, url, asset: res.asset };
      }
      // BrowserFileSystem assets may not have blob cached yet; trigger async preload
      this.preloadAssetBlob(res.asset);
      return { ok: false, ref: trimmed, url: null, asset: res.asset, reason: 'not_found' };
    }

    if (res.candidates && res.candidates.length > 0) {
      if (!this.warnedAmbiguous.has(trimmed)) {
        this.warnedAmbiguous.add(trimmed);
        const paths = res.candidates.map((c) => `"${c.relativePath}"`).join(', ');
        console.warn(
          `[Alpha Assets] Ambiguous asset name "${trimmed}". Specify a relative path: ${paths}`
        );
      }
      return {
        ok: false,
        ref: trimmed,
        url: null,
        reason: 'ambiguous',
        candidates: res.candidates,
      };
    }

    if (!this.warnedMissing.has(trimmed)) {
      this.warnedMissing.add(trimmed);
      console.warn(
        `[Alpha Assets] Asset "${trimmed}" was not found in the Asset Explorer. Import it or check its relative path.`
      );
    }
    return { ok: false, ref: trimmed, url: null, reason: 'not_found' };
  }

  /**
   * Reads a Blob lazily from the active adapter (e.g. BrowserFileSystem) and registers its object URL.
   */
  private preloadAssetBlob(asset: AssetFile): void {
    if (asset.blob) return;
    const adapter = this.registry.getAdapter();
    adapter
      .readFile(asset.relativePath)
      .then((file) => {
        asset.blob = file;
        this.getObjectUrlForAsset(asset);
      })
      .catch((err) => {
        console.warn(`[Alpha Assets] Failed to read "${asset.relativePath}":`, err);
      });
  }

  /**
   * Synchronous image getter for 60fps Canvas rendering. Starts loading automatically if not yet cached.
   */
  public getImage(ref: string): HTMLImageElement | null {
    if (!canUseHtmlImage()) return null;
    const resolved = this.resolveMedia(ref);
    if (!resolved.ok || !resolved.url) return null;

    const cacheKey = resolved.asset ? `${resolved.asset.id}:${resolved.url}` : resolved.url;
    const existing = this.imageCache.get(cacheKey);
    if (existing) {
      return existing.loaded && !existing.failed ? existing.img : null;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    const entry: CachedImageEntry = {
      url: resolved.url,
      img,
      loaded: false,
      failed: false,
    };
    this.imageCache.set(cacheKey, entry);

    img.onload = () => {
      entry.loaded = true;
      entry.failed = false;
    };
    img.onerror = () => {
      entry.failed = true;
      console.warn(`[Alpha Assets] Failed to decode image "${ref}".`);
    };
    img.src = resolved.url;

    return entry.loaded && !entry.failed ? img : null;
  }

  /**
   * Asynchronous image preloader returning the loaded HTMLImageElement.
   */
  public loadImage(ref: string): Promise<HTMLImageElement | null> {
    if (!canUseHtmlImage()) return Promise.resolve(null);
    const resolved = this.resolveMedia(ref);
    if (!resolved.ok || !resolved.url) return Promise.resolve(null);

    const cacheKey = resolved.asset ? `${resolved.asset.id}:${resolved.url}` : resolved.url;
    const existing = this.imageCache.get(cacheKey);
    if (existing) {
      if (existing.loaded) return Promise.resolve(existing.img);
      if (existing.failed) return Promise.resolve(null);
    }

    return new Promise((resolvePromise) => {
      const img = existing?.img ?? new Image();
      if (!existing) {
        img.crossOrigin = 'anonymous';
        const entry: CachedImageEntry = {
          url: resolved.url!,
          img,
          loaded: false,
          failed: false,
        };
        this.imageCache.set(cacheKey, entry);
        img.src = resolved.url!;
      }
      const onLoad = () => {
        const e = this.imageCache.get(cacheKey);
        if (e) e.loaded = true;
        cleanup();
        resolvePromise(img);
      };
      const onError = () => {
        const e = this.imageCache.get(cacheKey);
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

  /**
   * Programmatically imports browser File objects into the Asset Explorer and syncs immediately.
   */
  public async importFiles(files: File[] | FileList, targetDir: string = 'assets'): Promise<AssetFile[]> {
    const adapter = this.registry.getAdapter();
    const list = Array.from(files);
    const createdPaths: string[] = [];

    for (const file of list) {
      const cleanDir = targetDir.replace(/^\/+|\/+$/g, '');
      const relPath = cleanDir ? `${cleanDir}/${file.name}` : file.name;
      await adapter.writeFile(relPath, file);
      createdPaths.push(relPath);
    }

    await this.sync();
    return createdPaths
      .map((p) => this.registry.getAssetByPath(p))
      .filter((a): a is AssetFile => Boolean(a));
  }

  /**
   * Reads a project file's contents as UTF-8 text from the active adapter or cached Blob.
   */
  public async readTextFile(relativePath: string): Promise<string> {
    const norm = PathResolver.normalize(relativePath);
    const existing = this.registry.getAssetByPath(norm);
    if (existing?.blob) {
      return existing.blob.text();
    }
    const file = await this.registry.getAdapter().readFile(norm);
    if (existing) {
      existing.blob = file;
    }
    return file.text();
  }

  /**
   * Persists UTF-8 text content into the active filesystem adapter and syncs the registry.
   */
  public async writeTextFile(relativePath: string, content: string): Promise<void> {
    const norm = PathResolver.normalize(relativePath);
    const ext = PathResolver.getExtension(norm);
    const mimeType = FileValidation.getMimeType(ext);
    const blob = new Blob([content], { type: mimeType });
    await this.registry.getAdapter().writeFile(norm, blob);
    await this.registry.sync();
  }

  /**
   * Snapshots all project source/JSON files and all asset relative paths for scoped compilation.
   */
  public async readAllProjectFiles(): Promise<{
    codeFiles: Record<string, string>;
    assetPaths: string[];
  }> {
    const allAssets = this.registry.getAllAssets();
    const codeFiles: Record<string, string> = {};
    const assetPaths: string[] = [];

    for (const asset of allAssets) {
      const ext = (asset.extension || PathResolver.getExtension(asset.name)).toLowerCase();
      if (SOURCE_FILE_EXTENSIONS.has(ext)) {
        try {
          codeFiles[asset.relativePath] = await this.readTextFile(asset.relativePath);
        } catch {
          // Skip unreadable files rather than blocking compilation of unrelated folders
        }
      } else {
        assetPaths.push(asset.relativePath);
      }
    }

    return { codeFiles, assetPaths };
  }

  private pruneStaleCaches(): void {
    const activeIds = new Set(this.registry.getAllAssets().map((a) => a.id));
    for (const [id, entry] of this.objectUrlCache.entries()) {
      const current = this.registry.getAsset(id);
      if (!activeIds.has(id) || (current?.blob && current.blob !== entry.blob)) {
        if (canUseBrowserUrls()) URL.revokeObjectURL(entry.url);
        this.objectUrlCache.delete(id);
        for (const key of this.imageCache.keys()) {
          if (key.startsWith(`${id}:`)) {
            this.imageCache.delete(key);
          }
        }
      }
    }
  }

  private clearObjectUrls(): void {
    if (canUseBrowserUrls()) {
      for (const entry of this.objectUrlCache.values()) {
        URL.revokeObjectURL(entry.url);
      }
    }
    this.objectUrlCache.clear();
    this.imageCache.clear();
  }

  public dispose(): void {
    this.unsubscribeRegistry();
    this.clearObjectUrls();
  }
}

const GLOBAL_HUB_KEY = '__alphaProjectAssetHub';

function getOrCreateHub(): ProjectAssetHub {
  const g = globalThis as Record<string, unknown>;
  if (g[GLOBAL_HUB_KEY] instanceof ProjectAssetHub) {
    return g[GLOBAL_HUB_KEY] as ProjectAssetHub;
  }
  const hub = new ProjectAssetHub();
  g[GLOBAL_HUB_KEY] = hub;
  return hub;
}

export const projectAssetHub: ProjectAssetHub = getOrCreateHub();
