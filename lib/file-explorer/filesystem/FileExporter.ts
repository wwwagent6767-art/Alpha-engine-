import type { AssetFile } from '../types/AssetTypes';

/**
 * Fast in-memory CRC-32 table computation for zip file headers.
 */
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function computeCrc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = (crc >>> 8) ^ CRC32_TABLE[(crc ^ data[i]) & 0xff];
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Pure JavaScript PKZip Archiver conforming to standard ZIP specifications.
 * No external npm packages or WebAssembly required.
 */
export class ZipArchiveBuilder {
  private files: Array<{ name: string; bytes: Uint8Array; modTime: Date }> = [];

  public addTextFile(path: string, content: string, modTime = new Date()): void {
    const encoder = new TextEncoder();
    this.files.push({
      name: path.replace(/^\/+/, ''),
      bytes: encoder.encode(content),
      modTime,
    });
  }

  public async addFile(path: string, blobOrBytes: Blob | Uint8Array, modTime = new Date()): Promise<void> {
    let bytes: Uint8Array;
    if (blobOrBytes instanceof Blob) {
      const arrayBuffer = await blobOrBytes.arrayBuffer();
      bytes = new Uint8Array(arrayBuffer);
    } else {
      bytes = blobOrBytes;
    }
    this.files.push({ name: path.replace(/^\/+/, ''), bytes, modTime });
  }

  public generateZipBlob(): Blob {
    const encoder = new TextEncoder();
    const localHeaders: Uint8Array[] = [];
    const centralHeaders: Uint8Array[] = [];
    let currentOffset = 0;

    for (const file of this.files) {
      const nameBytes = encoder.encode(file.name);
      const data = file.bytes;
      const crc = computeCrc32(data);
      const size = data.length;

      // Convert date/time to MS-DOS format (clamped to valid DOS year range >= 1980)
      const year = Math.max(1980, file.modTime.getFullYear());
      const month = file.modTime.getMonth() + 1;
      const day = file.modTime.getDate();
      const hours = file.modTime.getHours();
      const minutes = file.modTime.getMinutes();
      const seconds = Math.floor(file.modTime.getSeconds() / 2);

      const dosDate = ((year - 1980) << 9) | (month << 5) | day;
      const dosTime = (hours << 11) | (minutes << 5) | seconds;

      // 1. Local File Header (30 bytes + filename length)
      const localHeader = new Uint8Array(30 + nameBytes.length);
      const lhView = new DataView(localHeader.buffer);
      lhView.setUint32(0, 0x04034b50, true); // Local file header signature
      lhView.setUint16(4, 20, true);         // Version needed to extract (2.0)
      lhView.setUint16(6, 0x0800, true);     // UTF-8 filename flag
      lhView.setUint16(8, 0, true);          // Compression method (0 = uncompressed stored)
      lhView.setUint16(10, dosTime, true);   // Last mod file time
      lhView.setUint16(12, dosDate, true);   // Last mod file date
      lhView.setUint32(14, crc, true);       // CRC-32
      lhView.setUint32(18, size, true);      // Compressed size
      lhView.setUint32(22, size, true);      // Uncompressed size
      lhView.setUint16(26, nameBytes.length, true); // Filename length
      lhView.setUint16(28, 0, true);         // Extra field length
      localHeader.set(nameBytes, 30);

      localHeaders.push(localHeader);
      localHeaders.push(data);

      // 2. Central Directory Header (46 bytes + filename length)
      const centralHeader = new Uint8Array(46 + nameBytes.length);
      const chView = new DataView(centralHeader.buffer);
      chView.setUint32(0, 0x02014b50, true); // Central directory file header signature
      chView.setUint16(4, 20, true);         // Version made by
      chView.setUint16(6, 20, true);         // Version needed to extract
      chView.setUint16(8, 0x0800, true);     // UTF-8 filename flag
      chView.setUint16(10, 0, true);         // Compression method
      chView.setUint16(12, dosTime, true);   // Last mod file time
      chView.setUint16(14, dosDate, true);   // Last mod file date
      chView.setUint32(16, crc, true);       // CRC-32
      chView.setUint32(20, size, true);      // Compressed size
      chView.setUint32(24, size, true);      // Uncompressed size
      chView.setUint16(28, nameBytes.length, true); // Filename length
      chView.setUint16(30, 0, true);         // Extra field length
      chView.setUint16(32, 0, true);         // File comment length
      chView.setUint16(34, 0, true);         // Disk number start
      chView.setUint16(36, 0, true);         // Internal file attributes
      chView.setUint32(38, 0, true);         // External file attributes
      chView.setUint32(42, currentOffset, true); // Relative offset of local header
      centralHeader.set(nameBytes, 46);

      centralHeaders.push(centralHeader);

      currentOffset += localHeader.length + data.length;
    }

    const centralDirOffset = currentOffset;
    let centralDirSize = 0;
    for (const ch of centralHeaders) {
      centralDirSize += ch.length;
    }

    // 3. End of Central Directory Record (22 bytes)
    const eocd = new Uint8Array(22);
    const eocdView = new DataView(eocd.buffer);
    eocdView.setUint32(0, 0x06054b50, true); // End of central dir signature
    eocdView.setUint16(4, 0, true);          // Number of this disk
    eocdView.setUint16(6, 0, true);          // Disk where central directory starts
    eocdView.setUint16(8, this.files.length, true);  // Number of central directory records on this disk
    eocdView.setUint16(10, this.files.length, true); // Total number of central directory records
    eocdView.setUint32(12, centralDirSize, true);    // Size of central directory
    eocdView.setUint32(16, centralDirOffset, true);  // Offset of start of central directory
    eocdView.setUint16(20, 0, true);         // Comment length

    const toSlice = (u8: Uint8Array): ArrayBuffer =>
      u8.byteOffset === 0 && u8.byteLength === u8.buffer.byteLength
        ? (u8.buffer as ArrayBuffer)
        : u8.slice().buffer;

    const allParts: BlobPart[] = [];
    for (const h of localHeaders) {
      allParts.push(toSlice(h));
    }
    for (const c of centralHeaders) {
      allParts.push(toSlice(c));
    }
    allParts.push(toSlice(eocd));
    return new Blob(allParts, { type: 'application/zip' });
  }
}

