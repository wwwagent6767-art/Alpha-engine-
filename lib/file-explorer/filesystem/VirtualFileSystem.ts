import type { AssetFile, FileSystemAdapter } from '../types/AssetTypes';
import { PathResolver } from './PathResolver';
import { FileValidation } from './FileValidation';

export const REAL_ROOT_FOLDER = 'alpha-root';
export const VIRTUAL_ROOT_FOLDER = 'virtual-root';
export const DEFAULT_ROOT_STORAGE_KEY = 'alpha_engine_real_root_v1';

interface PersistedFileDescriptor {
  id: string;
  relativePath: string;
  mimeType: string;
  size: number;
  lastModified: number;
  encoding: 'utf8' | 'base64';
  payloadKey: string;
  metadata?: Record<string, unknown>;
}

interface PersistedRootManifest {
  version: 1;
  rootFolder: string;
  virtualRoot: string;
  directories: string[];
  deletedDefaults: string[];
  deletedDefaultDirs: string[];
  customFiles: Record<string, PersistedFileDescriptor>;
}

export interface VirtualFileSystemOptions {
  persist?: boolean;
  storageKey?: string;
  autoHydrate?: boolean;
}

const TEXT_EXTENSIONS = new Set([
  'ts',
  'tsx',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'json',
  'svg',
  'md',
  'txt',
  'css',
  'html',
  'htm',
  'xml',
  'csv',
]);

function isTextPersistedFile(extension: string, mimeType: string): boolean {
  const ext = (extension || '').toLowerCase();
  const mime = (mimeType || '').toLowerCase();
  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'image/svg+xml' ||
    mime === 'application/javascript' ||
    mime === 'application/xml'
  ) {
    return true;
  }
  return TEXT_EXTENSIONS.has(ext);
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToUint8(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function getLocalStorageSafe(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      const candidate = (globalThis as { localStorage?: Storage }).localStorage;
      if (candidate && typeof candidate.getItem === 'function' && typeof candidate.setItem === 'function') {
        return candidate;
      }
    }
  } catch {
    // Ignore storage access errors (private browsing, sandboxed iframes, etc.)
  }
  return null;
}

/**
 * Generates an in-memory 16-bit PCM WAV Blob with procedural tones (e.g., sine jump, coin chirp, explosion, laser).
 * This ensures the AudioViewer and Web Audio API waveform renderer have 100% valid audio data out-of-the-box.
 */
