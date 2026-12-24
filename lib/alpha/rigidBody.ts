import {
  AABB,
  IVec2,
  Mat2,
  Vec2,
  centerPolygonAtOrigin,
  clamp,
  computePolygonInertia,
  createBoxVertices,
  createRegularPolygonVertices,
} from './math';
import type { BodyShapeType, CollisionAudioOptions, RigidBodyConfig, SpriteConfig } from './types';
import type { World } from './world';

let nextBodyCounter = 1;

export class RigidBody {
  readonly id: string;
  /** Process-unique monotonic integer identifier for zero-allocation pair keys */
  readonly uid: number;
  /** World-local deterministic sequence ID assigned when added to a World */
  simId: number;
  label: string;
  readonly shape: BodyShapeType;

  position: Vec2;
  prevPosition: Vec2;
  velocity: Vec2;
  force: Vec2 = Vec2.zero();

  angle: number;
  prevAngle: number;
  angularVelocity: number;
  torque: number = 0;
  /** True when the body's position/angle for the current substep was already advanced by CCD */
  ccdIntegrated: boolean = false;

  radius: number = 0;
  width: number = 0;
  height: number = 0;
  capsuleLength: number = 0;
  capsuleLocalP1: Vec2 = Vec2.zero();
  capsuleLocalP2: Vec2 = Vec2.zero();
  capsuleWorldP1: Vec2 = Vec2.zero();
  capsuleWorldP2: Vec2 = Vec2.zero();

  /** Endpoints for 'segment' shapes */
  segmentLocalP1: Vec2 = Vec2.zero();
  segmentLocalP2: Vec2 = Vec2.zero();
  segmentWorldP1: Vec2 = Vec2.zero();
  segmentWorldP2: Vec2 = Vec2.zero();

  area: number = 0;

  localVertices: Vec2[] = [];
  localNormals: Vec2[] = [];
  worldVertices: Vec2[] = [];
  worldNormals: Vec2[] = [];
  rotationMatrix: Mat2 = new Mat2(0);
  aabb: AABB = { minX: 0, minY: 0, maxX: 0, maxY: 0 };

  mass: number = 1;
  invMass: number = 1;
  inertia: number = 1;
  invInertia: number = 1;

  isStatic: boolean;
  isSensor: boolean;
  fixedRotation: boolean;
  bullet: boolean;
  enableSleep: boolean;
  isAwake: boolean = true;
  sleepThreshold: number;
  sleepTimer: number = 0;

  friction: number;
  staticFriction: number;
  restitution: number;
  density: number;
  linearDamping: number;
  angularDamping: number;
  gravityScale: number;
  /**
   * Configurable rigidness in [0, 1] (0 = highly flexible/compliant, 1 = highly rigid).
   * Kept separate from density, mass, strength, and fracture resistance.
   */
  rigidness: number;

  layer: number;
  mask: number;
  groupIndex: number;
  color: string;
  strokeColor: string;
  sprite: SpriteConfig | null = null;
  windowId?: string;
  userData: Record<string, unknown>;

