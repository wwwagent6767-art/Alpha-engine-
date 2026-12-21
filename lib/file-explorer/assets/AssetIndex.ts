import type {
  AssetFile,
  DirectoryNode,
  ExplorerFilterOptions,
  SortField,
  SortDirection,
} from '../types/AssetTypes';
import { PathResolver } from '../filesystem/PathResolver';

export interface BreadcrumbItem {
  name: string;
  path: string;
}

export class AssetIndex {
  /**
   * Builds a hierarchical directory tree suitable for the left-side tree view.
   */
  static buildTree(directories: string[], assets: AssetFile[]): DirectoryNode {
    const root: DirectoryNode = {
      id: 'node_root',
      name: 'Real Root (alpha-root)',
      path: '',
      parentPath: '',
      children: [],
      fileIds: [],
      isExpanded: true,
    };

    const nodeMap = new Map<string, DirectoryNode>();
    nodeMap.set('', root);

    // Sort directories by depth so parent nodes exist before child nodes
    const sortedDirs = [...directories]
      .filter((d) => d.length > 0)
      .sort((a, b) => a.split('/').length - b.split('/').length);

    for (const dirPath of sortedDirs) {
      const parent = PathResolver.getParent(dirPath);
      const name = PathResolver.getFilename(dirPath);
      const node: DirectoryNode = {
        id: `node_${dirPath.replace(/[^a-zA-Z0-9]/g, '_')}`,
        name,
        path: dirPath,
        parentPath: parent,
        children: [],
        fileIds: [],
        isExpanded: false,
      };
      nodeMap.set(dirPath, node);

      const parentNode = nodeMap.get(parent);
      if (parentNode) {
        parentNode.children.push(node);
      } else {
        root.children.push(node);
      }
    }

    // Assign file IDs to their parent directory nodes
    for (const asset of assets) {
      const parentNode = nodeMap.get(asset.parentPath);
      if (parentNode) {
        parentNode.fileIds.push(asset.id);
      } else {
        root.fileIds.push(asset.id);
      }
    }

    // Sort children alphabetically (keeping virtual-root first inside Real Root)
    const sortNodeChildren = (node: DirectoryNode) => {
      node.children.sort((a, b) => {
        if (node.path === '') {
          if (a.path === 'virtual-root') return -1;
          if (b.path === 'virtual-root') return 1;
        }
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      });
      for (const child of node.children) {
        sortNodeChildren(child);
      }
    };
    sortNodeChildren(root);

    return root;
  }

  /**
   * Filters a list of assets according to search queries, categories, and size limits.
   */
  static filter(assets: AssetFile[], options: ExplorerFilterOptions): AssetFile[] {
    let results = assets;

    // Search query matching filename, relativePath, or extension
    if (options.searchQuery && options.searchQuery.trim().length > 0) {
      const q = options.searchQuery.trim().toLowerCase();
      results = results.filter((a) => {
        return (
          a.name.toLowerCase().includes(q) ||
          a.relativePath.toLowerCase().includes(q) ||
          a.extension.toLowerCase().includes(q)
        );
      });
    }

    // Category filter
    if (options.category && options.category !== 'all') {
      results = results.filter((a) => a.category === options.category);
    }

    // Extension filter
    if (options.extension) {
      const ext = options.extension.toLowerCase().replace(/^\./, '');
      results = results.filter((a) => a.extension.toLowerCase() === ext);
    }

    // Size range
    if (typeof options.minSize === 'number') {
      results = results.filter((a) => a.size >= options.minSize!);
    }
    if (typeof options.maxSize === 'number') {
      results = results.filter((a) => a.size <= options.maxSize!);
    }

    return results;
  }

  /**
   * Sorts assets according to field and direction.
   */
  static sort(assets: AssetFile[], field: SortField, direction: SortDirection): AssetFile[] {
    const multiplier = direction === 'asc' ? 1 : -1;
    const sorted = [...assets];

    sorted.sort((a, b) => {
      switch (field) {
        case 'name':
          return multiplier * a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
        case 'extension': {
          const extDiff = a.extension.localeCompare(b.extension, undefined, { sensitivity: 'base' });
          if (extDiff !== 0) return multiplier * extDiff;
          return multiplier * a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
        }
        case 'size':
          return multiplier * (a.size - b.size);
        case 'modified':
          return multiplier * (a.lastModified - b.lastModified);
        default:
          return 0;
      }
    });

    return sorted;
  }

  /**
   * Generates breadcrumbs hierarchy for a given directory path.
   */
  static getBreadcrumbs(path: string): BreadcrumbItem[] {
    const norm = PathResolver.normalize(path);
    const crumbs: BreadcrumbItem[] = [{ name: 'Real Root', path: '' }];
    if (!norm) return crumbs;

    const parts = norm.split('/');
    let accum = '';
    for (const part of parts) {
      accum = accum ? `${accum}/${part}` : part;
      crumbs.push({ name: part, path: accum });
    }

    return crumbs;
  }
}
