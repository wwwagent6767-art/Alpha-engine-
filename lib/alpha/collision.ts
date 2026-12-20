import { AABB, Vec2, aabbContainsPoint, aabbOverlaps, clamp, IVec2 } from './math';
import type { RigidBody } from './rigidBody';
import type { BroadphaseDiagnostics, CollisionManifold, ContactPoint, RaycastHit } from './types';

/**
 * Spatial Hash Grid for broadphase collision culling (RigidBody & Particles).
 * Uses Math.imul hashing, pooled bucket arrays, and an oversized list so
 * large objects never flood hash cells or silently drop edge collisions.
 */
export class SpatialHashGrid<T> {
  private cells = new Map<number, T[]>();
  private oversized: T[] = [];
  private cellSize: number;
  private itemCount: number = 0;
  private arrayPool: T[][] = [];
  private static readonly MAX_POOL_BUCKETS = 2048;
  private static readonly MAX_SPAN_PER_AXIS = 24;

  constructor(cellSize: number = 64) {
    this.cellSize = Math.max(8, Number.isFinite(cellSize) ? cellSize : 64);
  }

  getCellSize(): number {
    return this.cellSize;
  }

  setCellSize(size: number): void {
    const safe = clamp(Number.isFinite(size) ? size : 64, 16, 512);
    if (Math.abs(safe - this.cellSize) > 1) {
      this.cellSize = safe;
    }
  }

  clear(): void {
    for (const bucket of this.cells.values()) {
      bucket.length = 0;
      if (this.arrayPool.length < SpatialHashGrid.MAX_POOL_BUCKETS) {
        this.arrayPool.push(bucket);
      }
    }
    this.cells.clear();
    this.oversized.length = 0;
    this.itemCount = 0;
  }

  private hash(cx: number, cy: number): number {
    return (Math.imul(cx | 0, 73856093) ^ Math.imul(cy | 0, 19349663)) | 0;
  }

  private getCellRange(minVal: number, maxVal: number): { minC: number; maxC: number; oversized: boolean } | null {
    if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) return null;
    if (minVal > maxVal) {
      const tmp = minVal;
      minVal = maxVal;
      maxVal = tmp;
    }
    const inv = 1 / this.cellSize;
    const minC = clamp(Math.floor(minVal * inv), -100000, 100000);
    const maxC = clamp(Math.floor(maxVal * inv), -100000, 100000);
    if (!Number.isFinite(minC) || !Number.isFinite(maxC)) return null;
    const span = maxC - minC;
    return {
      minC,
      maxC,
      oversized: span > SpatialHashGrid.MAX_SPAN_PER_AXIS,
    };
  }

  private pushToCell(cx: number, cy: number, item: T): void {
    const key = this.hash(cx, cy);
    let bucket = this.cells.get(key);
    if (!bucket) {
      bucket = this.arrayPool.pop() ?? [];
      this.cells.set(key, bucket);
    }
    bucket.push(item);
  }

  insertAABB(item: T, aabb: AABB): void {
    const xRange = this.getCellRange(aabb.minX, aabb.maxX);
    const yRange = this.getCellRange(aabb.minY, aabb.maxY);
    if (!xRange || !yRange) return;

    this.itemCount++;
    if (xRange.oversized || yRange.oversized) {
      this.oversized.push(item);
      return;
    }

    for (let cx = xRange.minC; cx <= xRange.maxC; cx++) {
      for (let cy = yRange.minC; cy <= yRange.maxC; cy++) {
        this.pushToCell(cx, cy, item);
      }
    }
  }

  insertPoint(item: T, x: number, y: number, radius: number = 0): void {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(radius)) return;
    const r = Math.max(0, radius);
    const xRange = this.getCellRange(x - r, x + r);
    const yRange = this.getCellRange(y - r, y + r);
    if (!xRange || !yRange) return;

    this.itemCount++;
    if (xRange.oversized || yRange.oversized) {
      this.oversized.push(item);
      return;
    }

    for (let cx = xRange.minC; cx <= xRange.maxC; cx++) {
      for (let cy = yRange.minC; cy <= yRange.maxC; cy++) {
        this.pushToCell(cx, cy, item);
      }
    }
  }

  queryAABBInto(aabb: AABB, out: T[], seen: Set<T>): T[] {
    out.length = 0;
    seen.clear();

    // Always include oversized items so large objects never miss edge collisions
    for (let i = 0; i < this.oversized.length; i++) {
      const item = this.oversized[i];
      if (!seen.has(item)) {
        seen.add(item);
        out.push(item);
      }
    }

    const xRange = this.getCellRange(aabb.minX, aabb.maxX);
    const yRange = this.getCellRange(aabb.minY, aabb.maxY);
    if (!xRange || !yRange) return out;

    if (xRange.oversized || yRange.oversized) {
      // Query covers a huge region: scan all occupied cells cleanly without missing anything
      for (const bucket of this.cells.values()) {
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          if (!seen.has(item)) {
            seen.add(item);
            out.push(item);
          }
        }
      }
      return out;
    }

    for (let cx = xRange.minC; cx <= xRange.maxC; cx++) {
      for (let cy = yRange.minC; cy <= yRange.maxC; cy++) {
        const bucket = this.cells.get(this.hash(cx, cy));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          if (!seen.has(item)) {
            seen.add(item);
            out.push(item);
          }
        }
      }
    }
    return out;
  }

  queryAABB(aabb: AABB): T[] {
    return this.queryAABBInto(aabb, [], new Set<T>());
  }

  forEachCell(cb: (items: T[]) => void): void {
    this.cells.forEach((items) => {
      if (items.length > 1) cb(items);
    });
    if (this.oversized.length > 1) {
      cb(this.oversized);
    }
  }

  getStats(): BroadphaseDiagnostics {
    let maxBucketSize = 0;
    for (const bucket of this.cells.values()) {
      if (bucket.length > maxBucketSize) maxBucketSize = bucket.length;
    }
    return {
      cellSize: this.cellSize,
      cellCount: this.cells.size,
      oversizedCount: this.oversized.length,
      itemCount: this.itemCount,
      maxBucketSize,
      poolSize: this.arrayPool.length,
    };
  }
}

export function canCollide(a: RigidBody, b: RigidBody): boolean {
  if (a === b) return false;
  if (a.isStatic && b.isStatic) return false;
  if (a.windowId && b.windowId && a.windowId !== b.windowId) return false;
  if (a.groupIndex !== 0 && a.groupIndex === b.groupIndex) {
    return a.groupIndex > 0;
  }
  if ((a.mask & b.layer) === 0 || (b.mask & a.layer) === 0) return false;
  return true;
}

