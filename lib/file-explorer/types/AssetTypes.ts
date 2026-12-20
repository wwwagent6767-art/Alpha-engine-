/**
 * Central type definitions for the Asset Explorer & Browser File Management System.
 * Strict TypeScript types with explicit boundaries and zero unnecessary any types.
 */

export type AssetCategory = 'image' | 'audio' | 'code' | 'other';

export interface AssetMetadata {
  /** Image width in pixels if known */
  width?: number;
  /** Image height in pixels if known */
  height?: number;
  /** Audio duration in seconds if known */
  duration?: number;
  /** Audio sample rate in Hz */
  sampleRate?: number;
  /** Audio channels count */
  channels?: number;
  /** Text line count for source files */
  lineCount?: number;
  /** Encoding or charset */
  encoding?: string;
  /** Arbitrary extra attributes */
  [key: string]: unknown;
}

export interface AssetFile {
  /** Stable unique ID for reference tracking */
  id: string;
  /** Base filename with extension (e.g., 'jump.wav') */
  name: string;
  /** Lowercase file extension without dot (e.g., 'wav', 'png') */
  extension: string;
  /** Project-relative path using forward slashes (e.g., 'assets/sounds/jump.wav') */
  relativePath: string;
  /** Parent directory path without trailing slash (e.g., 'assets/sounds', or '' for root) */
  parentPath: string;
  /** Detected or declared MIME type */
  mimeType: string;
  /** File size in bytes */
  size: number;
  /** High-level asset category for viewer selection */
  category: AssetCategory;
  /** Timestamp in milliseconds of last modification */
  lastModified: number;
  /** Native File System Access API handle if backed by local disk */
  handle?: FileSystemFileHandle;
  /** Cached Blob / File for in-memory virtual storage */
  blob?: Blob | File;
  /** Optional format-specific inspection metadata */
  metadata?: AssetMetadata;
}

export interface DirectoryNode {
  /** Stable unique node ID */
  id: string;
  /** Folder name (e.g., 'sounds') */
  name: string;
  /** Normalized project-relative path (e.g., 'assets/sounds', or '' for root) */
  path: string;
  /** Parent folder path or '' */
  parentPath: string;
  /** Sub-directories */
  children: DirectoryNode[];
  /** File IDs directly residing in this folder */
  fileIds: string[];
  /** UI expansion state */
  isExpanded?: boolean;
}

export interface ProjectFileReference {
  assetId: string;
  relativePath: string;
}

export type AmbiguityType = 'none' | 'ambiguous_filename' | 'not_found' | 'invalid_path';

export interface PathResolutionResult {
  /** Whether the path was unambiguously resolved */
  success: boolean;
  /** The single resolved asset when success is true */
  asset?: AssetFile;
  /** Candidate assets when multiple files share the same filename in different directories */
  candidates?: AssetFile[];
  /** Explanatory error or status message */
  error?: string;
  /** Detailed ambiguity classification */
  ambiguityType: AmbiguityType;
  /** The original query string passed to the resolver */
  requestedPath: string;
  /** Normalized path if partially or fully resolved */
  resolvedPath?: string;
}

export type FileConflictResolution = 'overwrite' | 'rename' | 'skip';

export interface FileConflictInfo {
  existingFile: AssetFile;
  incomingFile: File;
  targetPath: string;
}

export interface FileSystemAdapter {
  readonly id: string;
  readonly name: string;
  readonly isNative: boolean;
  readonly isReadOnly: boolean;

  /** Initialize adapter, request permissions if needed */
  initialize(): Promise<void>;

  /** List entries in a directory */
  listDirectory(path: string): Promise<{ files: AssetFile[]; directories: string[] }>;

  /** Read file content as standard web File */
  readFile(path: string): Promise<File>;

  /** Write file content */
  writeFile(path: string, data: Blob | string): Promise<void>;

  /** Create a directory */
  createDirectory(path: string): Promise<void>;

  /** Rename a file or directory */
  rename(path: string, newName: string): Promise<void>;

  /** Move a file or directory to a new parent folder */
  move(sourcePath: string, destinationParentPath: string): Promise<void>;

  /** Delete a file or directory */
  delete(path: string, isDirectory?: boolean): Promise<void>;

  /** Export / retrieve file blob for download */
  exportFile(path: string): Promise<Blob>;

  /** Export entire project/directory as a zip blob if supported */
  exportZipArchive?(): Promise<Blob>;
}

export type SortField = 'name' | 'extension' | 'size' | 'modified';
export type SortDirection = 'asc' | 'desc';
export type ViewMode = 'grid' | 'list';

export interface ExplorerFilterOptions {
  searchQuery?: string;
  category?: AssetCategory | 'all';
  extension?: string;
  minSize?: number;
  maxSize?: number;
}
