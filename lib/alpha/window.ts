import { IVec2, Vec2, clamp, formatSizePercent, parseSizePercent } from './math';
import type { Particle } from './particles';
import type { RigidBody } from './rigidBody';
import type { SoftBody } from './softBody';
import type { WindowConfig, WindowWallMode } from './types';

let nextWindowId = 1;

export class AlphaWindow {
  readonly id: string;
  title: string;
  x: number;
  y: number;
  /** Breadth of the physics collision area */
  width: number;
  /** Length/height of the physics collision area */
  height: number;
  /** Output window size declared in "%" (100% = whole device screen in landscape mode) */
  size: string;
  wallMode: WindowWallMode;
  wallRestitution: number;
  wallFriction: number;
  wallThickness: number;
  background: string;
  borderColor: string;
  gravityOverride: Vec2 | null;
  pressureMultiplier: number;

  constructor(config: WindowConfig) {
    this.id = config.id ?? `win_${nextWindowId++}`;
    this.title = config.title ?? 'Simulation Window';
    this.x = config.x ?? 0;
    this.y = config.y ?? 0;
    this.width = Math.max(80, config.width);
    this.height = Math.max(80, config.height);
    this.size = formatSizePercent(config.size, 100);
    this.wallMode = config.wallMode ?? 'solid';
    this.wallRestitution = config.wallRestitution ?? 0.45;
    this.wallFriction = config.wallFriction ?? 0.25;
    this.wallThickness = config.wallThickness ?? 2;
    this.background = config.background ?? 'rgba(15, 23, 42, 0.55)';
    this.borderColor = config.borderColor ?? 'rgba(56, 189, 248, 0.35)';
    this.gravityOverride = config.gravityOverride ? Vec2.from(config.gravityOverride) : null;
    this.pressureMultiplier = config.pressureMultiplier ?? 1;
  }

  get sizePercent(): number {
    return parseSizePercent(this.size, 100);
  }

  setSize(size: string | number): void {
    this.size = formatSizePercent(size, this.sizePercent);
  }

  setDimensions(width: number, height: number): void {
    if (Number.isFinite(width)) this.width = Math.max(80, width);
    if (Number.isFinite(height)) this.height = Math.max(80, height);
  }

  get left(): number {
    return this.x;
  }
  get right(): number {
    return this.x + this.width;
  }
  get top(): number {
    return this.y;
  }
  get bottom(): number {
    return this.y + this.height;
  }

  containsPoint(p: IVec2): boolean {
    return p.x >= this.left && p.x <= this.right && p.y >= this.top && p.y <= this.bottom;
  }

