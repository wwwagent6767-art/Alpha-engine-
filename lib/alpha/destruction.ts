import { alphaConsole } from './console';
import type { Joint } from './joints';
import { IVec2, Vec2, clamp } from './math';
import type { RigidBody } from './rigidBody';
import type { World } from './world';

export interface DestructibleBodyConfig {
  /** Total health before shattering (default: 100) */
  maxHealth?: number;
  /** Starting health (defaults to maxHealth) */
  health?: number;
  /** Minimum impact speed / damage impulse needed to inflict collision damage (default: 120) */
  damageThreshold?: number;
  /** Scales impact intensity to health loss (default: 0.25) */
  damageScale?: number;
  /** Number of shards to target when fracturing (clamped to maxFragmentsPerBody) */
  fragmentCount?: number;
  /** Lifetime in seconds for spawned shards (0 = permanent) */
  fragmentLife?: number;
  /** Whether shards inherit reduced destructibility (default: false) */
  recursive?: boolean;
  /** Outward burst impulse speed applied at fracture (default: 85) */
  shatterImpulse?: number;
  /** Optional custom fracture callback */
  onFracture?: (event: DestructionEvent) => void;
}

export interface BreakableJointConfig {
  /** Max linear impulse magnitude before the joint breaks (0 = ignore impulse) */
  maxImpulse?: number;
  /** Max linear stretch distance beyond rest before the joint breaks (0 = ignore stretch) */
  maxStretch?: number;
  /** Max torque impulse before the joint breaks (0 = ignore torque) */
  maxTorque?: number;
  /** Health / durability; breaks when <= 0 (default: 1 = instant break on threshold exceed) */
  durability?: number;
  onBreak?: (joint: Joint, reason: 'impulse' | 'stretch' | 'torque' | 'manual') => void;
}

export interface DestructionManagerConfig {
  enabled?: boolean;
  /** Global active fragment cap (default: Infinity / unlimited; <= 0 = unlimited) */
  maxFragments?: number;
  /** Max fragments created per fractured body (default: 128; <= 0 = 128) */
  maxFragmentsPerBody?: number;
  /** Minimum polygon area (px^2) for a spawned shard (default: 64) */
  minFragmentArea?: number;
  /** Default lifetime in seconds for newly created shards (0 = persistent, default: 12) */
  defaultFragmentLife?: number;
  /** Default global impact damage threshold when auto-enabling collision damage */
  defaultDamageThreshold?: number;
  /** Maximum number of recent events retained in history (default: Infinity / unlimited) */
  maxEventHistory?: number;
}

export interface DestructionEvent {
  type: 'damage' | 'fracture' | 'joint_break' | 'fragment_expired';
  bodyId?: string;
  bodyLabel?: string;
  jointId?: string;
  position: Vec2;
  damage?: number;
  remainingHealth?: number;
  fragmentIds?: string[];
  reason?: string;
  timestamp: number;
}

export interface DestructionStats {
  enabled: boolean;
  trackedBodies: number;
  trackedJoints: number;
  activeFragments: number;
  maxFragments: number;
  totalFractures: number;
  totalBrokenJoints: number;
  pendingOperations: number;
}

interface DestructibleState {
  body: RigidBody;
  maxHealth: number;
  health: number;
  damageThreshold: number;
  damageScale: number;
  fragmentCount: number;
  fragmentLife: number;
  recursive: boolean;
  shatterImpulse: number;
  onFracture?: (event: DestructionEvent) => void;
  broken: boolean;
}

interface BreakableJointState {
  joint: Joint;
  maxImpulse: number;
  maxStretch: number;
  maxTorque: number;
  durability: number;
  initialDurability: number;
  onBreak?: (joint: Joint, reason: 'impulse' | 'stretch' | 'torque' | 'manual') => void;
  broken: boolean;
}

interface FragmentRecord {
  bodyId: string;
  life: number;
  maxLife: number;
}

