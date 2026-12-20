import type { AssetFile, FileSystemAdapter } from '../types/AssetTypes';
import { PathResolver } from './PathResolver';
import { FileValidation } from './FileValidation';

/**
 * FileSystemAdapter backed by the browser File System Access API (window.showDirectoryPicker).
 * Provides read/write access to user-selected local folders on Chrome, Edge, and supporting browsers.
 */
export class BrowserFileSystem implements FileSystemAdapter {
  readonly id = 'browser-fs';
  name = 'Local Directory';
  readonly isNative = true;
  readonly isReadOnly = false;

  private rootHandle: FileSystemDirectoryHandle | null = null;
  private fileHandles: Map<string, FileSystemFileHandle> = new Map();
  private dirHandles: Map<string, FileSystemDirectoryHandle> = new Map();

  constructor(rootHandle?: FileSystemDirectoryHandle) {
    if (rootHandle) {
      this.rootHandle = rootHandle;
      this.name = rootHandle.name;
    }
  }

  static isSupported(): boolean {
    return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
  }

  async initialize(): Promise<void> {
    if (!this.rootHandle && BrowserFileSystem.isSupported()) {
      // Pick directory if not already set
      this.rootHandle = await (window as unknown as { showDirectoryPicker(options?: { mode: string }): Promise<FileSystemDirectoryHandle> }).showDirectoryPicker({
        mode: 'readwrite',
      });
      this.name = this.rootHandle.name;
    }

    if (this.rootHandle) {
      await this.scanHandleTree(this.rootHandle, '');
    }
  }

  public setRootHandle(handle: FileSystemDirectoryHandle): void {
    this.rootHandle = handle;
    this.name = handle.name;
    this.fileHandles.clear();
    this.dirHandles.clear();
  }

  private async scanHandleTree(
    dirHandle: FileSystemDirectoryHandle,
    currentPath: string
  ): Promise<void> {
    this.dirHandles.set(currentPath, dirHandle);

    const handleWithEntries = dirHandle as unknown as {
      entries?: () => AsyncIterable<[string, FileSystemHandle]>;
    };

    if (typeof handleWithEntries.entries === 'function') {
      for await (const [name, handle] of handleWithEntries.entries()) {
        const childPath = currentPath ? `${currentPath}/${name}` : name;

        if (handle.kind === 'file') {
          this.fileHandles.set(childPath, handle as FileSystemFileHandle);
        } else if (handle.kind === 'directory') {
          await this.scanHandleTree(handle as FileSystemDirectoryHandle, childPath);
        }
      }
    }
  }

  private async getDirectoryHandleForPath(
    dirPath: string,
    create = false
  ): Promise<FileSystemDirectoryHandle> {
    if (!this.rootHandle) {
      throw new Error('No local folder is currently mounted.');
    }
    const norm = PathResolver.normalize(dirPath);
    if (!norm) return this.rootHandle;

    const segments = norm.split('/');
    let current = this.rootHandle;
    for (const segment of segments) {
      current = await current.getDirectoryHandle(segment, { create });
    }
    return current;
  }

  async listDirectory(path: string): Promise<{ files: AssetFile[]; directories: string[] }> {
    const norm = PathResolver.normalize(path);
    const dirHandle = await this.getDirectoryHandleForPath(norm);
    const files: AssetFile[] = [];
    const directories: string[] = [];

    const handleWithEntries = dirHandle as unknown as {
      entries?: () => AsyncIterable<[string, FileSystemHandle]>;
    };

    if (typeof handleWithEntries.entries === 'function') {
      for await (const [name, handle] of handleWithEntries.entries()) {
        const fullChildPath = norm ? `${norm}/${name}` : name;

        if (handle.kind === 'file') {
          const fileHandle = handle as FileSystemFileHandle;
          this.fileHandles.set(fullChildPath, fileHandle);
          const webFile = await fileHandle.getFile();
          const extension = PathResolver.getExtension(name);
          const mimeType = FileValidation.getMimeType(extension, webFile.type);
          const category = FileValidation.categorize(extension, mimeType);

          files.push({
            id: `file_${fullChildPath.replace(/[^a-zA-Z0-9]/g, '_')}`,
            name,
            extension,
            relativePath: fullChildPath,
            parentPath: norm,
            mimeType,
            size: webFile.size,
            category,
            lastModified: webFile.lastModified,
            handle: fileHandle,
            blob: webFile,
          });
        } else if (handle.kind === 'directory') {
          directories.push(fullChildPath);
          this.dirHandles.set(fullChildPath, handle as FileSystemDirectoryHandle);
        }
      }
    }

    return { files, directories: directories.sort() };
  }