  enforceRigidBody(body: RigidBody): void {
    if (body.isStatic || (body.enableSleep && !body.isAwake) || this.wallMode === 'open') return;
    if (body.windowId && body.windowId !== this.id) return;

    if (this.wallMode === 'wrap') {
      let wrapped = false;
      if (body.aabb.maxX < this.left) {
        body.position.x = this.right + (body.position.x - body.aabb.minX);
        wrapped = true;
      } else if (body.aabb.minX > this.right) {
        body.position.x = this.left - (body.aabb.maxX - body.position.x);
        wrapped = true;
      }

      if (body.aabb.maxY < this.top) {
        body.position.y = this.bottom + (body.position.y - body.aabb.minY);
        wrapped = true;
      } else if (body.aabb.minY > this.bottom) {
        body.position.y = this.top - (body.aabb.maxY - body.position.y);
        wrapped = true;
      }
      if (wrapped) {
        body.sanitize();
        body.updateGeometry();
      }
      return;
    }

    // Solid walls with resting velocity threshold, rotational & frictional impulse
    const baseE = clamp(Math.max(this.wallRestitution, body.restitution), 0, 1);
    const mu = Math.max(0, Math.sqrt(Math.max(0, this.wallFriction) * Math.max(0, body.friction)));
    const restitutionSlop = 28;

    const resolveWallContact = (
      contactPt: Vec2,
      normal: Vec2,
      pen: number,
      shiftX: number,
      shiftY: number
    ) => {
      body.position.x += shiftX;
      body.position.y += shiftY;
      body.updateGeometry();

      const r = Vec2.sub(contactPt, body.position);
      const vContact = new Vec2(
        body.velocity.x - body.angularVelocity * r.y,
        body.velocity.y + body.angularVelocity * r.x
      );
      const vn = Vec2.dot(vContact, normal);
      if (vn >= 0) return;

      const e = Math.abs(vn) < restitutionSlop ? 0 : baseE;
      const rCrossN = Vec2.cross(r, normal);
      const denom = body.invMass + (body.fixedRotation ? 0 : rCrossN * rCrossN * body.invInertia);
      const maxJ = Math.max(400, body.mass * 2400);
      const j = clamp((-(1 + e) * vn) / Math.max(1e-8, denom), 0, maxJ);
      body.applyImpulse(Vec2.scale(normal, j), r);

      // Tangential friction along wall
      if (mu > 0) {
        const tangent = new Vec2(-normal.y, normal.x);
        const vt = Vec2.dot(vContact, tangent);
        const rCrossT = Vec2.cross(r, tangent);
        const denomT = body.invMass + (body.fixedRotation ? 0 : rCrossT * rCrossT * body.invInertia);
        const jt = clamp(-vt / Math.max(1e-8, denomT), -j * mu, j * mu);
        body.applyImpulse(Vec2.scale(tangent, jt), r);
      }
      void pen;
    };

    if (body.shape === 'circle') {
      const r = body.radius;
      if (body.position.x - r < this.left) {
        const pen = Math.min(200, this.left - (body.position.x - r));
        resolveWallContact(
          new Vec2(this.left, body.position.y),
          new Vec2(1, 0),
          pen,
          pen,
          0
        );
      } else if (body.position.x + r > this.right) {
        const pen = Math.min(200, body.position.x + r - this.right);
        resolveWallContact(
          new Vec2(this.right, body.position.y),
          new Vec2(-1, 0),
          pen,
          -pen,
          0
        );
      }

      if (body.position.y - r < this.top) {
        const pen = Math.min(200, this.top - (body.position.y - r));
        resolveWallContact(
          new Vec2(body.position.x, this.top),
          new Vec2(0, 1),
          pen,
          0,
          pen
        );
      } else if (body.position.y + r > this.bottom) {
        const pen = Math.min(200, body.position.y + r - this.bottom);
        resolveWallContact(
          new Vec2(body.position.x, this.bottom),
          new Vec2(0, -1),
          pen,
          0,
          -pen
        );
      }
      return;
    }

    // Polygon / Box / Capsule / Segment: collide deepest violating boundary point per wall
    const resolveWall = (
      normal: Vec2,
      penetrationFn: (v: Vec2) => number,
      shiftFn: (pen: number) => void
    ) => {
      body.updateGeometry();
      const testPoints: Vec2[] =
        body.shape === 'capsule'
          ? [
              new Vec2(body.capsuleWorldP1.x - normal.x * body.radius, body.capsuleWorldP1.y - normal.y * body.radius),
              new Vec2(body.capsuleWorldP2.x - normal.x * body.radius, body.capsuleWorldP2.y - normal.y * body.radius),
            ]
          : body.shape === 'segment'
          ? [
              new Vec2(body.segmentWorldP1.x - normal.x * body.radius, body.segmentWorldP1.y - normal.y * body.radius),
              new Vec2(body.segmentWorldP2.x - normal.x * body.radius, body.segmentWorldP2.y - normal.y * body.radius),
            ]
          : body.worldVertices;

      if (testPoints.length === 0) return;

      let maxPen = 0;
      let deepest: Vec2 | null = null;
      for (const v of testPoints) {
        const pen = penetrationFn(v);
        if (pen > maxPen) {
          maxPen = pen;
          deepest = v;
        }
      }
      if (!deepest || maxPen <= 0) return;

      const clampedPen = Math.min(maxPen, 200);
      shiftFn(clampedPen);
      body.updateGeometry();

      const r = Vec2.sub(deepest, body.position);
      const vContact = new Vec2(
        body.velocity.x - body.angularVelocity * r.y,
        body.velocity.y + body.angularVelocity * r.x
      );
      const vn = Vec2.dot(vContact, normal);
      if (vn < 0) {
        const e = Math.abs(vn) < restitutionSlop ? 0 : baseE;
        const rCrossN = Vec2.cross(r, normal);
        const denom = body.invMass + (body.fixedRotation ? 0 : rCrossN * rCrossN * body.invInertia);
        const maxJ = Math.max(400, body.mass * 2400);
        const j = clamp((-(1 + e) * vn) / Math.max(1e-8, denom), 0, maxJ);
        body.applyImpulse(Vec2.scale(normal, j), r);

        if (mu > 0) {
          const tangent = new Vec2(-normal.y, normal.x);
          const vt = Vec2.dot(vContact, tangent);
          const rCrossT = Vec2.cross(r, tangent);
          const denomT = body.invMass + (body.fixedRotation ? 0 : rCrossT * rCrossT * body.invInertia);
          const jt = clamp(-vt / Math.max(1e-8, denomT), -j * mu, j * mu);
          body.applyImpulse(Vec2.scale(tangent, jt), r);
        }
      }
    };

    resolveWall(new Vec2(1, 0), (v) => this.left - v.x, (pen) => (body.position.x += pen));
    resolveWall(new Vec2(-1, 0), (v) => v.x - this.right, (pen) => (body.position.x -= pen));
    resolveWall(new Vec2(0, 1), (v) => this.top - v.y, (pen) => (body.position.y += pen));
    resolveWall(new Vec2(0, -1), (v) => v.y - this.bottom, (pen) => (body.position.y -= pen));
  }