export function detectRigidCollision(a: RigidBody, b: RigidBody): CollisionManifold | null {
  if (!aabbOverlaps(a.aabb, b.aabb)) return null;

  const shapeA = a.shape;
  const shapeB = b.shape;
  const isRoundA = shapeA === 'capsule' || shapeA === 'segment';
  const isRoundB = shapeB === 'capsule' || shapeB === 'segment';

  let result: { normal: Vec2; penetration: number; contacts: ContactPoint[] } | null = null;

  if (shapeA === 'circle' && shapeB === 'circle') {
    result = collideCircleCircle(a, b);
  } else if (isRoundA && isRoundB) {
    result = collideCapsuleCapsule(a, b);
  } else if (isRoundA && shapeB === 'circle') {
    result = collideCapsuleCircle(a, b, false);
  } else if (shapeA === 'circle' && isRoundB) {
    result = collideCapsuleCircle(b, a, true);
  } else if (isRoundA && !isRoundB) {
    result = collideCapsulePolygon(a, b, false);
  } else if (!isRoundA && isRoundB) {
    result = collideCapsulePolygon(b, a, true);
  } else if (shapeA === 'circle' && shapeB !== 'circle') {
    result = collideCirclePolygon(a, b, false);
  } else if (shapeA !== 'circle' && shapeB === 'circle') {
    result = collideCirclePolygon(b, a, true);
  } else {
    result = collidePolygonPolygon(a, b);
  }

  if (!result || result.contacts.length === 0) return null;
  if (
    !Number.isFinite(result.normal.x) ||
    !Number.isFinite(result.normal.y) ||
    !Number.isFinite(result.penetration)
  ) {
    return null;
  }

  const nLen = result.normal.len();
  if (nLen < 1e-6) {
    result.normal = new Vec2(0, -1);
  } else if (Math.abs(nLen - 1) > 1e-4) {
    result.normal.scale(1 / nLen);
  }

  const maxPen = Math.max(a.width, a.height, b.width, b.height, 80);
  const safeContacts = result.contacts
    .filter((c) => Number.isFinite(c.position.x) && Number.isFinite(c.position.y) && Number.isFinite(c.penetration))
    .map((c) => ({ position: c.position, penetration: clamp(c.penetration, 0, maxPen) }));
  if (safeContacts.length === 0) return null;

  return {
    bodyA: a,
    bodyB: b,
    normal: result.normal,
    penetration: clamp(result.penetration, 0, maxPen),
    contacts: safeContacts,
    restitution: clamp(Math.max(a.restitution, b.restitution), 0, 1),
    staticFriction: Math.max(0, Math.sqrt(Math.max(0, a.staticFriction) * Math.max(0, b.staticFriction))),
    dynamicFriction: Math.max(0, Math.sqrt(Math.max(0, a.friction) * Math.max(0, b.friction))),
  };
}

function getLineSegmentEndpoints(body: RigidBody): { p1: Vec2; p2: Vec2 } {
  if (body.shape === 'segment') {
    return { p1: body.segmentWorldP1, p2: body.segmentWorldP2 };
  }
  return { p1: body.capsuleWorldP1, p2: body.capsuleWorldP2 };
}

function collideCircleCircle(
  a: RigidBody,
  b: RigidBody
): { normal: Vec2; penetration: number; contacts: ContactPoint[] } | null {
  const dx = b.position.x - a.position.x;
  const dy = b.position.y - a.position.y;
  const rSum = a.radius + b.radius;
  const distSq = dx * dx + dy * dy;

  if (distSq >= rSum * rSum) return null;

  const dist = Math.sqrt(distSq);
  let nx = 1;
  let ny = 0;
  if (dist > 1e-8) {
    nx = dx / dist;
    ny = dy / dist;
  }

  const penetration = rSum - dist;
  const contactPos = new Vec2(
    a.position.x + nx * (a.radius - penetration * 0.5),
    a.position.y + ny * (a.radius - penetration * 0.5)
  );

  return {
    normal: new Vec2(nx, ny),
    penetration,
    contacts: [{ position: contactPos, penetration }],
  };
}

function collideCirclePolygon(
  circle: RigidBody,
  poly: RigidBody,
  flipNormal: boolean
): { normal: Vec2; penetration: number; contacts: ContactPoint[] } | null {
  const relX = circle.position.x - poly.position.x;
  const relY = circle.position.y - poly.position.y;
  const localCenter = poly.rotationMatrix.mulVecTranspose({ x: relX, y: relY });

  const verts = poly.localVertices;
  const norms = poly.localNormals;
  const n = verts.length;
  if (n < 3 || norms.length < n) return null;

  let separation = -Infinity;
  let faceNormalIndex = 0;

  for (let i = 0; i < n; i++) {
    const v = verts[i];
    const norm = norms[i];
    const s = (localCenter.x - v.x) * norm.x + (localCenter.y - v.y) * norm.y;
    if (s > circle.radius) return null;
    if (s > separation) {
      separation = s;
      faceNormalIndex = i;
    }
  }

  const v1 = verts[faceNormalIndex];
  const v2 = verts[(faceNormalIndex + 1) % n];

  if (separation < 1e-6) {
    const worldNormal = poly.rotationMatrix.mulVec(norms[faceNormalIndex]).normalize();
    if (!flipNormal) worldNormal.scale(-1);
    const penetration = circle.radius - separation;
    const contactPos = new Vec2(
      circle.position.x + (flipNormal ? -worldNormal.x : worldNormal.x) * (circle.radius - penetration * 0.5),
      circle.position.y + (flipNormal ? -worldNormal.y : worldNormal.y) * (circle.radius - penetration * 0.5)
    );
    return {
      normal: worldNormal,
      penetration,
      contacts: [{ position: contactPos, penetration }],
    };
  }

  const edgeX = v2.x - v1.x;
  const edgeY = v2.y - v1.y;
  const dot1 = (localCenter.x - v1.x) * edgeX + (localCenter.y - v1.y) * edgeY;
  const dot2 = (localCenter.x - v2.x) * -edgeX + (localCenter.y - v2.y) * -edgeY;

  let closestLocal: Vec2;
  let localNormal: Vec2;

  if (dot1 <= 0) {
    const dSq = (localCenter.x - v1.x) ** 2 + (localCenter.y - v1.y) ** 2;
    if (dSq > circle.radius * circle.radius) return null;
    closestLocal = v1.clone();
    localNormal = Vec2.sub(localCenter, v1).normalize();
  } else if (dot2 <= 0) {
    const dSq = (localCenter.x - v2.x) ** 2 + (localCenter.y - v2.y) ** 2;
    if (dSq > circle.radius * circle.radius) return null;
    closestLocal = v2.clone();
    localNormal = Vec2.sub(localCenter, v2).normalize();
  } else {
    const edgeLenSq = Math.max(1e-8, edgeX * edgeX + edgeY * edgeY);
    const t = clamp(dot1 / edgeLenSq, 0, 1);
    closestLocal = new Vec2(v1.x + edgeX * t, v1.y + edgeY * t);
    localNormal = norms[faceNormalIndex].clone();
  }

  const dist = Vec2.dist(localCenter, closestLocal);
  const penetration = circle.radius - dist;
  if (penetration <= 0) return null;

  const polyToCircle = poly.rotationMatrix.mulVec(localNormal).normalize();
  const worldNormal = flipNormal ? polyToCircle.clone() : Vec2.scale(polyToCircle, -1);

  const surfacePolyWorld = poly.rotationMatrix.mulVec(closestLocal).add(poly.position);
  const contactMid = new Vec2(
    surfacePolyWorld.x - polyToCircle.x * (penetration * 0.5),
    surfacePolyWorld.y - polyToCircle.y * (penetration * 0.5)
  );
  return {
    normal: worldNormal,
    penetration,
    contacts: [{ position: contactMid, penetration }],
  };
}