  async readFile(path: string): Promise<File> {
    const norm = PathResolver.normalize(path);
    let handle = this.fileHandles.get(norm);
    if (!handle) {
      const parentPath = PathResolver.getParent(norm);
      const filename = PathResolver.getFilename(norm);
      const dirHandle = await this.getDirectoryHandleForPath(parentPath);
      handle = await dirHandle.getFileHandle(filename);
      this.fileHandles.set(norm, handle);
    }
    return handle.getFile();
  }

  async writeFile(path: string, data: Blob | string): Promise<void> {
    const norm = PathResolver.normalize(path);
    const parentPath = PathResolver.getParent(norm);
    const filename = PathResolver.getFilename(norm);
    const dirHandle = await this.getDirectoryHandleForPath(parentPath, true);
    const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
    this.fileHandles.set(norm, fileHandle);

    const writable = await (fileHandle as unknown as { createWritable(): Promise<FileSystemWritableFileStream> }).createWritable();
    await writable.write(data);
    await writable.close();
  }

  async createDirectory(path: string): Promise<void> {
    await this.getDirectoryHandleForPath(path, true);
  }

  async rename(path: string, newName: string): Promise<void> {
    const norm = PathResolver.normalize(path);
    const parentPath = PathResolver.getParent(norm);
    const parentHandle = await this.getDirectoryHandleForPath(parentPath);
    const filename = PathResolver.getFilename(norm);

    // Modern browsers support handle.move(newName)
    const handle = this.fileHandles.get(norm);
    if (handle && 'move' in handle) {
      await (handle as unknown as { move(target: string): Promise<void> }).move(newName);
      this.fileHandles.delete(norm);
      const newPath = parentPath ? `${parentPath}/${newName}` : newName;
      this.fileHandles.set(newPath, handle);
      return;
    }

    // Fallback: copy file content and delete old
    if (handle) {
      const file = await handle.getFile();
      const targetPath = parentPath ? `${parentPath}/${newName}` : newName;
      await this.writeFile(targetPath, file);
      await (parentHandle as unknown as { removeEntry(name: string): Promise<void> }).removeEntry(filename);
      this.fileHandles.delete(norm);
      return;
    }

    // For directories
    const dirHandle = this.dirHandles.get(norm);
    if (dirHandle && 'move' in dirHandle) {
      await (dirHandle as unknown as { move(target: string): Promise<void> }).move(newName);
      return;
    }

    throw new Error('Rename not supported by this browser version without handle.move()');
  }

  async move(sourcePath: string, destinationParentPath: string): Promise<void> {
    const normSource = PathResolver.normalize(sourcePath);
    const normDest = PathResolver.normalize(destinationParentPath);
    const filename = PathResolver.getFilename(normSource);
    const destDirHandle = await this.getDirectoryHandleForPath(normDest);

    const handle = this.fileHandles.get(normSource);
    if (handle && 'move' in handle) {
      await (handle as unknown as { move(destDir: FileSystemDirectoryHandle, newName?: string): Promise<void> }).move(destDirHandle, filename);
      this.fileHandles.delete(normSource);
      const newPath = normDest ? `${normDest}/${filename}` : filename;
      this.fileHandles.set(newPath, handle);
      return;
    }

    // Fallback copy & delete
    if (handle) {
      const file = await handle.getFile();
      const newPath = normDest ? `${normDest}/${filename}` : filename;
      await this.writeFile(newPath, file);
      const sourceParent = PathResolver.getParent(normSource);
      const sourceParentHandle = await this.getDirectoryHandleForPath(sourceParent);
      await (sourceParentHandle as unknown as { removeEntry(name: string): Promise<void> }).removeEntry(filename);
      this.fileHandles.delete(normSource);
      return;
    }

    throw new Error('Directory moving is not supported in current environment.');
  }

  async delete(path: string, isDirectory = false): Promise<void> {
    const norm = PathResolver.normalize(path);
    const parentPath = PathResolver.getParent(norm);
    const name = PathResolver.getFilename(norm);
    const parentHandle = await this.getDirectoryHandleForPath(parentPath);
    await (parentHandle as unknown as { removeEntry(name: string, options?: { recursive: boolean }): Promise<void> }).removeEntry(name, {
      recursive: isDirectory,
    });
    if (isDirectory) {
      this.dirHandles.delete(norm);
    } else {
      this.fileHandles.delete(norm);
    }
  }

  async exportFile(path: string): Promise<Blob> {
    const file = await this.readFile(path);
    return file;
  }
}
