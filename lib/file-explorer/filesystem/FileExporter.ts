import type { AssetFile } from '../types/AssetTypes';
import type {
  ExportedSceneSummary,
  ExportPipelineReport,
} from '../../export/exportPipeline';
import {
  generateWorkspaceLauncherHtml,
  type WorkspaceProjectEntry,
} from '../../export/standaloneTemplates';
import {
  readInstalledEngineMeta,
  readTextFileFromDir,
  setLastExportedEngineInfo,
  writeBlobFileToDir,
  writeTextFileToDir,
} from '../../export/workspaceDirStore';

function assertSafeRelativeExportPath(rawPath: string): string {
  const cleaned = rawPath.replace(/\\/g, '/').trim().replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('\0') || /^[A-Za-z]:/.test(cleaned)) {
    throw new Error(`Unsafe export path rejected: "${rawPath}"`);
  }
  const segs = cleaned.split('/');
  for (const seg of segs) {
    if (!seg || seg === '.' || seg === '..') {
      throw new Error(`Unsafe path traversal segment in export path: "${rawPath}"`);
    }
  }
  return cleaned;
}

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
  mode: 'project' | 'library' | 'workspace';
  libraryVariant?: 'core' | 'full';
  excludedModules?: string[];
  includedIntegrations?: string[];
  uncompressedBytes?: number;
  zipByteSize?: number;
  writtenToDirectory?: string;
  archiveName: string;
  warning: string;
  engineVersion: string;
  engineFingerprint: string;
  engineUpToDate: boolean;
  engineFilesIncluded: boolean;
  scenes?: ExportedSceneSummary[];
  pipelineReport?: ExportPipelineReport;
  verifiedExports: {
    checkedFiles: number;
    missingExports: number;
    exportedSymbolsCount: number;
  };
  stats: {
    totalTextFiles: number;
    engineModules: number;
    inkModules: number;
    box2dExports: number;
    userCodeFiles: number;
    sceneCount?: number;
    assetCount: number;
    engineBytesSkipped: number;
  };
}