export function closestPointOnSegment(p: IVec2, a: IVec2, b: IVec2): Vec2 {
  const abX = b.x - a.x;
  const abY = b.y - a.y;
  const lenSq = abX * abX + abY * abY;
  if (lenSq < 1e-8) return Vec2.from(a);
  const apX = p.x - a.x;
  const apY = p.y - a.y;
  const t = clamp((apX * abX + apY * abY) / lenSq, 0, 1);
  return new Vec2(a.x + abX * t, a.y + abY * t);
}

export function closestPointsBetweenSegments(
  p1: IVec2,
  q1: IVec2,
  p2: IVec2,
  q2: IVec2
): { c1: Vec2; c2: Vec2 } {
  const d1 = new Vec2(q1.x - p1.x, q1.y - p1.y);
  const d2 = new Vec2(q2.x - p2.x, q2.y - p2.y);
  const r = new Vec2(p1.x - p2.x, p1.y - p2.y);
  const a = d1.lenSq();
  const e = d2.lenSq();
  const f = d2.x * r.x + d2.y * r.y;

  let s = 0;
  let t = 0;

  if (a <= 1e-8 && e <= 1e-8) {
    return { c1: Vec2.from(p1), c2: Vec2.from(p2) };
  }
  if (a <= 1e-8) {
    s = 0;
    t = e > 1e-8 ? clamp(f / e, 0, 1) : 0;
  } else {
    const c = d1.x * r.x + d1.y * r.y;
    if (e <= 1e-8) {
      t = 0;
      s = clamp(-c / a, 0, 1);
    } else {
      const b = d1.x * d2.x + d1.y * d2.y;
      const denom = a * e - b * b;
      if (Math.abs(denom) > 1e-8) {
        s = clamp((b * f - c * e) / denom, 0, 1);
      } else {
        s = 0;
      }
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = clamp((b - c) / a, 0, 1);
      }
    }
  }

  const c1 = new Vec2(p1.x + d1.x * s, p1.y + d1.y * s);
  const c2 = new Vec2(p2.x + d2.x * t, p2.y + d2.y * t);
  return { c1, c2 };
}

function collideCapsuleCapsule(
  a: RigidBody,
  b: RigidBody
): { normal: Vec2; penetration: number; contacts: ContactPoint[] } | null {
  const segA = getLineSegmentEndpoints(a);
  const segB = getLineSegmentEndpoints(b);
  const { c1, c2 } = closestPointsBetweenSegments(segA.p1, segA.p2, segB.p1, segB.p2);
  const dx = c2.x - c1.x;
  const dy = c2.y - c1.y;
  const rSum = a.radius + b.radius;
  const dSq = dx * dx + dy * dy;
  if (dSq >= rSum * rSum) return null;

  const d = Math.sqrt(dSq);
  const nx = d > 1e-6 ? dx / d : 0;
  const ny = d > 1e-6 ? dy / d : -1;
  const penetration = rSum - d;
  const normal = new Vec2(nx, ny);
  const contactPos = new Vec2(
    c1.x + nx * (a.radius - penetration * 0.5),
    c1.y + ny * (a.radius - penetration * 0.5)
  );

  return {
    normal,
    penetration,
    contacts: [{ position: contactPos, penetration }],
  };
}

function collideCapsuleCircle(
  capsule: RigidBody,
  circle: RigidBody,
  flipNormal: boolean
): { normal: Vec2; penetration: number; contacts: ContactPoint[] } | null {
  const seg = getLineSegmentEndpoints(capsule);
  const closest = closestPointOnSegment(circle.position, seg.p1, seg.p2);
  const dx = circle.position.x - closest.x;
  const dy = circle.position.y - closest.y;
  const rSum = capsule.radius + circle.radius;
  const dSq = dx * dx + dy * dy;
  if (dSq >= rSum * rSum) return null;

  const d = Math.sqrt(dSq);
  let nx = d > 1e-6 ? dx / d : 0;
  let ny = d > 1e-6 ? dy / d : -1;
  const penetration = rSum - d;

  if (flipNormal) {
    nx = -nx;
    ny = -ny;
  }

  const normal = new Vec2(nx, ny);
  const contactPos = new Vec2(
    closest.x + (flipNormal ? -nx : nx) * (capsule.radius - penetration * 0.5),
    closest.y + (flipNormal ? -ny : ny) * (capsule.radius - penetration * 0.5)
  );

  return {
    normal,
    penetration,
    contacts: [{ position: contactPos, penetration }],
  };
}

function collideCapsulePolygon(
  capsule: RigidBody,
  poly: RigidBody,
  flipNormal: boolean
): { normal: Vec2; penetration: number; contacts: ContactPoint[] } | null {
  const seg = getLineSegmentEndpoints(capsule);
  const pts: Vec2[] = [
    seg.p1,
    seg.p2,
    Vec2.lerp(seg.p1, seg.p2, 0.25),
    Vec2.lerp(seg.p1, seg.p2, 0.5),
    Vec2.lerp(seg.p1, seg.p2, 0.75),
  ];

  // Also test segment points closest to polygon vertices for corner-on-segment impacts
  for (const wv of poly.worldVertices) {
    pts.push(closestPointOnSegment(wv, seg.p1, seg.p2));
  }

  const verts = poly.localVertices;
  const norms = poly.localNormals;
  const n = verts.length;
  if (n < 3 || norms.length < n) return null;

  const candidates: Array<{ normal: Vec2; penetration: number; contactPos: Vec2 }> = [];

  for (const pt of pts) {
    const relX = pt.x - poly.position.x;
    const relY = pt.y - poly.position.y;
    const localPt = poly.rotationMatrix.mulVecTranspose({ x: relX, y: relY });

    let separation = -Infinity;
    let faceNormalIndex = 0;

    for (let i = 0; i < n; i++) {
      const v = verts[i];
      const norm = norms[i];
      const s = (localPt.x - v.x) * norm.x + (localPt.y - v.y) * norm.y;
      if (s > capsule.radius) {
        separation = s;
        break;
      }
      if (s > separation) {
        separation = s;
        faceNormalIndex = i;
      }
    }

    if (separation > capsule.radius) continue;

    let penetration = 0;
    let ln: Vec2;
    let closestLocal: Vec2;

    if (separation <= 1e-6) {
      // Capsule centerline point is on or inside polygon: push out along shallowest face normal
      penetration = capsule.radius - separation;
      ln = norms[faceNormalIndex].clone();
      closestLocal = new Vec2(
        localPt.x - ln.x * separation,
        localPt.y - ln.y * separation
      );
    } else {
      const v1 = verts[faceNormalIndex];
      const v2 = verts[(faceNormalIndex + 1) % n];
      const edgeX = v2.x - v1.x;
      const edgeY = v2.y - v1.y;
      const dot1 = (localPt.x - v1.x) * edgeX + (localPt.y - v1.y) * edgeY;
      const edgeLenSq = Math.max(1e-8, edgeX * edgeX + edgeY * edgeY);
      const t = clamp(dot1 / edgeLenSq, 0, 1);
      closestLocal = new Vec2(v1.x + edgeX * t, v1.y + edgeY * t);

      const dist = Vec2.dist(localPt, closestLocal);
      penetration = capsule.radius - dist;
      if (penetration <= 0) continue;

      ln = dist > 1e-6 ? Vec2.sub(localPt, closestLocal).normalize() : norms[faceNormalIndex].clone();
    }

    const polyToCapsule = poly.rotationMatrix.mulVec(ln).normalize();
    if (polyToCapsule.lenSq() < 1e-8) continue;
    const surfacePolyWorld = poly.rotationMatrix.mulVec(closestLocal).add(poly.position);
    const contactMid = new Vec2(
      surfacePolyWorld.x - polyToCapsule.x * (penetration * 0.5),
      surfacePolyWorld.y - polyToCapsule.y * (penetration * 0.5)
    );

    candidates.push({
      normal: polyToCapsule,
      penetration,
      contactPos: contactMid,
    });
  }

  if (candidates.length === 0) return null;

  // Pick deepest penetration contact as primary
  let bestIdx = 0;
  for (let i = 1; i < candidates.length; i++) {
    if (candidates[i].penetration > candidates[bestIdx].penetration) {
      bestIdx = i;
    }
  }
  const best = candidates[bestIdx];
  const normal = flipNormal ? best.normal : Vec2.scale(best.normal, -1);
  const contacts: ContactPoint[] = [{ position: best.contactPos, penetration: best.penetration }];

  // Pick a second widely-separated contact aligned with the same face normal for resting stability
  let secondIdx = -1;
  let bestSepScore = 4; // minimum 2px separation squared
  for (let i = 0; i < candidates.length; i++) {
    if (i === bestIdx) continue;
    const cand = candidates[i];
    if (Vec2.dot(cand.normal, best.normal) < 0.85) continue;
    const distSq = Vec2.distSq(cand.contactPos, best.contactPos);
    if (distSq > bestSepScore) {
      bestSepScore = distSq;
      secondIdx = i;
    }
  }
  if (secondIdx >= 0) {
    contacts.push({
      position: candidates[secondIdx].contactPos,
      penetration: candidates[secondIdx].penetration,
    });
  }

  return {
    normal,
    penetration: best.penetration,
    contacts,
  };
}

