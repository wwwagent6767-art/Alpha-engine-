import type { FileConflictResolution, FileConflictInfo } from '../types/AssetTypes';
import { PathResolver } from './PathResolver';
import { FileValidation } from './FileValidation';

export interface ImportCandidate {
  file: File;
  targetRelativePath: string;
}

export interface ImportResult {
  importedCount: number;
  skippedCount: number;
  errors: string[];
}

export class FileImporter {
  /**
   * Recursively extracts files from DataTransferItemList (drag-and-drop),
   * handling both individual files and nested dropped folders.
   */
  static async extractDroppedItems(
    dataTransfer: DataTransfer,
    targetDirectory = ''
  ): Promise<ImportCandidate[]> {
    const candidates: ImportCandidate[] = [];
    const items = dataTransfer.items;

    if (!items || items.length === 0) {
      // Fallback to standard files list
      for (let i = 0; i < dataTransfer.files.length; i++) {
        const file = dataTransfer.files[i];
        const sanitized = FileValidation.sanitizeName(file.name);
        const relPath = PathResolver.join(targetDirectory, sanitized);
        candidates.push({ file, targetRelativePath: relPath });
      }
      return candidates;
    }

    // Traverse directory tree via WebKit File System entries if available
    const queue: Array<{ entry: unknown; path: string }> = [];

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind !== 'file') continue;

      const webkitEntry = 'webkitGetAsEntry' in item ? (item as unknown as { webkitGetAsEntry(): unknown }).webkitGetAsEntry() : null;
      if (webkitEntry) {
        queue.push({ entry: webkitEntry, path: targetDirectory });
      } else {
        const file = item.getAsFile();
        if (file) {
          const sanitized = FileValidation.sanitizeName(file.name);
          const relPath = PathResolver.join(targetDirectory, sanitized);
          candidates.push({ file, targetRelativePath: relPath });
        }
      }
    }

    while (queue.length > 0) {
      const current = queue.shift()!;
      const entry = current.entry as {
        isFile?: boolean;
        isDirectory?: boolean;
        name: string;
        file?: (cb: (f: File) => void, err: (e: unknown) => void) => void;
        createReader?: () => { readEntries: (cb: (entries: unknown[]) => void, err: (e: unknown) => void) => void };
      };

      if (!entry) continue;

      if (entry.isFile && entry.file) {
        await new Promise<void>((resolve) => {
          entry.file!(
            (file) => {
              const sanitized = FileValidation.sanitizeName(file.name);
              const relPath = PathResolver.join(current.path, sanitized);
              candidates.push({ file, targetRelativePath: relPath });
              resolve();
            },
            () => resolve()
          );
        });
      } else if (entry.isDirectory && entry.createReader) {
        const reader = entry.createReader();
        const dirPath = PathResolver.join(current.path, FileValidation.sanitizeName(entry.name));

        const readAllEntries = async () => {
          return new Promise<unknown[]>((resolve) => {
            const batch: unknown[] = [];
            const readBatch = () => {
              reader.readEntries(
                (entries) => {
                  if (entries.length === 0) {
                    resolve(batch);
                  } else {
                    batch.push(...entries);
                    readBatch();
                  }
                },
                () => resolve(batch)
              );
            };
            readBatch();
          });
        };

        const subEntries = await readAllEntries();
        for (const sub of subEntries) {
          queue.push({ entry: sub, path: dirPath });
        }
      }
    }

    return candidates;
  }

  /**
   * Resolves target path for an incoming file considering existing files and conflict strategies.
   */
  static resolveConflict(
    targetPath: string,
    existingPaths: Set<string>,
    resolution: FileConflictResolution
  ): { finalPath: string | null; action: 'written' | 'skipped' } {
    const norm = PathResolver.normalize(targetPath);
    if (!existingPaths.has(norm)) {
      return { finalPath: norm, action: 'written' };
    }

    if (resolution === 'skip') {
      return { finalPath: null, action: 'skipped' };
    }

    if (resolution === 'overwrite') {
      return { finalPath: norm, action: 'written' };
    }

    // resolution === 'rename'
    const parent = PathResolver.getParent(norm);
    const filename = PathResolver.getFilename(norm);
    const ext = PathResolver.getExtension(filename);
    const base = ext ? filename.slice(0, -(ext.length + 1)) : filename;

    let counter = 1;
    let candidate = '';
    do {
      const candidateName = ext ? `${base} (${counter}).${ext}` : `${base} (${counter})`;
      candidate = parent ? `${parent}/${candidateName}` : candidateName;
      counter++;
    } while (existingPaths.has(candidate));

    return { finalPath: candidate, action: 'written' };
  }

  /**
   * Reads standard FileList from an `<input type="file">`
   */
  static fromFileList(files: FileList | File[], targetDirectory = ''): ImportCandidate[] {
    const candidates: ImportCandidate[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      // WebkitRelativePath preserves folder structure when webkitdirectory is active
      const relative = ('webkitRelativePath' in file && file.webkitRelativePath)
        ? (file as unknown as { webkitRelativePath: string }).webkitRelativePath
        : file.name;
      const sanitized = PathResolver.normalize(relative);
      const relPath = PathResolver.join(targetDirectory, sanitized);
      candidates.push({ file, targetRelativePath: relPath });
    }
    return candidates;
  }
}
