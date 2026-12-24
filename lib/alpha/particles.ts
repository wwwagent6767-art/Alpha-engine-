import { SpatialHashGrid } from './collision';
import { Vec2, clamp } from './math';
import type { RigidBody } from './rigidBody';
import type { ParticleConfig } from './types';

let nextParticleId = 1;

export interface Particle {
  id: number;
  position: Vec2;
  velocity: Vec2;
  force: Vec2;
  mass: number;
  invMass: number;
  radius: number;
  restitution: number;
  life: number;
  maxLife: number;
  color: string;
  pressureRadius: number;
}

export class ParticleSystem {
  particles: Particle[] = [];
  private grid = new SpatialHashGrid<Particle>(32);
  private visitedPairs = new Set<number>();
  private queryBuf: Particle[] = [];
  private querySeen = new Set<Particle>();
  /** Short-range SPH-like pressure repulsion strength between overlapping/nearby particles */
  interactionPressure: number = 140;
  /** Inter-particle viscosity smoothing */
  viscosity: number = 0.08;
  maxParticles: number = Number.POSITIVE_INFINITY;
  /** Number of oldest particles evicted due to hitting maxParticles */
  recycledCount: number = 0;

  private getCapacityLimit(): number {
    if (!Number.isFinite(this.maxParticles) || this.maxParticles <= 0) {
      return Number.POSITIVE_INFINITY;
    }
    return Math.max(1, Math.floor(this.maxParticles));
  }

  private createParticle(config: ParticleConfig): Particle {
    const mass = clamp(Number.isFinite(config.mass) ? config.mass! : 0.25, 0.01, 100);
    const radius = clamp(Number.isFinite(config.radius) ? config.radius! : 4.5, 0.5, 50);
    const life = Number.isFinite(config.life) && config.life! > 0 ? config.life! : Infinity;
    const pos = Vec2.from(config?.position);
    return {
      id: nextParticleId++,
      position: pos,
      velocity: config?.velocity ? Vec2.from(config.velocity) : Vec2.zero(),
      force: Vec2.zero(),
      mass,
      invMass: 1 / mass,
      radius,
      restitution: clamp(Number.isFinite(config.restitution) ? config.restitution! : 0.55, 0, 1),
      life,
      maxLife: life,
      color: config.color ?? '#38BDF8',
      pressureRadius: clamp(
        Number.isFinite(config.pressureRadius) ? config.pressureRadius! : radius * 2.4,
        radius,
        radius * 8
      ),
    };
  }

  spawn(config: ParticleConfig): Particle {
    const limit = this.getCapacityLimit();
    if (this.particles.length >= limit) {
      const excess = this.particles.length - limit + 1;
      this.particles.splice(0, excess);
      this.recycledCount += excess;
    }
    const p = this.createParticle(config);
    this.particles.push(p);
    return p;
  }

  spawnBurst(
    origin: { x: number; y: number },
    count: number,
    options?: {
      speedMin?: number;
      speedMax?: number;
      radius?: number;
      mass?: number;
      life?: number;
      color?: string;
      spreadAngle?: number;
      baseAngle?: number;
    }
  ): Particle[] {
    const limit = this.getCapacityLimit();
    const safeCount = clamp(Math.floor(Number.isFinite(count) ? count : 0), 0, limit);
    if (safeCount === 0) return [];

    const safeOrigin = Vec2.from(origin);
    const created: Particle[] = [];
    const speedMin = clamp(Number.isFinite(options?.speedMin) ? options!.speedMin! : 40, 0, 2000);
    const speedMax = clamp(
      Number.isFinite(options?.speedMax) ? options!.speedMax! : 240,
      speedMin,
      3000
    );
    const baseAngle = Number.isFinite(options?.baseAngle) ? options!.baseAngle! : 0;
    const spread = Number.isFinite(options?.spreadAngle) ? options!.spreadAngle! : Math.PI * 2;

    const totalAfter = this.particles.length + safeCount;
    if (totalAfter > limit) {
      const excess = totalAfter - limit;
      this.particles.splice(0, excess);
      this.recycledCount += excess;
    }

    for (let i = 0; i < safeCount; i++) {
      const angle = baseAngle + (Math.random() - 0.5) * spread;
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      const jitter = (Math.random() - 0.5) * 8;
      const p = this.createParticle({
        position: { x: safeOrigin.x + jitter, y: safeOrigin.y + jitter },
        velocity: { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed },
        radius: options?.radius ?? 4.5,
        mass: options?.mass ?? 0.25,
        life: options?.life ?? Infinity,
        color: options?.color ?? '#38BDF8',
      });
      this.particles.push(p);
      created.push(p);
    }
    return created;
  }