export interface StandaloneExportParams {
  mode: 'project' | 'library' | 'workspace';
  libraryVariant?: 'core' | 'full';
  projectName: string;
  entryPath?: string;
  entryCode?: string;
  selectedScenes?: string[];
  codeFiles?: Record<string, string>;
  assets?: AssetFile[];
  readAssetBlob?: (path: string) => Promise<Blob>;
  includeAssets?: boolean;
  knownEngineFingerprint?: string;
  forceIncludeEngine?: boolean;
  targetDirHandle?: FileSystemDirectoryHandle | null;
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
   * library dependency (`./alpha-engine` or shared `../alpha-engine`) with pre-flight
   * AST export verification. Supports direct local root folder syncing so `alpha-engine/`
   * is written ONCE and skipped on every subsequent project export.
   */
  static async exportStandaloneProject(params: StandaloneExportParams): Promise<StandaloneExportResult> {
    const includeAssets = params.includeAssets !== false;
    const assetList = includeAssets ? (params.assets ?? []) : [];

    // If syncing directly to a chosen local workspace root folder, check the installed engine hash on disk
    let effectiveKnownFingerprint = params.knownEngineFingerprint ?? '';
    if (
      params.mode === 'workspace' &&
      params.targetDirHandle &&
      !params.forceIncludeEngine &&
      !effectiveKnownFingerprint
    ) {
      const installed = await readInstalledEngineMeta(params.targetDirHandle);
      if (installed?.fingerprint) {
        effectiveKnownFingerprint = installed.fingerprint;
      }
    }

    const res = await fetch('/api/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: params.mode,
        libraryVariant: params.libraryVariant,
        projectName: params.projectName,
        entryPath: params.entryPath,
        entryCode: params.entryCode,
        selectedScenes: params.selectedScenes,
        codeFiles: params.codeFiles ?? {},
        assetPaths: assetList.map((a) => assertSafeRelativeExportPath(a.relativePath)),
        includeAssets,
        knownEngineFingerprint: effectiveKnownFingerprint,
        forceIncludeEngine: Boolean(params.forceIncludeEngine),
      }),
    });

    const data = (await res.json()) as {
      ok: boolean;
      error?: string;
      failedStage?: string;
      diagnostics?: Array<{ file: string; line: number; column: number; code: number; message: string }>;
      libraryVariant?: 'core' | 'full';
      excludedModules?: string[];
      includedIntegrations?: string[];
      uncompressedBytes?: number;
      projectName?: string;
      entryPath?: string;
      engineVersion?: string;
      engineFingerprint?: string;
      engineUpToDate?: boolean;
      engineFilesIncluded?: boolean;
      warning?: string;
      files?: Record<string, string>;
      engineFiles?: Record<string, string>;
      workspaceFiles?: Record<string, string>;
      workspaceReadme?: string;
      binaryAssetPaths?: string[];
      runtimeJsonAssetPaths?: string[];
      scenes?: ExportedSceneSummary[];
      pipelineReport?: ExportPipelineReport;
      verifiedExports?: StandaloneExportResult['verifiedExports'];
      stats?: StandaloneExportResult['stats'];
    };

    if (!res.ok || !data.ok || !data.files) {
      const diagText = data.diagnostics?.length
        ? '\n' + data.diagnostics.map((d) => `${d.file} (${d.line}:${d.column}): ${d.message}`).join('\n')
        : '';
      const prefix = data.failedStage ? `[${data.failedStage}] ` : '';
      throw new Error(prefix + (data.error || `Export failed (HTTP ${res.status}).`) + diagText);
    }

    const rootFolder =
      params.mode === 'library'
        ? 'Alpha'
        : assertSafeRelativeExportPath(data.projectName || params.projectName || 'alpha-project');
    const engineVersion = data.engineVersion ?? '1.1.0';
    const engineFingerprint = data.engineFingerprint ?? '';
    const engineFilesIncluded = data.engineFilesIncluded !== false;
    const engineUpToDate = Boolean(data.engineUpToDate);
    const engineFiles = data.engineFiles ?? {};
    const verifiedExports = data.verifiedExports ?? {
      checkedFiles: 0,
      missingExports: 0,
      exportedSymbolsCount: 0,
    };
    const stats = data.stats ?? {
      totalTextFiles: Object.keys(data.files).length,
      engineModules: 0,
      inkModules: 0,
      box2dExports: 0,
      userCodeFiles: 0,
      sceneCount: data.scenes?.length ?? 1,
      assetCount: assetList.length,
      engineBytesSkipped: 0,
    };

    const readRequiredAssetBlob = async (asset: AssetFile): Promise<Blob> => {
      if (asset.blob) return asset.blob;
      if (!params.readAssetBlob) {
        throw new Error(`No binary reader supplied for asset "${asset.relativePath}".`);
      }
      try {
        return await params.readAssetBlob(asset.relativePath);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new Error(`Failed to package required asset "${asset.relativePath}": ${msg}`);
      }
    };

    // Remember engine fingerprint in localStorage whenever engine files are delivered
    if (engineFingerprint && (engineFilesIncluded || params.mode === 'project' || params.mode === 'library')) {
      setLastExportedEngineInfo(engineFingerprint, engineVersion);
    }

    // 1. Direct write into user-selected local workspace root folder (one-time engine install!)
    if (params.mode === 'workspace' && params.targetDirHandle) {
      const dirHandle = params.targetDirHandle;

      // Write shared `alpha-engine/` ONLY when missing or updated
      if (engineFilesIncluded && Object.keys(engineFiles).length > 0) {
        for (const [relPath, content] of Object.entries(engineFiles)) {
          await writeTextFileToDir(dirHandle, assertSafeRelativeExportPath(relPath), content);
        }
      }

      // Write project files into `<root>/<projectName>/...`
      for (const [relPath, content] of Object.entries(data.files)) {
        await writeTextFileToDir(
          dirHandle,
          `${rootFolder}/${assertSafeRelativeExportPath(relPath)}`,
          content
        );
      }

      // Write binary media assets into `<root>/<projectName>/<assetPath>` — never silently skip errors
      if (includeAssets && assetList.length > 0) {
        for (const asset of assetList) {
          const safeAssetRel = assertSafeRelativeExportPath(asset.relativePath);
          const blob = await readRequiredAssetBlob(asset);
          await writeBlobFileToDir(dirHandle, `${rootFolder}/${safeAssetRel}`, blob);
        }
      }

      // Update `<root>/alpha-workspace.json` registry & regenerate `<root>/index.html` launcher
      let existingProjects: WorkspaceProjectEntry[] = [];
      const existingManifestText = await readTextFileFromDir(dirHandle, 'alpha-workspace.json');
      if (existingManifestText) {
        try {
          const parsed = JSON.parse(existingManifestText) as { projects?: WorkspaceProjectEntry[] };
          if (Array.isArray(parsed.projects)) {
            existingProjects = parsed.projects;
          }
        } catch {
          existingProjects = [];
        }
      }

      const nextProjects = existingProjects.filter((p) => p.slug !== rootFolder);
      nextProjects.push({
        slug: rootFolder,
        name: params.projectName || rootFolder,
        entryPath: data.entryPath || params.entryPath || 'scene.ts',
        scenes: data.scenes?.map((s) => s.path),
        exportedAt: new Date().toISOString(),
        assetCount: stats.assetCount,
      });

      await writeTextFileToDir(
        dirHandle,
        'alpha-workspace.json',
        JSON.stringify(
          {
            workspaceVersion: 2,
            engineVersion,
            engineFingerprint,
            updatedAt: new Date().toISOString(),
            projects: nextProjects,
          },
          null,
          2
        )
      );
      await writeTextFileToDir(
        dirHandle,
        'index.html',
        generateWorkspaceLauncherHtml(nextProjects, engineVersion, engineFingerprint)
      );
      if (data.workspaceFiles) {
        for (const [relPath, content] of Object.entries(data.workspaceFiles)) {
          await writeTextFileToDir(dirHandle, assertSafeRelativeExportPath(relPath), content);
        }
      } else if (data.workspaceReadme) {
        await writeTextFileToDir(dirHandle, 'README.md', data.workspaceReadme);
      }

      return {
        ok: true,
        mode: 'workspace',
        writtenToDirectory: dirHandle.name,
        archiveName: `${dirHandle.name}/${rootFolder}`,
        warning: data.warning ?? '',
        engineVersion,
        engineFingerprint,
        engineUpToDate,
        engineFilesIncluded,
        scenes: data.scenes,
        pipelineReport: data.pipelineReport,
        verifiedExports,
        stats,
      };
    }

    // 2. ZIP Download (full standalone, library only, or shared workspace ZIP)
    const zip = new ZipArchiveBuilder();

    if (params.mode === 'workspace') {
      if (engineFilesIncluded && Object.keys(engineFiles).length > 0) {
        for (const [relPath, textContent] of Object.entries(engineFiles)) {
          zip.addTextFile(assertSafeRelativeExportPath(relPath), textContent);
        }
        if (data.workspaceFiles) {
          for (const [relPath, textContent] of Object.entries(data.workspaceFiles)) {
            zip.addTextFile(assertSafeRelativeExportPath(relPath), textContent);
          }
        } else if (data.workspaceReadme) {
          zip.addTextFile('README.md', data.workspaceReadme);
        }
        const entryList: WorkspaceProjectEntry[] = [
          {
            slug: rootFolder,
            name: params.projectName || rootFolder,
            entryPath: data.entryPath || params.entryPath || 'scene.ts',
            scenes: data.scenes?.map((s) => s.path),
            exportedAt: new Date().toISOString(),
            assetCount: stats.assetCount,
          },
        ];
        zip.addTextFile(
          'index.html',
          generateWorkspaceLauncherHtml(entryList, engineVersion, engineFingerprint)
        );
      }

      for (const [relPath, textContent] of Object.entries(data.files)) {
        zip.addTextFile(`${rootFolder}/${assertSafeRelativeExportPath(relPath)}`, textContent);
      }

      if (includeAssets && assetList.length > 0) {
        for (const asset of assetList) {
          const safeAssetRel = assertSafeRelativeExportPath(asset.relativePath);
          const blob = await readRequiredAssetBlob(asset);
          await zip.addFile(`${rootFolder}/${safeAssetRel}`, blob, new Date(asset.lastModified));
        }
      }

      const archiveName = engineFilesIncluded
        ? `alpha-workspace-${rootFolder}.zip`
        : `${rootFolder}-project-only.zip`;
      FileExporter.downloadBlob(zip.generateZipBlob(), archiveName);

      return {
        ok: true,
        mode: 'workspace',
        archiveName,
        warning: data.warning ?? '',
        engineVersion,
        engineFingerprint,
        engineUpToDate,
        engineFilesIncluded,
        scenes: data.scenes,
        pipelineReport: data.pipelineReport,
        verifiedExports,
        stats,
      };
    }

    // `project` (full standalone self-contained) or `library` (`Alpha/` standalone library ZIP)
    for (const [relPath, textContent] of Object.entries(data.files)) {
      zip.addTextFile(`${rootFolder}/${assertSafeRelativeExportPath(relPath)}`, textContent);
    }

    if (params.mode === 'project' && includeAssets && assetList.length > 0) {
      for (const asset of assetList) {
        const safeAssetRel = assertSafeRelativeExportPath(asset.relativePath);
        const blob = await readRequiredAssetBlob(asset);
        await zip.addFile(`${rootFolder}/${safeAssetRel}`, blob, new Date(asset.lastModified));
      }
    }

    const zipBlob = zip.generateZipBlob();
    const archiveName =
      params.mode === 'library' ? 'Alpha.zip' : `${rootFolder}-standalone.zip`;
    FileExporter.downloadBlob(zipBlob, archiveName);

    return {
      ok: true,
      mode: params.mode,
      libraryVariant: data.libraryVariant,
      excludedModules: data.excludedModules,
      includedIntegrations: data.includedIntegrations,
      uncompressedBytes: data.uncompressedBytes,
      zipByteSize: zipBlob.size,
      archiveName,
      warning: data.warning ?? '',
      engineVersion,
      engineFingerprint,
      engineUpToDate,
      engineFilesIncluded,
      scenes: data.scenes,
      pipelineReport: data.pipelineReport,
      verifiedExports,
      stats,
    };
  }
}