function findMaxSeparation(a: RigidBody, b: RigidBody): { separation: number; faceIndex: number } {
  const vertsA = a.worldVertices;
  const normsA = a.worldNormals;
  const vertsB = b.worldVertices;
  if (vertsA.length < 3 || normsA.length < vertsA.length || vertsB.length < 3) {
    return { separation: Infinity, faceIndex: 0 };
  }

  let bestDistance = -Infinity;
  let bestIndex = 0;

  for (let i = 0; i < vertsA.length; i++) {
    const n = normsA[i];
    const va = vertsA[i];

    let minProj = Infinity;
    for (let j = 0; j < vertsB.length; j++) {
      const vb = vertsB[j];
      const proj = (vb.x - va.x) * n.x + (vb.y - va.y) * n.y;
      if (proj < minProj) minProj = proj;
    }

    if (minProj > bestDistance) {
      bestDistance = minProj;
      bestIndex = i;
    }
  }

  return { separation: bestDistance, faceIndex: bestIndex };
}

function findIncidentFace(
  refBody: RigidBody,
  refIndex: number,
  incBody: RigidBody
): [Vec2, Vec2] | null {
  const refNormal = refBody.worldNormals[refIndex];
  const incNormals = incBody.worldNormals;
  const incVerts = incBody.worldVertices;
  if (!refNormal || incNormals.length === 0 || incVerts.length < 2) {
    return null;
  }

  let incidentFace = 0;
  let minDot = Infinity;

  for (let i = 0; i < incNormals.length; i++) {
    const dot = Vec2.dot(refNormal, incNormals[i]);
    if (dot < minDot) {
      minDot = dot;
      incidentFace = i;
    }
  }

  const v0 = incVerts[incidentFace].clone();
  const v1 = incVerts[(incidentFace + 1) % incVerts.length].clone();
  return [v0, v1];
}

function clipSegmentToLine(
  vOut: [Vec2, Vec2],
  vIn: [Vec2, Vec2],
  normal: Vec2,
  offset: number
): number {
  let numOut = 0;
  const d0 = Vec2.dot(normal, vIn[0]) - offset;
  const d1 = Vec2.dot(normal, vIn[1]) - offset;

  if (d0 <= 0) vOut[numOut++] = vIn[0];
  if (d1 <= 0) vOut[numOut++] = vIn[1];

  if (d0 * d1 < 0) {
    const denom = d0 - d1;
    const alpha = Math.abs(denom) > 1e-8 ? clamp(d0 / denom, 0, 1) : 0.5;
    vOut[numOut++] = Vec2.lerp(vIn[0], vIn[1], alpha);
  }
  return numOut;
}

function collidePolygonPolygon(
  a: RigidBody,
  b: RigidBody
): { normal: Vec2; penetration: number; contacts: ContactPoint[] } | null {
  const sepA = findMaxSeparation(a, b);
  if (sepA.separation > 0) return null;

  const sepB = findMaxSeparation(b, a);
  if (sepB.separation > 0) return null;

  const kRelTol = 0.95;
  const kAbsTol = 0.01;
  let refBody: RigidBody;
  let incBody: RigidBody;
  let refIndex: number;
  let flip = false;

  if (sepB.separation > sepA.separation * kRelTol + kAbsTol) {
    refBody = b;
    incBody = a;
    refIndex = sepB.faceIndex;
    flip = true;
  } else {
    refBody = a;
    incBody = b;
    refIndex = sepA.faceIndex;
    flip = false;
  }

  const incident = findIncidentFace(refBody, refIndex, incBody);
  if (!incident) return null;
  const refVerts = refBody.worldVertices;
  if (refVerts.length < 3 || refBody.worldNormals.length <= refIndex) return null;
  const v1 = refVerts[refIndex];
  const v2 = refVerts[(refIndex + 1) % refVerts.length];

  const sideTangent = Vec2.sub(v2, v1).normalize();
  const refNormal = refBody.worldNormals[refIndex].clone();

  const negSideOffset = -Vec2.dot(sideTangent, v1);
  const posSideOffset = Vec2.dot(sideTangent, v2);

  const clip1: [Vec2, Vec2] = [Vec2.zero(), Vec2.zero()];
  const clip2: [Vec2, Vec2] = [Vec2.zero(), Vec2.zero()];

  const np1 = clipSegmentToLine(clip1, incident, Vec2.scale(sideTangent, -1), negSideOffset);
  if (np1 < 2) return null;

  const np2 = clipSegmentToLine(clip2, clip1, sideTangent, posSideOffset);
  if (np2 < 2) return null;

  const refOffset = Vec2.dot(refNormal, v1);
  const contacts: ContactPoint[] = [];
  let maxPen = 0;

  for (let i = 0; i < 2; i++) {
    const separation = Vec2.dot(refNormal, clip2[i]) - refOffset;
    if (separation <= 0) {
      const pen = -separation;
      if (pen > maxPen) maxPen = pen;
      contacts.push({ position: clip2[i].clone(), penetration: pen });
    }
  }

  if (contacts.length === 0) return null;

  const finalNormal = flip ? Vec2.scale(refNormal, -1) : refNormal;
  return {
    normal: finalNormal,
    penetration: maxPen,
    contacts,
  };
}