  burst(options: {
    position: { x: number; y: number };
    count?: number;
    speed?: number;
    color?: string;
    life?: number;
    radius?: number;
  }): Particle[] {
    const spd = clamp(Number.isFinite(options?.speed) ? options!.speed! : 120, 10, 2000);
    return this.spawnBurst(options?.position ?? { x: 0, y: 0 }, options?.count ?? 12, {
      speedMin: spd * 0.4,
      speedMax: spd,
      color: options?.color,
      life: options?.life,
      radius: options?.radius,
    });
  }

  clear(): void {
    this.particles = [];
    this.recycledCount = 0;
    this.grid.clear();
  }

  step(dt: number, rigidBodies: RigidBody[], linearDamping: number = 0.015): void {
    if (this.particles.length === 0) return;
    if (!Number.isFinite(dt) || dt <= 0) return;

    // 1. Rebuild spatial hash grid for fast particle-particle interactions
    this.grid.clear();
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      this.grid.insertPoint(p, p.position.x, p.position.y, p.pressureRadius);
    }

    // 2. Particle-particle pressure & collision impulses
    this.visitedPairs.clear();
    const pressureCoeff = Math.max(0, Number.isFinite(this.interactionPressure) ? this.interactionPressure : 0);
    const viscCoeff = Math.max(0, Number.isFinite(this.viscosity) ? this.viscosity : 0);

    this.grid.forEachCell((cellParticles) => {
      const len = cellParticles.length;
      for (let i = 0; i < len; i++) {
        const a = cellParticles[i];
        for (let j = i + 1; j < len; j++) {
          const b = cellParticles[j];
          const minId = a.id < b.id ? a.id : b.id;
          const maxId = a.id < b.id ? b.id : a.id;
          const pairKey = minId * 67108864 + maxId;
          if (this.visitedPairs.has(pairKey)) continue;
          this.visitedPairs.add(pairKey);

          const dx = b.position.x - a.position.x;
          const dy = b.position.y - a.position.y;
          const maxR = Math.max(a.pressureRadius, b.pressureRadius);
          const distSq = dx * dx + dy * dy;
          if (distSq >= maxR * maxR || distSq < 1e-8) continue;

          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;
          const invMassSum = a.invMass + b.invMass;
          if (invMassSum <= 0) continue;

          // Smooth SPH-like pressure repulsion within pressureRadius
          if (pressureCoeff > 0 && dist < maxR) {
            const q = 1 - dist / maxR;
            const maxPForce = 5000 * Math.min(a.mass, b.mass);
            const pForce = clamp(pressureCoeff * q * q, 0, maxPForce);
            a.force.x -= nx * pForce;
            a.force.y -= ny * pForce;
            b.force.x += nx * pForce;
            b.force.y += ny * pForce;

            // Momentum-conserving viscosity blending across differing particle masses
            if (viscCoeff > 0) {
              const rvx = b.velocity.x - a.velocity.x;
              const rvy = b.velocity.y - a.velocity.y;
              const factor = clamp(viscCoeff * q * 2, 0, 0.85);
              const wA = a.invMass / invMassSum;
              const wB = b.invMass / invMassSum;
              a.velocity.x += rvx * factor * wA;
              a.velocity.y += rvy * factor * wA;
              b.velocity.x -= rvx * factor * wB;
              b.velocity.y -= rvy * factor * wB;
            }
          }

          // Hard-sphere elastic collision inside radius sum
          const rSum = a.radius + b.radius;
          if (dist < rSum) {
            const pen = Math.min(rSum - dist, 15);
            const corr = pen / invMassSum;
            a.position.x -= nx * corr * a.invMass;
            a.position.y -= ny * corr * a.invMass;
            b.position.x += nx * corr * b.invMass;
            b.position.y += ny * corr * b.invMass;

            const rvx = b.velocity.x - a.velocity.x;
            const rvy = b.velocity.y - a.velocity.y;
            const vn = rvx * nx + rvy * ny;
            if (vn < 0) {
              const e = Math.abs(vn) < 18 ? 0 : Math.min(a.restitution, b.restitution);
              const maxImpulse = 2000 * Math.min(a.mass, b.mass);
              const rawImpulse = (-(1 + e) * vn) / invMassSum;
              const impulse = clamp(rawImpulse, 0, Math.max(40, maxImpulse));
              a.velocity.x -= nx * impulse * a.invMass;
              a.velocity.y -= ny * impulse * a.invMass;
              b.velocity.x += nx * impulse * b.invMass;
              b.velocity.y += ny * impulse * b.invMass;
            }
          }
        }
      }
    });

