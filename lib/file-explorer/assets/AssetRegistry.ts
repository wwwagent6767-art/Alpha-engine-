import type {
  AssetFile,
  DirectoryNode,
  PathResolutionResult,
  FileSystemAdapter,
} from '../types/AssetTypes';
import { PathResolver } from '../filesystem/PathResolver';

export type AssetRegistryListener = () => void;

export class AssetRegistry {
  private adapter: FileSystemAdapter;
  private assetsById: Map<string, AssetFile> = new Map();
  private assetsByPath: Map<string, string> = new Map(); // relativePath -> id
  private assetsByName: Map<string, Set<string>> = new Map(); // lowercase filename -> Set<id>
  private knownDirectories: Set<string> = new Set(['']);
  private listeners: Set<AssetRegistryListener> = new Set();

  constructor(adapter: FileSystemAdapter) {
    this.adapter = adapter;
  }

  public setAdapter(adapter: FileSystemAdapter): void {
    this.adapter = adapter;
    this.clear();
  }

  public getAdapter(): FileSystemAdapter {
    return this.adapter;
  }

  public clear(): void {
    this.assetsById.clear();
    this.assetsByPath.clear();
    this.assetsByName.clear();
    this.knownDirectories.clear();
    this.knownDirectories.add('');
    this.notify();
  }

  public subscribe(listener: AssetRegistryListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch (err) {
        console.error('Error in AssetRegistry listener:', err);
      }
    }
  }

  /**
   * Rescans the active adapter's directory structure to synchronize state.
   */
  public async sync(): Promise<void> {
    const queue: string[] = [''];
    const visited = new Set<string>();
    const newAssets: AssetFile[] = [];
    const newDirs = new Set<string>(['']);

    while (queue.length > 0) {
      const currentDir = queue.shift()!;
      if (visited.has(currentDir)) continue;
      visited.add(currentDir);

      try {
        const { files, directories } = await this.adapter.listDirectory(currentDir);
        for (const file of files) {
          newAssets.push(file);
        }
        for (const dir of directories) {
          const norm = PathResolver.normalize(dir);
          newDirs.add(norm);
          if (!visited.has(norm)) {
            queue.push(norm);
          }
        }
      } catch (err) {
        console.warn(`Failed to list directory "${currentDir}":`, err);
      }
    }

    // Rebuild internal indices
    this.assetsById.clear();
    this.assetsByPath.clear();
    this.assetsByName.clear();
    this.knownDirectories = newDirs;

    for (const asset of newAssets) {
      this.registerAsset(asset, false);
    }

    this.notify();
  }

  /**
   * Directly register or update an asset in the registry.
   */
  public registerAsset(asset: AssetFile, shouldNotify = true): void {
    this.assetsById.set(asset.id, asset);
    this.assetsByPath.set(asset.relativePath, asset.id);

    const nameKey = asset.name.toLowerCase();
    let idSet = this.assetsByName.get(nameKey);
    if (!idSet) {
      idSet = new Set();
      this.assetsByName.set(nameKey, idSet);
    }
    idSet.add(asset.id);

    // Ensure parent directory is known
    let cur = asset.parentPath;
    while (cur) {
      this.knownDirectories.add(cur);
      cur = PathResolver.getParent(cur);
    }

    if (shouldNotify) this.notify();
  }

  /**
   * Unregister an asset by ID or path.
   */
  public unregisterAsset(idOrPath: string): void {
    let asset = this.assetsById.get(idOrPath);
    if (!asset) {
      const id = this.assetsByPath.get(idOrPath);
      if (id) asset = this.assetsById.get(id);
    }
    if (!asset) return;

    this.assetsById.delete(asset.id);
    this.assetsByPath.delete(asset.relativePath);
    const idSet = this.assetsByName.get(asset.name.toLowerCase());
    if (idSet) {
      idSet.delete(asset.id);
      if (idSet.size === 0) {
        this.assetsByName.delete(asset.name.toLowerCase());
      }
    }
    this.notify();
  }

  public getAsset(id: string): AssetFile | undefined {
    return this.assetsById.get(id);
  }

  public getAssetByPath(path: string): AssetFile | undefined {
    const norm = PathResolver.normalize(path);
    const id = this.assetsByPath.get(norm);
    return id ? this.assetsById.get(id) : undefined;
  }

  public getAllAssets(): AssetFile[] {
    return Array.from(this.assetsById.values());
  }

  public getAllDirectories(): string[] {
    return Array.from(this.knownDirectories).sort();
  }

  /**
   * Resolves any query (filename, relative path, folder-relative path, asset ID)
   * using PathResolver, returning explicit duplicate ambiguity if duplicate filenames exist.
   */
  public resolve(query: string, currentDirectory = ''): PathResolutionResult {
    return PathResolver.resolve(query, currentDirectory, this.getAllAssets());
  }

  /**
   * Returns list of assets in a specific directory.
   */
  public getAssetsInDirectory(dirPath: string): AssetFile[] {
    const norm = PathResolver.normalize(dirPath);
    const results: AssetFile[] = [];
    for (const asset of this.assetsById.values()) {
      if (asset.parentPath === norm) {
        results.push(asset);
      }
    }
    return results;
  }
}