  constructor(config: RigidBodyConfig) {
    const numId = nextBodyCounter++;
    this.uid = numId;
    this.simId = numId;
    this.id = config.id ?? `rb_${numId}`;
    this.label = config.label ?? `${config.shape}-${this.id}`;
    this.shape = config.shape;

    this.position = Vec2.from(config.position);
    this.prevPosition = this.position.clone();
    this.velocity = config.velocity ? Vec2.from(config.velocity) : Vec2.zero();
    this.angle = Number.isFinite(config.angle) ? config.angle! : 0;
    this.prevAngle = this.angle;
    this.angularVelocity = Number.isFinite(config.angularVelocity) ? config.angularVelocity! : 0;

    this.isStatic = config.isStatic ?? false;
    this.isSensor = config.isSensor ?? false;
    this.fixedRotation = config.fixedRotation ?? false;
    this.bullet = config.bullet ?? false;
    this.enableSleep = config.enableSleep ?? false;
    this.sleepThreshold = Math.max(0.1, Number.isFinite(config.sleepThreshold) ? config.sleepThreshold! : 4.0);
    this.isAwake = !this.isStatic;

    this.friction = clamp(Number.isFinite(config.friction) ? config.friction! : 0.35, 0, 10);
    this.staticFriction = clamp(Number.isFinite(config.staticFriction) ? config.staticFriction! : 0.5, 0, 10);
    this.restitution = clamp(Number.isFinite(config.restitution) ? config.restitution! : 0.25, 0, 1);
    this.density = Math.max(1e-4, Number.isFinite(config.density) ? config.density! : 1.0);
    this.linearDamping = clamp(Number.isFinite(config.linearDamping) ? config.linearDamping! : 0.01, 0, 50);
    this.angularDamping = clamp(Number.isFinite(config.angularDamping) ? config.angularDamping! : 0.02, 0, 50);
    this.gravityScale = clamp(Number.isFinite(config.gravityScale) ? config.gravityScale! : 1.0, -100, 100);
    this.rigidness = clamp(Number.isFinite(config.rigidness) ? config.rigidness! : 1.0, 0, 1);

    this.layer = config.layer ?? 1;
    this.mask = config.mask ?? 0xffffffff;
    this.groupIndex = config.groupIndex ?? 0;
    this.color = config.color ?? '#38BDF8';
    this.strokeColor = config.strokeColor ?? '#BAE6FD';
    this.windowId = config.windowId;
    this.userData = config.userData ? { ...config.userData } : {};
    if (config.sprite) {
      this.setSprite(config.sprite);
    }

    this.initGeometry(config);
    this.recomputeMassData(config.mass);
    this.updateGeometry();
  }

  /**
   * Attaches an image sprite (from Asset Explorer path/ID/filename or URL/data URI) to this rigid body.
   */
  setSprite(srcOrConfig: string | SpriteConfig): this {
    this.sprite =
      typeof srcOrConfig === 'string'
        ? { src: srcOrConfig, fit: 'contain', hideShape: true }
        : { fit: 'contain', hideShape: true, ...srcOrConfig };
    return this;
  }

  clearSprite(): this {
    this.sprite = null;
    return this;
  }

  /**
   * Sets body rigidness in [0, 1] (0 = flexible/compliant contact response, 1 = rigid).
   * Does not alter density, mass, or fracture resistance.
   */
  setRigidness(value: number): this {
    this.rigidness = clamp(Number.isFinite(value) ? value : 1.0, 0, 1);
    return this;
  }

  /**
   * Returns normalized contact compliance derived from rigidness: 0 at rigidness=1, up to 0.65 at rigidness=0.
   */
  getCompliance(): number {
    const flex = 1 - clamp(this.rigidness, 0, 1);
    return flex * flex * 0.65;
  }

  /**
   * Registers a conditional audio trigger whenever this body collides in the given world.
   */
  playAudioOnCollision(
    world: World,
    audioRef: string,
    opts: Omit<CollisionAudioOptions, 'bodyA'> = {}
  ): () => void {
    return world.playAudioOnCollision(audioRef, { ...opts, bodyA: this });
  }

