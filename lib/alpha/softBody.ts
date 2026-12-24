import { AABB, Vec2, clamp, computeSignedArea } from './math';
import type { RigidBody } from './rigidBody';
import type { SoftBodyConfig, SoftBodyMode, SpriteConfig } from './types';

let nextSoftCounter = 1;

export interface SoftNode {
  index: number;
  position: Vec2;
  velocity: Vec2;
  force: Vec2;
  mass: number;
  invMass: number;
  radius: number;
  pinned: boolean;
  /** Optional normalized texture UV coordinate in [0, 1] for sprite deformation */
  uv?: { u: number; v: number };
}

export interface SoftSpring {
  a: number;
  b: number;
  restLength: number;
  stiffness: number;
  damping: number;
  tearThreshold: number;
  broken: boolean;
  kind: 'structural' | 'shear' | 'bend' | 'cross';
  lastStrain: number;
}

export class SoftBody {
  readonly id: string;
  /** World-local deterministic sequence ID assigned when added to a World */
  simId: number = 0;
  label: string;
  readonly mode: SoftBodyMode;

  nodes: SoftNode[] = [];
  springs: SoftSpring[] = [];
  /** Indices forming the outer perimeter polygon (for pressurized blobs) */
  perimeterIndices: number[] = [];
  /** Grid dimensions when mode === 'grid' */
  cols: number = 0;
  rows: number = 0;

  restArea: number = 0;
  currentArea: number = 0;
  /** Base target gas pressure parameter */
  pressure: number;
  /** Live computed internal pressure (after Boyle's law compression) */
  internalPressure: number = 0;

  /** Normalized rigidness in [0, 1] (0 = flexible/squishy, 1 = stiff/rigid) */
  rigidness: number;
  stiffness: number;
  damping: number;
  restitution: number;
  friction: number;
  color: string;
  strokeColor: string;
  sprite: SpriteConfig | null = null;
  /** Triangle index triplets [a,b,c] for UV-mapped softbody sprite rendering */
  meshTriangles: Array<[number, number, number]> = [];
  windowId?: string;
  userData: Record<string, unknown>;
  aabb: AABB = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  private connectedPairs: Set<number> = new Set();
  private perimeterPosBuf: Vec2[] = [];

  constructor(config: SoftBodyConfig) {
    this.id = config.id ?? `sb_${nextSoftCounter++}`;
    this.label = config.label ?? `${config.mode}-${this.id}`;
    this.mode = config.mode;
    const baseStiffness = config.stiffness ?? 420;
    const inferredRigidness = clamp((baseStiffness - 60) / 1800, 0, 1);
    this.rigidness =
      config.rigidness !== undefined && Number.isFinite(config.rigidness)
        ? clamp(config.rigidness, 0, 1)
        : inferredRigidness;
    const mapped = SoftBody.rigidnessToParams(this.rigidness);
    this.pressure = config.pressure ?? 180;
    this.stiffness =
      config.stiffness !== undefined
        ? clamp(config.stiffness, 10, 20000)
        : mapped.stiffness;
    this.damping =
      config.damping !== undefined
        ? clamp(config.damping, 0.1, 200)
        : mapped.damping;
    this.restitution = config.restitution ?? 0.35;
    this.friction = config.friction ?? 0.3;
    this.color = config.color ?? '#F59E0B';
    this.strokeColor = config.strokeColor ?? '#FDE68A';
    this.windowId = config.windowId;
    this.userData = config.userData ? { ...config.userData } : {};
    if (config.sprite) {
      this.sprite =
        typeof config.sprite === 'string'
          ? { src: config.sprite, fit: 'stretch', hideShape: false }
          : { fit: 'stretch', hideShape: false, ...config.sprite };
    }

    if (config.mode === 'blob') {
      this.buildBlob(config);
    } else if (config.mode === 'grid') {
      this.buildGrid(config);
    } else {
      this.buildRope(config);
    }

    this.updateAABB();
  }