export function pointInBody(body: RigidBody, point: IVec2): boolean {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
  if (!aabbContainsPoint(body.aabb, point)) return false;

  if (body.shape === 'circle') {
    const dx = point.x - body.position.x;
    const dy = point.y - body.position.y;
    return dx * dx + dy * dy <= body.radius * body.radius;
  }

  if (body.shape === 'capsule' || body.shape === 'segment') {
    const seg = getLineSegmentEndpoints(body);
    const closest = closestPointOnSegment(point, seg.p1, seg.p2);
    const dx = point.x - closest.x;
    const dy = point.y - closest.y;
    const hitR = Math.max(body.radius, body.shape === 'segment' ? 8 : body.radius);
    return dx * dx + dy * dy <= hitR * hitR;
  }

  const verts = body.worldVertices;
  const norms = body.worldNormals;
  if (verts.length < 3 || norms.length < verts.length) return false;
  for (let i = 0; i < verts.length; i++) {
    const d = (point.x - verts[i].x) * norms[i].x + (point.y - verts[i].y) * norms[i].y;
    if (d > 0) return false;
  }
  return true;
}

export function bodyOverlapsCircle(body: RigidBody, center: IVec2, radius: number): boolean {
  if (!Number.isFinite(center.x) || !Number.isFinite(center.y) || !Number.isFinite(radius)) return false;
  const r = Math.max(0, radius);
  const cAabb: AABB = {
    minX: center.x - r,
    minY: center.y - r,
    maxX: center.x + r,
    maxY: center.y + r,
  };
  if (!aabbOverlaps(body.aabb, cAabb)) return false;

  if (body.shape === 'circle') {
    const dx = center.x - body.position.x;
    const dy = center.y - body.position.y;
    const rSum = body.radius + r;
    return dx * dx + dy * dy <= rSum * rSum;
  }

  if (body.shape === 'capsule' || body.shape === 'segment') {
    const seg = getLineSegmentEndpoints(body);
    const closest = closestPointOnSegment(center, seg.p1, seg.p2);
    const dx = center.x - closest.x;
    const dy = center.y - closest.y;
    const rSum = body.radius + r;
    return dx * dx + dy * dy <= rSum * rSum;
  }

  if (pointInBody(body, center)) return true;
  const verts = body.worldVertices;
  const rSq = r * r;
  for (let i = 0; i < verts.length; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % verts.length];
    const cp = closestPointOnSegment(center, a, b);
    if (Vec2.distSq(center, cp) <= rSq) return true;
  }
  return false;
}

export function raycastBody(
  body: RigidBody,
  origin: IVec2,
  direction: IVec2,
  maxDistance: number = 2000
): RaycastHit | null {
  if (
    !Number.isFinite(origin.x) ||
    !Number.isFinite(origin.y) ||
    !Number.isFinite(direction.x) ||
    !Number.isFinite(direction.y) ||
    !Number.isFinite(maxDistance) ||
    maxDistance <= 0
  ) {
    return null;
  }
  const dir = Vec2.normalize(direction);
  if (dir.lenSq() < 1e-8) return null;

  if (body.shape === 'circle') {
    const ocX = origin.x - body.position.x;
    const ocY = origin.y - body.position.y;
    const b = ocX * dir.x + ocY * dir.y;
    const c = ocX * ocX + ocY * ocY - body.radius * body.radius;
    const disc = b * b - c;
    if (disc < 0) return null;
    const t = -b - Math.sqrt(disc);
    if (t < 0 || t > maxDistance || !Number.isFinite(t)) return null;
    const point = new Vec2(origin.x + dir.x * t, origin.y + dir.y * t);
    const normal = Vec2.sub(point, body.position).normalize();
    return { body, point, normal, distance: t };
  }

  if (body.shape === 'capsule' || body.shape === 'segment') {
    const seg = getLineSegmentEndpoints(body);
    const rEnd = new Vec2(origin.x + dir.x * maxDistance, origin.y + dir.y * maxDistance);
    const { c1, c2 } = closestPointsBetweenSegments(origin, rEnd, seg.p1, seg.p2);
    const d = Vec2.dist(c1, c2);
    if (d > body.radius) return null;
    const dist = Vec2.dist(origin, c1);
    const normal = d > 1e-6 ? Vec2.sub(c1, c2).normalize() : new Vec2(-dir.x, -dir.y);
    return { body, point: c1, normal, distance: dist };
  }

  const verts = body.worldVertices;
  const norms = body.worldNormals;
  if (verts.length < 3 || norms.length < verts.length) return null;
  let tMin = 0;
  let tMax = maxDistance;
  let hitNormal: Vec2 | null = null;

  for (let i = 0; i < verts.length; i++) {
    const n = norms[i];
    const v = verts[i];
    const num = Vec2.dot(n, Vec2.sub(v, origin));
    const denom = Vec2.dot(n, dir);

    if (Math.abs(denom) < 1e-9) {
      if (num < 0) return null;
    } else {
      const t = num / denom;
      if (denom < 0) {
        if (t > tMin) {
          tMin = t;
          hitNormal = n.clone();
        }
      } else {
        if (t < tMax) {
          tMax = t;
        }
      }
      if (tMin > tMax) return null;
    }
  }

  if (!hitNormal || tMin < 0 || tMin > maxDistance) return null;
  const point = new Vec2(origin.x + dir.x * tMin, origin.y + dir.y * tMin);
  return { body, point, normal: hitNormal, distance: tMin };
}

// --- Continuous Collision Detection (Swept TOI) ---

export interface TOIResult {
  /** Fraction in [0, 1] along dt where first contact occurs */
  toi: number;
  /** Unit contact normal pointing from bodyA -> bodyB */
  normal: Vec2;
  /** Approximate world-space contact point at impact time */
  contactPoint: Vec2;
}

/**
 * Computes an AABB enclosing a body's swept motion over (dx, dy) plus
 * a conservative rotational padding margin.
 */
export function computeSweptAABB(
  body: RigidBody,
  dx: number,
  dy: number,
  rotMargin: number,
  out: AABB
): AABB {
  const pad = Math.max(0, Number.isFinite(rotMargin) ? rotMargin : 0);
  const a = body.aabb;
  out.minX = Math.min(a.minX, a.minX + dx) - pad;
  out.maxX = Math.max(a.maxX, a.maxX + dx) + pad;
  out.minY = Math.min(a.minY, a.minY + dy) - pad;
  out.maxY = Math.max(a.maxY, a.maxY + dy) + pad;
  return out;
}

function sweepCirclePoint(
  ox: number,
  oy: number,
  vx: number,
  vy: number,
  px: number,
  py: number,
  radius: number
): number | null {
  const dx = ox - px;
  const dy = oy - py;
  const c = dx * dx + dy * dy - radius * radius;
  if (c <= 0) return null; // already overlapping
  const a = vx * vx + vy * vy;
  if (a < 1e-10) return null;
  const b = dx * vx + dy * vy;
  if (b >= 0) return null; // moving away
  const disc = b * b - a * c;
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / a;
  return t >= 0 && t <= 1 ? t : null;
}

