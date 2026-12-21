import { PathResolver } from '../filesystem/PathResolver';
import { VirtualFileSystem } from '../filesystem/VirtualFileSystem';
import { FileOperations } from '../filesystem/FileOperations';
import { AssetRegistry } from '../assets/AssetRegistry';

export interface TestResultItem {
  id: string;
  name: string;
  category: 'path_resolver' | 'file_operations' | 'ambiguity' | 'security';
  passed: boolean;
  message: string;
  details?: string;
}

export class ExplorerTestSuite {
  /**
   * Runs complete test suite covering all path resolution edge cases,
   * duplicate filename ambiguity detection, traversal security, and file operations.
   */
  static async runAllTests(): Promise<{ results: TestResultItem[]; passedCount: number; totalCount: number }> {
    const results: TestResultItem[] = [];

    const record = (
      id: string,
      name: string,
      category: 'path_resolver' | 'file_operations' | 'ambiguity' | 'security',
      passed: boolean,
      message: string,
      details?: string
    ) => {
      results.push({ id, name, category, passed, message, details });
    };

    // 1. PathResolver: Forward-slash normalization & separator collapse
    try {
      const norm1 = PathResolver.normalize('assets//sounds///jump.wav');
      const pass1 = norm1 === 'assets/sounds/jump.wav';
      record(
        'norm_collapse',
        'Separator Collapse',
        'path_resolver',
        pass1,
        pass1 ? 'Normalized multiple slashes to single forward slash' : `Expected "assets/sounds/jump.wav", got "${norm1}"`
      );

      const normBack = PathResolver.normalize('assets\\sprites\\bird.png');
      const passBack = normBack === 'assets/sprites/bird.png';
      record(
        'norm_backslash',
        'Backslash Conversion',
        'path_resolver',
        passBack,
        passBack ? 'Converted Windows backslashes to standard forward slashes' : `Expected "assets/sprites/bird.png", got "${normBack}"`
      );
    } catch (err) {
      record('norm_err', 'Normalization Error', 'path_resolver', false, String(err));
    }

    // 2. Relative resolution: dot and double-dot
    try {
      const rel1 = PathResolver.normalize('assets/sounds/../sprites/./bird.png');
      const passRel1 = rel1 === 'assets/sprites/bird.png';
      record(
        'rel_dot_doubledot',
        'Dot and Double-Dot Navigation',
        'path_resolver',
        passRel1,
        passRel1 ? 'Correctly navigated parent directory and dropped current directory dots' : `Got "${rel1}"`
      );
    } catch (err) {
      record('rel_err', 'Relative Navigation Error', 'path_resolver', false, String(err));
    }

    // 3. Security: Traversal escape prevention
    try {
      const isSafe1 = PathResolver.isTraversalSafe('../../etc/passwd');
      const isSafe2 = PathResolver.isTraversalSafe('assets/../../../escape');
      const isSafe3 = PathResolver.isTraversalSafe('assets/sounds/../sounds/jump.wav');
      const passSecurity = !isSafe1 && !isSafe2 && isSafe3;
      record(
        'security_traversal',
        'Root Traversal Escape Prevention',
        'security',
        passSecurity,
        passSecurity ? 'Blocked root directory escaping references while allowing safe internal backtracking' : 'Failed traversal security check'
      );
    } catch (err) {
      record('sec_err', 'Security Check Error', 'security', false, String(err));
    }

    // 4. Duplicate Filename Ambiguity Detection
    try {
      const vfs = new VirtualFileSystem({ persist: false });
      const registry = new AssetRegistry(vfs);
      await registry.sync();

      // In VirtualFileSystem, we registered both:
      // 'assets/sounds/jump.wav' and 'assets/effects/jump.wav'
      const resolution = registry.resolve('jump.wav');
      const isAmbiguous =
        !resolution.success &&
        resolution.ambiguityType === 'ambiguous_filename' &&
        Array.isArray(resolution.candidates) &&
        resolution.candidates.length >= 2;

      record(
        'ambiguity_duplicate',
        'Duplicate Filename Ambiguity Detection',
        'ambiguity',
        isAmbiguous,
        isAmbiguous
          ? `Correctly identified duplicate "jump.wav" across 2 directories (${resolution.candidates?.length} candidates)`
          : `Failed: success=${resolution.success}, type=${resolution.ambiguityType}`
      );

      // Unambiguous project-relative query for the same file should succeed
      const directResolve = registry.resolve('assets/sounds/jump.wav');
      const directPass = directResolve.success && directResolve.asset?.relativePath === 'assets/sounds/jump.wav';
      record(
        'ambiguity_unambiguous',
        'Project-Relative Path Resolution',
        'ambiguity',
        directPass,
        directPass ? 'Direct relative path resolved with zero ambiguity' : 'Failed to resolve direct path'
      );
    } catch (err) {
      record('ambiguity_err', 'Ambiguity Test Error', 'ambiguity', false, String(err));
    }

    // 5. FileOperations: Safe creation, renaming, moving, and deletion
    try {
      const testVfs = new VirtualFileSystem({ persist: false });
      const ops = new FileOperations(testVfs);

      // Create new folder
      const folderRes = await ops.createFolder('assets', 'test_folder');
      const listAfterFolder = await testVfs.listDirectory('assets');
      const folderCreated = folderRes.success && listAfterFolder.directories.includes('assets/test_folder');
      record(
        'ops_create_folder',
        'Create Directory',
        'file_operations',
        folderCreated,
        folderCreated ? 'Successfully created nested folder "assets/test_folder"' : 'Failed to create directory'
      );

      // Create text file
      const fileRes = await ops.createTextFile('assets/test_folder', 'config.json', '{"test": true}');
      const readCreated = await testVfs.readFile('assets/test_folder/config.json');
      const textContent = await readCreated.text();
      const fileCreated = fileRes.success && textContent.includes('"test": true');
      record(
        'ops_create_file',
        'Create Text File',
        'file_operations',
        fileCreated,
        fileCreated ? 'Successfully wrote and verified file content' : 'Failed to write text file'
      );

      // Rename file
      const renameRes = await ops.renameItem('assets/test_folder/config.json', 'settings.json');
      const listAfterRename = await testVfs.listDirectory('assets/test_folder');
      const fileRenamed = renameRes.success && listAfterRename.files.some((f) => f.name === 'settings.json');
      record(
        'ops_rename_file',
        'Rename File',
        'file_operations',
        fileRenamed,
        fileRenamed ? 'Renamed "config.json" -> "settings.json"' : 'Failed to rename file'
      );

      // Duplicate file
      const dupRes = await ops.duplicateFile('assets/test_folder/settings.json');
      const listAfterDup = await testVfs.listDirectory('assets/test_folder');
      const fileDuplicated = dupRes.success && listAfterDup.files.some((f) => f.name.includes('(copy)'));
      record(
        'ops_duplicate_file',
        'Duplicate File',
        'file_operations',
        fileDuplicated,
        fileDuplicated ? 'Duplicated file with auto-incremented suffix' : 'Failed to duplicate file'
      );

      // Delete item
      const delRes = await ops.deleteItems([{ path: 'assets/test_folder', isDirectory: true }]);
      const listAfterDel = await testVfs.listDirectory('assets');
      const folderDeleted = delRes.success && !listAfterDel.directories.includes('assets/test_folder');
      record(
        'ops_delete',
        'Delete Directory & Children',
        'file_operations',
        folderDeleted,
        folderDeleted ? 'Deleted directory and cleaned up references' : 'Failed to delete directory'
      );
    } catch (err) {
      record('ops_err', 'File Operations Error', 'file_operations', false, String(err));
    }

    // 6. Real Root / Virtual Root Hierarchy & LocalStorage Persistence
    try {
      const scratchKey = `alpha_selftest_vfs_${Date.now()}`;
      const writerVfs = new VirtualFileSystem({ persist: true, storageKey: scratchKey, autoHydrate: true });
      const rootList = await writerVfs.listDirectory('');
      const hasVirtualRoot = rootList.directories.includes('virtual-root') && rootList.directories.includes('assets');

      await writerVfs.writeFile('virtual-root/persisted_scene.ts', 'export const ok = true;\n');
      await writerVfs.writeFile(
        'virtual-root/saved_sprite.svg',
        new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"/>'], { type: 'image/svg+xml' })
      );

      const readerVfs = new VirtualFileSystem({ persist: true, storageKey: scratchKey, autoHydrate: true });
      const savedTs = await readerVfs.readFile('virtual-root/persisted_scene.ts');
      const savedSvg = await readerVfs.readFile('virtual-root/saved_sprite.svg');
      const persistedOk =
        hasVirtualRoot &&
        (await savedTs.text()).includes('export const ok = true') &&
        savedSvg.type === 'image/svg+xml' &&
        (await savedSvg.text()).includes('<svg');

      readerVfs.resetStorageToDefault();
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(scratchKey);
      }

      record(
        'storage_virtual_root',
        'Real Root / Virtual Root & Persistence',
        'file_operations',
        persistedOk,
        persistedOk
          ? 'Real root contains virtual-root & project folders; text and image Blobs persist cleanly'
          : 'Failed to verify real/virtual root hierarchy or persistence'
      );
    } catch (err) {
      record('storage_err', 'Persistence Check Error', 'file_operations', false, String(err));
    }

    const passedCount = results.filter((r) => r.passed).length;
    return {
      results,
      passedCount,
      totalCount: results.length,
    };
  }
}