  /**
   * Converts normalized rigidness in [0, 1] into numerically stable spring stiffness,
   * damping, strain limit factor, and PBD solver iterations.
   */
  static rigidnessToParams(rigidness: number): {
    stiffness: number;
    damping: number;
    pbdIterations: number;
    strainSlack: number;
    pressureScale: number;
  } {
    const r = clamp(Number.isFinite(rigidness) ? rigidness : 0.5, 0, 1);
    // Exponential curve gives fine control at low flexibility and firm stability near 1.0
    const curve = r * r;
    const stiffness = 60 + curve * 2400; // 60 .. 2460
    const damping = 2.5 + r * 14.5; // 2.5 .. 17
    const pbdIterations = Math.round(1 + r * 5); // 1 .. 6
    const strainSlack = 2.8 - r * 1.45; // 2.8 (very stretchy) .. 1.35 (tight)
    const pressureScale = 0.75 + r * 0.9; // 0.75 .. 1.65
    return { stiffness, damping, pbdIterations, strainSlack, pressureScale };
  }

  /**
   * Adjusts softbody rigidness in [0, 1] live without altering node masses or tear thresholds.
   */
  setRigidness(value: number): this {
    const r = clamp(Number.isFinite(value) ? value : this.rigidness, 0, 1);
    this.rigidness = r;
    const mapped = SoftBody.rigidnessToParams(r);
    this.stiffness = mapped.stiffness;
    this.damping = mapped.damping;
    for (const s of this.springs) {
      if (s.kind === 'structural') {
        s.stiffness = this.mode === 'rope' ? mapped.stiffness * 1.35 : mapped.stiffness;
        s.damping = mapped.damping;
      } else if (s.kind === 'shear') {
        s.stiffness = mapped.stiffness * 0.72;
        s.damping = mapped.damping;
      } else if (s.kind === 'bend') {
        s.stiffness = mapped.stiffness * (this.mode === 'blob' ? 0.5 : 0.28);
        s.damping = mapped.damping * 0.8;
      } else {
        s.stiffness = mapped.stiffness * 0.16;
        s.damping = mapped.damping * 0.65;
      }
    }
    return this;
  }

  setSprite(srcOrConfig: string | SpriteConfig | null): this {
    if (!srcOrConfig) {
      this.sprite = null;
      return this;
    }
    this.sprite =
      typeof srcOrConfig === 'string'
        ? { src: srcOrConfig, fit: 'stretch', hideShape: false }
        : { fit: 'stretch', hideShape: false, ...srcOrConfig };
    return this;
  }

  private addNode(x: number, y: number, mass: number, radius: number, pinned: boolean): number {
    const index = this.nodes.length;
    const safeMass = pinned ? 0 : clamp(Number.isFinite(mass) ? mass : 0.45, 0.01, 1000);
    const safeRadius = clamp(Number.isFinite(radius) ? radius : 6, 1, 100);
    const safeX = Number.isFinite(x) ? x : 0;
    const safeY = Number.isFinite(y) ? y : 0;
    this.nodes.push({
      index,
      position: new Vec2(safeX, safeY),
      velocity: Vec2.zero(),
      force: Vec2.zero(),
      mass: safeMass,
      invMass: pinned ? 0 : 1 / Math.max(0.01, safeMass),
      radius: safeRadius,
      pinned,
    });
    return index;
  }

  private addSpring(
    a: number,
    b: number,
    stiffness: number,
    damping: number,
    kind: SoftSpring['kind'],
    tearThreshold: number
  ): void {
    const na = this.nodes[a];
    const nb = this.nodes[b];
    const restLength = Math.max(0.5, Vec2.dist(na?.position ?? Vec2.zero(), nb?.position ?? Vec2.zero()));
    const safeStiffness = clamp(Number.isFinite(stiffness) ? stiffness : 420, 0, 50000);
    const safeDamping = clamp(Number.isFinite(damping) ? damping : 6.5, 0, 1000);
    this.springs.push({
      a,
      b,
      restLength,
      stiffness: safeStiffness,
      damping: safeDamping,
      tearThreshold: Math.max(0, Number.isFinite(tearThreshold) ? tearThreshold : 0),
      broken: false,
      kind,
      lastStrain: 0,
    });
    const pairKey = a < b ? a * 4096 + b : b * 4096 + a;
    this.connectedPairs.add(pairKey);
  }

  areNodesDirectlyConnected(indexA: number, indexB: number): boolean {
    if (indexA === indexB) return true;
    const key = indexA < indexB ? indexA * 4096 + indexB : indexB * 4096 + indexA;
    return this.connectedPairs.has(key);
  }