    // 3. Integrate particles & expire timed particles
    const safeDamp = Math.max(0, Number.isFinite(linearDamping) ? linearDamping : 0.015);
    const damp = Math.exp(-safeDamp * dt);
    const maxSpeed = 2500;
    let writeIdx = 0;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (Number.isFinite(p.life)) {
        p.life -= dt;
        if (p.life <= 0) {
          continue;
        }
      }
      if (!Number.isFinite(p.force.x)) p.force.x = 0;
      if (!Number.isFinite(p.force.y)) p.force.y = 0;
      p.velocity.x = (p.velocity.x + p.force.x * p.invMass * dt) * damp;
      p.velocity.y = (p.velocity.y + p.force.y * p.invMass * dt) * damp;
      if (!Number.isFinite(p.velocity.x)) p.velocity.x = 0;
      if (!Number.isFinite(p.velocity.y)) p.velocity.y = 0;
      const speed = p.velocity.len();
      if (speed > maxSpeed && speed > 1e-6) {
        p.velocity.scale(maxSpeed / speed);
      }
      p.position.x = clamp(p.position.x + p.velocity.x * dt, -50000, 50000);
      p.position.y = clamp(p.position.y + p.velocity.y * dt, -50000, 50000);
      p.force.set(0, 0);
      this.particles[writeIdx++] = p;
    }
    this.particles.length = writeIdx;

    if (this.particles.length === 0 || rigidBodies.length === 0) return;

    // 4. Collide particles against RigidBodies (spatial index for dense scenes)
    const useGridForBodies = this.particles.length > 64 && rigidBodies.length > 4;
    if (useGridForBodies) {
      this.grid.clear();
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        this.grid.insertPoint(p, p.position.x, p.position.y, p.radius);
      }
    }

    for (let bi = 0; bi < rigidBodies.length; bi++) {
      const body = rigidBodies[bi];
      if (body.isSensor) continue;

      const spanX = body.aabb.maxX - body.aabb.minX;
      const spanY = body.aabb.maxY - body.aabb.minY;
      const candidates =
        useGridForBodies && spanX <= 1200 && spanY <= 1200
          ? this.grid.queryAABBInto(body.aabb, this.queryBuf, this.querySeen)
          : this.particles;

      for (let pi = 0; pi < candidates.length; pi++) {
        const p = candidates[pi];
        if (p.position.x + p.radius < body.aabb.minX || p.position.x - p.radius > body.aabb.maxX) continue;
        if (p.position.y + p.radius < body.aabb.minY || p.position.y - p.radius > body.aabb.maxY) continue;

        let nx = 0;
        let ny = 0;
        let pen = 0;

        if (body.shape === 'circle') {
          const dx = p.position.x - body.position.x;
          const dy = p.position.y - body.position.y;
          const rSum = p.radius + body.radius;
          const dSq = dx * dx + dy * dy;
          if (dSq >= rSum * rSum) continue;
          const d = Math.sqrt(dSq);
          nx = d > 1e-6 ? dx / d : 0;
          ny = d > 1e-6 ? dy / d : -1;
          pen = rSum - d;
        } else if (body.shape === 'capsule' || body.shape === 'segment') {
          const p1 = body.shape === 'segment' ? body.segmentWorldP1 : body.capsuleWorldP1;
          const p2 = body.shape === 'segment' ? body.segmentWorldP2 : body.capsuleWorldP2;
          const abX = p2.x - p1.x;
          const abY = p2.y - p1.y;
          const abLenSq = abX * abX + abY * abY;
          const t =
            abLenSq > 1e-8
              ? clamp(((p.position.x - p1.x) * abX + (p.position.y - p1.y) * abY) / abLenSq, 0, 1)
              : 0;
          const cx = p1.x + abX * t;
          const cy = p1.y + abY * t;
          const dx = p.position.x - cx;
          const dy = p.position.y - cy;
          const rSum = p.radius + body.radius;
          const dSq = dx * dx + dy * dy;
          if (dSq >= rSum * rSum) continue;
          const d = Math.sqrt(dSq);
          if (d > 1e-6) {
            nx = dx / d;
            ny = dy / d;
          } else if (abLenSq > 1e-8) {
            const len = Math.sqrt(abLenSq);
            nx = -abY / len;
            ny = abX / len;
          } else {
            nx = 0;
            ny = -1;
          }
          pen = rSum - d;
        } else {
          const verts = body.localVertices;
          const norms = body.localNormals;
          if (verts.length < 3 || norms.length < verts.length) continue;

          const relX = p.position.x - body.position.x;
          const relY = p.position.y - body.position.y;
          const mc = body.rotationMatrix.c;
          const ms = body.rotationMatrix.s;
          const localX = mc * relX + ms * relY;
          const localY = -ms * relX + mc * relY;
          let maxSep = -Infinity;
          let bestFace = 0;
          let outside = false;
          for (let k = 0; k < verts.length; k++) {
            const sep =
              (localX - verts[k].x) * norms[k].x + (localY - verts[k].y) * norms[k].y;
            if (sep > p.radius) {
              outside = true;
              break;
            }
            if (sep > maxSep) {
              maxSep = sep;
              bestFace = k;
            }
          }
          if (outside || !norms[bestFace]) continue;

          if (maxSep <= 0) {
            const ln = norms[bestFace];
            const wnx = mc * ln.x - ms * ln.y;
            const wny = ms * ln.x + mc * ln.y;
            const wLen = Math.hypot(wnx, wny);
            nx = wLen > 1e-6 ? wnx / wLen : 0;
            ny = wLen > 1e-6 ? wny / wLen : -1;
            pen = p.radius - maxSep;
          } else {
            const v1 = verts[bestFace];
            const v2 = verts[(bestFace + 1) % verts.length];
            const ex = v2.x - v1.x;
            const ey = v2.y - v1.y;
            const t = clamp(
              ((localX - v1.x) * ex + (localY - v1.y) * ey) / Math.max(1e-8, ex * ex + ey * ey),
              0,
              1
            );
            const cx = v1.x + ex * t;
            const cy = v1.y + ey * t;
            const dx = localX - cx;
            const dy = localY - cy;
            const dSq = dx * dx + dy * dy;
            if (dSq >= p.radius * p.radius) continue;
            const d = Math.sqrt(dSq);
            const lnx = d > 1e-6 ? dx / d : norms[bestFace].x;
            const lny = d > 1e-6 ? dy / d : norms[bestFace].y;
            const wnx = mc * lnx - ms * lny;
            const wny = ms * lnx + mc * lny;
            const wLen = Math.hypot(wnx, wny);
            nx = wLen > 1e-6 ? wnx / wLen : 0;
            ny = wLen > 1e-6 ? wny / wLen : -1;
            pen = p.radius - d;
          }
        }

        if (pen <= 0) continue;
        const clampedPen = Math.min(pen, 20);
        p.position.x += nx * clampedPen;
        p.position.y += ny * clampedPen;

        const rBodyX = p.position.x - body.position.x;
        const rBodyY = p.position.y - body.position.y;
        const bvX = body.velocity.x - body.angularVelocity * rBodyY;
        const bvY = body.velocity.y + body.angularVelocity * rBodyX;
        const rvx = p.velocity.x - bvX;
        const rvy = p.velocity.y - bvY;
        const vn = rvx * nx + rvy * ny;

        if (vn < 0) {
          if (!body.isStatic && body.enableSleep && !body.isAwake && vn < -18) {
            body.wakeUp();
          }
          const e = Math.abs(vn) < 22 ? 0 : Math.max(p.restitution, body.restitution);
          const rCrossN = rBodyX * ny - rBodyY * nx;
          const denom = p.invMass + body.invMass + rCrossN * rCrossN * body.invInertia;
          const maxJ = Math.max(100, 2000 * p.mass);
          const rawJ = (-(1 + e) * vn) / Math.max(1e-8, denom);
          const j = clamp(rawJ, 0, maxJ);
          p.velocity.x += nx * j * p.invMass;
          p.velocity.y += ny * j * p.invMass;
          if (!body.isStatic) {
            body.applyImpulse({ x: -nx * j, y: -ny * j }, { x: rBodyX, y: rBodyY });
          }

          // Surface tangential friction
          const tx = -ny;
          const ty = nx;
          const vt = rvx * tx + rvy * ty;
          const mu = clamp(body.friction * 0.65, 0, 1.5);
          if (mu > 0 && Math.abs(vt) > 1e-4) {
            const rCrossT = rBodyX * ty - rBodyY * tx;
            const denomT = p.invMass + body.invMass + rCrossT * rCrossT * body.invInertia;
            const jt = clamp(-vt / Math.max(1e-8, denomT), -j * mu, j * mu);
            p.velocity.x += tx * jt * p.invMass;
            p.velocity.y += ty * jt * p.invMass;
            if (!body.isStatic) {
              body.applyImpulse({ x: -tx * jt, y: -ty * jt }, { x: rBodyX, y: rBodyY });
            }
          }
        }
      }
    }
  }
}