function sweptCircleVsCircle(
  aPos: IVec2,
  aRadius: number,
  bPos: IVec2,
  bRadius: number,
  relVx: number,
  relVy: number
): TOIResult | null {
  // Motion of A relative to stationary B: relPos = A - B, relVel = vA - vB
  const rSum = aRadius + bRadius;
  const t = sweepCirclePoint(aPos.x, aPos.y, relVx, relVy, bPos.x, bPos.y, rSum);
  if (t === null) return null;
  const ax = aPos.x + relVx * t;
  const ay = aPos.y + relVy * t;
  const dx = bPos.x - ax;
  const dy = bPos.y - ay;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return null;
  const nx = dx / d;
  const ny = dy / d;
  return {
    toi: t,
    normal: new Vec2(nx, ny),
    contactPoint: new Vec2(ax + nx * aRadius, ay + ny * aRadius),
  };
}

function sweptCircleVsSegment(
  circlePos: IVec2,
  circleRadius: number,
  p1: IVec2,
  p2: IVec2,
  segRadius: number,
  relVx: number,
  relVy: number
): TOIResult | null {
  const rSum = circleRadius + segRadius;
  let bestT = Infinity;
  let bestNx = 0;
  let bestNy = -1;
  let bestCx = 0;
  let bestCy = 0;

  // 1. Test inflated segment slab (two parallel faces offset by +/- rSum)
  const sx = p2.x - p1.x;
  const sy = p2.y - p1.y;
  const sLenSq = sx * sx + sy * sy;
  if (sLenSq > 1e-8) {
    const sLen = Math.sqrt(sLenSq);
    const ux = sx / sLen;
    const uy = sy / sLen;
    const nx = -uy;
    const ny = ux;

    const distN = (circlePos.x - p1.x) * nx + (circlePos.y - p1.y) * ny;
    const vn = relVx * nx + relVy * ny;

    if (Math.abs(distN) > rSum && Math.abs(vn) > 1e-8) {
      const side = distN > 0 ? 1 : -1;
      const target = side * rSum;
      const t = (target - distN) / vn;
      if (t >= 0 && t <= 1 && vn * side < 0) {
        const hitX = circlePos.x + relVx * t;
        const hitY = circlePos.y + relVy * t;
        const proj = (hitX - p1.x) * ux + (hitY - p1.y) * uy;
        if (proj >= 0 && proj <= sLen && t < bestT) {
          bestT = t;
          // Normal points circle -> segment
          bestNx = -nx * side;
          bestNy = -ny * side;
          bestCx = hitX + bestNx * circleRadius;
          bestCy = hitY + bestNy * circleRadius;
        }
      }
    }
  }

  // 2. Test both rounded endcaps
  const t1 = sweepCirclePoint(circlePos.x, circlePos.y, relVx, relVy, p1.x, p1.y, rSum);
  if (t1 !== null && t1 < bestT) {
    const hx = circlePos.x + relVx * t1;
    const hy = circlePos.y + relVy * t1;
    const d = Math.hypot(p1.x - hx, p1.y - hy);
    if (d > 1e-6) {
      bestT = t1;
      bestNx = (p1.x - hx) / d;
      bestNy = (p1.y - hy) / d;
      bestCx = hx + bestNx * circleRadius;
      bestCy = hy + bestNy * circleRadius;
    }
  }
  const t2 = sweepCirclePoint(circlePos.x, circlePos.y, relVx, relVy, p2.x, p2.y, rSum);
  if (t2 !== null && t2 < bestT) {
    const hx = circlePos.x + relVx * t2;
    const hy = circlePos.y + relVy * t2;
    const d = Math.hypot(p2.x - hx, p2.y - hy);
    if (d > 1e-6) {
      bestT = t2;
      bestNx = (p2.x - hx) / d;
      bestNy = (p2.y - hy) / d;
      bestCx = hx + bestNx * circleRadius;
      bestCy = hy + bestNy * circleRadius;
    }
  }

  if (bestT > 1) return null;
  return {
    toi: bestT,
    normal: new Vec2(bestNx, bestNy),
    contactPoint: new Vec2(bestCx, bestCy),
  };
}

function sweptCircleVsPolygon(
  circlePos: IVec2,
  circleRadius: number,
  verts: IVec2[],
  norms: IVec2[],
  relVx: number,
  relVy: number
): TOIResult | null {
  const n = verts.length;
  if (n < 3 || norms.length < n) return null;

  let bestT = Infinity;
  let bestNx = 0;
  let bestNy = -1;
  let bestCx = 0;
  let bestCy = 0;

  // 1. Test circle center swept against each outward-offset polygon edge
  for (let i = 0; i < n; i++) {
    const v1 = verts[i];
    const v2 = verts[(i + 1) % n];
    const fn = norms[i];
    const vn = relVx * fn.x + relVy * fn.y;
    if (vn >= -1e-8) continue; // not moving toward this face

    const dist = (circlePos.x - v1.x) * fn.x + (circlePos.y - v1.y) * fn.y;
    if (dist < circleRadius) continue; // already behind plane at t=0
    const t = (circleRadius - dist) / vn;
    if (t < 0 || t > 1 || t >= bestT) continue;

    const hx = circlePos.x + relVx * t;
    const hy = circlePos.y + relVy * t;
    const ex = v2.x - v1.x;
    const ey = v2.y - v1.y;
    const eLenSq = ex * ex + ey * ey;
    if (eLenSq < 1e-8) continue;
    const proj = ((hx - v1.x) * ex + (hy - v1.y) * ey) / eLenSq;
    if (proj >= 0 && proj <= 1) {
      bestT = t;
      // Normal points circle -> poly (opposite outward face normal)
      bestNx = -fn.x;
      bestNy = -fn.y;
      bestCx = hx + bestNx * circleRadius;
      bestCy = hy + bestNy * circleRadius;
    }
  }

  // 2. Test circle swept against every polygon corner vertex (handles rounded Minkowski corners exactly)
  for (let i = 0; i < n; i++) {
    const v = verts[i];
    const t = sweepCirclePoint(circlePos.x, circlePos.y, relVx, relVy, v.x, v.y, circleRadius);
    if (t !== null && t < bestT) {
      const hx = circlePos.x + relVx * t;
      const hy = circlePos.y + relVy * t;
      const d = Math.hypot(v.x - hx, v.y - hy);
      if (d > 1e-6) {
        bestT = t;
        bestNx = (v.x - hx) / d;
        bestNy = (v.y - hy) / d;
        bestCx = v.x;
        bestCy = v.y;
      }
    }
  }

  if (bestT > 1) return null;
  return {
    toi: bestT,
    normal: new Vec2(bestNx, bestNy),
    contactPoint: new Vec2(bestCx, bestCy),
  };
}

/**
 * Extracts world-space convex hull vertices + outward normals at a hypothetical
 * center offset (dx, dy) and angle delta dAngle, writing into caller-provided buffers.
 */