export interface StandaloneExportResult {
  ok: boolean;
  archiveName: string;
  warning: string;
  stats: {
    totalTextFiles: number;
    engineModules: number;
    inkModules: number;
    userCodeFiles: number;
    assetCount: number;
  };
}

export interface StandaloneExportParams {
  mode: 'project' | 'library';
  projectName: string;
  entryPath?: string;
  entryCode?: string;
  codeFiles?: Record<string, string>;
  assets?: AssetFile[];
  readAssetBlob?: (path: string) => Promise<Blob>;
  includeAssets?: boolean;
}

export class FileExporter {
  /**
   * Triggers a browser download for a Blob or File.
   */
  static downloadBlob(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    setTimeout(() => {
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    }, 250);
  }

  /**
   * Downloads a single asset.
   */
  static async downloadAsset(asset: AssetFile, readFileFn: (path: string) => Promise<Blob>): Promise<void> {
    const blob = asset.blob || (await readFileFn(asset.relativePath));
    FileExporter.downloadBlob(blob, asset.name);
  }

  /**
   * Bundles multiple assets into a standard .zip archive and triggers download.
   * When exporting from Asset Explorer, injects an explicit ALPHA_DEPENDENCY_WARNING.txt
   * reminding users to keep the Alpha Engine library when running outside the playground.
   */
  static async exportZip(
    assets: AssetFile[],
    readFileFn: (path: string) => Promise<Blob>,
    archiveName = 'project-assets.zip'
  ): Promise<void> {
    const zip = new ZipArchiveBuilder();
    zip.addTextFile(
      'ALPHA_DEPENDENCY_WARNING.txt',
      [
        'WARNING: RAW ASSET ARCHIVE',
        'This ZIP contains only raw project files/assets from the Alpha Asset Explorer.',
        'If these scripts import from "alpha" or "alpha-engine", use the "Export Project ZIP"',
        'button instead so the standalone ./alpha-engine library dependency and browser ESM build',
        'are bundled automatically.',
      ].join('\n')
    );
    for (const asset of assets) {
      const blob = asset.blob || (await readFileFn(asset.relativePath));
      await zip.addFile(asset.relativePath, blob, new Date(asset.lastModified));
    }
    const zipBlob = zip.generateZipBlob();
    FileExporter.downloadBlob(zipBlob, archiveName);
  }

  /**
   * Calls the backend /api/export bundler to package Alpha Engine as a real standalone
   * library dependency (`./alpha-engine`) + precompiled browser ESM (`./dist/`) +
   * Vite/TypeScript configs + all user scripts & binary assets into one runnable ZIP.
   */
  static async exportStandaloneProject(params: StandaloneExportParams): Promise<StandaloneExportResult> {
    const includeAssets = params.includeAssets !== false;
    const assetList = includeAssets ? (params.assets ?? []) : [];

    const res = await fetch('/api/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: params.mode,
        projectName: params.projectName,
        entryPath: params.entryPath,
        entryCode: params.entryCode,
        codeFiles: params.codeFiles ?? {},
        assetPaths: assetList.map((a) => a.relativePath),
        includeAssets,
      }),
    });

    const data = (await res.json()) as {
      ok: boolean;
      error?: string;
      diagnostics?: Array<{ file: string; line: number; column: number; code: number; message: string }>;
      projectName?: string;
      warning?: string;
      files?: Record<string, string>;
      binaryAssetPaths?: string[];
      stats?: StandaloneExportResult['stats'];
    };

    if (!res.ok || !data.ok || !data.files) {
      const diagText = data.diagnostics?.length
        ? '\n' + data.diagnostics.map((d) => `${d.file} (${d.line}:${d.column}): ${d.message}`).join('\n')
        : '';
      throw new Error((data.error || `Export failed (HTTP ${res.status}).`) + diagText);
    }

    const zip = new ZipArchiveBuilder();
    const rootFolder = data.projectName || params.projectName || 'alpha-project';

    for (const [relPath, textContent] of Object.entries(data.files)) {
      zip.addTextFile(`${rootFolder}/${relPath}`, textContent);
    }

    // Merge real binary/media blobs directly into the exported ZIP root (matching manifest URLs)
    if (params.mode === 'project' && includeAssets && params.readAssetBlob && assetList.length > 0) {
      for (const asset of assetList) {
        try {
          const blob = asset.blob || (await params.readAssetBlob(asset.relativePath));
          await zip.addFile(`${rootFolder}/${asset.relativePath}`, blob, new Date(asset.lastModified));
        } catch (err) {
          console.warn(`[Alpha Export] Skipped unreadable asset "${asset.relativePath}":`, err);
        }
      }
    }

    const archiveName =
      params.mode === 'library' ? 'alpha-engine-library.zip' : `${rootFolder}-standalone.zip`;
    const zipBlob = zip.generateZipBlob();
    FileExporter.downloadBlob(zipBlob, archiveName);

    return {
      ok: true,
      archiveName,
      warning: data.warning ?? '',
      stats: data.stats ?? {
        totalTextFiles: Object.keys(data.files).length,
        engineModules: 0,
        inkModules: 0,
        userCodeFiles: 0,
        assetCount: assetList.length,
      },
    };
  }
}
