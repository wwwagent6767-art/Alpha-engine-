const IDB_NAME = 'alpha-export-workspace-db';
const IDB_STORE = 'handles';
const ROOT_HANDLE_KEY = 'export_root_dir';
const LS_ENGINE_FINGERPRINT_KEY = 'alpha_exported_engine_fingerprint';
const LS_ENGINE_VERSION_KEY = 'alpha_exported_engine_version';
const LS_WORKSPACE_NAME_KEY = 'alpha_exported_workspace_name';

export interface StoredEngineMeta {
  version: string;
  fingerprint: string;
  engineModules?: number;
  inkModules?: number;
  box2dExports?: number;
  exportedSymbolsCount?: number;
}

export function isDirectoryPickerSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
  );
}

/**
 * Best-effort check for whether we are inside a cross-origin iframe where
 * showDirectoryPicker() is blocked by browser Permissions Policy.
 */
export function isLikelyCrossOriginFrame(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function openHandleDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveWorkspaceRootHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  const db = await openHandleDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(handle, ROOT_HANDLE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  try {
    localStorage.setItem(LS_WORKSPACE_NAME_KEY, handle.name);
  } catch {
    // ignore storage quota errors
  }
}

export async function loadWorkspaceRootHandle(): Promise<FileSystemDirectoryHandle | null> {
  const db = await openHandleDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(ROOT_HANDLE_KEY);
      req.onsuccess = () => resolve((req.result as FileSystemDirectoryHandle | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function clearWorkspaceRootHandle(): Promise<void> {
  const db = await openHandleDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete(ROOT_HANDLE_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  try {
    localStorage.removeItem(LS_WORKSPACE_NAME_KEY);
  } catch {
    // ignore
  }
}

export async function ensureReadWritePermission(
  handle: FileSystemDirectoryHandle,
  requestIfNeeded = true
): Promise<boolean> {
  const permHandle = handle as unknown as {
    queryPermission?: (desc: { mode: 'readwrite' }) => Promise<PermissionState>;
    requestPermission?: (desc: { mode: 'readwrite' }) => Promise<PermissionState>;
  };
  try {
    if (typeof permHandle.queryPermission === 'function') {
      const current = await permHandle.queryPermission({ mode: 'readwrite' });
      if (current === 'granted') return true;
    }
    if (requestIfNeeded && typeof permHandle.requestPermission === 'function') {
      const requested = await permHandle.requestPermission({ mode: 'readwrite' });
      return requested === 'granted';
    }
  } catch {
    return false;
  }
  return true;
}

export async function pickWorkspaceRootHandle(): Promise<FileSystemDirectoryHandle> {
  const picker = (
    window as unknown as {
      showDirectoryPicker?: (opts?: { mode?: 'readwrite'; id?: string }) => Promise<FileSystemDirectoryHandle>;
    }
  ).showDirectoryPicker;
  if (typeof picker !== 'function') {
    throw new Error('Your browser does not support direct folder access. Use the ZIP export options instead.');
  }
  const handle = await picker({ mode: 'readwrite', id: 'alpha-export-workspace' });
  await saveWorkspaceRootHandle(handle);
  return handle;
}

/**
 * Reads `<root>/alpha-engine/alpha-engine-meta.json` directly from the chosen local folder.
 */
export async function readInstalledEngineMeta(
  rootHandle: FileSystemDirectoryHandle
): Promise<StoredEngineMeta | null> {
  try {
    const engineDir = await rootHandle.getDirectoryHandle('alpha-engine', { create: false });
    const metaFile = await engineDir.getFileHandle('alpha-engine-meta.json', { create: false });
    const file = await metaFile.getFile();
    const parsed = JSON.parse(await file.text()) as StoredEngineMeta;
    if (parsed && typeof parsed.fingerprint === 'string' && typeof parsed.version === 'string') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function splitSafeWorkspaceRelPath(relPath: string): string[] {
  const cleaned = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const segs = cleaned.split('/').filter(Boolean);
  for (const seg of segs) {
    if (seg === '.' || seg === '..' || seg.includes('\0') || seg.includes(':')) {
      throw new Error(`Unsafe workspace path "${relPath}" rejected.`);
    }
  }
  return segs;
}

export async function readTextFileFromDir(
  rootHandle: FileSystemDirectoryHandle,
  relPath: string
): Promise<string | null> {
  try {
    const segs = splitSafeWorkspaceRelPath(relPath);
    if (segs.length === 0) return null;
    let dir = rootHandle;
    for (let i = 0; i < segs.length - 1; i++) {
      dir = await dir.getDirectoryHandle(segs[i], { create: false });
    }
    const fh = await dir.getFileHandle(segs[segs.length - 1], { create: false });
    const f = await fh.getFile();
    return await f.text();
  } catch {
    return null;
  }
}

export async function writeTextFileToDir(
  rootHandle: FileSystemDirectoryHandle,
  relPath: string,
  content: string
): Promise<void> {
  const segs = splitSafeWorkspaceRelPath(relPath);
  if (segs.length === 0) return;
  let dir = rootHandle;
  for (let i = 0; i < segs.length - 1; i++) {
    dir = await dir.getDirectoryHandle(segs[i], { create: true });
  }
  const fh = await dir.getFileHandle(segs[segs.length - 1], { create: true });
  const writable = await fh.createWritable();
  await writable.write(content);
  await writable.close();
}

export async function writeBlobFileToDir(
  rootHandle: FileSystemDirectoryHandle,
  relPath: string,
  blob: Blob
): Promise<void> {
  const segs = splitSafeWorkspaceRelPath(relPath);
  if (segs.length === 0) return;
  let dir = rootHandle;
  for (let i = 0; i < segs.length - 1; i++) {
    dir = await dir.getDirectoryHandle(segs[i], { create: true });
  }
  const fh = await dir.getFileHandle(segs[segs.length - 1], { create: true });
  const writable = await fh.createWritable();
  await writable.write(blob);
  await writable.close();
}

export function getLastExportedEngineInfo(): { fingerprint: string; version: string } | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const fingerprint = localStorage.getItem(LS_ENGINE_FINGERPRINT_KEY);
    const version = localStorage.getItem(LS_ENGINE_VERSION_KEY);
    if (fingerprint && version) return { fingerprint, version };
  } catch {
    // ignore
  }
  return null;
}

export function setLastExportedEngineInfo(fingerprint: string, version: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(LS_ENGINE_FINGERPRINT_KEY, fingerprint);
    localStorage.setItem(LS_ENGINE_VERSION_KEY, version);
  } catch {
    // ignore
  }
}

export function clearLastExportedEngineInfo(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(LS_ENGINE_FINGERPRINT_KEY);
    localStorage.removeItem(LS_ENGINE_VERSION_KEY);
  } catch {
    // ignore
  }
}
