import { IVec2, Vec2, clamp } from './math';
import type { RigidBody } from './rigidBody';
import type { JointConfig, JointType } from './types';

let nextJointId = 1;

function wrapAngleRad(a: number): number {
  if (!Number.isFinite(a)) return 0;
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function clampImpulse2D(jx: number, jy: number, maxMag: number): [number, number] {
  if (!Number.isFinite(jx) || !Number.isFinite(jy)) return [0, 0];
  const mag = Math.hypot(jx, jy);
  if (mag > maxMag && mag > 1e-8) {
    const s = maxMag / mag;
    return [jx * s, jy * s];
  }
  return [jx, jy];
}

export class Joint {
  readonly id: string;
  readonly type: JointType;
  readonly bodyA: RigidBody;
  readonly bodyB: RigidBody | null;
  localAnchorA: Vec2;
  localAnchorB: Vec2;
  worldPoint: Vec2;
  target: Vec2;
  length: number;
  minLength: number;
  maxLength: number;
  stiffness: number;
  damping: number;
  enableSpring: boolean;
  hertz: number;
  dampingRatio: number;
  collideConnected: boolean;
  color: string;

  // Revolute / Wheel Motor & Limits
  enableMotor: boolean;
  motorSpeed: number;
  maxMotorTorque: number;
  enableLimit: boolean;
  lowerAngle: number;
  upperAngle: number;

  // Prismatic / Wheel Axis & Limits
  axis: Vec2;
  lowerTranslation: number;
  upperTranslation: number;
  maxMotorForce: number;

  // Weld Reference Angle
  referenceAngle: number;

  // Motor Joint offsets & max bounds
  linearOffset: Vec2;
  angularOffset: number;
  maxForce: number;
  maxTorque: number;
  correctionFactor: number;
  /** Optional joint rigidness in [0, 1] (0 = compliant, 1 = rigid) */
  rigidness: number;

  // Solver accumulated impulse & warm-starting state
  private accAnchorImpX: number = 0;
  private accAnchorImpY: number = 0;
  private accMotorImp: number = 0;
  private accLimitImp: number = 0;
  private accWeldImp: number = 0;
  private accPerpImp: number = 0;
  private accDistImp: number = 0;

  constructor(config: JointConfig) {
    this.id = config.id ?? `joint_${nextJointId++}`;
    this.type = config.type;
    this.bodyA = config.bodyA;
    this.bodyB = config.bodyB ?? null;
    this.localAnchorA = config.localAnchorA ? Vec2.from(config.localAnchorA) : Vec2.zero();
    this.localAnchorB = config.localAnchorB ? Vec2.from(config.localAnchorB) : Vec2.zero();
    this.worldPoint = config.worldPoint
      ? Vec2.from(config.worldPoint)
      : this.bodyB
      ? this.bodyB.localToWorld(this.localAnchorB)
      : this.bodyA.localToWorld(this.localAnchorA);
    this.target = config.target ? Vec2.from(config.target) : this.worldPoint.clone();

    const worldA = this.bodyA.localToWorld(this.localAnchorA);
    const worldB = this.bodyB ? this.bodyB.localToWorld(this.localAnchorB) : this.worldPoint;
    this.length =
      config.length ??
      (this.type === 'pin' ||
      this.type === 'revolute' ||
      this.type === 'weld' ||
      this.type === 'wheel' ||
      this.type === 'motor' ||
      this.type === 'mouse'
        ? 0
        : Vec2.dist(worldA, worldB));
    this.minLength = config.minLength ?? this.length;
    this.maxLength = config.maxLength ?? Math.max(this.length, 10000);

    this.enableSpring = config.enableSpring ?? (this.type === 'spring' || this.type === 'wheel' || this.type === 'mouse');
    this.hertz = config.hertz ?? (this.type === 'wheel' ? 5.0 : this.type === 'mouse' ? 6.0 : 0);
    this.dampingRatio = config.dampingRatio ?? (this.type === 'wheel' ? 0.7 : 0.7);
    this.stiffness = config.stiffness ?? (this.type === 'spring' ? 180 : 900);
    this.damping = config.damping ?? (this.type === 'spring' ? 8 : 20);
    this.collideConnected = config.collideConnected ?? false;
    this.color = config.color ?? '#94A3B8';

    this.enableMotor = config.enableMotor ?? false;
    this.motorSpeed = config.motorSpeed ?? 0;
    this.maxMotorTorque = config.maxMotorTorque ?? 10000;
    this.enableLimit = config.enableLimit ?? false;
    this.lowerAngle = config.lowerAngle ?? -Math.PI;
    this.upperAngle = config.upperAngle ?? Math.PI;

    this.axis = config.axis ? Vec2.normalize(config.axis) : this.type === 'wheel' ? new Vec2(0, 1) : new Vec2(1, 0);
    this.lowerTranslation = config.lowerTranslation ?? (this.type === 'wheel' ? -18 : -100);
    this.upperTranslation = config.upperTranslation ?? (this.type === 'wheel' ? 18 : 100);
    this.maxMotorForce = config.maxMotorForce ?? 5000;

    this.referenceAngle =
      config.referenceAngle ?? (this.bodyB ? this.bodyB.angle - this.bodyA.angle : 0);

    this.linearOffset = config.linearOffset
      ? Vec2.from(config.linearOffset)
      : this.bodyB
      ? Vec2.sub(this.bodyB.position, this.bodyA.position)
      : Vec2.zero();
    this.angularOffset = config.angularOffset ?? (this.bodyB ? this.bodyB.angle - this.bodyA.angle : 0);
    this.maxForce = config.maxForce ?? 25000;
    this.maxTorque = config.maxTorque ?? 25000;
    this.rigidness = clamp(
      config.rigidness !== undefined && Number.isFinite(config.rigidness) ? config.rigidness : 1,
      0,
      1
    );
    this.correctionFactor = clamp(
      config.correctionFactor ?? (config.rigidness !== undefined ? 0.08 + this.rigidness * 0.32 : 0.3),
      0,
      1
    );
    if (config.rigidness !== undefined && this.type === 'spring') {
      this.stiffness = 40 + this.rigidness * this.rigidness * 1600;
      this.damping = 2 + this.rigidness * 18;
    }
  }

  /** Current linear anchor impulse magnitude from the last solved substep (for breakable joint evaluation). */
  getLastImpulseMagnitude(): number {
    return Math.hypot(this.accAnchorImpX, this.accAnchorImpY) + Math.abs(this.accDistImp) + Math.abs(this.accPerpImp);
  }

  /** Current rotational/motor impulse magnitude from the last solved substep. */
  getLastTorqueImpulse(): number {
    return Math.abs(this.accWeldImp) + Math.abs(this.accMotorImp) + Math.abs(this.accLimitImp);
  }

  /** Current positional stretch error between world anchors (px). */
  getStretchError(): number {
    const { anchorA, anchorB } = this.getWorldAnchors();
    const dist = Math.hypot(anchorB.x - anchorA.x, anchorB.y - anchorA.y);
    return Math.abs(dist - this.length);
  }

  setRigidness(value: number): this {
    this.rigidness = clamp(Number.isFinite(value) ? value : 1, 0, 1);
    this.correctionFactor = 0.08 + this.rigidness * 0.32;
    if (this.type === 'spring') {
      this.stiffness = 40 + this.rigidness * this.rigidness * 1600;
      this.damping = 2 + this.rigidness * 18;
    }
    return this;
  }

  setMotorSpeed(speed: number): void {
    this.motorSpeed = speed;
  }

  setMotorEnabled(enabled: boolean): void {
    this.enableMotor = enabled;
  }

  setTarget(target: IVec2): void {
    this.target.set(target.x, target.y);
    this.worldPoint.set(target.x, target.y);
  }

  setLinearOffset(offset: IVec2): void {
    this.linearOffset.set(offset.x, offset.y);
  }

  setAngularOffset(angle: number): void {
    this.angularOffset = angle;
  }

  setLimits(lower: number, upper: number): void {
    if (this.type === 'revolute') {
      this.lowerAngle = lower;
      this.upperAngle = upper;
    } else {
      this.lowerTranslation = lower;
      this.upperTranslation = upper;
    }
  }

  getWorldAnchors(): { anchorA: Vec2; anchorB: Vec2 } {
    const anchorA = this.bodyA.localToWorld(this.localAnchorA);
    const anchorB =
      this.type === 'mouse'
        ? this.target.clone()
        : this.bodyB
        ? this.bodyB.localToWorld(this.localAnchorB)
        : this.worldPoint;
    return { anchorA, anchorB };
  }

  private getEffectiveSpringStiffness(effMass: number): { k: number; c: number } {
    if (this.hertz > 0) {
      const safeHertz = clamp(this.hertz, 0, 12);
      const safeDamp = clamp(this.dampingRatio, 0, 4);
      const omega = 2 * Math.PI * safeHertz;
      const k = effMass * omega * omega;
      const c = 2 * effMass * safeDamp * omega;
      return { k, c };
    }
    return { k: clamp(this.stiffness, 0, 50000), c: clamp(this.damping, 0, 5000) };
  }

  /**
   * Prepares accumulated impulse state and applies warm starting at the beginning of a substep.
   */
  beginSubstep(dt: number): void {
    this.accMotorImp = 0;
    this.accLimitImp = 0;
    this.accWeldImp = 0;
    this.accPerpImp = 0;

    const aAsleep = this.bodyA.isStatic || (this.bodyA.enableSleep && !this.bodyA.isAwake);
    const bAsleep = !this.bodyB || this.bodyB.isStatic || (this.bodyB.enableSleep && !this.bodyB.isAwake);
    if (aAsleep && bAsleep) {
      this.accAnchorImpX = 0;
      this.accAnchorImpY = 0;
      this.accDistImp = 0;
      return;
    }

    const warmFactor = 0.72;
    if (this.type === 'pin' || this.type === 'revolute' || this.type === 'weld') {
      this.accAnchorImpX *= warmFactor;
      this.accAnchorImpY *= warmFactor;
      if (Math.abs(this.accAnchorImpX) > 1e-6 || Math.abs(this.accAnchorImpY) > 1e-6) {
        const { anchorA, anchorB } = this.getWorldAnchors();
        const rA = Vec2.sub(anchorA, this.bodyA.position);
        const rB = this.bodyB ? Vec2.sub(anchorB, this.bodyB.position) : Vec2.zero();
        const imp = new Vec2(this.accAnchorImpX, this.accAnchorImpY);
        this.bodyA.applyImpulse(imp, rA);
        if (this.bodyB) {
          this.bodyB.applyImpulse(Vec2.scale(imp, -1), rB);
        }
      }
    } else if (this.type === 'distance' && (!this.enableSpring || this.enableLimit)) {
      this.accDistImp *= warmFactor;
      if (Math.abs(this.accDistImp) > 1e-6) {
        const { anchorA, anchorB } = this.getWorldAnchors();
        const dx = anchorB.x - anchorA.x;
        const dy = anchorB.y - anchorA.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 1e-6) {
          const nx = dx / dist;
          const ny = dy / dist;
          const rA = Vec2.sub(anchorA, this.bodyA.position);
          const rB = this.bodyB ? Vec2.sub(anchorB, this.bodyB.position) : Vec2.zero();
          const imp = new Vec2(nx * this.accDistImp, ny * this.accDistImp);
          this.bodyA.applyImpulse(imp, rA);
          if (this.bodyB) {
            this.bodyB.applyImpulse(Vec2.scale(imp, -1), rB);
          }
        } else {
          this.accDistImp = 0;
        }
      }
    } else {
      this.accAnchorImpX = 0;
      this.accAnchorImpY = 0;
      this.accDistImp = 0;
    }
    void dt;
  }

  applyForces(): void {
    if (this.type === 'spring' || (this.type === 'distance' && this.enableSpring)) {
      const { anchorA, anchorB } = this.getWorldAnchors();
      const dx = anchorB.x - anchorA.x;
      const dy = anchorB.y - anchorA.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 1e-6) return;

      const nx = dx / dist;
      const ny = dy / dist;
      const stretch = dist - this.length;

      const velA = this.bodyA.getPointVelocity(anchorA);
      const velB = this.bodyB ? this.bodyB.getPointVelocity(anchorB) : Vec2.zero();

      const relVel = (velB.x - velA.x) * nx + (velB.y - velA.y) * ny;
      const effMass =
        1 / Math.max(1e-6, this.bodyA.invMass + (this.bodyB ? this.bodyB.invMass : 0));
      const { k, c } = this.getEffectiveSpringStiffness(effMass);
      const forceMag = clamp(k * stretch + c * relVel, -this.maxForce, this.maxForce);
      if (!Number.isFinite(forceMag)) return;
      const force = new Vec2(nx * forceMag, ny * forceMag);

      this.bodyA.applyForce(force, anchorA);
      if (this.bodyB) {
        this.bodyB.applyForce(Vec2.scale(force, -1), anchorB);
      }
    } else if (this.type === 'mouse') {
      const anchorA = this.bodyA.localToWorld(this.localAnchorA);
      const diff = Vec2.sub(this.target, anchorA);
      const velA = this.bodyA.getPointVelocity(anchorA);
      const { k, c } = this.getEffectiveSpringStiffness(Math.max(0.2, this.bodyA.mass));
      const fx = clamp(diff.x * k - velA.x * c, -this.maxForce, this.maxForce);
      const fy = clamp(diff.y * k - velA.y * c, -this.maxForce, this.maxForce);
      this.bodyA.applyForce({ x: fx, y: fy }, anchorA);
    } else if (this.type === 'revolute') {
      if (this.enableSpring && this.hertz > 0 && this.bodyB) {
        const relAngle = wrapAngleRad(this.bodyB.angle - this.bodyA.angle - this.referenceAngle);
        const relW = this.bodyB.angularVelocity - this.bodyA.angularVelocity;
        const effI = 1 / Math.max(1e-6, this.bodyA.invInertia + this.bodyB.invInertia);
        const { k, c } = this.getEffectiveSpringStiffness(effI);
        const torque = clamp(-k * relAngle - c * relW, -this.maxTorque, this.maxTorque);
        if (Number.isFinite(torque)) {
          this.bodyA.applyTorque(-torque);
          this.bodyB.applyTorque(torque);
        }
      }
    } else if (this.type === 'wheel' && this.bodyB) {
      // Wheel suspension spring along bodyA's local axis
      const { anchorA, anchorB } = this.getWorldAnchors();
      const worldAxis = this.bodyA.rotationMatrix.mulVec(this.axis);
      const d = Vec2.sub(anchorB, anchorA);
      const axisDist = Vec2.dot(d, worldAxis);

      const velA = this.bodyA.getPointVelocity(anchorA);
      const velB = this.bodyB.getPointVelocity(anchorB);
      const relVelAxis = Vec2.dot(Vec2.sub(velB, velA), worldAxis);

      if (this.enableSpring) {
        const effMass = 1 / Math.max(1e-6, this.bodyA.invMass + this.bodyB.invMass);
        const { k, c } = this.getEffectiveSpringStiffness(effMass);
        const springMag = clamp(-k * axisDist - c * relVelAxis, -this.maxForce, this.maxForce);
        if (Number.isFinite(springMag)) {
          const force = Vec2.scale(worldAxis, springMag);
          this.bodyA.applyForce(Vec2.scale(force, -1), anchorA);
          this.bodyB.applyForce(force, anchorB);
        }
      }
    } else if (this.type === 'prismatic' && this.bodyB) {
      const { anchorA, anchorB } = this.getWorldAnchors();
      const worldAxis = this.bodyA.rotationMatrix.mulVec(this.axis);
      const d = Vec2.sub(anchorB, anchorA);
      const axisDist = Vec2.dot(d, worldAxis);
      const velA = this.bodyA.getPointVelocity(anchorA);
      const velB = this.bodyB.getPointVelocity(anchorB);
      const relVelAxis = Vec2.dot(Vec2.sub(velB, velA), worldAxis);

      if (this.enableSpring) {
        const effMass = 1 / Math.max(1e-6, this.bodyA.invMass + this.bodyB.invMass);
        const { k, c } = this.getEffectiveSpringStiffness(effMass);
        const springMag = clamp(-k * axisDist - c * relVelAxis, -this.maxForce, this.maxForce);
        if (Number.isFinite(springMag)) {
          const force = Vec2.scale(worldAxis, springMag);
          this.bodyA.applyForce(Vec2.scale(force, -1), anchorA);
          this.bodyB.applyForce(force, anchorB);
        }
      }
    }
  }

  solveVelocity(dt: number): void {
    if (this.type === 'spring' || this.type === 'mouse') return;

    const aAsleep = this.bodyA.isStatic || (this.bodyA.enableSleep && !this.bodyA.isAwake);
    const bAsleep = !this.bodyB || this.bodyB.isStatic || (this.bodyB.enableSleep && !this.bodyB.isAwake);
    if (aAsleep && bAsleep) return;

    const safeDt = Math.max(1 / 240, dt);
    const { anchorA, anchorB } = this.getWorldAnchors();
    const rA = Vec2.sub(anchorA, this.bodyA.position);
    const rB = this.bodyB ? Vec2.sub(anchorB, this.bodyB.position) : Vec2.zero();

    // 1. Positional anchor constraints for pin, revolute, weld (exact coupled 2x2 effective mass solve)
    if (this.type === 'pin' || this.type === 'revolute' || this.type === 'weld') {
      const errX = clamp(anchorB.x - anchorA.x, -24, 24);
      const errY = clamp(anchorB.y - anchorA.y, -24, 24);

      const velA = this.bodyA.getPointVelocity(anchorA);
      const velB = this.bodyB ? this.bodyB.getPointVelocity(anchorB) : Vec2.zero();

      const biasX = clamp((errX * 0.18) / safeDt, -420, 420);
      const biasY = clamp((errY * 0.18) / safeDt, -420, 420);
      const relVx = velB.x - velA.x + biasX;
      const relVy = velB.y - velA.y + biasY;

      const invMassA = this.bodyA.invMass;
      const invMassB = this.bodyB ? this.bodyB.invMass : 0;
      const invIA = this.bodyA.invInertia;
      const invIB = this.bodyB ? this.bodyB.invInertia : 0;

      // Exact coupled 2x2 K matrix: K = [kXX, kXY; kXY, kYY]
      const kXX = invMassA + invMassB + invIA * rA.y * rA.y + invIB * rB.y * rB.y;
      const kYY = invMassA + invMassB + invIA * rA.x * rA.x + invIB * rB.x * rB.x;
      const kXY = -invIA * rA.x * rA.y - invIB * rB.x * rB.y;
      const det = kXX * kYY - kXY * kXY;

      let djx = 0;
      let djy = 0;
      if (Number.isFinite(det) && Math.abs(det) > 1e-8) {
        const invDet = 1 / det;
        djx = (kYY * relVx - kXY * relVy) * invDet;
        djy = (-kXY * relVx + kXX * relVy) * invDet;
      } else if (kXX > 1e-8 && kYY > 1e-8) {
        djx = relVx / kXX;
        djy = relVy / kYY;
      }

      const effMassApprox = 1 / Math.max(1e-5, invMassA + invMassB);
      const maxImp = Math.max(600, effMassApprox * 1400);
      const oldX = this.accAnchorImpX;
      const oldY = this.accAnchorImpY;
      const [newX, newY] = clampImpulse2D(oldX + djx, oldY + djy, maxImp);
      const actualJx = newX - oldX;
      const actualJy = newY - oldY;
      this.accAnchorImpX = newX;
      this.accAnchorImpY = newY;

      if (Math.abs(actualJx) > 1e-8 || Math.abs(actualJy) > 1e-8) {
        const impulse = new Vec2(actualJx, actualJy);
        this.bodyA.applyImpulse(impulse, rA);
        if (this.bodyB) {
          this.bodyB.applyImpulse(Vec2.scale(impulse, -1), rB);
        }
      }

      // Revolute Motor (mass-independent velocity constraint clamped by maxMotorTorque * dt)
      if (this.type === 'revolute' && this.enableMotor) {
        const invRotSum = this.bodyA.invInertia + (this.bodyB ? this.bodyB.invInertia : 0);
        if (invRotSum > 1e-8) {
          const relW = (this.bodyB ? this.bodyB.angularVelocity : 0) - this.bodyA.angularVelocity;
          const maxMImp = Math.max(0, this.maxMotorTorque) * safeDt;
          const dMotor = (this.motorSpeed - relW) / invRotSum;
          const oldM = this.accMotorImp;
          this.accMotorImp = clamp(oldM + dMotor, -maxMImp, maxMImp);
          const actualM = this.accMotorImp - oldM;
          if (Math.abs(actualM) > 1e-9 && Number.isFinite(actualM)) {
            if (!this.bodyA.fixedRotation && !this.bodyA.isStatic) {
              this.bodyA.angularVelocity -= actualM * this.bodyA.invInertia;
            }
            if (this.bodyB && !this.bodyB.fixedRotation && !this.bodyB.isStatic) {
              this.bodyB.angularVelocity += actualM * this.bodyB.invInertia;
            }
          }
        }
      }

      // Enforce Revolute Limits (wrapped relative to referenceAngle, unilateral accumulated impulse)
      if (this.type === 'revolute' && this.enableLimit && this.bodyB) {
        const relAngle = wrapAngleRad(this.bodyB.angle - this.bodyA.angle - this.referenceAngle);
        const relW = this.bodyB.angularVelocity - this.bodyA.angularVelocity;
        const invRotSum = this.bodyA.invInertia + this.bodyB.invInertia;
        if (invRotSum > 1e-8) {
          const maxAngImp = (1 / invRotSum) * 18;
          if (relAngle < this.lowerAngle) {
            const pen = Math.min(this.lowerAngle - relAngle, Math.PI * 0.5);
            const targetW = clamp((pen * 0.14) / safeDt, 0, 12);
            const dLim = (targetW - relW) / invRotSum;
            const oldLim = this.accLimitImp;
            this.accLimitImp = clamp(oldLim + dLim, 0, maxAngImp);
            const actualLim = this.accLimitImp - oldLim;
            if (Math.abs(actualLim) > 1e-9 && Number.isFinite(actualLim)) {
              if (!this.bodyA.fixedRotation && !this.bodyA.isStatic) {
                this.bodyA.angularVelocity -= actualLim * this.bodyA.invInertia;
              }
              if (!this.bodyB.fixedRotation && !this.bodyB.isStatic) {
                this.bodyB.angularVelocity += actualLim * this.bodyB.invInertia;
              }
            }
          } else if (relAngle > this.upperAngle) {
            const pen = Math.min(relAngle - this.upperAngle, Math.PI * 0.5);
            const targetW = clamp((-pen * 0.14) / safeDt, -12, 0);
            const dLim = (targetW - relW) / invRotSum;
            const oldLim = this.accLimitImp;
            this.accLimitImp = clamp(oldLim + dLim, -maxAngImp, 0);
            const actualLim = this.accLimitImp - oldLim;
            if (Math.abs(actualLim) > 1e-9 && Number.isFinite(actualLim)) {
              if (!this.bodyA.fixedRotation && !this.bodyA.isStatic) {
                this.bodyA.angularVelocity -= actualLim * this.bodyA.invInertia;
              }
              if (!this.bodyB.fixedRotation && !this.bodyB.isStatic) {
                this.bodyB.angularVelocity += actualLim * this.bodyB.invInertia;
              }
            }
          }
        }
      }

      // Enforce Weld Angle Lock
      if (this.type === 'weld' && this.bodyB) {
        const relAngle = wrapAngleRad(this.bodyB.angle - this.bodyA.angle - this.referenceAngle);
        const relW = this.bodyB.angularVelocity - this.bodyA.angularVelocity;
        const invRotSum = this.bodyA.invInertia + this.bodyB.invInertia;
        if (invRotSum > 1e-8) {
          const maxAngImp = (1 / invRotSum) * 20;
          const baumgarteRot = clamp((relAngle * 0.2) / safeDt, -12, 12);
          const dRot = (relW + baumgarteRot) / invRotSum;
          const oldWeld = this.accWeldImp;
          this.accWeldImp = clamp(oldWeld + dRot, -maxAngImp, maxAngImp);
          const actualRot = this.accWeldImp - oldWeld;
          if (Math.abs(actualRot) > 1e-9 && Number.isFinite(actualRot)) {
            if (!this.bodyA.fixedRotation && !this.bodyA.isStatic) {
              this.bodyA.angularVelocity += actualRot * this.bodyA.invInertia;
            }
            if (!this.bodyB.fixedRotation && !this.bodyB.isStatic) {
              this.bodyB.angularVelocity -= actualRot * this.bodyB.invInertia;
            }
          }
        }
      }
      return;
    }

    // 2. Wheel Joint (locks perpendicular translation along wheel axis, allows free rotation + drive motor + suspension limits)
    if (this.type === 'wheel' && this.bodyB) {
      const worldAxis = this.bodyA.rotationMatrix.mulVec(this.axis);
      const perpAxis = new Vec2(-worldAxis.y, worldAxis.x);

      const d = Vec2.sub(anchorB, anchorA);
      const perpDist = clamp(Vec2.dot(d, perpAxis), -60, 60);
      const axisDist = Vec2.dot(d, worldAxis);

      const velA = this.bodyA.getPointVelocity(anchorA);
      const velB = this.bodyB.getPointVelocity(anchorB);
      const relV = Vec2.sub(velB, velA);

      // Lock perpendicular translation so wheel stays aligned on suspension strut
      const biasPerp = clamp((perpDist * 0.24) / safeDt, -420, 420);
      const vPerp = Vec2.dot(relV, perpAxis) + biasPerp;
      const rACrossP = Vec2.cross(rA, perpAxis);
      const rBCrossP = Vec2.cross(rB, perpAxis);
      const kPerp =
        this.bodyA.invMass +
        this.bodyB.invMass +
        rACrossP * rACrossP * this.bodyA.invInertia +
        rBCrossP * rBCrossP * this.bodyB.invInertia;

      const maxImp = Math.max(600, (1 / Math.max(1e-5, this.bodyA.invMass + this.bodyB.invMass)) * 1400);

      if (kPerp > 1e-8) {
        const dPerp = vPerp / kPerp;
        const oldP = this.accPerpImp;
        this.accPerpImp = clamp(oldP + dPerp, -maxImp, maxImp);
        const actualP = this.accPerpImp - oldP;
        if (Math.abs(actualP) > 1e-8 && Number.isFinite(actualP)) {
          const pImpulse = Vec2.scale(perpAxis, actualP);
          this.bodyA.applyImpulse(pImpulse, rA);
          this.bodyB.applyImpulse(Vec2.scale(pImpulse, -1), rB);
        }
      }

      // Wheel drive motor (spins bodyB relative to bodyA with exact effective rotational inertia)
      if (this.enableMotor) {
        const invRotSum = this.bodyA.invInertia + this.bodyB.invInertia;
        if (invRotSum > 1e-8) {
          const relW = this.bodyB.angularVelocity - this.bodyA.angularVelocity;
          const maxMImp = Math.max(0, this.maxMotorTorque) * safeDt;
          const dMotor = (this.motorSpeed - relW) / invRotSum;
          const oldM = this.accMotorImp;
          this.accMotorImp = clamp(oldM + dMotor, -maxMImp, maxMImp);
          const actualM = this.accMotorImp - oldM;
          if (Math.abs(actualM) > 1e-9 && Number.isFinite(actualM)) {
            if (!this.bodyA.fixedRotation && !this.bodyA.isStatic) {
              this.bodyA.angularVelocity -= actualM * this.bodyA.invInertia;
            }
            if (!this.bodyB.fixedRotation && !this.bodyB.isStatic) {
              this.bodyB.angularVelocity += actualM * this.bodyB.invInertia;
            }
          }
        }
      }

      // Optional suspension travel limits along axis (with rotational coupling)
      if (this.enableLimit) {
        const rACrossA = Vec2.cross(rA, worldAxis);
        const rBCrossA = Vec2.cross(rB, worldAxis);
        const kAxis =
          this.bodyA.invMass +
          this.bodyB.invMass +
          rACrossA * rACrossA * this.bodyA.invInertia +
          rBCrossA * rBCrossA * this.bodyB.invInertia;
        if (kAxis > 1e-8) {
          const velA2 = this.bodyA.getPointVelocity(anchorA);
          const velB2 = this.bodyB.getPointVelocity(anchorB);
          const relVAxis = Vec2.dot(Vec2.sub(velB2, velA2), worldAxis);

          if (axisDist < this.lowerTranslation) {
            const limitErr = clamp(axisDist - this.lowerTranslation, -60, 0);
            const vAxis = relVAxis + clamp((limitErr * 0.24) / safeDt, -420, 0);
            const dLim = vAxis / kAxis;
            const oldLim = this.accLimitImp;
            this.accLimitImp = clamp(oldLim + dLim, -maxImp, 0);
            const actualLim = this.accLimitImp - oldLim;
            if (Math.abs(actualLim) > 1e-8 && Number.isFinite(actualLim)) {
              this.bodyA.applyImpulse(Vec2.scale(worldAxis, actualLim), rA);
              this.bodyB.applyImpulse(Vec2.scale(worldAxis, -actualLim), rB);
            }
          } else if (axisDist > this.upperTranslation) {
            const limitErr = clamp(axisDist - this.upperTranslation, 0, 60);
            const vAxis = relVAxis + clamp((limitErr * 0.24) / safeDt, 0, 420);
            const dLim = vAxis / kAxis;
            const oldLim = this.accLimitImp;
            this.accLimitImp = clamp(oldLim + dLim, 0, maxImp);
            const actualLim = this.accLimitImp - oldLim;
            if (Math.abs(actualLim) > 1e-8 && Number.isFinite(actualLim)) {
              this.bodyA.applyImpulse(Vec2.scale(worldAxis, actualLim), rA);
              this.bodyB.applyImpulse(Vec2.scale(worldAxis, -actualLim), rB);
            }
          }
        }
      }
      return;
    }

    // 3. Motor Joint (Box2D-style relative target linearOffset + angularOffset within maxForce / maxTorque)
    if (this.type === 'motor' && this.bodyB) {
      const targetWorld = this.bodyA.localToWorld(this.linearOffset);
      const posErr = Vec2.sub(targetWorld, this.bodyB.position);
      const relV = Vec2.sub(this.bodyB.velocity, this.bodyA.velocity);
      const invMassSum = this.bodyA.invMass + this.bodyB.invMass;

      if (invMassSum > 1e-8) {
        const desiredVx = clamp((posErr.x * this.correctionFactor) / safeDt, -1500, 1500);
        const desiredVy = clamp((posErr.y * this.correctionFactor) / safeDt, -1500, 1500);
        const djx = (desiredVx - relV.x) / invMassSum;
        const djy = (desiredVy - relV.y) / invMassSum;
        const maxImp = Math.max(0, this.maxForce) * safeDt;
        const oldX = this.accAnchorImpX;
        const oldY = this.accAnchorImpY;
        const [newX, newY] = clampImpulse2D(oldX + djx, oldY + djy, maxImp);
        const actualJx = newX - oldX;
        const actualJy = newY - oldY;
        this.accAnchorImpX = newX;
        this.accAnchorImpY = newY;
        if (Math.abs(actualJx) > 1e-8 || Math.abs(actualJy) > 1e-8) {
          const imp = new Vec2(actualJx, actualJy);
          this.bodyA.applyImpulse(Vec2.scale(imp, -1));
          this.bodyB.applyImpulse(imp);
        }
      }

      const angleErr = wrapAngleRad(this.bodyA.angle + this.angularOffset - this.bodyB.angle);
      const relW = this.bodyB.angularVelocity - this.bodyA.angularVelocity;
      const invRotSum = this.bodyA.invInertia + this.bodyB.invInertia;
      if (invRotSum > 1e-8) {
        const desiredW = clamp((angleErr * this.correctionFactor) / safeDt, -24, 24);
        const maxAngImp = Math.max(0, this.maxTorque) * safeDt;
        const dRot = (desiredW - relW) / invRotSum;
        const oldM = this.accMotorImp;
        this.accMotorImp = clamp(oldM + dRot, -maxAngImp, maxAngImp);
        const actualRot = this.accMotorImp - oldM;
        if (Math.abs(actualRot) > 1e-9 && Number.isFinite(actualRot)) {
          if (!this.bodyA.fixedRotation && !this.bodyA.isStatic) {
            this.bodyA.angularVelocity -= actualRot * this.bodyA.invInertia;
          }
          if (!this.bodyB.fixedRotation && !this.bodyB.isStatic) {
            this.bodyB.angularVelocity += actualRot * this.bodyB.invInertia;
          }
        }
      }
      return;
    }

    // 4. Prismatic Joint
    if (this.type === 'prismatic' && this.bodyB) {
      const worldAxis = this.bodyA.rotationMatrix.mulVec(this.axis);
      const perpAxis = new Vec2(-worldAxis.y, worldAxis.x);

      const d = Vec2.sub(anchorB, anchorA);
      const perpDist = clamp(Vec2.dot(d, perpAxis), -60, 60);
      const axisDist = Vec2.dot(d, worldAxis);

      const velA = this.bodyA.getPointVelocity(anchorA);
      const velB = this.bodyB.getPointVelocity(anchorB);
      const relV = Vec2.sub(velB, velA);

      const maxImp = Math.max(600, (1 / Math.max(1e-5, this.bodyA.invMass + this.bodyB.invMass)) * 1400);

      // Lock perpendicular translation
      const vPerp = Vec2.dot(relV, perpAxis) + clamp((perpDist * 0.24) / safeDt, -420, 420);
      const rACrossP = Vec2.cross(rA, perpAxis);
      const rBCrossP = Vec2.cross(rB, perpAxis);
      const kPerp =
        this.bodyA.invMass +
        this.bodyB.invMass +
        rACrossP * rACrossP * this.bodyA.invInertia +
        rBCrossP * rBCrossP * this.bodyB.invInertia;

      if (kPerp > 1e-8) {
        const dPerp = vPerp / kPerp;
        const oldP = this.accPerpImp;
        this.accPerpImp = clamp(oldP + dPerp, -maxImp, maxImp);
        const actualP = this.accPerpImp - oldP;
        if (Math.abs(actualP) > 1e-8 && Number.isFinite(actualP)) {
          const pImpulse = Vec2.scale(perpAxis, actualP);
          this.bodyA.applyImpulse(pImpulse, rA);
          this.bodyB.applyImpulse(Vec2.scale(pImpulse, -1), rB);
        }
      }

      // Lock relative rotation (with wrapped angle error)
      const relW = this.bodyB.angularVelocity - this.bodyA.angularVelocity;
      const angleErr = wrapAngleRad(this.bodyB.angle - this.bodyA.angle - this.referenceAngle);
      const invRotSum = this.bodyA.invInertia + this.bodyB.invInertia;
      if (invRotSum > 1e-8) {
        const maxAngImp = (1 / invRotSum) * 20;
        const baumgarteRot = clamp((angleErr * 0.22) / safeDt, -12, 12);
        const dRot = (relW + baumgarteRot) / invRotSum;
        const oldW = this.accWeldImp;
        this.accWeldImp = clamp(oldW + dRot, -maxAngImp, maxAngImp);
        const actualRot = this.accWeldImp - oldW;
        if (Math.abs(actualRot) > 1e-9 && Number.isFinite(actualRot)) {
          if (!this.bodyA.fixedRotation && !this.bodyA.isStatic) {
            this.bodyA.angularVelocity += actualRot * this.bodyA.invInertia;
          }
          if (!this.bodyB.fixedRotation && !this.bodyB.isStatic) {
            this.bodyB.angularVelocity -= actualRot * this.bodyB.invInertia;
          }
        }
      }

      const rACrossA = Vec2.cross(rA, worldAxis);
      const rBCrossA = Vec2.cross(rB, worldAxis);
      const kAxis =
        this.bodyA.invMass +
        this.bodyB.invMass +
        rACrossA * rACrossA * this.bodyA.invInertia +
        rBCrossA * rBCrossA * this.bodyB.invInertia;

      // Linear motor along axis
      if (this.enableMotor && kAxis > 1e-8) {
        const velA2 = this.bodyA.getPointVelocity(anchorA);
        const velB2 = this.bodyB.getPointVelocity(anchorB);
        const relVAxis = Vec2.dot(Vec2.sub(velB2, velA2), worldAxis);
        const maxMImp = Math.max(0, this.maxMotorForce) * safeDt;
        const dMotor = (relVAxis - this.motorSpeed) / kAxis;
        const oldM = this.accMotorImp;
        this.accMotorImp = clamp(oldM + dMotor, -maxMImp, maxMImp);
        const actualM = this.accMotorImp - oldM;
        if (Math.abs(actualM) > 1e-8 && Number.isFinite(actualM)) {
          this.bodyA.applyImpulse(Vec2.scale(worldAxis, actualM), rA);
          this.bodyB.applyImpulse(Vec2.scale(worldAxis, -actualM), rB);
        }
      }

      // Limits along axis (with rotational coupling & accumulated impulse)
      if (this.enableLimit && kAxis > 1e-8) {
        const velA3 = this.bodyA.getPointVelocity(anchorA);
        const velB3 = this.bodyB.getPointVelocity(anchorB);
        const relVAxis = Vec2.dot(Vec2.sub(velB3, velA3), worldAxis);
        if (axisDist < this.lowerTranslation) {
          const limitErr = clamp(axisDist - this.lowerTranslation, -60, 0);
          const vAxis = relVAxis + clamp((limitErr * 0.24) / safeDt, -420, 0);
          const dLim = vAxis / kAxis;
          const oldLim = this.accLimitImp;
          this.accLimitImp = clamp(oldLim + dLim, -maxImp, 0);
          const actualLim = this.accLimitImp - oldLim;
          if (Math.abs(actualLim) > 1e-8 && Number.isFinite(actualLim)) {
            this.bodyA.applyImpulse(Vec2.scale(worldAxis, actualLim), rA);
            this.bodyB.applyImpulse(Vec2.scale(worldAxis, -actualLim), rB);
          }
        } else if (axisDist > this.upperTranslation) {
          const limitErr = clamp(axisDist - this.upperTranslation, 0, 60);
          const vAxis = relVAxis + clamp((limitErr * 0.24) / safeDt, 0, 420);
          const dLim = vAxis / kAxis;
          const oldLim = this.accLimitImp;
          this.accLimitImp = clamp(oldLim + dLim, 0, maxImp);
          const actualLim = this.accLimitImp - oldLim;
          if (Math.abs(actualLim) > 1e-8 && Number.isFinite(actualLim)) {
            this.bodyA.applyImpulse(Vec2.scale(worldAxis, actualLim), rA);
            this.bodyB.applyImpulse(Vec2.scale(worldAxis, -actualLim), rB);
          }
        }
      }
      return;
    }

    // 5. Distance joint constraint (when not purely soft spring, or enforcing minLength/maxLength)
    const dx = anchorB.x - anchorA.x;
    const dy = anchorB.y - anchorA.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-6) return;

    let targetDist = this.length;
    if (this.enableSpring && !this.enableLimit) {
      return;
    }
    if (this.enableLimit) {
      if (dist >= this.minLength && dist <= this.maxLength) return;
      targetDist = clamp(dist, this.minLength, this.maxLength);
    }

    const nx = dx / dist;
    const ny = dy / dist;
    const error = clamp(dist - targetDist, -60, 60);

    const velA = this.bodyA.getPointVelocity(anchorA);
    const velB = this.bodyB ? this.bodyB.getPointVelocity(anchorB) : Vec2.zero();

    const relV = (velB.x - velA.x) * nx + (velB.y - velA.y) * ny;
    const baumgarte = clamp((error * 0.2) / safeDt, -420, 420);

    const rACrossN = Vec2.cross(rA, { x: nx, y: ny });
    const rBCrossN = this.bodyB ? Vec2.cross(rB, { x: nx, y: ny }) : 0;

    const invMass =
      this.bodyA.invMass +
      (this.bodyB ? this.bodyB.invMass : 0) +
      rACrossN * rACrossN * this.bodyA.invInertia +
      rBCrossN * rBCrossN * (this.bodyB ? this.bodyB.invInertia : 0);

    if (invMass < 1e-8) return;
    const maxImp = Math.max(600, (1 / Math.max(1e-5, this.bodyA.invMass + (this.bodyB ? this.bodyB.invMass : 0))) * 1400);
    const dJ = (relV + baumgarte) / invMass;
    if (!Number.isFinite(dJ)) return;
    const oldDist = this.accDistImp;
    this.accDistImp = clamp(oldDist + dJ, -maxImp, maxImp);
    const actualJ = this.accDistImp - oldDist;
    if (Math.abs(actualJ) <= 1e-9) return;

    const impulse = new Vec2(nx * actualJ, ny * actualJ);
    this.bodyA.applyImpulse(impulse, rA);
    if (this.bodyB) {
      this.bodyB.applyImpulse(Vec2.scale(impulse, -1), rB);
    }
  }
}