function sampleConvexGeometry(
  body: RigidBody,
  dx: number,
  dy: number,
  dAngle: number,
  outVerts: Vec2[],
  outNorms: Vec2[]
): boolean {
  const cos = Math.cos(body.angle + dAngle);
  const sin = Math.sin(body.angle + dAngle);
  const cx = body.position.x + dx;
  const cy = body.position.y + dy;

  if (body.shape === 'capsule' || body.shape === 'segment') {
    const p1 = body.shape === 'segment' ? body.segmentLocalP1 : body.capsuleLocalP1;
    const p2 = body.shape === 'segment' ? body.segmentLocalP2 : body.capsuleLocalP2;
    const r = body.radius;
    const wx1 = cx + cos * p1.x - sin * p1.y;
    const wy1 = cy + sin * p1.x + cos * p1.y;
    const wx2 = cx + cos * p2.x - sin * p2.y;
    const wy2 = cy + sin * p2.x + cos * p2.y;
    const ex = wx2 - wx1;
    const ey = wy2 - wy1;
    const len = Math.hypot(ex, ey);
    if (len < 1e-6) return false;
    const ux = ex / len;
    const uy = ey / len;
    const nx = -uy;
    const ny = ux;
    // Represent capsule/segment as tight 4-vertex oriented bounding box for swept SAT
    outVerts.length = 4;
    outNorms.length = 4;
    outVerts[0] = new Vec2(wx1 - ux * r - nx * r, wy1 - uy * r - ny * r);
    outVerts[1] = new Vec2(wx2 + ux * r - nx * r, wy2 + uy * r - ny * r);
    outVerts[2] = new Vec2(wx2 + ux * r + nx * r, wy2 + uy * r + ny * r);
    outVerts[3] = new Vec2(wx1 - ux * r + nx * r, wy1 - uy * r + ny * r);
    outNorms[0] = new Vec2(-nx, -ny);
    outNorms[1] = new Vec2(ux, uy);
    outNorms[2] = new Vec2(nx, ny);
    outNorms[3] = new Vec2(-ux, -uy);
    return true;
  }

  const lv = body.localVertices;
  const ln = body.localNormals;
  if (lv.length < 3 || ln.length < lv.length) return false;
  outVerts.length = lv.length;
  outNorms.length = lv.length;
  for (let i = 0; i < lv.length; i++) {
    const v = lv[i];
    const n = ln[i];
    outVerts[i] = new Vec2(cx + cos * v.x - sin * v.y, cy + sin * v.x + cos * v.y);
    outNorms[i] = new Vec2(cos * n.x - sin * n.y, sin * n.x + cos * n.y);
  }
  return true;
}

/**
 * Exact continuous swept SAT test for two convex polygons translating with
 * relative displacement (relDx, relDy) over t in [0, 1].
 * Returns exact entry fraction tEnter, normal (A -> B), and estimated contact point.
 */
function sweptConvexSAT(
  vertsA: Vec2[],
  normsA: Vec2[],
  vertsB: Vec2[],
  normsB: Vec2[],
  relDx: number,
  relDy: number
): TOIResult | null {
  let tFirst = 0;
  let tLast = 1;
  let hitNormalX = 0;
  let hitNormalY = 0;
  let hitFromA = true;
  let anyFutureAxis = false;

  const testAxes = (norms: Vec2[], fromA: boolean): boolean => {
    for (let i = 0; i < norms.length; i++) {
      const ax = norms[i].x;
      const ay = norms[i].y;

      let minA = Infinity;
      let maxA = -Infinity;
      for (let j = 0; j < vertsA.length; j++) {
        const p = vertsA[j].x * ax + vertsA[j].y * ay;
        if (p < minA) minA = p;
        if (p > maxA) maxA = p;
      }

      let minB = Infinity;
      let maxB = -Infinity;
      for (let j = 0; j < vertsB.length; j++) {
        const p = vertsB[j].x * ax + vertsB[j].y * ay;
        if (p < minB) minB = p;
        if (p > maxB) maxB = p;
      }

      // A moves by (relDx, relDy) relative to B
      const v = relDx * ax + relDy * ay;

      if (maxA < minB) {
        if (v <= 1e-9) return false; // separated and moving away/parallel
        const tEnter = (minB - maxA) / v;
        const tExit = (maxB - minA) / v;
        if (tEnter > tFirst) {
          tFirst = tEnter;
          hitNormalX = ax;
          hitNormalY = ay;
          hitFromA = fromA;
          anyFutureAxis = true;
        }
        if (tExit < tLast) tLast = tExit;
      } else if (minA > maxB) {
        if (v >= -1e-9) return false; // separated and moving away/parallel
        const tEnter = (maxB - minA) / v;
        const tExit = (minB - maxA) / v;
        if (tEnter > tFirst) {
          tFirst = tEnter;
          hitNormalX = -ax;
          hitNormalY = -ay;
          hitFromA = fromA;
          anyFutureAxis = true;
        }
        if (tExit < tLast) tLast = tExit;
      } else {
        // Currently overlapping on this axis
        if (v > 1e-9) {
          const tExit = (maxB - minA) / v;
          if (tExit < tLast) tLast = tExit;
        } else if (v < -1e-9) {
          const tExit = (minB - maxA) / v;
          if (tExit < tLast) tLast = tExit;
        }
      }

      if (tFirst > tLast || tFirst > 1 || tLast < 0) return false;
    }
    return true;
  };

  if (!testAxes(normsA, true)) return null;
  if (!testAxes(normsB, false)) return null;
  if (!anyFutureAxis) return null; // already overlapping at t=0 -> leave to discrete solver

  // Ensure normal points A -> B (dot(relD, normal) > 0 since A moves toward B)
  if (relDx * hitNormalX + relDy * hitNormalY < 0) {
    hitNormalX = -hitNormalX;
    hitNormalY = -hitNormalY;
  }
  const nLen = Math.hypot(hitNormalX, hitNormalY);
  if (nLen < 1e-6) return null;
  hitNormalX /= nLen;
  hitNormalY /= nLen;

  // Compute exact contact point on the separating plane by overlapping A and B support features along tangent
  const tx = -hitNormalY;
  const ty = hitNormalX;
  const featEps = 0.5;

  let maxProjA = -Infinity;
  for (let j = 0; j < vertsA.length; j++) {
    const vx = vertsA[j].x + relDx * tFirst;
    const vy = vertsA[j].y + relDy * tFirst;
    const p = vx * hitNormalX + vy * hitNormalY;
    if (p > maxProjA) maxProjA = p;
  }
  let minProjB = Infinity;
  for (let j = 0; j < vertsB.length; j++) {
    const p = vertsB[j].x * hitNormalX + vertsB[j].y * hitNormalY;
    if (p < minProjB) minProjB = p;
  }

  let minTA = Infinity;
  let maxTA = -Infinity;
  let sumTA = 0;
  let cntTA = 0;
  for (let j = 0; j < vertsA.length; j++) {
    const vx = vertsA[j].x + relDx * tFirst;
    const vy = vertsA[j].y + relDy * tFirst;
    const p = vx * hitNormalX + vy * hitNormalY;
    if (maxProjA - p <= featEps) {
      const t = vx * tx + vy * ty;
      if (t < minTA) minTA = t;
      if (t > maxTA) maxTA = t;
      sumTA += t;
      cntTA++;
    }
  }

  let minTB = Infinity;
  let maxTB = -Infinity;
  let sumTB = 0;
  let cntTB = 0;
  for (let j = 0; j < vertsB.length; j++) {
    const p = vertsB[j].x * hitNormalX + vertsB[j].y * hitNormalY;
    if (p - minProjB <= featEps) {
      const t = vertsB[j].x * tx + vertsB[j].y * ty;
      if (t < minTB) minTB = t;
      if (t > maxTB) maxTB = t;
      sumTB += t;
      cntTB++;
    }
  }

  const ovMin = Math.max(minTA, minTB);
  const ovMax = Math.min(maxTA, maxTB);
  let tContact: number;
  if (ovMin <= ovMax && Number.isFinite(ovMin) && Number.isFinite(ovMax)) {
    tContact = (ovMin + ovMax) * 0.5;
  } else if (cntTA > 0 && cntTB > 0) {
    const midA = sumTA / cntTA;
    const midB = sumTB / cntTB;
    tContact = clamp(midA, minTB, maxTB);
    if (!Number.isFinite(tContact)) tContact = (midA + midB) * 0.5;
  } else {
    tContact = cntTA > 0 ? sumTA / cntTA : cntTB > 0 ? sumTB / cntTB : 0;
  }
  const nContact = (maxProjA + minProjB) * 0.5;
  const cx = hitNormalX * nContact + tx * tContact;
  const cy = hitNormalY * nContact + ty * tContact;
  // Silence unused flag warning if any
  void hitFromA;

  return {
    toi: clamp(tFirst, 0, 1),
    normal: new Vec2(hitNormalX, hitNormalY),
    contactPoint: new Vec2(cx, cy),
  };
}

