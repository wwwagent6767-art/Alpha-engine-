import type { FileSystemAdapter, AssetFile } from '../types/AssetTypes';
import { PathResolver } from './PathResolver';
import { FileValidation } from './FileValidation';

export interface OperationResult {
  success: boolean;
  error?: string;
  affectedPaths: string[];
}

export class FileOperations {
  private adapter: FileSystemAdapter;

  constructor(adapter: FileSystemAdapter) {
    this.adapter = adapter;
  }

  public setAdapter(adapter: FileSystemAdapter): void {
    this.adapter = adapter;
  }

  /**
   * Safely create a new folder under a parent path.
   */
  async createFolder(parentPath: string, folderName: string): Promise<OperationResult> {
    const trimmed = (folderName || '').trim();
    const validation = PathResolver.validate(trimmed);
    if (!validation.valid) {
      return { success: false, error: validation.reason, affectedPaths: [] };
    }

    const normParent = PathResolver.normalize(parentPath);
    const targetPath = normParent ? `${normParent}/${trimmed}` : trimmed;

    try {
      await this.adapter.createDirectory(targetPath);
      return { success: true, affectedPaths: [targetPath] };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to create directory.',
        affectedPaths: [],
      };
    }
  }

  /**
   * Safely rename a file or directory.
   */
  async renameItem(path: string, newName: string): Promise<OperationResult> {
    const trimmed = (newName || '').trim();
    const validation = PathResolver.validate(trimmed);
    if (!validation.valid) {
      return { success: false, error: validation.reason, affectedPaths: [] };
    }

    const norm = PathResolver.normalize(path);
    const parent = PathResolver.getParent(norm);
    const targetPath = parent ? `${parent}/${trimmed}` : trimmed;

    try {
      await this.adapter.rename(norm, trimmed);
      return { success: true, affectedPaths: [norm, targetPath] };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to rename item.',
        affectedPaths: [],
      };
    }
  }

  /**
   * Safely move one or more items to a destination directory.
   */
  async moveItems(
    sourcePaths: string[],
    destinationParentPath: string
  ): Promise<OperationResult> {
    const normDest = PathResolver.normalize(destinationParentPath);
    const affected: string[] = [];
    const errors: string[] = [];

    for (const source of sourcePaths) {
      const normSource = PathResolver.normalize(source);
      // Prevent moving a folder into its own subtree
      if (normDest === normSource || normDest.startsWith(`${normSource}/`)) {
        errors.push(`Cannot move "${normSource}" into its own subfolder.`);
        continue;
      }

      try {
        await this.adapter.move(normSource, normDest);
        affected.push(normSource);
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `Failed to move "${normSource}"`);
      }
    }

    return {
      success: errors.length === 0,
      error: errors.length > 0 ? errors.join('; ') : undefined,
      affectedPaths: affected,
    };
  }

  /**
   * Safely delete one or more items.
   */
  async deleteItems(
    items: Array<{ path: string; isDirectory: boolean }>
  ): Promise<OperationResult> {
    const affected: string[] = [];
    const errors: string[] = [];

    for (const item of items) {
      const norm = PathResolver.normalize(item.path);
      try {
        await this.adapter.delete(norm, item.isDirectory);
        affected.push(norm);
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `Failed to delete "${norm}"`);
      }
    }

    return {
      success: errors.length === 0,
      error: errors.length > 0 ? errors.join('; ') : undefined,
      affectedPaths: affected,
    };
  }

  /**
   * Duplicate an existing file with an auto-incremented name.
   */
  async duplicateFile(sourcePath: string): Promise<OperationResult> {
    const norm = PathResolver.normalize(sourcePath);
    const parent = PathResolver.getParent(norm);
    const filename = PathResolver.getFilename(norm);
    const ext = PathResolver.getExtension(filename);
    const base = ext ? filename.slice(0, -(ext.length + 1)) : filename;

    try {
      const originalFile = await this.adapter.readFile(norm);
      const duplicateName = ext ? `${base} (copy).${ext}` : `${base} (copy)`;
      const newPath = parent ? `${parent}/${duplicateName}` : duplicateName;

      await this.adapter.writeFile(newPath, originalFile);
      return { success: true, affectedPaths: [newPath] };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to duplicate file.',
        affectedPaths: [],
      };
    }
  }

  /**
   * Write new text or code file.
   */
  async createTextFile(
    parentPath: string,
    filename: string,
    content: string
  ): Promise<OperationResult> {
    const trimmed = (filename || '').trim();
    const validation = PathResolver.validate(trimmed);
    if (!validation.valid) {
      return { success: false, error: validation.reason, affectedPaths: [] };
    }

    const normParent = PathResolver.normalize(parentPath);
    const targetPath = normParent ? `${normParent}/${trimmed}` : trimmed;

    try {
      await this.adapter.writeFile(targetPath, content);
      return { success: true, affectedPaths: [targetPath] };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to write text file.',
        affectedPaths: [],
      };
    }
  }
}
