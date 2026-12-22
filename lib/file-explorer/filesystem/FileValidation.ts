import type { AssetCategory } from '../types/AssetTypes';

const EXTENSION_MIME_MAP: Record<string, string> = {
  // Images
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  avif: 'image/avif',

  // Audio
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  weba: 'audio/webm',
  webm: 'audio/webm',
  opus: 'audio/opus',

  // Fonts
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  eot: 'application/vnd.ms-fontobject',

  // Source code / documents
  ts: 'text/typescript',
  tsx: 'text/typescript-jsx',
  js: 'text/javascript',
  mjs: 'text/javascript',
  cjs: 'text/javascript',
  json: 'application/json',
  html: 'text/html',
  htm: 'text/html',
  css: 'text/css',
  md: 'text/markdown',
  txt: 'text/plain',
  xml: 'application/xml',
  csv: 'text/csv',
};

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp', 'ico', 'avif']);
const AUDIO_EXTENSIONS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'weba', 'webm', 'opus']);
const CODE_EXTENSIONS = new Set([
  'ts',
  'tsx',
  'js',
  'mjs',
  'cjs',
  'json',
  'html',
  'htm',
  'css',
  'md',
  'txt',
  'xml',
  'csv',
]);

export class FileValidation {
  /**
   * Determine high-level category using both extension and MIME type.
   */
  static categorize(extension: string, mimeType?: string): AssetCategory {
    const ext = (extension || '').toLowerCase().replace(/^\./, '');
    const mime = (mimeType || '').toLowerCase();

    if (IMAGE_EXTENSIONS.has(ext) || mime.startsWith('image/')) {
      return 'image';
    }
    if (AUDIO_EXTENSIONS.has(ext) || mime.startsWith('audio/')) {
      return 'audio';
    }
    if (
      CODE_EXTENSIONS.has(ext) ||
      mime.startsWith('text/') ||
      mime === 'application/json' ||
      mime === 'application/javascript'
    ) {
      return 'code';
    }
    return 'other';
  }

  /**
   * Resolve best-effort MIME type from file extension and browser reported type.
   */
  static getMimeType(extension: string, browserType?: string): string {
    const ext = (extension || '').toLowerCase().replace(/^\./, '');
    if (browserType && browserType.length > 0) {
      return browserType;
    }
    return EXTENSION_MIME_MAP[ext] || 'application/octet-stream';
  }

  /**
   * Format bytes into human-readable string (B, KB, MB, GB).
   */
  static formatBytes(bytes: number, decimals = 1): string {
    if (bytes <= 0 || !Number.isFinite(bytes)) return '0 B';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    const safeIndex = Math.min(i, sizes.length - 1);
    const value = parseFloat((bytes / Math.pow(k, safeIndex)).toFixed(dm));
    return `${value} ${sizes[safeIndex]}`;
  }

  /**
   * Format last modified timestamp into readable date string.
   */
  static formatDate(timestamp: number): string {
    if (!timestamp || !Number.isFinite(timestamp)) return '—';
    try {
      const date = new Date(timestamp);
      return date.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '—';
    }
  }

  /**
   * Sanitize a candidate filename or folder name by removing illegal characters.
   */
  static sanitizeName(raw: string, fallback = 'untitled'): string {
    const cleaned = (raw || '')
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
      .trim();
    return cleaned.length > 0 ? cleaned : fallback;
  }
}
