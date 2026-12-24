import { Ragdoll, SkeletonSpec, Skeletons } from './assemblies';
import { alphaConsole } from './console';
import { ensureCCW } from './destruction';
import { IVec2, Vec2, clamp } from './math';
import type { RigidBody } from './rigidBody';
import type { SoftBody } from './softBody';
import type { RagdollSpriteMap, SpriteConfig } from './types';
import type { World } from './world';

export type NatureMode = 'rigid' | 'softbody' | 'ragdoll';

export interface SimpleImageData {
  width: number;
  height: number;
  data: Uint8ClampedArray | number[];
}

export interface EditableMeshNode {
  index: number;
  x: number;
  y: number;
  u: number;
  v: number;
  pinned: boolean;
}

export interface EditableMeshData {
  cols: number;
  rows: number;
  nodes: EditableMeshNode[];
  triangles: Array<[number, number, number]>;
}

export interface SpriteNatureConfig {
  id?: string;
  label?: string;
  /** Image asset path, URL, data URI, or SpriteConfig */
  image: string | SpriteConfig;
  /** Physics interpretation of the visual image */
  nature: NatureMode;
  position: IVec2;
  width?: number;
  height?: number;
  /** Configurable rigidness in [0, 1] (0 = flexible/compliant, 1 = rigid/stiff) */
  rigidness?: number;
  /** Optional raw ImageData for alpha-contour convex hull extraction (rigid mode) */
  imageData?: SimpleImageData;
  alphaThreshold?: number;
  maxHullVertices?: number;
  /** Softbody grid density (softbody mode) */
  meshCols?: number;
  meshRows?: number;
  tearThreshold?: number;
  pressure?: number;
  pinnedIndices?: number[];
  /** Ragdoll skeleton preset or custom skeleton (ragdoll mode) */
  skeletonPreset?: 'frontViewHuman11' | 'sideViewHuman11' | 'sideViewElephant';
  customSkeleton?: SkeletonSpec;
  ragdollScale?: number;
  boneSprites?: RagdollSpriteMap;
  /** General physics props */
  mass?: number;
  density?: number;
  friction?: number;
  restitution?: number;
  isStatic?: boolean;
  windowId?: string;
  color?: string;
  strokeColor?: string;
}

export interface NatureEntityHandle {
  nature: NatureMode;
  body?: RigidBody;
  softBody?: SoftBody;
  ragdoll?: Ragdoll;
  warnings: string[];
  setRigidness: (value: number) => void;
  updateMeshNode: (index: number, position: IVec2) => boolean;
  setNodePinned: (index: number, pinned: boolean) => boolean;
  destroy: () => void;
}

function cross(o: IVec2, a: IVec2, b: IVec2): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