  private buildBlob(config: SoftBodyConfig): void {
    const segments = clamp(Math.floor(config.segments ?? 16), 8, 48);
    const radius = Math.max(16, config.radius ?? 46);
    const nodeMass = config.nodeMass ?? 0.45;
    const nodeRadius = config.nodeRadius ?? 6;
    const tear = config.tearThreshold ?? 0;
    const pinnedSet = new Set(config.pinnedIndices ?? []);

    for (let i = 0; i < segments; i++) {
      const theta = (i / segments) * Math.PI * 2;
      const x = config.position.x + Math.cos(theta) * radius;
      const y = config.position.y + Math.sin(theta) * radius;
      const idx = this.addNode(x, y, nodeMass, nodeRadius, pinnedSet.has(i));
      this.perimeterIndices.push(idx);
    }

    // Perimeter structural springs
    for (let i = 0; i < segments; i++) {
      const next = (i + 1) % segments;
      this.addSpring(i, next, this.stiffness, this.damping, 'structural', tear);
    }
    // 2-hop bend springs for smooth curvature resistance
    for (let i = 0; i < segments; i++) {
      const next2 = (i + 2) % segments;
      this.addSpring(i, next2, this.stiffness * 0.45, this.damping * 0.8, 'bend', tear);
    }
    // Soft cross-diameter bracing springs (keeps blob from inverting under extreme impacts)
    const half = Math.floor(segments / 2);
    for (let i = 0; i < half; i++) {
      this.addSpring(i, i + half, this.stiffness * 0.12, this.damping * 0.6, 'cross', tear);
    }

    this.restArea = Math.abs(
      computeSignedArea(this.perimeterIndices.map((idx) => this.nodes[idx].position))
    );
    this.currentArea = this.restArea;
    this.internalPressure = this.pressure;
  }

