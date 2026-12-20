import type { AssetFile, PathResolutionResult } from '../types/AssetTypes';

/**
 * Dedicated PathResolver for browser-based Game Engine File Explorer.
 *
 * Implements strict:
 * 1. Consistent forward-slash normalization
 * 2. Duplicate separator collapse
 * 3. Dot (.) and double-dot (..) relative resolution
 * 4. Root traversal escape prevention
 * 5. Folder-relative, project-relative, and absolute query resolution
 * 6. Filename-only lookup with mandatory AMBIGUITY DETECTION
 * 7. Asset ID lookup
 */
export class PathResolver {
  /** Illegal path characters for cross-platform browser safety */
  private static readonly ILLEGAL_CHARS = /[<>:"|?*\x00-\x1F]/;

  /**
   * Normalizes a path into a clean, forward-slash, root-relative path without leading or trailing slashes.
   * Handles duplicate slashes, '.' and '..'.
   * Example: 'assets//sounds/../sprites/./hero.png' -> 'assets/sprites/hero.png'
   */
  static normalize(rawPath: string): string {
    if (!rawPath || typeof rawPath !== 'string') return '';

    // Replace backslashes with forward slashes
    let sanitized = rawPath.replace(/\\/g, '/').trim();

    // Strip leading drive letters if present (e.g., 'C:/')
    sanitized = sanitized.replace(/^[a-zA-Z]:\/?/, '');

    // Strip leading slashes
    sanitized = sanitized.replace(/^\/+/, '');

    // Split on slash and filter empty segments (handles duplicate slashes)
    const segments = sanitized.split('/').filter(Boolean);
    const resolvedSegments: string[] = [];

    for (const segment of segments) {
      if (segment === '.') {
        // Current directory: no-op
        continue;
      }
      if (segment === '..') {
        // Parent directory traversal
        if (resolvedSegments.length > 0) {
          resolvedSegments.pop();
        }
        // If resolvedSegments is empty, drop '..' to prevent escaping project root
        continue;
      }
      resolvedSegments.push(segment);
    }

    return resolvedSegments.join('/');
  }

  /**
   * Joins path segments safely using normalized forward slashes.
   */
  static join(...segments: string[]): string {
    const raw = segments
      .filter((s) => typeof s === 'string' && s.length > 0)
      .join('/');
    return PathResolver.normalize(raw);
  }

  /**
   * Returns parent directory path without trailing slash.
   * e.g., 'assets/sounds/jump.wav' -> 'assets/sounds'
   *       'jump.wav' -> ''
   */
  static getParent(path: string): string {
    const normalized = PathResolver.normalize(path);
    const lastSlash = normalized.lastIndexOf('/');
    if (lastSlash < 0) return '';
    return normalized.slice(0, lastSlash);
  }

  /**
   * Extracts filename with extension from path.
   * e.g. 'assets/sounds/jump.wav' -> 'jump.wav'
   */
  static getFilename(path: string): string {
    const normalized = PathResolver.normalize(path);
    const lastSlash = normalized.lastIndexOf('/');
    if (lastSlash < 0) return normalized;
    return normalized.slice(lastSlash + 1);
  }

  /**
   * Extracts file extension in lowercase without dot.
   * e.g. 'jump.WAV' -> 'wav'
   */
  static getExtension(filenameOrPath: string): string {
    const name = PathResolver.getFilename(filenameOrPath);
    const lastDot = name.lastIndexOf('.');
    if (lastDot <= 0 || lastDot === name.length - 1) return '';
    return name.slice(lastDot + 1).toLowerCase();
  }

  /**
   * Validates if a filename or path contains illegal characters or invalid sequences.
   */
  static validate(pathOrFilename: string): { valid: boolean; reason?: string } {
    if (!pathOrFilename || pathOrFilename.trim().length === 0) {
      return { valid: false, reason: 'Path or filename cannot be empty.' };
    }
    if (pathOrFilename.includes('\0')) {
      return { valid: false, reason: 'Path contains forbidden null byte.' };
    }
    const filename = PathResolver.getFilename(pathOrFilename);
    if (PathResolver.ILLEGAL_CHARS.test(filename)) {
      return { valid: false, reason: `Filename "${filename}" contains invalid characters (<>:"|?*).` };
    }
    if (filename === '.' || filename === '..') {
      return { valid: false, reason: 'Filename cannot be "." or "..".' };
    }
    return { valid: true };
  }

  /**
   * Checks whether rawPath attempts to escape above the project root.
   */
  static isTraversalSafe(rawPath: string): boolean {
    const sanitized = rawPath.replace(/\\/g, '/').trim();
    const segments = sanitized.split('/').filter(Boolean);
    let depth = 0;
    for (const seg of segments) {
      if (seg === '.') continue;
      if (seg === '..') {
        depth--;
        if (depth < 0) return false;
      } else {
        depth++;
      }
    }
    return true;
  }

  /**
   * Resolves a reference (Asset ID, relative path, folder-relative path, or filename)
   * against the project's current directory and registered assets.
   *
   * Crucial rule: If multiple files share the filename (e.g. assets/sounds/jump.wav
   * and assets/effects/jump.wav), filename-only lookup MUST NOT silently pick one;
   * it must return ambiguityType: 'ambiguous_filename' with candidates.
   */
  static resolve(
    query: string,
    currentDirectory: string = '',
    assets: AssetFile[]
  ): PathResolutionResult {
    const trimmed = (query ?? '').trim();

    if (!trimmed) {
      return {
        success: false,
        ambiguityType: 'invalid_path',
        error: 'Path reference cannot be empty.',
        requestedPath: query,
      };
    }

    // 1. Direct Asset ID match
    const byId = assets.find((a) => a.id === trimmed);
    if (byId) {
      return {
        success: true,
        asset: byId,
        ambiguityType: 'none',
        requestedPath: query,
        resolvedPath: byId.relativePath,
      };
    }

    // Traversal safety check
    if (!PathResolver.isTraversalSafe(trimmed)) {
      return {
        success: false,
        ambiguityType: 'invalid_path',
        error: `Path traversal violation: reference "${trimmed}" attempts to navigate above the project root.`,
        requestedPath: query,
      };
    }

    const normQuery = PathResolver.normalize(trimmed);
    const normCurDir = PathResolver.normalize(currentDirectory);

    // 2. Exact Project-Relative Match (e.g. 'assets/sounds/jump.wav')
    const byProjectRel = assets.find((a) => a.relativePath === normQuery);
    if (byProjectRel) {
      return {
        success: true,
        asset: byProjectRel,
        ambiguityType: 'none',
        requestedPath: query,
        resolvedPath: byProjectRel.relativePath,
      };
    }

    // 3. Folder-Relative Match (from currentDirectory, e.g. from 'assets/sounds', 'jump.wav')
    if (normCurDir) {
      const folderRelPath = PathResolver.join(normCurDir, normQuery);
      const byFolderRel = assets.find((a) => a.relativePath === folderRelPath);
      if (byFolderRel) {
        return {
          success: true,
          asset: byFolderRel,
          ambiguityType: 'none',
          requestedPath: query,
          resolvedPath: byFolderRel.relativePath,
        };
      }
    }

    // 4. Filename-only lookup (e.g. 'jump.wav')
    // If the query contains no slash, check for matching filenames across all registered assets
    if (!normQuery.includes('/')) {
      const matching = assets.filter((a) => a.name.toLowerCase() === normQuery.toLowerCase());
      if (matching.length === 1) {
        return {
          success: true,
          asset: matching[0],
          ambiguityType: 'none',
          requestedPath: query,
          resolvedPath: matching[0].relativePath,
        };
      }
      if (matching.length > 1) {
        // AMBIGUITY: Multiple files with the same filename exist in different folders
        return {
          success: false,
          candidates: matching,
          ambiguityType: 'ambiguous_filename',
          error: `Ambiguous filename reference "${normQuery}": ${matching.length} matching files found in different directories. Please specify a relative path or select a candidate.`,
          requestedPath: query,
        };
      }
    }

    // 5. Case-insensitive project-relative fallback
    const byCaseInsensitive = assets.find(
      (a) => a.relativePath.toLowerCase() === normQuery.toLowerCase()
    );
    if (byCaseInsensitive) {
      return {
        success: true,
        asset: byCaseInsensitive,
        ambiguityType: 'none',
        requestedPath: query,
        resolvedPath: byCaseInsensitive.relativePath,
      };
    }

    return {
      success: false,
      ambiguityType: 'not_found',
      error: `File not found: "${query}" could not be resolved from current directory "${normCurDir || '/'}" or project root.`,
      requestedPath: query,
    };
  }
}