  /**
   * Repairs any non-finite numerical state and enforces safe world bounds to prevent freezes.
   */
  sanitize(maxSpeed: number = 2000, maxAngularSpeed: number = 24, maxCoord: number = 50000): void {
    if (!Number.isFinite(this.position.x)) this.position.x = 0;
    if (!Number.isFinite(this.position.y)) this.position.y = 0;
    if (this.position.x < -maxCoord) this.position.x = -maxCoord;
    else if (this.position.x > maxCoord) this.position.x = maxCoord;
    if (this.position.y < -maxCoord) this.position.y = -maxCoord;
    else if (this.position.y > maxCoord) this.position.y = maxCoord;

    if (!Number.isFinite(this.velocity.x)) this.velocity.x = 0;
    if (!Number.isFinite(this.velocity.y)) this.velocity.y = 0;
    const speedSq = this.velocity.x * this.velocity.x + this.velocity.y * this.velocity.y;
    if (!Number.isFinite(speedSq) || speedSq > maxSpeed * maxSpeed) {
      const s = Number.isFinite(speedSq) && speedSq > 1e-8 ? maxSpeed / Math.sqrt(speedSq) : 0;
      this.velocity.x *= s;
      this.velocity.y *= s;
    }

    if (!Number.isFinite(this.angle)) this.angle = 0;
    else if (Math.abs(this.angle) > 1000) {
      this.angle = Math.atan2(Math.sin(this.angle), Math.cos(this.angle));
    }

    if (!Number.isFinite(this.angularVelocity)) this.angularVelocity = 0;
    else if (this.angularVelocity > maxAngularSpeed) this.angularVelocity = maxAngularSpeed;
    else if (this.angularVelocity < -maxAngularSpeed) this.angularVelocity = -maxAngularSpeed;

    if (!Number.isFinite(this.force.x)) this.force.x = 0;
    if (!Number.isFinite(this.force.y)) this.force.y = 0;
    if (!Number.isFinite(this.torque)) this.torque = 0;

    // Check mass & inertia validity
    if (!this.isStatic && (!Number.isFinite(this.invMass) || this.invMass <= 0)) {
      this.recomputeMassData();
    }
  }

  /** Saves current position & angle as the start state for fixed-timestep render interpolation. */
  snapshotTransform(): void {
    this.prevPosition.x = this.position.x;
    this.prevPosition.y = this.position.y;
    this.prevAngle = this.angle;
  }

  /** Computes interpolated position & shortest-arc angle for rendering (alpha in [0, 1]). */
  getInterpolatedTransform(alpha: number): { x: number; y: number; angle: number } {
    const out = { x: this.position.x, y: this.position.y, angle: this.angle };
    return this.getInterpolatedTransformInto(alpha, out);
  }

  getInterpolatedTransformInto(
    alpha: number,
    out: { x: number; y: number; angle: number }
  ): { x: number; y: number; angle: number } {
    if (this.isStatic || (this.enableSleep && !this.isAwake) || alpha >= 0.9999) {
      out.x = this.position.x;
      out.y = this.position.y;
      out.angle = this.angle;
      return out;
    }
    const t = alpha <= 0 ? 0 : alpha;
    out.x = this.prevPosition.x + (this.position.x - this.prevPosition.x) * t;
    out.y = this.prevPosition.y + (this.position.y - this.prevPosition.y) * t;
    let dAngle = this.angle - this.prevAngle;
    if (dAngle > Math.PI) dAngle -= Math.PI * 2;
    else if (dAngle < -Math.PI) dAngle += Math.PI * 2;
    out.angle = this.prevAngle + dAngle * t;
    return out;
  }

  /** Minimum thickness used to decide when a fast body risks tunneling without CCD. */
  getMinExtent(): number {
    if (this.shape === 'circle') return this.radius * 2;
    if (this.shape === 'capsule' || this.shape === 'segment') return this.radius * 2;
    return Math.max(1, Math.min(this.width, this.height));
  }

  /** Conservative bounding radius around body center (for rotational sweep padding). */
  getBoundingRadius(): number {
    if (this.shape === 'circle') return this.radius;
    if (this.shape === 'capsule') return this.capsuleLength * 0.5 + this.radius;
    if (this.shape === 'segment') {
      const d1 = this.segmentLocalP1.len();
      const d2 = this.segmentLocalP2.len();
      return Math.max(d1, d2) + this.radius;
    }
    return Math.hypot(this.width * 0.5, this.height * 0.5);
  }