  enforceSoftBody(soft: SoftBody): void {
    if (this.wallMode === 'open') return;
    if (soft.windowId && soft.windowId !== this.id) return;

    const e = Math.max(this.wallRestitution, soft.restitution);
    const dampT = 1 - Math.min(0.95, Math.sqrt(this.wallFriction * soft.friction));

    for (const node of soft.nodes) {
      if (node.pinned) continue;
      if (this.wallMode === 'wrap') {
        if (node.position.x < this.left) node.position.x += this.width;
        else if (node.position.x > this.right) node.position.x -= this.width;
        if (node.position.y < this.top) node.position.y += this.height;
        else if (node.position.y > this.bottom) node.position.y -= this.height;
        continue;
      }

      const r = node.radius;
      if (node.position.x - r < this.left) {
        node.position.x = this.left + r;
        if (node.velocity.x < 0) node.velocity.x = -node.velocity.x * e;
        node.velocity.y *= dampT;
      } else if (node.position.x + r > this.right) {
        node.position.x = this.right - r;
        if (node.velocity.x > 0) node.velocity.x = -node.velocity.x * e;
        node.velocity.y *= dampT;
      }

      if (node.position.y - r < this.top) {
        node.position.y = this.top + r;
        if (node.velocity.y < 0) node.velocity.y = -node.velocity.y * e;
        node.velocity.x *= dampT;
      } else if (node.position.y + r > this.bottom) {
        node.position.y = this.bottom - r;
        if (node.velocity.y > 0) node.velocity.y = -node.velocity.y * e;
        node.velocity.x *= dampT;
      }
    }
    soft.updateAABB();
  }

  enforceParticle(p: Particle): void {
    if (this.wallMode === 'open') return;
    if (this.wallMode === 'wrap') {
      if (p.position.x < this.left) p.position.x += this.width;
      else if (p.position.x > this.right) p.position.x -= this.width;
      if (p.position.y < this.top) p.position.y += this.height;
      else if (p.position.y > this.bottom) p.position.y -= this.height;
      return;
    }

    const e = Math.max(this.wallRestitution, p.restitution);
    const r = p.radius;
    if (p.position.x - r < this.left) {
      p.position.x = this.left + r;
      if (p.velocity.x < 0) p.velocity.x = -p.velocity.x * e;
    } else if (p.position.x + r > this.right) {
      p.position.x = this.right - r;
      if (p.velocity.x > 0) p.velocity.x = -p.velocity.x * e;
    }
    if (p.position.y - r < this.top) {
      p.position.y = this.top + r;
      if (p.velocity.y < 0) p.velocity.y = -p.velocity.y * e;
    } else if (p.position.y + r > this.bottom) {
      p.position.y = this.bottom - r;
      if (p.velocity.y > 0) p.velocity.y = -p.velocity.y * e;
    }
  }
}