type PendingOp =
  | { kind: 'fracture'; body: RigidBody; impactPoint?: Vec2; impactNormal?: Vec2; seed: number }
  | { kind: 'break_joint'; joint: Joint; reason: 'impulse' | 'stretch' | 'torque' | 'manual' }
  | { kind: 'remove_fragment'; bodyId: string };

/** Compute signed polygon area (>0 for CCW, <0 for CW) */
export function signedPolygonArea(verts: IVec2[]): number {
  let area = 0;
  for (let i = 0; i < verts.length; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % verts.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

/** Compute centroid of a simple polygon */
export function polygonCentroid(verts: IVec2[]): Vec2 {
  const n = verts.length;
  if (n === 0) return Vec2.zero();
  let cx = 0;
  let cy = 0;
  let area2 = 0;
  for (let i = 0; i < n; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % n];
    const cross = a.x * b.y - b.x * a.y;
    area2 += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  if (Math.abs(area2) < 1e-6) {
    let sx = 0;
    let sy = 0;
    for (const v of verts) {
      sx += v.x;
      sy += v.y;
    }
    return new Vec2(sx / n, sy / n);
  }
  const inv = 1 / (3 * area2);
  return new Vec2(cx * inv, cy * inv);
}

/** Ensure polygon vertices are ordered counter-clockwise */
export function ensureCCW(verts: IVec2[]): Vec2[] {
  const copy = verts.map((v) => new Vec2(v.x, v.y));
  if (signedPolygonArea(copy) < 0) copy.reverse();
  return copy;
}

/**
 * Sutherland-Hodgman clip of a convex polygon against a half-plane:
 * keeps points where dot(p - planePoint, planeNormal) >= 0.
 */
export function clipPolygonByHalfPlane(
  polygon: IVec2[],
  planePoint: IVec2,
  planeNormal: IVec2
): Vec2[] {
  if (polygon.length < 3) return [];
  const out: Vec2[] = [];
  const n = polygon.length;
  const eps = 1e-5;

  const side = (p: IVec2) =>
    (p.x - planePoint.x) * planeNormal.x + (p.y - planePoint.y) * planeNormal.y;

  let prev = polygon[n - 1];
  let prevDist = side(prev);

  for (let i = 0; i < n; i++) {
    const curr = polygon[i];
    const currDist = side(curr);
    const prevIn = prevDist >= -eps;
    const currIn = currDist >= -eps;

    if (currIn !== prevIn) {
      const denom = prevDist - currDist;
      const t = Math.abs(denom) > 1e-8 ? clamp(prevDist / denom, 0, 1) : 0.5;
      out.push(new Vec2(prev.x + (curr.x - prev.x) * t, prev.y + (curr.y - prev.y) * t));
    }
    if (currIn) {
      out.push(new Vec2(curr.x, curr.y));
    }
    prev = curr;
    prevDist = currDist;
  }

  // Deduplicate near-identical consecutive vertices
  const dedup: Vec2[] = [];
  for (let i = 0; i < out.length; i++) {
    const a = out[i];
    const b = out[(i + 1) % out.length];
    if (Vec2.distSq(a, b) > 0.25) {
      dedup.push(a);
    }
  }
  return dedup.length >= 3 ? ensureCCW(dedup) : [];
}

/** Deterministic PRNG (Mulberry32) so fractures are reproducible for a given seed */
function createSeededRng(seed: number): () => number {
  let s = (seed | 0) || 1337;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Convert any RigidBody shape into local convex polygon vertices for fragmentation.
 */
export function bodyShapeToLocalPolygon(body: RigidBody): Vec2[] {
  if (body.shape === 'polygon' && body.localVertices && body.localVertices.length >= 3) {
    return ensureCCW(body.localVertices);
  }
  if (body.shape === 'box') {
    const hw = Math.max(2, body.width * 0.5);
    const hh = Math.max(2, body.height * 0.5);
    return ensureCCW([
      new Vec2(-hw, -hh),
      new Vec2(hw, -hh),
      new Vec2(hw, hh),
      new Vec2(-hw, hh),
    ]);
  }
  if (body.shape === 'circle') {
    const r = Math.max(3, body.radius);
    const segs = 10;
    const verts: Vec2[] = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      verts.push(new Vec2(Math.cos(a) * r, Math.sin(a) * r));
    }
    return ensureCCW(verts);
  }
  if (body.shape === 'capsule') {
    const halfLen = Math.max(1, body.capsuleLength * 0.5);
    const r = Math.max(2, body.radius);
    const verts: Vec2[] = [];
    const capSegs = 4;
    for (let i = 0; i <= capSegs; i++) {
      const a = -Math.PI * 0.5 + (i / capSegs) * Math.PI;
      verts.push(new Vec2(halfLen + Math.cos(a) * r, Math.sin(a) * r));
    }
    for (let i = 0; i <= capSegs; i++) {
      const a = Math.PI * 0.5 + (i / capSegs) * Math.PI;
      verts.push(new Vec2(-halfLen + Math.cos(a) * r, Math.sin(a) * r));
    }
    return ensureCCW(verts);
  }
  // segment fallback: thin rectangle
  const halfLen = Math.max(4, Vec2.dist(body.segmentLocalP1, body.segmentLocalP2) * 0.5);
  const thick = 3;
  return ensureCCW([
    new Vec2(-halfLen, -thick),
    new Vec2(halfLen, -thick),
    new Vec2(halfLen, thick),
    new Vec2(-halfLen, thick),
  ]);
}

/**
 * Recursively split a convex polygon into up to `targetCount` convex shards
 * using deterministic half-plane cuts biased near the local impact point.
 */
export function fragmentConvexPolygon(
  localPolygon: IVec2[],
  targetCount: number,
  minArea: number,
  seed: number = 42,
  localImpact?: IVec2 | null
): Vec2[][] {
  const safeTarget = Math.max(2, Math.floor(Number.isFinite(targetCount) ? targetCount : 4));
  const rng = createSeededRng(seed);
  const shards: Vec2[][] = [ensureCCW(localPolygon)];

  let guard = 0;
  while (shards.length < safeTarget && guard < safeTarget * 4) {
    guard++;
    // Pick the largest shard by area so pieces stay balanced
    let bestIdx = -1;
    let bestArea = 0;
    for (let i = 0; i < shards.length; i++) {
      const a = Math.abs(signedPolygonArea(shards[i]));
      if (a > bestArea) {
        bestArea = a;
        bestIdx = i;
      }
    }
    if (bestIdx < 0 || bestArea < minArea * 2.1) break;

    const poly = shards[bestIdx];
    const centroid = polygonCentroid(poly);
    const pivot =
      localImpact && guard === 1
        ? new Vec2(
            centroid.x * 0.55 + localImpact.x * 0.45,
            centroid.y * 0.55 + localImpact.y * 0.45
          )
        : new Vec2(
            centroid.x + (rng() - 0.5) * Math.sqrt(bestArea) * 0.3,
            centroid.y + (rng() - 0.5) * Math.sqrt(bestArea) * 0.3
          );

    const angle = rng() * Math.PI * 2;
    const normal = new Vec2(Math.cos(angle), Math.sin(angle));
    const negNormal = new Vec2(-normal.x, -normal.y);

    const left = clipPolygonByHalfPlane(poly, pivot, normal);
    const right = clipPolygonByHalfPlane(poly, pivot, negNormal);

    const leftArea = left.length >= 3 ? Math.abs(signedPolygonArea(left)) : 0;
    const rightArea = right.length >= 3 ? Math.abs(signedPolygonArea(right)) : 0;

    if (leftArea >= minArea && rightArea >= minArea) {
      shards.splice(bestIdx, 1, left, right);
    }
  }

  return shards;
}

/**
 * Modular Destructible World Subsystem.
 *
 * Uses strictly deferred mutations (`pendingOps`) flushed by `World.stepUnscaled()`
 * AFTER the substep loop finishes so body/joint arrays are never mutated while stepping.
 */
export class DestructionManager {
  enabled: boolean;
  maxFragments: number;
  maxFragmentsPerBody: number;
  minFragmentArea: number;
  defaultFragmentLife: number;
  defaultDamageThreshold: number;
  maxEventHistory: number;

  private destructibles = new Map<string, DestructibleState>();
  private breakableJoints = new Map<string, BreakableJointState>();
  private fragments = new Map<string, FragmentRecord>();
  private pendingOps: PendingOp[] = [];
  private events: DestructionEvent[] = [];
  private totalFractures = 0;
  private totalBrokenJoints = 0;
  private seedCounter = 100;
  private onEventListeners = new Set<(event: DestructionEvent) => void>();

  constructor(config: DestructionManagerConfig = {}) {
    this.enabled = config.enabled ?? true;
    this.maxFragments =
      config.maxFragments === undefined || !Number.isFinite(config.maxFragments) || config.maxFragments <= 0
        ? Number.POSITIVE_INFINITY
        : Math.max(1, Math.floor(config.maxFragments));
    this.maxFragmentsPerBody =
      config.maxFragmentsPerBody === undefined || !Number.isFinite(config.maxFragmentsPerBody) || config.maxFragmentsPerBody <= 0
        ? 128
        : Math.max(2, Math.floor(config.maxFragmentsPerBody));
    this.minFragmentArea = Math.max(1, config.minFragmentArea ?? 64);
    this.defaultFragmentLife = Math.max(0, config.defaultFragmentLife ?? 12);
    this.defaultDamageThreshold = Math.max(0, config.defaultDamageThreshold ?? 120);
    this.maxEventHistory =
      config.maxEventHistory === undefined || !Number.isFinite(config.maxEventHistory) || config.maxEventHistory <= 0
        ? Number.POSITIVE_INFINITY
        : Math.max(1, Math.floor(config.maxEventHistory));
  }

  onEvent(cb: (event: DestructionEvent) => void): () => void {
    this.onEventListeners.add(cb);
    return () => this.onEventListeners.delete(cb);
  }

  private emit(event: DestructionEvent): void {
    this.events.push(event);
    if (this.events.length > this.maxEventHistory) {
      this.events.splice(0, this.events.length - this.maxEventHistory);
    }
    for (const cb of this.onEventListeners) {
      try {
        cb(event);
      } catch (err) {
        alphaConsole.reportPhysicsError('physics', err, 'DestructionManager.onEvent listener threw');
      }
    }
  }

  /** Register a rigid body as destructible with health & fragmentation settings. */
  makeDestructible(body: RigidBody, config: DestructibleBodyConfig = {}): this {
    const maxHealth = Math.max(1, Number.isFinite(config.maxHealth) ? config.maxHealth! : 100);
    const health = clamp(Number.isFinite(config.health) ? config.health! : maxHealth, 0, maxHealth);
    const state: DestructibleState = {
      body,
      maxHealth,
      health,
      damageThreshold: Math.max(0, config.damageThreshold ?? this.defaultDamageThreshold),
      damageScale: Math.max(0.01, config.damageScale ?? 0.25),
      fragmentCount: clamp(
        Math.floor(config.fragmentCount ?? 4),
        2,
        this.maxFragmentsPerBody
      ),
      fragmentLife: Math.max(0, config.fragmentLife ?? this.defaultFragmentLife),
      recursive: Boolean(config.recursive),
      shatterImpulse: Math.max(0, config.shatterImpulse ?? 85),
      onFracture: config.onFracture,
      broken: false,
    };
    this.destructibles.set(body.id, state);
    return this;
  }

  removeDestructible(bodyId: string): boolean {
    return this.destructibles.delete(bodyId);
  }

  getBodyHealth(bodyId: string): { health: number; maxHealth: number; ratio: number } | null {
    const state = this.destructibles.get(bodyId);
    if (!state) return null;
    return {
      health: state.health,
      maxHealth: state.maxHealth,
      ratio: clamp(state.health / state.maxHealth, 0, 1),
    };
  }

  /** Register a joint as breakable under impulse, stretch, or torque stress. */
  makeBreakableJoint(joint: Joint, config: BreakableJointConfig = {}): this {
    const durability = Math.max(0.01, config.durability ?? 1);
    this.breakableJoints.set(joint.id, {
      joint,
      maxImpulse: Math.max(0, config.maxImpulse ?? 0),
      maxStretch: Math.max(0, config.maxStretch ?? 0),
      maxTorque: Math.max(0, config.maxTorque ?? 0),
      durability,
      initialDurability: durability,
      onBreak: config.onBreak,
      broken: false,
    });
    return this;
  }

  removeBreakableJoint(jointId: string): boolean {
    return this.breakableJoints.delete(jointId);
  }

  /** Inflict manual damage on a destructible body. Shatters defer safely until after stepSub. */
  applyDamage(body: RigidBody | string, amount: number, impactPoint?: IVec2): boolean {
    if (!this.enabled || !Number.isFinite(amount) || amount <= 0) return false;
    const id = typeof body === 'string' ? body : body.id;
    const state = this.destructibles.get(id);
    if (!state || state.broken) return false;

    state.health = Math.max(0, state.health - amount);
    const pos = impactPoint ? Vec2.from(impactPoint) : state.body.position.clone();
    this.emit({
      type: 'damage',
      bodyId: state.body.id,
      bodyLabel: state.body.label,
      position: pos,
      damage: amount,
      remainingHealth: state.health,
      timestamp: Date.now(),
    });

    if (state.health <= 0) {
      this.queueFracture(state.body, pos);
      return true;
    }
    return false;
  }

  /** Queue immediate body shattering (safe during or outside physics stepping). */
  shatterBody(body: RigidBody, impactPoint?: IVec2, impactNormal?: IVec2): boolean {
    if (!this.enabled) return false;
    const state = this.destructibles.get(body.id);
    if (state?.broken) return false;
    if (!state) {
      this.makeDestructible(body, { maxHealth: 1, health: 0 });
    }
    return this.queueFracture(body, impactPoint, impactNormal);
  }

  private queueFracture(body: RigidBody, impactPoint?: IVec2, impactNormal?: IVec2): boolean {
    const state = this.destructibles.get(body.id);
    if (!state || state.broken) return false;
    state.broken = true;
    state.health = 0;
    this.pendingOps.push({
      kind: 'fracture',
      body,
      impactPoint: impactPoint ? Vec2.from(impactPoint) : undefined,
      impactNormal: impactNormal ? Vec2.from(impactNormal) : undefined,
      seed: ++this.seedCounter,
    });
    return true;
  }

  /** Queue a joint break safely. */
  breakJoint(joint: Joint, reason: 'impulse' | 'stretch' | 'torque' | 'manual' = 'manual'): void {
    const state = this.breakableJoints.get(joint.id);
    if (state?.broken) return;
    if (state) state.broken = true;
    this.pendingOps.push({ kind: 'break_joint', joint, reason });
  }

  /**
   * Evaluate collision impact damage. Called safely during substep collision resolution;
   * fractures are queued and NEVER mutate world arrays mid-step.
   */
  recordImpact(
    bodyA: RigidBody,
    bodyB: RigidBody,
    normal: IVec2,
    relativeSpeed: number,
    contactPoint?: IVec2
  ): void {
    if (!this.enabled || !Number.isFinite(relativeSpeed) || relativeSpeed <= 0) return;

    const massFactorA = bodyB.isStatic ? 1.5 : clamp(bodyB.mass / Math.max(0.1, bodyA.mass + bodyB.mass), 0.15, 1.5);
    const massFactorB = bodyA.isStatic ? 1.5 : clamp(bodyA.mass / Math.max(0.1, bodyA.mass + bodyB.mass), 0.15, 1.5);

    const stateA = this.destructibles.get(bodyA.id);
    if (stateA && !stateA.broken && !bodyA.isStatic) {
      const intensity = relativeSpeed * massFactorA;
      if (intensity >= stateA.damageThreshold) {
        const dmg = (intensity - stateA.damageThreshold) * stateA.damageScale;
        if (dmg > 0.25) {
          this.applyDamage(bodyA, dmg, contactPoint);
        }
      }
    }

    const stateB = this.destructibles.get(bodyB.id);
    if (stateB && !stateB.broken && !bodyB.isStatic) {
      const intensity = relativeSpeed * massFactorB;
      if (intensity >= stateB.damageThreshold) {
        const dmg = (intensity - stateB.damageThreshold) * stateB.damageScale;
        if (dmg > 0.25) {
          this.applyDamage(bodyB, dmg, contactPoint);
        }
      }
    }

    void normal;
  }

  /** Evaluate breakable joints against last solved impulse, torque, and stretch error. */
  evaluateBreakableJoints(dt: number): void {
    if (!this.enabled || this.breakableJoints.size === 0) return;
    const safeDt = Math.max(1e-4, dt);

    for (const state of this.breakableJoints.values()) {
      if (state.broken) continue;
      const j = state.joint;
      let exceeded: 'impulse' | 'stretch' | 'torque' | null = null;
      let excessRatio = 0;

      if (state.maxImpulse > 0) {
        const imp = j.getLastImpulseMagnitude();
        if (imp > state.maxImpulse) {
          exceeded = 'impulse';
          excessRatio = Math.max(excessRatio, imp / state.maxImpulse);
        }
      }
      if (state.maxStretch > 0) {
        const stretch = j.getStretchError();
        if (stretch > state.maxStretch) {
          exceeded = 'stretch';
          excessRatio = Math.max(excessRatio, stretch / state.maxStretch);
        }
      }
      if (state.maxTorque > 0) {
        const torque = j.getLastTorqueImpulse();
        if (torque > state.maxTorque) {
          exceeded = 'torque';
          excessRatio = Math.max(excessRatio, torque / state.maxTorque);
        }
      }

      if (exceeded) {
        if (state.initialDurability <= 1) {
          this.breakJoint(j, exceeded);
        } else {
          state.durability -= excessRatio * safeDt * 60;
          if (state.durability <= 0) {
            this.breakJoint(j, exceeded);
          }
        }
      }
    }
  }

  /** Advance fragment lifetimes and schedule deferred expiry cleanup. */
  stepFragmentLifetimes(dt: number): void {
    if (this.fragments.size === 0 || !Number.isFinite(dt) || dt <= 0) return;
    for (const [bodyId, rec] of this.fragments.entries()) {
      if (rec.maxLife <= 0) continue;
      rec.life -= dt;
      if (rec.life <= 0) {
        this.pendingOps.push({ kind: 'remove_fragment', bodyId });
      }
    }
  }

  /**
   * Flush all deferred fractures, joint breaks, and expired fragment removals.
   * MUST be called outside the substep loop (e.g. end of `World.stepUnscaled()`).
   */
  flushDeferred(world: World): void {
    if (this.pendingOps.length === 0) return;
    const ops = this.pendingOps.splice(0, this.pendingOps.length);

    for (const op of ops) {
      if (op.kind === 'break_joint') {
        const state = this.breakableJoints.get(op.joint.id);
        this.breakableJoints.delete(op.joint.id);
        const removed = world.removeJoint(op.joint.id);
        if (removed) {
          this.totalBrokenJoints++;
          const pos = op.joint.getWorldAnchors().anchorA;
          this.emit({
            type: 'joint_break',
            jointId: op.joint.id,
            position: pos,
            reason: op.reason,
            timestamp: Date.now(),
          });
          try {
            state?.onBreak?.(op.joint, op.reason);
          } catch (err) {
            alphaConsole.reportPhysicsError('physics', err, 'Breakable joint onBreak threw');
          }
        }
      } else if (op.kind === 'remove_fragment') {
        const rec = this.fragments.get(op.bodyId);
        if (!rec) continue;
        this.fragments.delete(op.bodyId);
        this.destructibles.delete(op.bodyId);
        const existing = world.getRigidBodyById(op.bodyId);
        if (existing) {
          const pos = existing.position.clone();
          world.removeRigidBody(op.bodyId);
          this.emit({
            type: 'fragment_expired',
            bodyId: op.bodyId,
            position: pos,
            timestamp: Date.now(),
          });
        }
      } else if (op.kind === 'fracture') {
        this.executeFracture(world, op.body, op.seed, op.impactPoint, op.impactNormal);
      }
    }

    // Enforce global fragment cap by pruning oldest fragments first
    while (this.fragments.size > this.maxFragments) {
      const oldestKey = this.fragments.keys().next().value;
      if (!oldestKey) break;
      this.fragments.delete(oldestKey);
      this.destructibles.delete(oldestKey);
      world.removeRigidBody(oldestKey);
    }
  }

  private executeFracture(
    world: World,
    body: RigidBody,
    seed: number,
    impactPoint?: Vec2,
    impactNormal?: Vec2
  ): void {
    const existing = world.getRigidBodyById(body.id);
    const state = this.destructibles.get(body.id);
    this.destructibles.delete(body.id);
    this.fragments.delete(body.id);

    if (!existing) return;

    const targetCount = clamp(
      state?.fragmentCount ?? 4,
      2,
      this.maxFragmentsPerBody
    );
    const localPoly = bodyShapeToLocalPolygon(existing);
    const totalArea = Math.max(1, Math.abs(signedPolygonArea(localPoly)));
    const localImpact = impactPoint ? existing.worldToLocal(impactPoint) : null;
    const rawShards = fragmentConvexPolygon(
      localPoly,
      targetCount,
      this.minFragmentArea,
      seed,
      localImpact
    );

    // Snapshot physical state before removing parent
    const parentPos = existing.position.clone();
    const parentVel = existing.velocity.clone();
    const parentAngle = existing.angle;
    const parentOmega = existing.angularVelocity;
    const parentMass = Math.max(0.05, existing.mass);
    const parentDensity = existing.density;
    const burstSpeed = state?.shatterImpulse ?? 85;
    const life = state?.fragmentLife ?? this.defaultFragmentLife;

    // Remove connected joints first so no dangling references remain
    const connectedJoints = world.joints.filter(
      (j) => j.bodyA.id === existing.id || j.bodyB?.id === existing.id
    );
    for (const j of connectedJoints) {
      this.breakableJoints.delete(j.id);
      world.removeJoint(j.id);
    }

    world.removeRigidBody(existing.id);

    const shardIds: string[] = [];
    const availableSlots = Number.isFinite(this.maxFragments)
      ? Math.max(0, this.maxFragments - this.fragments.size)
      : rawShards.length;
    const shardsToSpawn =
      availableSlots > 0 ? rawShards.slice(0, Math.min(rawShards.length, availableSlots)) : [];

    // Spawn shards while conserving momentum (v_i = v + ω × r_i) and scaling mass by area ratio
    for (let i = 0; i < shardsToSpawn.length; i++) {
      const shardLocal = shardsToSpawn[i];
      const shardArea = Math.max(this.minFragmentArea, Math.abs(signedPolygonArea(shardLocal)));
      const localCentroid = polygonCentroid(shardLocal);
      const centeredVerts = shardLocal.map((v) => new Vec2(v.x - localCentroid.x, v.y - localCentroid.y));

      const worldOffset = Vec2.rotate(localCentroid, parentAngle);
      const shardPos = Vec2.add(parentPos, worldOffset);

      // Rotational linear velocity contribution: ω × r = (-ω * r.y, ω * r.x)
      const tangVel = Vec2.crossSV(parentOmega, worldOffset);
      const outwardDir =
        Vec2.lenSq(worldOffset) > 1e-4
          ? Vec2.normalize(worldOffset)
          : new Vec2(Math.cos((i / Math.max(1, shardsToSpawn.length)) * Math.PI * 2), Math.sin((i / Math.max(1, shardsToSpawn.length)) * Math.PI * 2));

      const normalBias = impactNormal ? Vec2.scale(impactNormal, burstSpeed * 0.25) : Vec2.zero();
      const shardVel = new Vec2(
        parentVel.x + tangVel.x + outwardDir.x * burstSpeed + normalBias.x,
        parentVel.y + tangVel.y + outwardDir.y * burstSpeed + normalBias.y
      );
      const massRatio = clamp(shardArea / totalArea, 0.05, 0.95);
      const shardMass = existing.isStatic
        ? Math.max(0.25, shardArea * 0.002 * Math.max(0.5, parentDensity))
        : Math.max(0.15, parentMass * massRatio);

      const shard = world.addRigidBody({
        label: `${existing.label}_shard_${i + 1}`,
        shape: 'polygon',
        vertices: centeredVerts,
        position: shardPos,
        angle: parentAngle,
        velocity: shardVel,
        angularVelocity: parentOmega + ((i % 2 === 0 ? 1 : -1) * 0.9),
        mass: shardMass,
        density: parentDensity,
        friction: existing.friction,
        staticFriction: existing.staticFriction,
        restitution: existing.restitution,
        rigidness: existing.rigidness,
        linearDamping: existing.linearDamping,
        angularDamping: existing.angularDamping,
        gravityScale: existing.gravityScale,
        layer: existing.layer,
        mask: existing.mask,
        color: existing.color,
        strokeColor: existing.strokeColor,
        windowId: existing.windowId,
        userData: {
          ...existing.userData,
          isFragment: true,
          parentBodyId: existing.id,
        },
      });

      this.fragments.set(shard.id, {
        bodyId: shard.id,
        life,
        maxLife: life,
      });
      shardIds.push(shard.id);

      if (state?.recursive && shardArea > this.minFragmentArea * 3.2) {
        this.makeDestructible(shard, {
          maxHealth: Math.max(20, state.maxHealth * 0.55),
          damageThreshold: state.damageThreshold * 0.9,
          damageScale: state.damageScale,
          fragmentCount: 2,
          fragmentLife: life,
          recursive: false,
          shatterImpulse: burstSpeed * 0.65,
        });
      }
    }

    this.totalFractures++;
    const event: DestructionEvent = {
      type: 'fracture',
      bodyId: existing.id,
      bodyLabel: existing.label,
      position: parentPos,
      fragmentIds: shardIds,
      timestamp: Date.now(),
    };
    this.emit(event);
    try {
      state?.onFracture?.(event);
    } catch (err) {
      alphaConsole.reportPhysicsError('physics', err, 'Destructible onFracture callback threw');
    }
  }

  getActiveFragments(): Map<string, FragmentRecord> {
    return this.fragments;
  }

  getDestructibleEntries(): Array<{ body: RigidBody; health: number; maxHealth: number; ratio: number }> {
    const out: Array<{ body: RigidBody; health: number; maxHealth: number; ratio: number }> = [];
    for (const s of this.destructibles.values()) {
      if (!s.broken) {
        out.push({
          body: s.body,
          health: s.health,
          maxHealth: s.maxHealth,
          ratio: clamp(s.health / s.maxHealth, 0, 1),
        });
      }
    }
    return out;
  }

  getEvents(limit = 50): DestructionEvent[] {
    return this.events.slice(-Math.max(1, limit));
  }

  getStats(): DestructionStats {
    return {
      enabled: this.enabled,
      trackedBodies: this.destructibles.size,
      trackedJoints: this.breakableJoints.size,
      activeFragments: this.fragments.size,
      maxFragments: this.maxFragments,
      totalFractures: this.totalFractures,
      totalBrokenJoints: this.totalBrokenJoints,
      pendingOperations: this.pendingOps.length,
    };
  }

  clear(): void {
    this.destructibles.clear();
    this.breakableJoints.clear();
    this.fragments.clear();
    this.pendingOps.length = 0;
    this.events.length = 0;
    this.totalFractures = 0;
    this.totalBrokenJoints = 0;
  }
}