  private initGeometry(config: RigidBodyConfig): void {
    if (this.shape === 'circle') {
      this.radius = Math.max(1, Number.isFinite(config.radius) ? Math.abs(config.radius!) : 24);
      this.width = this.radius * 2;
      this.height = this.radius * 2;
      this.area = Math.PI * this.radius * this.radius;
      this.localVertices = [];
      this.localNormals = [];
    } else if (this.shape === 'box') {
      this.width = Math.max(2, Number.isFinite(config.width) ? Math.abs(config.width!) : 60);
      this.height = Math.max(2, Number.isFinite(config.height) ? Math.abs(config.height!) : 60);
      this.area = this.width * this.height;
      this.localVertices = createBoxVertices(this.width, this.height);
      this.computeLocalNormals();
    } else if (this.shape === 'capsule') {
      this.radius = Math.max(1, Number.isFinite(config.radius) ? Math.abs(config.radius!) : 14);
      const rawLen = config.length ?? (config.width ? config.width - this.radius * 2 : 36);
      this.capsuleLength = Math.max(1, Number.isFinite(rawLen) ? Math.abs(rawLen) : 36);
      this.width = this.capsuleLength + this.radius * 2;
      this.height = this.radius * 2;
      this.area = this.capsuleLength * (this.radius * 2) + Math.PI * this.radius * this.radius;
      const halfL = this.capsuleLength * 0.5;
      this.capsuleLocalP1 = new Vec2(-halfL, 0);
      this.capsuleLocalP2 = new Vec2(halfL, 0);
      this.capsuleWorldP1 = this.capsuleLocalP1.clone();
      this.capsuleWorldP2 = this.capsuleLocalP2.clone();
      this.localVertices = [];
      this.localNormals = [];
    } else if (this.shape === 'segment') {
      const halfLen = Math.max(1, (Number.isFinite(config.length) ? config.length! : (Number.isFinite(config.width) ? config.width! : 160)) * 0.5);
      this.segmentLocalP1 = config.p1 ? Vec2.from(config.p1) : new Vec2(-halfLen, 0);
      this.segmentLocalP2 = config.p2 ? Vec2.from(config.p2) : new Vec2(halfLen, 0);
      if (Vec2.distSq(this.segmentLocalP1, this.segmentLocalP2) < 1e-4) {
        this.segmentLocalP2 = new Vec2(this.segmentLocalP1.x + 10, this.segmentLocalP1.y);
      }
      this.segmentWorldP1 = this.segmentLocalP1.clone();
      this.segmentWorldP2 = this.segmentLocalP2.clone();
      this.radius = Math.max(0.5, Number.isFinite(config.radius) ? Math.abs(config.radius!) : 3);
      const segLen = Math.max(1, Vec2.dist(this.segmentLocalP1, this.segmentLocalP2));
      this.width = segLen;
      this.height = this.radius * 2;
      this.area = segLen * this.radius * 2;
      this.localVertices = [];
      this.localNormals = [];
    } else {
      const raw =
        config.vertices && Array.isArray(config.vertices) && config.vertices.length >= 3
          ? config.vertices
          : createRegularPolygonVertices(5, Math.max(2, Number.isFinite(config.radius) ? config.radius! : 30));
      const centered = centerPolygonAtOrigin(raw);
      this.localVertices = centered.vertices;
      this.area = Math.max(1, centered.area);
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const v of this.localVertices) {
        if (v.x < minX) minX = v.x;
        if (v.x > maxX) maxX = v.x;
        if (v.y < minY) minY = v.y;
        if (v.y > maxY) maxY = v.y;
      }
      this.width = Math.max(2, maxX - minX);
      this.height = Math.max(2, maxY - minY);
      this.computeLocalNormals();
    }