/** Andrew's monotone chain convex hull (returns CCW vertices). */
export function computeConvexHull(points: IVec2[]): Vec2[] {
  if (points.length <= 3) return ensureCCW(points);
  const sorted = points
    .map((p) => new Vec2(p.x, p.y))
    .sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));

  const lower: Vec2[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: Vec2[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  const hull = lower.concat(upper);
  return hull.length >= 3 ? ensureCCW(hull) : ensureCCW(points.slice(0, 3));
}

/**
 * Extract a simplified local convex polygon collider from pixel alpha data.
 * Pure Node- and browser-safe (works with Canvas ImageData or mock buffers).
 */
export function extractColliderFromImageData(
  imageData: SimpleImageData,
  targetWidth: number,
  targetHeight: number,
  alphaThreshold = 32,
  maxVertices = 12
): Vec2[] {
  const { width, height, data } = imageData;
  if (width <= 0 || height <= 0 || data.length < width * height * 4) {
    const hw = Math.max(4, targetWidth * 0.5);
    const hh = Math.max(4, targetHeight * 0.5);
    return ensureCCW([
      new Vec2(-hw, -hh),
      new Vec2(hw, -hh),
      new Vec2(hw, hh),
      new Vec2(-hw, hh),
    ]);
  }

  const threshold = clamp(alphaThreshold, 1, 254);
  const stepX = Math.max(1, Math.floor(width / 32));
  const stepY = Math.max(1, Math.floor(height / 32));
  const boundaryPts: IVec2[] = [];

  for (let y = 0; y < height; y += stepY) {
    let minX = -1;
    let maxX = -1;
    for (let x = 0; x < width; x += stepX) {
      const a = data[(y * width + x) * 4 + 3];
      if (a >= threshold) {
        if (minX < 0) minX = x;
        maxX = x;
      }
    }
    if (minX >= 0) {
      boundaryPts.push({
        x: (minX / Math.max(1, width - 1) - 0.5) * targetWidth,
        y: (y / Math.max(1, height - 1) - 0.5) * targetHeight,
      });
      if (maxX !== minX) {
        boundaryPts.push({
          x: (maxX / Math.max(1, width - 1) - 0.5) * targetWidth,
          y: (y / Math.max(1, height - 1) - 0.5) * targetHeight,
        });
      }
    }
  }

  if (boundaryPts.length < 3) {
    const hw = Math.max(4, targetWidth * 0.5);
    const hh = Math.max(4, targetHeight * 0.5);
    return ensureCCW([
      new Vec2(-hw, -hh),
      new Vec2(hw, -hh),
      new Vec2(hw, hh),
      new Vec2(-hw, hh),
    ]);
  }

  let hull = computeConvexHull(boundaryPts);
  const limit = clamp(Math.floor(maxVertices), 4, 24);
  if (hull.length > limit) {
    const reduced: Vec2[] = [];
    for (let i = 0; i < limit; i++) {
      const idx = Math.floor((i / limit) * hull.length);
      reduced.push(hull[idx]);
    }
    hull = ensureCCW(reduced);
  }
  return hull;
}

/** Generate an editable UV-mapped softbody mesh template for previewing or custom rigging. */
export function generateEditableSoftMesh(
  cols: number,
  rows: number,
  width: number,
  height: number,
  center: IVec2 = { x: 0, y: 0 },
  pinnedIndices: number[] = []
): EditableMeshData {
  const cCount = clamp(Math.floor(cols), 2, 12);
  const rCount = clamp(Math.floor(rows), 2, 12);
  const pinned = new Set(pinnedIndices);
  const nodes: EditableMeshNode[] = [];
  const triangles: Array<[number, number, number]> = [];

  const startX = center.x - width * 0.5;
  const startY = center.y - height * 0.5;

  for (let r = 0; r < rCount; r++) {
    for (let c = 0; c < cCount; c++) {
      const u = cCount > 1 ? c / (cCount - 1) : 0.5;
      const v = rCount > 1 ? r / (rCount - 1) : 0.5;
      const idx = r * cCount + c;
      nodes.push({
        index: idx,
        x: startX + u * width,
        y: startY + v * height,
        u,
        v,
        pinned: pinned.has(idx),
      });
    }
  }

  for (let r = 0; r < rCount - 1; r++) {
    for (let c = 0; c < cCount - 1; c++) {
      const a = r * cCount + c;
      const b = a + 1;
      const d = (r + 1) * cCount + c;
      const e = d + 1;
      triangles.push([a, b, e], [a, e, d]);
    }
  }

  return { cols: cCount, rows: rCount, nodes, triangles };
}

/**
 * Create a physics entity from an image according to its `nature`:
 * - `'rigid'`: Sprite rendered over a simplified collider (auto convex hull when `imageData` is provided).
 * - `'softbody'`: Editable UV-mapped triangle mesh driven by `SoftBody` springs & `rigidness`.
 * - `'ragdoll'`: Articulated multi-bone ragdoll using a skeleton preset or custom bone rig.
 */
export function buildSpriteEntity(world: World, config: SpriteNatureConfig): NatureEntityHandle {
  const spriteCfg: SpriteConfig =
    typeof config.image === 'string' ? { src: config.image } : { ...config.image };
  const width = Math.max(12, config.width ?? spriteCfg.width ?? 96);
  const height = Math.max(12, config.height ?? spriteCfg.height ?? 96);
  const rigidness = clamp(
    Number.isFinite(config.rigidness) ? config.rigidness! : config.nature === 'softbody' ? 0.45 : 0.9,
    0,
    1
  );
  const warnings: string[] = [];

  spriteCfg.width = width;
  spriteCfg.height = height;

  if (config.nature === 'rigid') {
    const hull = config.imageData
      ? extractColliderFromImageData(
          config.imageData,
          width,
          height,
          config.alphaThreshold ?? 32,
          config.maxHullVertices ?? 12
        )
      : null;

    const body = world.addRigidBody({
      id: config.id,
      label: config.label ?? 'SpriteRigid',
      shape: hull ? 'polygon' : 'box',
      vertices: hull ?? undefined,
      width,
      height,
      position: config.position,
      mass: config.mass,
      density: config.density ?? 1.0,
      friction: config.friction ?? 0.45,
      restitution: config.restitution ?? 0.15,
      isStatic: config.isStatic ?? false,
      rigidness,
      sprite: spriteCfg,
      windowId: config.windowId,
      color: config.color ?? '#38BDF8',
      strokeColor: config.strokeColor ?? '#7DD3FC',
    });

    return {
      nature: 'rigid',
      body,
      warnings,
      setRigidness: (v: number) => body.setRigidness(v),
      updateMeshNode: () => false,
      setNodePinned: () => false,
      destroy: () => {
        world.removeRigidBody(body.id);
      },
    };
  }

  if (config.nature === 'softbody') {
    const cols = clamp(Math.floor(config.meshCols ?? 4), 2, 10);
    const rows = clamp(Math.floor(config.meshRows ?? 4), 2, 10);
    const spacing = Math.max(8, ((width / Math.max(1, cols - 1)) + (height / Math.max(1, rows - 1))) * 0.5);

    const softBody = world.addSoftBody({
      id: config.id,
      label: config.label ?? 'SpriteSoftBody',
      mode: 'grid',
      position: config.position,
      cols,
      rows,
      spacing,
      nodeMass: config.mass ? config.mass / (cols * rows) : 0.45,
      nodeRadius: Math.max(3, Math.min(8, spacing * 0.18)),
      rigidness,
      tearThreshold: config.tearThreshold ?? 3.0,
      pressure: config.pressure ?? 0,
      pinnedIndices: config.pinnedIndices ?? [],
      restitution: config.restitution ?? 0.1,
      friction: config.friction ?? 0.4,
      sprite: spriteCfg,
      windowId: config.windowId,
      color: config.color ?? '#38BDF8',
      strokeColor: config.strokeColor ?? '#7DD3FC',
    });

    return {
      nature: 'softbody',
      softBody,
      warnings,
      setRigidness: (v: number) => softBody.setRigidness(v),
      updateMeshNode: (index: number, pos: IVec2) => {
        const node = softBody.nodes[index];
        if (!node) return false;
        node.position.set(pos.x, pos.y);
        node.velocity.set(0, 0);
        return true;
      },
      setNodePinned: (index: number, pinned: boolean) => {
        const node = softBody.nodes[index];
        if (!node) return false;
        node.pinned = pinned;
        return true;
      },
      destroy: () => {
        world.removeSoftBody(softBody.id);
      },
    };
  }

  // Ragdoll mode: articulated skeleton + optional per-bone sprite map
  const skeleton =
    config.customSkeleton ?? Skeletons[config.skeletonPreset ?? 'frontViewHuman11'];
  const spritesMap: RagdollSpriteMap = config.boneSprites ? { ...config.boneSprites } : {};

  if (!config.boneSprites || Object.keys(config.boneSprites).length === 0) {
    const msg =
      'Single flat image assigned to ragdoll mode without boneSprites mapping. Skeleton uses articulated capsules with the image applied to torso; assign per-bone images or adjust joints manually for full limb alignment.';
    warnings.push(msg);
    alphaConsole.warn(msg, { source: 'nature', label: config.label ?? 'SpriteRagdoll' });
    spritesMap.torso = spriteCfg;
  }

  const ragdoll = new Ragdoll(world, {
    skeleton,
    position: config.position,
    scale: config.ragdollScale ?? Math.max(40, height * 0.85),
    color: config.color ?? '#38BDF8',
    strokeColor: config.strokeColor ?? '#7DD3FC',
    sprites: spritesMap,
    jointStiffnessHz: rigidness > 0.1 ? rigidness * 8 : 0,
    dampingRatio: 0.45 + rigidness * 0.45,
    windowId: config.windowId,
  });

  for (const b of ragdoll.bodies) {
    b.setRigidness(rigidness);
  }
  for (const j of ragdoll.joints) {
    j.setRigidness(rigidness);
  }

  return {
    nature: 'ragdoll',
    ragdoll,
    warnings,
    setRigidness: (v: number) => {
      const r = clamp(v, 0, 1);
      for (const b of ragdoll.bodies) b.setRigidness(r);
      for (const j of ragdoll.joints) j.setRigidness(r);
    },
    updateMeshNode: () => false,
    setNodePinned: () => false,
    destroy: () => {
      ragdoll.destroy();
    },
  };
}