  private buildGrid(config: SoftBodyConfig): void {
    const cols = clamp(Math.floor(config.cols ?? 5), 2, 16);
    const rows = clamp(Math.floor(config.rows ?? 4), 2, 16);
    this.cols = cols;
    this.rows = rows;
    const spacing = Math.max(10, config.spacing ?? 24);
    const nodeMass = config.nodeMass ?? 0.4;
    const nodeRadius = config.nodeRadius ?? 5;
    const tear = config.tearThreshold ?? 0;
    const pinnedSet = new Set(config.pinnedIndices ?? []);

    const startX = config.position.x - ((cols - 1) * spacing) / 2;
    const startY = config.position.y - ((rows - 1) * spacing) / 2;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        this.addNode(
          startX + c * spacing,
          startY + r * spacing,
          nodeMass,
          nodeRadius,
          pinnedSet.has(idx)
        );
        this.nodes[idx].uv = {
          u: cols > 1 ? c / (cols - 1) : 0,
          v: rows > 1 ? r / (rows - 1) : 0,
        };
      }
    }

    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const tl = r * cols + c;
        const tr = tl + 1;
        const bl = tl + cols;
        const br = bl + 1;
        this.meshTriangles.push([tl, tr, br]);
        this.meshTriangles.push([tl, br, bl]);
      }
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (c < cols - 1) {
          this.addSpring(i, i + 1, this.stiffness, this.damping, 'structural', tear);
        }
        if (r < rows - 1) {
          this.addSpring(i, i + cols, this.stiffness, this.damping, 'structural', tear);
        }
        if (c < cols - 1 && r < rows - 1) {
          this.addSpring(i, i + cols + 1, this.stiffness * 0.7, this.damping, 'shear', tear);
          this.addSpring(i + 1, i + cols, this.stiffness * 0.7, this.damping, 'shear', tear);
        }
        if (c < cols - 2) {
          this.addSpring(i, i + 2, this.stiffness * 0.25, this.damping * 0.7, 'bend', tear);
        }
        if (r < rows - 2) {
          this.addSpring(i, i + cols * 2, this.stiffness * 0.25, this.damping * 0.7, 'bend', tear);
        }
      }
    }
  }

  private buildRope(config: SoftBodyConfig): void {
    const count = clamp(Math.floor(config.segments ?? 10), 3, 40);
    const totalLength = Math.max(40, config.length ?? 200);
    const segLen = totalLength / (count - 1);
    const nodeMass = config.nodeMass ?? 0.35;
    const nodeRadius = config.nodeRadius ?? 5;
    const tear = config.tearThreshold ?? 0;
    const pinnedSet = new Set(config.pinnedIndices ?? [0]);

    for (let i = 0; i < count; i++) {
      this.addNode(
        config.position.x + i * segLen,
        config.position.y,
        nodeMass,
        nodeRadius,
        pinnedSet.has(i)
      );
    }

    for (let i = 0; i < count - 1; i++) {
      this.addSpring(i, i + 1, this.stiffness * 1.4, this.damping, 'structural', tear);
    }
    for (let i = 0; i < count - 2; i++) {
      this.addSpring(i, i + 2, this.stiffness * 0.2, this.damping * 0.5, 'bend', tear);
    }
  }

  getCentroid(): Vec2 {
    let sx = 0;
    let sy = 0;
    for (const node of this.nodes) {
      sx += node.position.x;
      sy += node.position.y;
    }
    const n = Math.max(1, this.nodes.length);
    return new Vec2(sx / n, sy / n);
  }

  getAverageVelocity(): Vec2 {
    let vx = 0;
    let vy = 0;
    for (const node of this.nodes) {
      vx += node.velocity.x;
      vy += node.velocity.y;
    }
    const n = Math.max(1, this.nodes.length);
    return new Vec2(vx / n, vy / n);
  }

  getTotalMass(): number {
    let m = 0;
    for (const n of this.nodes) m += n.mass;
    return m;
  }

  getKineticEnergy(): number {
    let ke = 0;
    for (const n of this.nodes) {
      if (!n.pinned) {
        ke += 0.5 * n.mass * n.velocity.lenSq();
      }
    }
    return ke;
  }

  applyForce(force: Vec2): void {
    const shareX = force.x / Math.max(1, this.nodes.length);
    const shareY = force.y / Math.max(1, this.nodes.length);
    for (const n of this.nodes) {
      if (!n.pinned) {
        n.force.x += shareX;
        n.force.y += shareY;
      }
    }
  }

  applyInternalForces(pressureMultiplier: number = 1): void {
    // 1. Hookean spring + relative velocity damper forces
    const maxSpringF = 50000;
    for (const s of this.springs) {
      if (s.broken) continue;
      const na = this.nodes[s.a];
      const nb = this.nodes[s.b];
      if (!na || !nb) continue;

      const dx = nb.position.x - na.position.x;
      const dy = nb.position.y - na.position.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 1e-6) continue;

      const stretch = dist - s.restLength;
      s.lastStrain = stretch / Math.max(0.5, s.restLength);

      if (s.tearThreshold > 0 && dist > s.restLength * s.tearThreshold) {
        s.broken = true;
        continue;
      }

      const nx = dx / dist;
      const ny = dy / dist;

      // Relative velocity along spring axis
      const rvx = nb.velocity.x - na.velocity.x;
      const rvy = nb.velocity.y - na.velocity.y;
      const relVelAlong = rvx * nx + rvy * ny;

      const rawForceMag = s.stiffness * stretch + s.damping * relVelAlong;
      const forceMag = clamp(rawForceMag, -maxSpringF, maxSpringF);
      const fx = nx * forceMag;
      const fy = ny * forceMag;

      if (!na.pinned) {
        na.force.x += fx;
        na.force.y += fy;
      }
      if (!nb.pinned) {
        nb.force.x -= fx;
        nb.force.y -= fy;
      }
    }

    // 2. Ideal Gas Pressure Law for closed blobs (PV = nRT -> F = P * L * n_outward)
    if (this.mode === 'blob' && this.perimeterIndices.length >= 3) {
      const m = this.perimeterIndices.length;
      if (this.perimeterPosBuf.length !== m) {
        this.perimeterPosBuf.length = m;
      }
      for (let i = 0; i < m; i++) {
        this.perimeterPosBuf[i] = this.nodes[this.perimeterIndices[i]].position;
      }
      const signedArea = computeSignedArea(this.perimeterPosBuf);
      this.currentArea = Math.abs(signedArea);
      const effectiveArea = Math.max(this.currentArea, this.restArea * 0.18, 10);

      // Boyle's law pressure scaling
      const ratio = clamp(this.restArea / effectiveArea, 0.1, 10);
      const P = clamp(this.pressure * pressureMultiplier * ratio, -5000, 20000);
      this.internalPressure = P;

      // Sign flip if vertices ever invert winding
      const windingSign = signedArea >= 0 ? 1 : -1;

      for (let i = 0; i < m; i++) {
        const idxA = this.perimeterIndices[i];
        const idxB = this.perimeterIndices[(i + 1) % m];
        const na = this.nodes[idxA];
        const nb = this.nodes[idxB];
        if (!na || !nb) continue;

        const ex = nb.position.x - na.position.x;
        const ey = nb.position.y - na.position.y;
        const edgeLen = Math.hypot(ex, ey);
        if (edgeLen < 1e-6) continue;

        // Outward normal scaled by edge length is simply (ey, -ex) * windingSign
        const nx = (ey / edgeLen) * windingSign;
        const ny = (-ex / edgeLen) * windingSign;

        // Force distributed equally to the two endpoint nodes
        const fEdge = clamp(P * edgeLen * 0.045, -5000, 20000);
        const fx = nx * fEdge * 0.5;
        const fy = ny * fEdge * 0.5;

        if (!na.pinned) {
          na.force.x += fx;
          na.force.y += fy;
        }
        if (!nb.pinned) {
          nb.force.x += fx;
          nb.force.y += fy;
        }
      }
    }
  }

  integrate(dt: number, linearDamping: number = 0.02): void {
    if (!Number.isFinite(dt) || dt <= 0) {
      this.updateAABB();
      return;
    }
    const safeDamping = Math.max(0, Number.isFinite(linearDamping) ? linearDamping : 0.02);
    const dampFactor = Math.exp(-safeDamping * dt);
    const maxSpeed = 2500;
    for (const n of this.nodes) {
      if (n.pinned) {
        n.velocity.set(0, 0);
        n.force.set(0, 0);
        continue;
      }
      if (!Number.isFinite(n.force.x)) n.force.x = 0;
      if (!Number.isFinite(n.force.y)) n.force.y = 0;
      n.velocity.x = (n.velocity.x + n.force.x * n.invMass * dt) * dampFactor;
      n.velocity.y = (n.velocity.y + n.force.y * n.invMass * dt) * dampFactor;
      if (!Number.isFinite(n.velocity.x)) n.velocity.x = 0;
      if (!Number.isFinite(n.velocity.y)) n.velocity.y = 0;
      const speed = n.velocity.len();
      if (speed > maxSpeed && speed > 1e-6) {
        n.velocity.scale(maxSpeed / speed);
      }
      n.position.x = clamp(n.position.x + n.velocity.x * dt, -50000, 50000);
      n.position.y = clamp(n.position.y + n.velocity.y * dt, -50000, 50000);
      n.force.set(0, 0);
    }

    // Bounded PBD strain-limiting pass driven by rigidness (more iterations & tighter stretch at high rigidness)
    const rParams = SoftBody.rigidnessToParams(this.rigidness);
    const pbdIters = rParams.pbdIterations;
    const pbdStiff = 0.35 + this.rigidness * 0.55;
    for (let iter = 0; iter < pbdIters; iter++) {
      for (const s of this.springs) {
        if (s.broken || (s.kind !== 'structural' && s.kind !== 'shear')) continue;
        const na = this.nodes[s.a];
        const nb = this.nodes[s.b];
        if (!na || !nb) continue;
        const wSum = na.invMass + nb.invMass;
        if (wSum <= 0) continue;

        const dx = nb.position.x - na.position.x;
        const dy = nb.position.y - na.position.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 1e-6) continue;

        const maxStretchRatio =
          s.tearThreshold > 0 ? Math.max(rParams.strainSlack, s.tearThreshold * 1.05) : rParams.strainSlack;
        const minLen = s.restLength * (0.28 + this.rigidness * 0.42);
        const maxLen = s.restLength * maxStretchRatio;
        let targetDist = dist;
        if (dist > maxLen) targetDist = maxLen;
        else if (dist < minLen) targetDist = minLen;
        else if (this.rigidness > 0.65 && s.kind === 'structural') {
          // Mild rigidness hold keeps high-rigidness meshes crisp even under gravity
          targetDist = s.restLength;
        } else continue;

        const diff = (dist - targetDist) * (s.kind === 'structural' && dist <= maxLen && dist >= minLen ? (this.rigidness - 0.65) * 0.85 : pbdStiff);
        if (Math.abs(diff) < 1e-4) continue;
        const nx = dx / dist;
        const ny = dy / dist;
        const corrX = nx * (diff / wSum);
        const corrY = ny * (diff / wSum);

        if (!na.pinned) {
          na.position.x = clamp(na.position.x + corrX * na.invMass, -50000, 50000);
          na.position.y = clamp(na.position.y + corrY * na.invMass, -50000, 50000);
          na.velocity.x += corrX * na.invMass * 0.2 / Math.max(dt, 1e-4);
          na.velocity.y += corrY * na.invMass * 0.2 / Math.max(dt, 1e-4);
        }
        if (!nb.pinned) {
          nb.position.x = clamp(nb.position.x - corrX * nb.invMass, -50000, 50000);
          nb.position.y = clamp(nb.position.y - corrY * nb.invMass, -50000, 50000);
          nb.velocity.x -= corrX * nb.invMass * 0.2 / Math.max(dt, 1e-4);
          nb.velocity.y -= corrY * nb.invMass * 0.2 / Math.max(dt, 1e-4);
        }
      }
    }

    this.updateAABB();
  }

  updateAABB(): void {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const n of this.nodes) {
      if (n.position.x - n.radius < minX) minX = n.position.x - n.radius;
      if (n.position.x + n.radius > maxX) maxX = n.position.x + n.radius;
      if (n.position.y - n.radius < minY) minY = n.position.y - n.radius;
      if (n.position.y + n.radius > maxY) maxY = n.position.y + n.radius;
    }

    this.aabb.minX = minX;
    this.aabb.minY = minY;
    this.aabb.maxX = maxX;
    this.aabb.maxY = maxY;
  }

  /**
   * Bidirectional collision resolution between every node in this SoftBody and a RigidBody.
   */
  collideWithRigidBody(body: RigidBody): void {
    if (body.isSensor) return;
    if (this.windowId && body.windowId && this.windowId !== body.windowId) return;

    // Quick AABB check
    if (
      this.aabb.maxX < body.aabb.minX ||
      this.aabb.minX > body.aabb.maxX ||
      this.aabb.maxY < body.aabb.minY ||
      this.aabb.minY > body.aabb.maxY
    ) {
      return;
    }

    let bodyMoved = false;

    for (const node of this.nodes) {
      if (node.position.x + node.radius < body.aabb.minX || node.position.x - node.radius > body.aabb.maxX) continue;
      if (node.position.y + node.radius < body.aabb.minY || node.position.y - node.radius > body.aabb.maxY) continue;

      let normal: Vec2 | null = null;
      let penetration = 0;

      if (body.shape === 'circle') {
        const dx = node.position.x - body.position.x;
        const dy = node.position.y - body.position.y;
        const rSum = node.radius + body.radius;
        const distSq = dx * dx + dy * dy;
        if (distSq < rSum * rSum) {
          const dist = Math.sqrt(distSq);
          normal = dist > 1e-6 ? new Vec2(dx / dist, dy / dist) : new Vec2(0, -1);
          penetration = rSum - dist;
        }
      } else if (body.shape === 'capsule' || body.shape === 'segment') {
        const p1 = body.shape === 'segment' ? body.segmentWorldP1 : body.capsuleWorldP1;
        const p2 = body.shape === 'segment' ? body.segmentWorldP2 : body.capsuleWorldP2;
        const abX = p2.x - p1.x;
        const abY = p2.y - p1.y;
        const abLenSq = abX * abX + abY * abY;
        const t =
          abLenSq > 1e-8
            ? clamp(((node.position.x - p1.x) * abX + (node.position.y - p1.y) * abY) / abLenSq, 0, 1)
            : 0;
        const closestX = p1.x + abX * t;
        const closestY = p1.y + abY * t;
        const dx = node.position.x - closestX;
        const dy = node.position.y - closestY;
        const rSum = node.radius + body.radius;
        const distSq = dx * dx + dy * dy;
        if (distSq < rSum * rSum) {
          const dist = Math.sqrt(distSq);
          if (dist > 1e-6) {
            normal = new Vec2(dx / dist, dy / dist);
          } else if (abLenSq > 1e-8) {
            const len = Math.sqrt(abLenSq);
            normal = new Vec2(-abY / len, abX / len);
          } else {
            normal = new Vec2(0, -1);
          }
          penetration = rSum - dist;
        }
      } else {
        const verts = body.localVertices;
        const norms = body.localNormals;
        const count = verts.length;
        if (count < 3 || norms.length < count) continue;

        // Transform node center into body local space
        const relX = node.position.x - body.position.x;
        const relY = node.position.y - body.position.y;
        const localPt = body.rotationMatrix.mulVecTranspose({ x: relX, y: relY });

        let maxSep = -Infinity;
        let bestFace = 0;
        let outside = false;

        for (let i = 0; i < count; i++) {
          const sep =
            (localPt.x - verts[i].x) * norms[i].x + (localPt.y - verts[i].y) * norms[i].y;
          if (sep > node.radius) {
            outside = true;
            break;
          }
          if (sep > maxSep) {
            maxSep = sep;
            bestFace = i;
          }
        }

        if (!outside && norms[bestFace]) {
          if (maxSep <= 0) {
            // Node center inside polygon
            normal = body.rotationMatrix.mulVec(norms[bestFace]).normalize();
            penetration = node.radius - maxSep;
          } else {
            // Check Voronoi regions of bestFace edge
            const v1 = verts[bestFace];
            const v2 = verts[(bestFace + 1) % count];
            const ex = v2.x - v1.x;
            const ey = v2.y - v1.y;
            const edgeLenSq = ex * ex + ey * ey;
            const t = clamp(
              ((localPt.x - v1.x) * ex + (localPt.y - v1.y) * ey) / Math.max(1e-8, edgeLenSq),
              0,
              1
            );
            const closestX = v1.x + ex * t;
            const closestY = v1.y + ey * t;
            const dx = localPt.x - closestX;
            const dy = localPt.y - closestY;
            const dSq = dx * dx + dy * dy;
            if (dSq < node.radius * node.radius) {
              const d = Math.sqrt(dSq);
              const localNorm = d > 1e-6 ? new Vec2(dx / d, dy / d) : norms[bestFace].clone();
              normal = body.rotationMatrix.mulVec(localNorm).normalize();
              penetration = node.radius - d;
            }
          }
        }
      }

      if (!normal || penetration <= 0) continue;

      // Positional separation proportional to inverse masses
      const totalInvMass = node.invMass + body.invMass;
      if (totalInvMass <= 0) continue;

      const clampedPen = Math.min(penetration, 30);
      const corr = clampedPen / totalInvMass;
      if (!node.pinned) {
        node.position.x += normal.x * corr * node.invMass;
        node.position.y += normal.y * corr * node.invMass;
      }
      if (!body.isStatic) {
        body.position.x -= normal.x * corr * body.invMass;
        body.position.y -= normal.y * corr * body.invMass;
        bodyMoved = true;
      }

      // Impulse resolution (normal points from body -> node)
      const rBody = Vec2.sub(node.position, body.position);
      const bodyVelAtContact = new Vec2(
        body.velocity.x - body.angularVelocity * rBody.y,
        body.velocity.y + body.angularVelocity * rBody.x
      );
      const relVel = Vec2.sub(node.velocity, bodyVelAtContact);
      const velAlongNormal = Vec2.dot(relVel, normal);

      if (velAlongNormal < 0) {
        if (!body.isStatic && body.enableSleep && !body.isAwake && velAlongNormal < -15) {
          body.wakeUp();
        }
        const e = Math.abs(velAlongNormal) < 24 ? 0 : Math.max(this.restitution, body.restitution);
        const rCrossN = Vec2.cross(rBody, normal);
        const denom =
          node.invMass + body.invMass + rCrossN * rCrossN * body.invInertia;
        const rawJ = (-(1 + e) * velAlongNormal) / Math.max(1e-8, denom);
        const maxJ = Math.max(400, (1 / Math.max(1e-5, totalInvMass)) * 1200);
        const j = clamp(rawJ, 0, maxJ);
        const impulse = Vec2.scale(normal, j);

        if (!node.pinned) {
          node.velocity.x += impulse.x * node.invMass;
          node.velocity.y += impulse.y * node.invMass;
        }
        if (!body.isStatic) {
          body.applyImpulse(Vec2.scale(impulse, -1), rBody);
        }

        // Tangential friction
        const tangent = new Vec2(-normal.y, normal.x);
        const vt = Vec2.dot(relVel, tangent);
        const mu = Math.sqrt(this.friction * body.friction);
        const rCrossT = Vec2.cross(rBody, tangent);
        const denomT =
          node.invMass + body.invMass + rCrossT * rCrossT * body.invInertia;
        const jt = clamp(-vt / Math.max(1e-8, denomT), -j * mu, j * mu);
        const fImpulse = Vec2.scale(tangent, jt);

        if (!node.pinned) {
          node.velocity.x += fImpulse.x * node.invMass;
          node.velocity.y += fImpulse.y * node.invMass;
        }
        if (!body.isStatic) {
          body.applyImpulse(Vec2.scale(fImpulse, -1), rBody);
        }
      }
    }

    if (bodyMoved) {
      body.updateGeometry();
    }
  }
}