    this.worldVertices = this.localVertices.map((v) => v.clone());
    this.worldNormals = this.localNormals.map((n) => n.clone());
  }

  private computeLocalNormals(): void {
    const n = this.localVertices.length;
    this.localNormals = [];
    for (let i = 0; i < n; i++) {
      const p0 = this.localVertices[i];
      const p1 = this.localVertices[(i + 1) % n];
      const edgeX = p1.x - p0.x;
      const edgeY = p1.y - p0.y;
      // Outward normal for CCW polygon in screen space
      const norm = new Vec2(edgeY, -edgeX).normalize();
      if (norm.lenSq() < 1e-6) {
        norm.set(0, -1);
      }
      this.localNormals.push(norm);
    }
  }

  recomputeMassData(explicitMass?: number): void {
    if (this.isStatic) {
      this.mass = 0;
      this.invMass = 0;
      this.inertia = 0;
      this.invInertia = 0;
      return;
    }

    // Scale pixel area by 0.0025 so typical 40x40 box at density 1.0 => mass = 4 kg
    const computedMass =
      explicitMass !== undefined && Number.isFinite(explicitMass) && explicitMass > 0
        ? Math.max(0.01, explicitMass)
        : Math.max(0.05, this.area * 0.0025 * this.density);
    this.mass = clamp(computedMass, 1e-4, 1e7);
    this.invMass = 1 / this.mass;

    if (this.fixedRotation) {
      this.inertia = 0;
      this.invInertia = 0;
      return;
    }

    if (this.shape === 'circle') {
      this.inertia = 0.5 * this.mass * this.radius * this.radius;
    } else if (this.shape === 'capsule') {
      const L = this.capsuleLength;
      const r = this.radius;
      this.inertia = this.mass * (r * r * 0.25 + (L * L) / 12);
    } else if (this.shape === 'segment') {
      const L = Math.max(1, Vec2.dist(this.segmentLocalP1, this.segmentLocalP2));
      this.inertia = (this.mass * L * L) / 12;
    } else if (this.shape === 'box') {
      this.inertia = (this.mass * (this.width * this.width + this.height * this.height)) / 12;
    } else {
      this.inertia = computePolygonInertia(this.localVertices, this.mass);
    }

    this.inertia = Number.isFinite(this.inertia) && this.inertia > 1e-6 ? this.inertia : this.mass * 100;
    this.invInertia = this.inertia > 1e-6 ? 1 / this.inertia : 0;
  }

  setStatic(flag: boolean, mass?: number): void {
    this.isStatic = flag;
    if (flag) {
      this.velocity.set(0, 0);
      this.angularVelocity = 0;
      this.force.set(0, 0);
      this.torque = 0;
      this.isAwake = false;
    } else {
      this.isAwake = true;
    }
    this.recomputeMassData(mass);
  }

  setMass(mass: number): void {
    if (this.isStatic) return;
    this.recomputeMassData(mass);
  }

  wakeUp(): void {
    if (!this.isStatic) {
      this.isAwake = true;
      this.sleepTimer = 0;
    }
  }

  sleep(): void {
    this.isAwake = false;
    this.velocity.set(0, 0);
    this.angularVelocity = 0;
    this.force.set(0, 0);
    this.torque = 0;
  }

  updateGeometry(): void {
    this.rotationMatrix.setAngle(this.angle);

    if (this.shape === 'circle') {
      this.aabb.minX = this.position.x - this.radius;
      this.aabb.maxX = this.position.x + this.radius;
      this.aabb.minY = this.position.y - this.radius;
      this.aabb.maxY = this.position.y + this.radius;
      return;
    }

    if (this.shape === 'capsule') {
      this.rotationMatrix.mulVecInto(this.capsuleLocalP1, this.capsuleWorldP1);
      this.capsuleWorldP1.x += this.position.x;
      this.capsuleWorldP1.y += this.position.y;

      this.rotationMatrix.mulVecInto(this.capsuleLocalP2, this.capsuleWorldP2);
      this.capsuleWorldP2.x += this.position.x;
      this.capsuleWorldP2.y += this.position.y;

      this.aabb.minX = Math.min(this.capsuleWorldP1.x, this.capsuleWorldP2.x) - this.radius;
      this.aabb.maxX = Math.max(this.capsuleWorldP1.x, this.capsuleWorldP2.x) + this.radius;
      this.aabb.minY = Math.min(this.capsuleWorldP1.y, this.capsuleWorldP2.y) - this.radius;
      this.aabb.maxY = Math.max(this.capsuleWorldP1.y, this.capsuleWorldP2.y) + this.radius;
      return;
    }

    if (this.shape === 'segment') {
      this.rotationMatrix.mulVecInto(this.segmentLocalP1, this.segmentWorldP1);
      this.segmentWorldP1.x += this.position.x;
      this.segmentWorldP1.y += this.position.y;

      this.rotationMatrix.mulVecInto(this.segmentLocalP2, this.segmentWorldP2);
      this.segmentWorldP2.x += this.position.x;
      this.segmentWorldP2.y += this.position.y;

      this.aabb.minX = Math.min(this.segmentWorldP1.x, this.segmentWorldP2.x) - this.radius;
      this.aabb.maxX = Math.max(this.segmentWorldP1.x, this.segmentWorldP2.x) + this.radius;
      this.aabb.minY = Math.min(this.segmentWorldP1.y, this.segmentWorldP2.y) - this.radius;
      this.aabb.maxY = Math.max(this.segmentWorldP1.y, this.segmentWorldP2.y) + this.radius;
      return;
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const n = this.localVertices.length;

    for (let i = 0; i < n; i++) {
      const lv = this.localVertices[i];
      const wv = this.worldVertices[i];
      this.rotationMatrix.mulVecInto(lv, wv);
      wv.x += this.position.x;
      wv.y += this.position.y;

      if (wv.x < minX) minX = wv.x;
      if (wv.x > maxX) maxX = wv.x;
      if (wv.y < minY) minY = wv.y;
      if (wv.y > maxY) maxY = wv.y;

      this.rotationMatrix.mulVecInto(this.localNormals[i], this.worldNormals[i]);
    }

    if (!Number.isFinite(minX) || !Number.isFinite(maxX) || minX > maxX) {
      minX = this.position.x - 20;
      maxX = this.position.x + 20;
    }
    if (!Number.isFinite(minY) || !Number.isFinite(maxY) || minY > maxY) {
      minY = this.position.y - 20;
      maxY = this.position.y + 20;
    }

    this.aabb.minX = minX;
    this.aabb.minY = minY;
    this.aabb.maxX = maxX;
    this.aabb.maxY = maxY;
  }

  localToWorld(localPoint: IVec2): Vec2 {
    return this.rotationMatrix.mulVec(localPoint).add(this.position);
  }

  worldToLocal(worldPoint: IVec2): Vec2 {
    return this.rotationMatrix.mulVecTranspose({
      x: worldPoint.x - this.position.x,
      y: worldPoint.y - this.position.y,
    });
  }

  getWorldPoint(localPoint: IVec2): Vec2 {
    return this.localToWorld(localPoint);
  }

  getLocalPoint(worldPoint: IVec2): Vec2 {
    return this.worldToLocal(worldPoint);
  }

  getWorldVector(localVec: IVec2): Vec2 {
    return this.rotationMatrix.mulVec(localVec);
  }

  getLocalVector(worldVec: IVec2): Vec2 {
    return this.rotationMatrix.mulVecTranspose(worldVec);
  }

  getPointVelocity(worldPoint: IVec2): Vec2 {
    const wx = Number.isFinite(worldPoint?.x) ? worldPoint.x : this.position.x;
    const wy = Number.isFinite(worldPoint?.y) ? worldPoint.y : this.position.y;
    const rx = wx - this.position.x;
    const ry = wy - this.position.y;
    return new Vec2(
      this.velocity.x - this.angularVelocity * ry,
      this.velocity.y + this.angularVelocity * rx
    );
  }

  applyForce(force: IVec2, worldPoint?: IVec2): void {
    if (this.isStatic) return;
    if (!Number.isFinite(force?.x) || !Number.isFinite(force?.y)) return;
    this.wakeUp();
    const maxF = 1e6;
    const fx = clamp(force.x, -maxF, maxF);
    const fy = clamp(force.y, -maxF, maxF);
    this.force.x += fx;
    this.force.y += fy;
    if (worldPoint && Number.isFinite(worldPoint.x) && Number.isFinite(worldPoint.y)) {
      const rx = clamp(worldPoint.x - this.position.x, -10000, 10000);
      const ry = clamp(worldPoint.y - this.position.y, -10000, 10000);
      const t = rx * fy - ry * fx;
      if (Number.isFinite(t)) {
        this.torque += clamp(t, -1e7, 1e7);
      }
    }
  }

  applyForceToCenter(force: IVec2): void {
    this.applyForce(force);
  }

  applyTorque(torque: number): void {
    if (this.isStatic || this.fixedRotation) return;
    if (!Number.isFinite(torque)) return;
    this.wakeUp();
    const maxT = 1e7;
    this.torque += clamp(torque, -maxT, maxT);
  }

  applyImpulse(impulse: IVec2, relativeContactVector?: IVec2): void {
    if (this.isStatic) return;
    if (!Number.isFinite(impulse?.x) || !Number.isFinite(impulse?.y)) return;
    this.wakeUp();
    const maxDv = 12000;
    const dvx = clamp(impulse.x * this.invMass, -maxDv, maxDv);
    const dvy = clamp(impulse.y * this.invMass, -maxDv, maxDv);
    if (Number.isFinite(dvx) && Number.isFinite(dvy)) {
      this.velocity.x += dvx;
      this.velocity.y += dvy;
    }
    if (
      relativeContactVector &&
      !this.fixedRotation &&
      Number.isFinite(relativeContactVector.x) &&
      Number.isFinite(relativeContactVector.y)
    ) {
      const rx = clamp(relativeContactVector.x, -5000, 5000);
      const ry = clamp(relativeContactVector.y, -5000, 5000);
      const maxDw = 50;
      const dw = clamp((rx * impulse.y - ry * impulse.x) * this.invInertia, -maxDw, maxDw);
      if (Number.isFinite(dw)) {
        this.angularVelocity += dw;
      }
    }
  }

  applyLinearImpulseToCenter(impulse: IVec2): void {
    this.applyImpulse(impulse);
  }

  applyAngularImpulse(impulse: number): void {
    if (this.isStatic || this.fixedRotation) return;
    if (!Number.isFinite(impulse)) return;
    this.wakeUp();
    const maxDw = 50;
    const dw = clamp(impulse * this.invInertia, -maxDw, maxDw);
    if (Number.isFinite(dw)) {
      this.angularVelocity += dw;
    }
  }

  clearForces(): void {
    this.force.set(0, 0);
    this.torque = 0;
  }

  getKineticEnergy(): number {
    if (this.isStatic) return 0;
    return (
      0.5 * this.mass * this.velocity.lenSq() +
      0.5 * this.inertia * this.angularVelocity * this.angularVelocity
    );
  }

  getLinearVelocity(): Vec2 {
    return this.velocity;
  }

  setLinearVelocity(v: IVec2): this {
    if (v && Number.isFinite(v.x) && Number.isFinite(v.y)) {
      this.velocity.set(v.x, v.y);
      this.wakeUp();
    }
    return this;
  }

  getAngularVelocity(): number {
    return this.angularVelocity;
  }

  setAngularVelocity(w: number): this {
    if (Number.isFinite(w)) {
      this.angularVelocity = w;
      this.wakeUp();
    }
    return this;
  }

  getPosition(): Vec2 {
    return this.position;
  }

  setPosition(p: IVec2): this {
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
      this.position.set(p.x, p.y);
      this.prevPosition.set(p.x, p.y);
      this.wakeUp();
    }
    return this;
  }

  getAngle(): number {
    return this.angle;
  }

  setAngle(angle: number): this {
    if (Number.isFinite(angle)) {
      this.angle = angle;
      this.prevAngle = angle;
      this.rotationMatrix.setAngle(angle);
      this.wakeUp();
    }
    return this;
  }
}