/**
 * Computes swept continuous Time-of-Impact (TOI) between two RigidBodies over dt.
 * Returns null when no new swept impact occurs within [0, 1] (or when already
 * overlapping at t=0 so the discrete solver handles resting contacts without jitter).
 * Returned normal always points from bodyA -> bodyB.
 */
export function computeTimeOfImpact(a: RigidBody, b: RigidBody, dt: number): TOIResult | null {
  if (!Number.isFinite(dt) || dt <= 0) return null;

  const relDx = (a.velocity.x - b.velocity.x) * dt;
  const relDy = (a.velocity.y - b.velocity.y) * dt;
  const dAngA = a.isStatic || a.fixedRotation ? 0 : a.angularVelocity * dt;
  const dAngB = b.isStatic || b.fixedRotation ? 0 : b.angularVelocity * dt;

  // Fast reject if almost zero relative linear and angular motion
  if (relDx * relDx + relDy * relDy < 1e-4 && Math.abs(dAngA) < 1e-3 && Math.abs(dAngB) < 1e-3) {
    return null;
  }

  // Analytic fast path: Circle vs Circle
  if (a.shape === 'circle' && b.shape === 'circle') {
    return sweptCircleVsCircle(a.position, a.radius, b.position, b.radius, relDx, relDy);
  }

  // Analytic fast path: Circle vs Segment/Capsule
  const isRoundA = a.shape === 'capsule' || a.shape === 'segment';
  const isRoundB = b.shape === 'capsule' || b.shape === 'segment';

  if (a.shape === 'circle' && isRoundB && Math.abs(dAngB) < 0.08) {
    const seg = getLineSegmentEndpoints(b);
    return sweptCircleVsSegment(a.position, a.radius, seg.p1, seg.p2, b.radius, relDx, relDy);
  }
  if (b.shape === 'circle' && isRoundA && Math.abs(dAngA) < 0.08) {
    const seg = getLineSegmentEndpoints(a);
    const res = sweptCircleVsSegment(b.position, b.radius, seg.p1, seg.p2, a.radius, -relDx, -relDy);
    if (!res) return null;
    res.normal.scale(-1);
    return res;
  }

  // Analytic fast path: Circle vs Polygon/Box (no large rotation)
  if (a.shape === 'circle' && !isRoundB && b.shape !== 'circle' && Math.abs(dAngB) < 0.08) {
    return sweptCircleVsPolygon(
      a.position,
      a.radius,
      b.worldVertices,
      b.worldNormals,
      relDx,
      relDy
    );
  }
  if (b.shape === 'circle' && !isRoundA && a.shape !== 'circle' && Math.abs(dAngA) < 0.08) {
    const res = sweptCircleVsPolygon(
      b.position,
      b.radius,
      a.worldVertices,
      a.worldNormals,
      -relDx,
      -relDy
    );
    if (!res) return null;
    res.normal.scale(-1);
    return res;
  }

  // General convex swept SAT with adaptive rotational sub-slicing
  const maxRot = Math.max(Math.abs(dAngA), Math.abs(dAngB));
  const slices = maxRot > 0.08 ? clamp(Math.ceil(maxRot / 0.12), 2, 8) : 1;

  // Build swept proxy vertices for circles when colliding against rotating polygons/capsules
  const makeCircleProxy = (pos: IVec2, radius: number, outV: Vec2[], outN: Vec2[]) => {
    outV.length = 8;
    outN.length = 8;
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2;
      const nx = Math.cos(ang + Math.PI / 8);
      const ny = Math.sin(ang + Math.PI / 8);
      outV[k] = new Vec2(pos.x + Math.cos(ang) * radius, pos.y + Math.sin(ang) * radius);
      outN[k] = new Vec2(nx, ny);
    }
    return true;
  };

  const vertsA: Vec2[] = [];
  const normsA: Vec2[] = [];
  const vertsB: Vec2[] = [];
  const normsB: Vec2[] = [];

  const invSlices = 1 / slices;
  for (let s = 0; s < slices; s++) {
    const t0 = s * invSlices;
    const tMid = (s + 0.5) * invSlices;
    const okA =
      a.shape === 'circle'
        ? makeCircleProxy(
            { x: a.position.x + a.velocity.x * dt * t0, y: a.position.y + a.velocity.y * dt * t0 },
            a.radius,
            vertsA,
            normsA
          )
        : sampleConvexGeometry(
            a,
            a.velocity.x * dt * t0,
            a.velocity.y * dt * t0,
            dAngA * tMid,
            vertsA,
            normsA
          );
    const okB =
      b.shape === 'circle'
        ? makeCircleProxy(
            { x: b.position.x + b.velocity.x * dt * t0, y: b.position.y + b.velocity.y * dt * t0 },
            b.radius,
            vertsB,
            normsB
          )
        : sampleConvexGeometry(
            b,
            b.velocity.x * dt * t0,
            b.velocity.y * dt * t0,
            dAngB * tMid,
            vertsB,
            normsB
          );
    if (!okA || !okB) return null;

    const hit = sweptConvexSAT(
      vertsA,
      normsA,
      vertsB,
      normsB,
      relDx * invSlices,
      relDy * invSlices
    );
    if (hit) {
      hit.toi = clamp(t0 + hit.toi * invSlices, 0, 1);
      return hit;
    }
  }

  return null;
}