export function generateSyntheticWavBlob(
  type: 'jump' | 'coin' | 'explosion' | 'laser' | 'hit' | 'ambient'
): Blob {
  const sampleRate = 22050;
  let duration = 0.35;
  if (type === 'explosion') duration = 0.6;
  if (type === 'ambient') duration = 1.2;
  const numSamples = Math.floor(sampleRate * duration);

  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  // Helper to write ASCII strings
  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  // RIFF identifier
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, 'WAVE');

  // fmt sub-chunk
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // Subchunk1Size (16 for PCM)
  view.setUint16(20, 1, true); // AudioFormat (1 for PCM)
  view.setUint16(22, 1, true); // NumChannels (1 = mono)
  view.setUint32(24, sampleRate, true); // SampleRate
  view.setUint32(28, sampleRate * 2, true); // ByteRate (SampleRate * NumChannels * BitsPerSample/8)
  view.setUint16(32, 2, true); // BlockAlign (NumChannels * BitsPerSample/8)
  view.setUint16(34, 16, true); // BitsPerSample (16)

  // data sub-chunk
  writeString(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  // Write audio waveform samples
  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;

    switch (type) {
      case 'jump': {
        // Pitch rises smoothly from 260Hz to 640Hz
        const freq = 260 + 380 * (t / duration);
        const envelope = Math.max(0, 1 - t / duration);
        sample = Math.sin(2 * Math.PI * freq * t) * envelope;
        break;
      }
      case 'coin': {
        // High 2-tone chime: 987Hz (B5) then 1318Hz (E6)
        const freq = t < duration * 0.4 ? 987 : 1318;
        const envelope = Math.exp(-t * 6);
        sample = (Math.sin(2 * Math.PI * freq * t) + 0.3 * Math.sin(4 * Math.PI * freq * t)) * envelope;
        break;
      }
      case 'laser': {
        // Fast pitch drop from 1200Hz down to 200Hz
        const freq = Math.max(150, 1200 - 1000 * (t / duration));
        const envelope = Math.max(0, 1 - t / duration);
        sample = (Math.sin(2 * Math.PI * freq * t) > 0 ? 0.8 : -0.8) * envelope;
        break;
      }
      case 'explosion': {
        // Low frequency noise burst with decay
        const noise = Math.random() * 2 - 1;
        const lowRumble = Math.sin(2 * Math.PI * 65 * t);
        const envelope = Math.exp(-t * 4);
        sample = (noise * 0.7 + lowRumble * 0.5) * envelope;
        break;
      }
      case 'hit': {
        // Short punchy impact
        const noise = Math.random() * 2 - 1;
        const sub = Math.sin(2 * Math.PI * 120 * t);
        const envelope = Math.exp(-t * 12);
        sample = (sub * 0.8 + noise * 0.4) * envelope;
        break;
      }
      case 'ambient': {
        // Soft dual-sine pad
        const f1 = 220;
        const f2 = 330;
        const tremolo = 0.5 + 0.5 * Math.sin(2 * Math.PI * 2 * t);
        sample = (Math.sin(2 * Math.PI * f1 * t) + 0.7 * Math.sin(2 * Math.PI * f2 * t)) * 0.4 * tremolo;
        break;
      }
    }

    // Clamp and convert to 16-bit PCM integer (-32768 to 32767)
    sample = Math.max(-1, Math.min(1, sample));
    const intSample = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
    view.setInt16(offset, Math.floor(intSample), true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Generates an SVG image Blob representing realistic game sprites and textures.
 */
export function generateSyntheticSvgBlob(
  type: 'player' | 'coin' | 'enemy' | 'tileset' | 'background'
): Blob {
  let svgContent = '';
  switch (type) {
    case 'player':
      svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <defs>
    <radialGradient id="birdGrad" cx="35%" cy="35%" r="65%">
      <stop offset="0%" stop-color="#fde047" />
      <stop offset="100%" stop-color="#ca8a04" />
    </radialGradient>
    <filter id="dropGlow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="2" dy="4" stdDeviation="3" flood-opacity="0.3"/>
    </filter>
  </defs>
  <circle cx="64" cy="64" r="44" fill="url(#birdGrad)" filter="url(#dropGlow)" stroke="#78350f" stroke-width="4"/>
  <!-- Belly -->
  <ellipse cx="64" cy="74" rx="34" ry="24" fill="#fef08a" opacity="0.8"/>
  <!-- Eye -->
  <circle cx="84" cy="50" r="14" fill="#ffffff" stroke="#78350f" stroke-width="3"/>
  <circle cx="88" cy="50" r="6" fill="#1e293b"/>
  <circle cx="90" cy="48" r="2" fill="#ffffff"/>
  <!-- Beak -->
  <polygon points="98,58 122,66 98,74" fill="#ea580c" stroke="#78350f" stroke-width="3" stroke-linejoin="round"/>
  <!-- Wing -->
  <path d="M 30,64 Q 48,50 62,68 Q 48,82 30,64 Z" fill="#ffffff" stroke="#78350f" stroke-width="3.5"/>
</svg>`;
      break;

    case 'coin':
      svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96">
  <defs>
    <linearGradient id="coinGlow" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fef08a" />
      <stop offset="50%" stop-color="#eab308" />
      <stop offset="100%" stop-color="#a16207" />
    </linearGradient>
  </defs>
  <circle cx="48" cy="48" r="40" fill="url(#coinGlow)" stroke="#713f12" stroke-width="4"/>
  <circle cx="48" cy="48" r="30" fill="none" stroke="#fde047" stroke-width="2.5" stroke-dasharray="4,4"/>
  <text x="48" y="58" font-family="system-ui, sans-serif" font-weight="900" font-size="34" fill="#713f12" text-anchor="middle">★</text>
</svg>`;
      break;

    case 'enemy':
      svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <defs>
    <linearGradient id="enemyGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#ef4444" />
      <stop offset="100%" stop-color="#991b1b" />
    </linearGradient>
  </defs>
  <polygon points="64,16 112,96 16,96" fill="url(#enemyGrad)" stroke="#450a0a" stroke-width="4" stroke-linejoin="round"/>
  <!-- Spikes -->
  <polygon points="64,6 74,20 54,20" fill="#450a0a"/>
  <!-- Eye -->
  <circle cx="64" cy="65" r="16" fill="#18181b"/>
  <circle cx="64" cy="65" r="7" fill="#fbbf24"/>
  <circle cx="64" cy="65" r="3" fill="#000000"/>
</svg>`;
      break;

    case 'tileset':
      svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192" width="192" height="192">
  <rect width="192" height="192" fill="#1e293b"/>
  <!-- Grid of 3x3 tiles -->
  <g stroke="#334155" stroke-width="2">
    <line x1="64" y1="0" x2="64" y2="192"/>
    <line x1="128" y1="0" x2="128" y2="192"/>
    <line x1="0" y1="64" x2="192" y2="64"/>
    <line x1="0" y1="128" x2="192" y2="128"/>
  </g>
  <!-- Grass tile -->
  <rect x="4" y="4" width="56" height="56" fill="#15803d" rx="6"/>
  <path d="M 10,20 L 16,6 L 22,20 L 30,8 L 38,20" stroke="#86efac" stroke-width="3" fill="none"/>
  <!-- Dirt tile -->
  <rect x="68" y="4" width="56" height="56" fill="#78350f" rx="6"/>
  <circle cx="84" cy="24" r="3" fill="#92400e"/>
  <circle cx="106" cy="38" r="4" fill="#92400e"/>
  <!-- Stone tile -->
  <rect x="132" y="4" width="56" height="56" fill="#475569" rx="6"/>
  <polygon points="144,18 160,14 172,32 150,44" fill="#334155"/>
  <!-- Brick tile -->
  <rect x="4" y="68" width="56" height="56" fill="#b91c1c" rx="6"/>
  <line x1="8" y1="86" x2="56" y2="86" stroke="#7f1d1d" stroke-width="2"/>
  <line x1="8" y1="104" x2="56" y2="104" stroke="#7f1d1d" stroke-width="2"/>
  <!-- Water tile -->
  <rect x="68" y="68" width="56" height="56" fill="#0284c7" rx="6"/>
  <path d="M 74,86 Q 84,76 96,86 T 118,86" fill="none" stroke="#7dd3fc" stroke-width="3"/>
  <path d="M 74,106 Q 84,96 96,106 T 118,106" fill="none" stroke="#7dd3fc" stroke-width="3"/>
  <!-- Wood tile -->
  <rect x="132" y="68" width="56" height="56" fill="#854d0e" rx="6"/>
  <line x1="140" y1="72" x2="140" y2="120" stroke="#713f12" stroke-width="2"/>
  <line x1="160" y1="72" x2="160" y2="120" stroke="#713f12" stroke-width="2"/>
  <line x1="180" y1="72" x2="180" y2="120" stroke="#713f12" stroke-width="2"/>
  <!-- Lava tile -->
  <rect x="4" y="132" width="56" height="56" fill="#c2410c" rx="6"/>
  <circle cx="24" cy="154" r="8" fill="#f97316"/>
  <circle cx="44" cy="162" r="5" fill="#fde047"/>
  <!-- Ice tile -->
  <rect x="68" y="132" width="56" height="56" fill="#06b6d4" rx="6"/>
  <polygon points="80,140 100,146 94,168 76,160" fill="#a5f3fc" opacity="0.6"/>
  <!-- Portal tile -->
  <rect x="132" y="132" width="56" height="56" fill="#581c87" rx="6"/>
  <circle cx="160" cy="160" r="18" fill="none" stroke="#c084fc" stroke-width="4"/>
  <circle cx="160" cy="160" r="8" fill="#e9d5ff"/>
</svg>`;
      break;

    case 'background':
      svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180" width="320" height="180">
  <defs>
    <linearGradient id="skyGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="60%" stop-color="#1e1b4b"/>
      <stop offset="100%" stop-color="#3b0764"/>
    </linearGradient>
  </defs>
  <rect width="320" height="180" fill="url(#skyGrad)"/>
  <!-- Stars -->
  <circle cx="30" cy="20" r="1.5" fill="#ffffff"/>
  <circle cx="85" cy="45" r="1" fill="#fef08a"/>
  <circle cx="160" cy="15" r="2" fill="#ffffff"/>
  <circle cx="240" cy="35" r="1.5" fill="#93c5fd"/>
  <circle cx="295" cy="25" r="1" fill="#ffffff"/>
  <!-- Distant mountains -->
  <polygon points="0,180 40,110 110,180" fill="#1e1b4b" opacity="0.8"/>
  <polygon points="80,180 170,95 260,180" fill="#2e1065" opacity="0.9"/>
  <polygon points="210,180 280,120 320,180" fill="#1e1b4b" opacity="0.8"/>
  <!-- Foreground ground line -->
  <rect y="165" width="320" height="15" fill="#09090b"/>
</svg>`;
      break;
  }

  return new Blob([svgContent], { type: 'image/svg+xml' });
}

/**
 * Persistent Local-Storage Virtual File System implementing the FileSystemAdapter interface.
 * Maintains a real root container ("alpha-root") inside which all project folders —
 * including the "virtual-root" directory used for saving files — permanently reside.
 * Stores text/SVG as UTF-8 and binary images/audio as Base64, reconstructing full Blob instances
 * on hydration so canvas/audio rendering works seamlessly across reloads.
 */
export class VirtualFileSystem implements FileSystemAdapter {
  readonly id = 'virtual-fs';
  readonly name = 'Local Storage Root (alpha-root)';
  readonly isNative = false;
  readonly isReadOnly = false;
  readonly realRootFolder = REAL_ROOT_FOLDER;
  readonly virtualRootDirectory = VIRTUAL_ROOT_FOLDER;

  private readonly persistEnabled: boolean;
  private readonly storageKey: string;
  private hasHydrated = false;

  private files: Map<string, { asset: AssetFile; blob: Blob }> = new Map();
  private directories: Set<string> = new Set([
    '',
    VIRTUAL_ROOT_FOLDER,
    'assets',
    'assets/sprites',
    'assets/sounds',
    'assets/levels',
    'src',
    'config',
  ]);
  private defaultFilePaths: Set<string> = new Set();
  private defaultDirectoryPaths: Set<string> = new Set();
  private deletedDefaultFiles: Set<string> = new Set();
  private deletedDefaultDirs: Set<string> = new Set();
  private customFiles: Map<string, PersistedFileDescriptor> = new Map();

  constructor(options: VirtualFileSystemOptions = {}) {
    this.persistEnabled = options.persist ?? true;
    this.storageKey = options.storageKey ?? DEFAULT_ROOT_STORAGE_KEY;

    this.seedDefaultProject();

    if (options.autoHydrate) {
      this.hydrateFromStorage();
    }
  }

  async initialize(): Promise<void> {
    this.hydrateFromStorage();
  }

  private filePayloadKey(relativePath: string): string {
    return `${this.storageKey}:file:${encodeURIComponent(relativePath)}`;
  }

  /**
   * Hydrate persisted directories, edits, creations, and deletions from localStorage.
   * Safe to call multiple times (no-op after initial hydration unless reset).
   */
  public hydrateFromStorage(): boolean {
    if (this.hasHydrated) return false;
    this.hasHydrated = true;

    if (!this.persistEnabled) return false;
    const storage = getLocalStorageSafe();
    if (!storage) return false;

    const raw = storage.getItem(this.storageKey);
    if (!raw) {
      // First visit: establish real root manifest containing virtual-root & initial folders
      this.writeManifestOnly(storage);
      return false;
    }

    try {
      const parsed = JSON.parse(raw) as Partial<PersistedRootManifest>;
      if (!parsed || parsed.version !== 1) return false;

      // 1. Apply deleted seeded defaults (unless it is the protected real/virtual root)
      if (Array.isArray(parsed.deletedDefaults)) {
        for (const delPath of parsed.deletedDefaults) {
          const norm = PathResolver.normalize(delPath);
          if (!norm) continue;
          this.deletedDefaultFiles.add(norm);
          this.files.delete(norm);
        }
      }

      if (Array.isArray(parsed.deletedDefaultDirs)) {
        for (const delDir of parsed.deletedDefaultDirs) {
          const norm = PathResolver.normalize(delDir);
          if (!norm || norm === VIRTUAL_ROOT_FOLDER) continue;
          this.deletedDefaultDirs.add(norm);
          this.directories.delete(norm);
        }
      }

      // 2. Restore directories inside Real Root (always keep '' and 'virtual-root')
      this.directories.add('');
      this.directories.add(VIRTUAL_ROOT_FOLDER);
      if (Array.isArray(parsed.directories)) {
        for (const dir of parsed.directories) {
          const norm = PathResolver.normalize(dir);
          if (norm) {
            let cur = '';
            for (const seg of norm.split('/')) {
              cur = cur ? `${cur}/${seg}` : seg;
              this.directories.add(cur);
            }
          }
        }
      }

      // 3. Restore all custom/edited/imported files and reconstruct real Blob objects
      if (parsed.customFiles && typeof parsed.customFiles === 'object') {
        for (const [relKey, desc] of Object.entries(parsed.customFiles)) {
          if (!desc || typeof desc.payloadKey !== 'string') continue;
          const normPath = PathResolver.normalize(desc.relativePath || relKey);
          if (!normPath) continue;

          const payload = storage.getItem(desc.payloadKey);
          if (payload === null) continue;

          let blob: Blob;
          try {
            if (desc.encoding === 'base64') {
              const bytes = base64ToUint8(payload);
              blob = new Blob([bytes], { type: desc.mimeType || 'application/octet-stream' });
            } else {
              blob = new Blob([payload], { type: desc.mimeType || 'text/plain' });
            }
          } catch {
            continue;
          }

          this.customFiles.set(normPath, { ...desc, relativePath: normPath });
          this.registerVirtualFile(normPath, blob, desc.metadata, {
            id: desc.id,
            lastModified: desc.lastModified,
          });
        }
      }

      return true;
    } catch (err) {
      console.warn('[Alpha VFS] Failed to hydrate persisted filesystem from localStorage:', err);
      return false;
    }
  }

  private ensureHydratedBeforeMutation(): void {
    if (!this.hasHydrated) {
      this.hydrateFromStorage();
    }
  }

  private writeManifestOnly(storage: Storage): void {
    const manifest: PersistedRootManifest = {
      version: 1,
      rootFolder: this.realRootFolder,
      virtualRoot: this.virtualRootDirectory,
      directories: Array.from(this.directories).sort(),
      deletedDefaults: Array.from(this.deletedDefaultFiles).sort(),
      deletedDefaultDirs: Array.from(this.deletedDefaultDirs).sort(),
      customFiles: Object.fromEntries(this.customFiles.entries()),
    };

    try {
      storage.setItem(this.storageKey, JSON.stringify(manifest));
    } catch (err) {
      throw new Error(
        `Failed to persist project directory to localStorage (storage quota may be full): ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }
  }

  private syncManifestToStorage(): void {
    if (!this.persistEnabled) return;
    const storage = getLocalStorageSafe();
    if (!storage) return;
    this.writeManifestOnly(storage);
  }

  private async persistSingleFileToStorage(asset: AssetFile, blob: Blob): Promise<void> {
    if (!this.persistEnabled) return;
    const storage = getLocalStorageSafe();
    if (!storage) return;

    const payloadKey = this.filePayloadKey(asset.relativePath);
    const useText = isTextPersistedFile(asset.extension, asset.mimeType);
    const encoding: 'utf8' | 'base64' = useText ? 'utf8' : 'base64';

    let payload: string;
    if (useText) {
      payload = await blob.text();
    } else {
      const ab = await blob.arrayBuffer();
      payload = uint8ToBase64(new Uint8Array(ab));
    }

    try {
      storage.setItem(payloadKey, payload);
    } catch (err) {
      throw new Error(
        `Cannot save "${asset.relativePath}" to browser localStorage (quota exceeded): ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }

    this.deletedDefaultFiles.delete(asset.relativePath);
    this.customFiles.set(asset.relativePath, {
      id: asset.id,
      relativePath: asset.relativePath,
      mimeType: asset.mimeType,
      size: asset.size,
      lastModified: asset.lastModified,
      encoding,
      payloadKey,
      metadata: asset.metadata,
    });

    this.writeManifestOnly(storage);
  }

  private removePersistedFileEntry(relativePath: string, storage: Storage | null): void {
    const desc = this.customFiles.get(relativePath);
    if (desc && storage) {
      storage.removeItem(desc.payloadKey);
    } else if (storage) {
      storage.removeItem(this.filePayloadKey(relativePath));
    }
    this.customFiles.delete(relativePath);
    if (this.defaultFilePaths.has(relativePath)) {
      this.deletedDefaultFiles.add(relativePath);
    }
  }

  /**
   * Resets localStorage persistence back to the factory default real root + virtual root project.
   */
  public resetStorageToDefault(): void {
    const storage = getLocalStorageSafe();
    if (storage && this.persistEnabled) {
      for (const desc of this.customFiles.values()) {
        storage.removeItem(desc.payloadKey);
      }
      storage.removeItem(this.storageKey);
    }
    this.files.clear();
    this.directories = new Set([
      '',
      VIRTUAL_ROOT_FOLDER,
      'assets',
      'assets/sprites',
      'assets/sounds',
      'assets/levels',
      'src',
      'config',
    ]);
    this.defaultFilePaths.clear();
    this.defaultDirectoryPaths.clear();
    this.deletedDefaultFiles.clear();
    this.deletedDefaultDirs.clear();
    this.customFiles.clear();
    this.hasHydrated = false;
    this.seedDefaultProject();
    this.hydrateFromStorage();
  }

  /**
   * Populate realistic game project assets inside the Real Root ("alpha-root").
   */
  private seedDefaultProject(): void {
    const seedFile = (
      rawPath: string,
      blob: Blob,
      metadata?: Record<string, unknown>
    ) => {
      const asset = this.registerVirtualFile(rawPath, blob, metadata);
      this.defaultFilePaths.add(asset.relativePath);
    };

    // 1. Audio Assets
    seedFile('assets/sounds/jump.wav', generateSyntheticWavBlob('jump'), {
      duration: 0.35,
      sampleRate: 22050,
      channels: 1,
    });
    seedFile('assets/sounds/coin.wav', generateSyntheticWavBlob('coin'), {
      duration: 0.35,
      sampleRate: 22050,
      channels: 1,
    });
    seedFile('assets/sounds/laser.wav', generateSyntheticWavBlob('laser'), {
      duration: 0.35,
      sampleRate: 22050,
      channels: 1,
    });
    seedFile('assets/sounds/explosion.wav', generateSyntheticWavBlob('explosion'), {
      duration: 0.6,
      sampleRate: 22050,
      channels: 1,
    });
    seedFile('assets/sounds/ambient_loop.wav', generateSyntheticWavBlob('ambient'), {
      duration: 1.2,
      sampleRate: 22050,
      channels: 1,
    });

    // 2. Duplicate audio file in subfolder for Testing Ambiguity Detection
    this.directories.add('assets/effects');
    seedFile('assets/effects/jump.wav', generateSyntheticWavBlob('jump'), {
      duration: 0.35,
      sampleRate: 22050,
      channels: 1,
      variant: 'effects-channel',
    });

    // 3. Image Assets
    seedFile('assets/sprites/bird_hero.svg', generateSyntheticSvgBlob('player'), {
      width: 128,
      height: 128,
    });
    seedFile('assets/sprites/gold_coin.svg', generateSyntheticSvgBlob('coin'), {
      width: 96,
      height: 96,
    });
    seedFile('assets/sprites/spiky_enemy.svg', generateSyntheticSvgBlob('enemy'), {
      width: 128,
      height: 128,
    });
    seedFile('assets/sprites/terrain_tileset.svg', generateSyntheticSvgBlob('tileset'), {
      width: 192,
      height: 192,
    });
    seedFile('assets/sprites/night_sky.svg', generateSyntheticSvgBlob('background'), {
      width: 320,
      height: 180,
    });

    // 4. Code & Configuration Assets
    const playerConfigJson = JSON.stringify(
      {
        entity: 'BirdHero',
        version: '1.4.0',
        physics: {
          mass: 1.2,
          gravityScale: 1.0,
          restitution: 0.25,
          friction: 0.1,
          fixedRotation: false,
        },
        rig: {
          joints: [
            { id: 'beak_joint', type: 'revolute', lowerAngle: -0.2, upperAngle: 0.2 },
            { id: 'wing_hinge', type: 'prismatic', maxTravel: 8 },
          ],
        },
        animation: {
          flapSpeed: 1.4,
          maxTiltAngle: 0.785,
          glideDamping: 0.98,
        },
      },
      null,
      2
    );
    seedFile(
      'config/physics_rules.json',
      new Blob([playerConfigJson], { type: 'application/json' })
    );

    const levelDataJson = JSON.stringify(
      {
        levelName: 'Cavern of Sparks',
        worldBounds: { x: 0, y: 0, width: 3200, height: 720 },
        gravity: { x: 0, y: 9.81 },
        spawnPoint: { x: 120, y: 360 },
        obstacles: [
          { type: 'pipe_pair', x: 400, gapY: 280, gapSize: 160 },
          { type: 'pipe_pair', x: 720, gapY: 340, gapSize: 140 },
          { type: 'moving_hazard', x: 1040, rangeY: [150, 450], speed: 1.8 },
        ],
      },
      null,
      2
    );
    seedFile(
      'assets/levels/level_01.json',
      new Blob([levelDataJson], { type: 'application/json' })
    );

    const physicsTs = `/**
 * Physics Module Re-exports
 * Exposes core Alpha physics classes, vector math, and engine utilities.
 */
export * from 'alpha';
export { Vec2 as Vector2 } from 'alpha';
export type { IVec2 as IVector2 } from 'alpha';
`;
    seedFile(
      'src/physics.ts',
      new Blob([physicsTs], { type: 'text/typescript' }),
      { lineCount: physicsTs.split('\n').length }
    );

    const characterControllerTs = `/**
 * Physics Character Controller
 * Synthesized Game Engine source script
 */
import { RigidBody, Vector2 } from 'alpha';

export class PlayerBirdController {
  private body: RigidBody;
  private flapImpulse = 8.5;
  private maxVelocity = 15.0;

  constructor(body: RigidBody) {
    this.body = body;
  }

  public flap(): void {
    const currentVel = this.body.getLinearVelocity();
    this.body.setLinearVelocity(new Vector2(currentVel.x, -this.flapImpulse));
    this.body.setAngularVelocity(-3.14);
  }

  public update(dt: number): void {
    const vel = this.body.getLinearVelocity();
    // Clamp terminal falling speed
    if (vel.y > this.maxVelocity) {
      this.body.setLinearVelocity(new Vector2(vel.x, this.maxVelocity));
    }
  }
}
`;
    seedFile(
      'src/PlayerController.ts',
      new Blob([characterControllerTs], { type: 'text/typescript' }),
      { lineCount: characterControllerTs.split('\n').length }
    );

    const folderAHelpersTs = `import { World } from 'alpha';
// Images and audio do NOT need exports — import them directly by valid path & extension
import goldCoinImg from '../../assets/sprites/gold_coin.svg';

export function spawnCoins(world: World, count: number): void {
  for (let i = 0; i < count; i++) {
    world.addRigidBody({
      id: \`folderA_coin_\${i}\`,
      label: \`Coin \${i + 1}\`,
      shape: 'circle',
      position: { x: 240 + i * 110, y: 120 + (i % 2) * 45 },
      velocity: { x: (i % 2 === 0 ? 1 : -1) * 90, y: -40 },
      radius: 22,
      restitution: 0.86,
      sprite: { src: goldCoinImg, scale: 1.2 },
    });
  }
}
`;
    seedFile(
      'scenes/folderA/helpers.ts',
      new Blob([folderAHelpersTs], { type: 'text/typescript' }),
      { lineCount: folderAHelpersTs.split('\n').length }
    );

    const folderASceneTs = `import { World, playAudio } from 'alpha';
import skyBg from '../../assets/sprites/night_sky.svg';
import birdImg from '../../assets/sprites/bird_hero.svg';
import coinSfx from '../../assets/sounds/coin.wav';
import { spawnCoins } from './helpers';

// Running this script executes ONLY Folder A (sceneA.ts + helpers.ts)
// and the assets imported here — nothing from Folder B is executed.
export function build() {
  const world = new World({
    width: 900,
    height: 540,
    gravity: { x: 0, y: 480 },
  });

  world.setBackgroundImage(skyBg, { fit: 'cover', opacity: 0.94 });

  world.addRigidBody({
    label: 'Folder A Floor',
    shape: 'box',
    position: { x: 450, y: 512 },
    width: 860,
    height: 36,
    isStatic: true,
    friction: 0.65,
    color: '#1E293B',
    strokeColor: '#38BDF8',
  });

  world.addRigidBody({
    id: 'folderA_hero',
    label: 'Folder A Bird',
    shape: 'circle',
    position: { x: 450, y: 140 },
    velocity: { x: 140, y: -80 },
    radius: 28,
    restitution: 0.82,
    sprite: { src: birdImg, scale: 1.3 },
  });

  spawnCoins(world, 4);

  world.playAudioOnCollision(coinSfx, {
    minSpeed: 80,
    volume: 0.45,
    cooldownMs: 130,
  });

  playAudio(coinSfx, { volume: 0.25, rate: 1.1 });

  return world;
}
`;
    seedFile(
      'scenes/folderA/sceneA.ts',
      new Blob([folderASceneTs], { type: 'text/typescript' }),
      { lineCount: folderASceneTs.split('\n').length }
    );

    const folderBSceneTs = `import { World, Skeletons, createRagdoll, createSpinner, playAudio } from 'alpha';
import spikyImg from '../../assets/sprites/spiky_enemy.svg';
import boomSfx from '../../assets/sounds/explosion.wav';
import jumpSfx from '../../assets/sounds/jump.wav';

// Running this script executes ONLY Folder B (sceneB.ts)
// and its imported assets — nothing from Folder A is executed.
export function build() {
  const world = new World({
    width: 900,
    height: 540,
    gravity: { x: 0, y: 520 },
    backgroundColor: '#1E1B4B',
  });

  world.addRigidBody({
    label: 'Folder B Floor',
    shape: 'box',
    position: { x: 450, y: 512 },
    width: 860,
    height: 36,
    isStatic: true,
    friction: 0.72,
    color: '#312E81',
    strokeColor: '#A78BFA',
  });

  const hazard = world.addRigidBody({
    id: 'folderB_spiky',
    label: 'Spiky Orb',
    shape: 'circle',
    position: { x: 680, y: 150 },
    velocity: { x: -240, y: -70 },
    radius: 26,
    restitution: 0.85,
    sprite: { src: spikyImg, scale: 1.25 },
  });

  const ragdoll = createRagdoll(world, {
    skeleton: Skeletons.frontViewHuman11,
    position: { x: 430, y: 185 },
    scale: 88,
    color: '#A78BFA',
    strokeColor: '#DDD6FE',
  });
  ragdoll.animatePose('wave', { frequencyScale: 1.0, stiffness: 145 });

  createSpinner(world, {
    position: { x: 260, y: 365 },
    length: 145,
    thickness: 14,
    motorSpeed: 3.1,
    color: '#F472B6',
  });

  world.playAudioOnCollision(boomSfx, {
    bodyA: hazard,
    minSpeed: 180,
    volume: 0.45,
    cooldownMs: 180,
  });

  playAudio(jumpSfx, { volume: 0.25 });

  return world;
}
`;
    seedFile(
      'scenes/folderB/sceneB.ts',
      new Blob([folderBSceneTs], { type: 'text/typescript' }),
      { lineCount: folderBSceneTs.split('\n').length }
    );

    const readmeMd = `# 2D Physics Game Engine Project Assets

All folders — including \`${VIRTUAL_ROOT_FOLDER}/\` — live inside the Real Root folder (\`${REAL_ROOT_FOLDER}\`) and persist permanently in browser \`localStorage\`:
- \`${VIRTUAL_ROOT_FOLDER}/\`: Default Virtual Root directory for newly saved scripts & custom project files.
- \`scenes/folderA/\`: Example scene A importing \`./helpers\` plus images/audio directly.
- \`scenes/folderB/\`: Independent example scene B (strictly isolated from Folder A unless imported).
- \`assets/sounds/\`: Sound effects and ambient audio.
- \`assets/sprites/\`: Vector SVG character sprites, enemies, and backgrounds.
- \`assets/levels/\`: Structured JSON level definitions.
- \`config/\`: Global engine and physics configuration files.
- \`src/\`: Programmable engine scripts and rig controllers.

### Direct Media Imports (No Export Needed)
Import any existing image or audio file anywhere using a valid path and extension:
\`\`\`ts
import skyBg from '../../assets/sprites/night_sky.svg';
import coinSfx from '../../assets/sounds/coin.wav';
\`\`\`
`;
    seedFile(
      'README.md',
      new Blob([readmeMd], { type: 'text/markdown' }),
      { lineCount: readmeMd.split('\n').length }
    );

    for (const d of this.directories) {
      if (d) this.defaultDirectoryPaths.add(d);
    }
  }

  private registerVirtualFile(
    rawPath: string,
    blob: Blob,
    metadata?: Record<string, unknown>,
    preserve?: { id?: string; lastModified?: number }
  ): AssetFile {
    const relativePath = PathResolver.normalize(rawPath);
    const parentPath = PathResolver.getParent(relativePath);
    const name = PathResolver.getFilename(relativePath);
    const extension = PathResolver.getExtension(name);
    const mimeType = FileValidation.getMimeType(extension, blob.type);
    const category = FileValidation.categorize(extension, mimeType);

    // Ensure proper MIME type on Blob so ObjectURL rendering matches extension
    const typedBlob =
      blob.type === mimeType || !mimeType
        ? blob
        : new Blob([blob], { type: mimeType });

    // Auto-create parent directory entries inside Real Root
    if (parentPath) {
      let current = '';
      for (const part of parentPath.split('/')) {
        current = current ? `${current}/${part}` : part;
        this.directories.add(current);
        this.deletedDefaultDirs.delete(current);
      }
    }

    const existing = this.files.get(relativePath)?.asset;
    const id = preserve?.id || existing?.id || `asset_${Math.random().toString(36).slice(2, 10)}`;
    const asset: AssetFile = {
      id,
      name,
      extension,
      relativePath,
      parentPath,
      mimeType,
      size: typedBlob.size,
      category,
      lastModified: preserve?.lastModified ?? Date.now(),
      blob: typedBlob,
      metadata: metadata ?? existing?.metadata ?? {},
    };

    this.files.set(relativePath, { asset, blob: typedBlob });
    return asset;
  }

  async listDirectory(path: string): Promise<{ files: AssetFile[]; directories: string[] }> {
    const targetDir = PathResolver.normalize(path);
    const resultFiles: AssetFile[] = [];
    const directDirs = new Set<string>();

    for (const [filePath, { asset }] of this.files.entries()) {
      const fileParent = PathResolver.getParent(filePath);
      if (fileParent === targetDir) {
        resultFiles.push(asset);
      }
    }

    for (const dir of this.directories) {
      if (!dir) continue;
      const parent = PathResolver.getParent(dir);
      if (parent === targetDir) {
        directDirs.add(dir);
      }
    }

    return {
      files: resultFiles,
      directories: Array.from(directDirs).sort(),
    };
  }

  async readFile(path: string): Promise<File> {
    const norm = PathResolver.normalize(path);
    const entry = this.files.get(norm);
    if (!entry) {
      throw new Error(`File not found: "${norm}"`);
    }
    const name = PathResolver.getFilename(norm);
    return new File([entry.blob], name, {
      type: entry.asset.mimeType,
      lastModified: entry.asset.lastModified,
    });
  }

  async writeFile(path: string, data: Blob | string): Promise<void> {
    this.ensureHydratedBeforeMutation();
    const norm = PathResolver.normalize(path);
    if (!norm) {
      throw new Error('Cannot write file at empty root path.');
    }
    const ext = PathResolver.getExtension(norm);
    const inferredMime = FileValidation.getMimeType(ext);
    const blob =
      typeof data === 'string'
        ? new Blob([data], { type: inferredMime })
        : data;
    const asset = this.registerVirtualFile(norm, blob);
    await this.persistSingleFileToStorage(asset, asset.blob ?? blob);
  }

  async createDirectory(path: string): Promise<void> {
    this.ensureHydratedBeforeMutation();
    const norm = PathResolver.normalize(path);
    if (!norm) return;
    let cur = '';
    for (const seg of norm.split('/')) {
      cur = cur ? `${cur}/${seg}` : seg;
      this.directories.add(cur);
      this.deletedDefaultDirs.delete(cur);
    }
    this.syncManifestToStorage();
  }

  async rename(path: string, newName: string): Promise<void> {
    this.ensureHydratedBeforeMutation();
    const norm = PathResolver.normalize(path);
    if (!norm) {
      throw new Error('Cannot rename the Real Root folder.');
    }
    if (norm === VIRTUAL_ROOT_FOLDER) {
      throw new Error(`Cannot rename the reserved Virtual Root folder "${VIRTUAL_ROOT_FOLDER}".`);
    }

    const cleanNewName = PathResolver.getFilename(newName);
    const parent = PathResolver.getParent(norm);
    const targetPath = parent ? `${parent}/${cleanNewName}` : cleanNewName;
    const storage = getLocalStorageSafe();

    // Check if it's a file
    const fileEntry = this.files.get(norm);
    if (fileEntry) {
      this.files.delete(norm);
      this.removePersistedFileEntry(norm, storage);
      const updated = this.registerVirtualFile(targetPath, fileEntry.blob, fileEntry.asset.metadata);
      await this.persistSingleFileToStorage(updated, updated.blob ?? fileEntry.blob);
      return;
    }

    // Check if it's a directory
    if (this.directories.has(norm)) {
      this.directories.delete(norm);
      if (this.defaultDirectoryPaths.has(norm)) {
        this.deletedDefaultDirs.add(norm);
      }
      this.directories.add(targetPath);
      this.deletedDefaultDirs.delete(targetPath);

      const prefix = `${norm}/`;
      const targetPrefix = `${targetPath}/`;

      const filesToMigrate: Array<{ oldPath: string; newPath: string; blob: Blob; meta?: Record<string, unknown> }> = [];
      for (const [p, val] of this.files.entries()) {
        if (p.startsWith(prefix)) {
          const suffix = p.slice(prefix.length);
          filesToMigrate.push({
            oldPath: p,
            newPath: `${targetPrefix}${suffix}`,
            blob: val.blob,
            meta: val.asset.metadata,
          });
        }
      }
      for (const item of filesToMigrate) {
        this.files.delete(item.oldPath);
        this.removePersistedFileEntry(item.oldPath, storage);
        const migrated = this.registerVirtualFile(item.newPath, item.blob, item.meta);
        await this.persistSingleFileToStorage(migrated, migrated.blob ?? item.blob);
      }

      const dirsToMigrate: string[] = [];
      for (const d of this.directories) {
        if (d.startsWith(prefix)) {
          dirsToMigrate.push(d);
        }
      }
      for (const oldDir of dirsToMigrate) {
        this.directories.delete(oldDir);
        if (this.defaultDirectoryPaths.has(oldDir)) {
          this.deletedDefaultDirs.add(oldDir);
        }
        const nextDir = `${targetPrefix}${oldDir.slice(prefix.length)}`;
        this.directories.add(nextDir);
        this.deletedDefaultDirs.delete(nextDir);
      }

      this.syncManifestToStorage();
      return;
    }

    throw new Error(`Item to rename does not exist: "${path}"`);
  }

  async move(sourcePath: string, destinationParentPath: string): Promise<void> {
    this.ensureHydratedBeforeMutation();
    const normSource = PathResolver.normalize(sourcePath);
    if (!normSource || normSource === VIRTUAL_ROOT_FOLDER) {
      throw new Error('Cannot move root or reserved virtual-root folder.');
    }

    const normDestParent = PathResolver.normalize(destinationParentPath);
    const itemName = PathResolver.getFilename(normSource);
    const targetPath = normDestParent ? `${normDestParent}/${itemName}` : itemName;

    if (targetPath === normSource) return;
    if (normDestParent === normSource || normDestParent.startsWith(`${normSource}/`)) {
      throw new Error(`Cannot move "${normSource}" into its own subtree.`);
    }

    if (normDestParent) {
      await this.createDirectory(normDestParent);
    }

    const storage = getLocalStorageSafe();
    const fileEntry = this.files.get(normSource);
    if (fileEntry) {
      this.files.delete(normSource);
      this.removePersistedFileEntry(normSource, storage);
      const moved = this.registerVirtualFile(targetPath, fileEntry.blob, fileEntry.asset.metadata);
      await this.persistSingleFileToStorage(moved, moved.blob ?? fileEntry.blob);
      return;
    }

    if (this.directories.has(normSource)) {
      this.directories.delete(normSource);
      if (this.defaultDirectoryPaths.has(normSource)) {
        this.deletedDefaultDirs.add(normSource);
      }
      this.directories.add(targetPath);
      this.deletedDefaultDirs.delete(targetPath);

      const prefix = `${normSource}/`;
      const targetPrefix = `${targetPath}/`;

      const filesToMove: Array<{ oldPath: string; newPath: string; blob: Blob; meta?: Record<string, unknown> }> = [];
      for (const [p, val] of this.files.entries()) {
        if (p.startsWith(prefix)) {
          filesToMove.push({
            oldPath: p,
            newPath: `${targetPrefix}${p.slice(prefix.length)}`,
            blob: val.blob,
            meta: val.asset.metadata,
          });
        }
      }
      for (const item of filesToMove) {
        this.files.delete(item.oldPath);
        this.removePersistedFileEntry(item.oldPath, storage);
        const movedAsset = this.registerVirtualFile(item.newPath, item.blob, item.meta);
        await this.persistSingleFileToStorage(movedAsset, movedAsset.blob ?? item.blob);
      }

      const dirsToMove: string[] = [];
      for (const d of this.directories) {
        if (d.startsWith(prefix)) {
          dirsToMove.push(d);
        }
      }
      for (const oldDir of dirsToMove) {
        this.directories.delete(oldDir);
        if (this.defaultDirectoryPaths.has(oldDir)) {
          this.deletedDefaultDirs.add(oldDir);
        }
        const nextDir = `${targetPrefix}${oldDir.slice(prefix.length)}`;
        this.directories.add(nextDir);
        this.deletedDefaultDirs.delete(nextDir);
      }

      this.syncManifestToStorage();
      return;
    }

    throw new Error(`Item to move does not exist: "${sourcePath}"`);
  }

  async delete(path: string, isDirectory = false): Promise<void> {
    this.ensureHydratedBeforeMutation();
    const norm = PathResolver.normalize(path);
    if (!norm) {
      throw new Error('Cannot delete Real Root folder.');
    }

    const storage = getLocalStorageSafe();

    if (isDirectory) {
      // Keep the virtual-root directory itself present while allowing clearing its contents
      if (norm !== VIRTUAL_ROOT_FOLDER) {
        this.directories.delete(norm);
        if (this.defaultDirectoryPaths.has(norm)) {
          this.deletedDefaultDirs.add(norm);
        }
      }

      const prefix = `${norm}/`;
      const toDelete: string[] = [];
      for (const p of this.files.keys()) {
        if (p.startsWith(prefix)) {
          toDelete.push(p);
        }
      }
      for (const p of toDelete) {
        this.files.delete(p);
        this.removePersistedFileEntry(p, storage);
      }

      const dirDelete: string[] = [];
      for (const d of this.directories) {
        if (d.startsWith(prefix)) {
          dirDelete.push(d);
        }
      }
      for (const d of dirDelete) {
        this.directories.delete(d);
        if (this.defaultDirectoryPaths.has(d)) {
          this.deletedDefaultDirs.add(d);
        }
      }
    } else {
      this.files.delete(norm);
      this.removePersistedFileEntry(norm, storage);
    }

    this.syncManifestToStorage();
  }

  async exportFile(path: string): Promise<Blob> {
    const norm = PathResolver.normalize(path);
    const entry = this.files.get(norm);
    if (!entry) {
      throw new Error(`File not found for export: "${norm}"`);
    }
    return entry.blob;
  }

  getAllFiles(): AssetFile[] {
    return Array.from(this.files.values()).map((v) => v.asset);
  }

  getAllDirectories(): string[] {
    return Array.from(this.directories).sort();
  }
}
