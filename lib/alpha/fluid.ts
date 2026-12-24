import { SpatialHashGrid } from './collision';
import { AABB, IVec2, Vec2, clamp } from './math';
import type { World } from './world';

let nextFluidId = 1;

export interface FluidParticle {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ax: number;
  ay: number;
  mass: number;
  density: number;
  pressure: number;
  radius: number;
  color: string;
  life: number;
}

export interface FluidEmitterConfig {
  id?: string;
  x: number;
  y: number;
  direction?: IVec2;
  speed?: number;
  rate?: number;
  spread?: number;
  color?: string;
  life?: number;
  enabled?: boolean;
}

export interface FluidContainerConfig {
  id?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  restitution?: number;
  friction?: number;
  color?: string;
}

export interface FluidSimulatorConfig {
  enabled?: boolean;
  /** Maximum active fluid particles (default: Infinity / unlimited; <= 0 = unlimited) */
  maxParticles?: number;
  /** SPH smoothing kernel radius h in pixels (default: 26) */
  smoothingRadius?: number;
  /** Particle rest density rho_0 (default: 1.0) */
  restDensity?: number;
  /** Pressure stiffness constant k (default: 1800) */
  gasConstant?: number;
  /** Dynamic viscosity coefficient mu (default: 140) */
  viscosity?: number;
  /** Approximate surface tension cohesion strength (default: 0.35) */
  surfaceTension?: number;
  /** Per-particle mass (default: 1.0) */
  particleMass?: number;
  /** Visual & collision particle radius (default: 5.5) */
  particleRadius?: number;
  /** Boundary bounce restitution (default: 0.25) */
  boundaryRestitution?: number;
  /** Buoyancy force scale transferred to dynamic rigid bodies (default: 1.0) */
  buoyancyScale?: number;
  /** Internal SPH substeps per world step (default: 1) */
  subSteps?: number;
  /** Whether particles are bounded by world AlphaWindow bounds when no container matches (default: true) */
  useWindowBounds?: boolean;
}

export interface FluidStats {
  enabled: boolean;
  particleCount: number;
  maxParticles: number;
  emitterCount: number;
  containerCount: number;
  averageDensity: number;
  maxSpeed: number;
}

interface InternalEmitter {
  id: string;
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  speed: number;
  rate: number;
  spread: number;
  color: string;
  life: number;
  enabled: boolean;
  accumulator: number;
}

interface InternalContainer {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  restitution: number;
  friction: number;
  color: string;
}

/**
 * 2D Smoothed Particle Hydrodynamics (SPH) Fluid Simulator.
 *
 * Completely separate from ordinary decorative `ParticleSystem`.
 * Reuses `SpatialHashGrid` from `./collision` for O(N) neighbour searches.
 * Includes Poly6 density, Spiky pressure gradient, Viscosity Laplacian,
 * approximate surface tension cohesion, gravity, emitters, containers, and
 * bidirectional rigid-body <-> fluid interaction + buoyancy.
 */
export class FluidSimulator {
  enabled: boolean;
  maxParticles: number;
  smoothingRadius: number;
  restDensity: number;
  gasConstant: number;
  viscosity: number;
  surfaceTension: number;
  particleMass: number;
  particleRadius: number;
  boundaryRestitution: number;
  buoyancyScale: number;
  subSteps: number;
  useWindowBounds: boolean;

  readonly particles: FluidParticle[] = [];
  readonly emitters: InternalEmitter[] = [];
  readonly containers: InternalContainer[] = [];

  private grid: SpatialHashGrid<FluidParticle>;
  private queryOut: FluidParticle[] = [];
  private querySeen = new Set<FluidParticle>();
  private queryAABB: AABB = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  private avgDensity = 0;
  private maxSpeed = 0;

  // Cached SPH kernel normalization constants (2D)
  private h2 = 1;
  private poly6Norm = 1;
  private spikyGradNorm = 1;
  private viscLapNorm = 1;
  private cachedH = -1;

  constructor(config: FluidSimulatorConfig = {}) {
    this.enabled = config.enabled ?? true;
    const rawMax = config.maxParticles;
    this.maxParticles =
      rawMax === undefined || !Number.isFinite(rawMax) || rawMax <= 0
        ? Number.POSITIVE_INFINITY
        : Math.max(1, Math.floor(rawMax));
    this.smoothingRadius = Math.max(4, config.smoothingRadius ?? 26);
    this.restDensity = Math.max(0.05, config.restDensity ?? 1.0);
    this.gasConstant = Math.max(0, config.gasConstant ?? 1800);
    this.viscosity = Math.max(0, config.viscosity ?? 140);
    this.surfaceTension = Math.max(0, config.surfaceTension ?? 0.35);
    this.particleMass = Math.max(0.05, config.particleMass ?? 1.0);
    this.particleRadius = Math.max(1, config.particleRadius ?? 5.5);
    this.boundaryRestitution = clamp(config.boundaryRestitution ?? 0.25, 0, 1);
    this.buoyancyScale = Math.max(0, config.buoyancyScale ?? 1.0);
    this.subSteps = Math.max(1, Math.floor(config.subSteps ?? 1));
    this.useWindowBounds = config.useWindowBounds ?? true;

    this.grid = new SpatialHashGrid<FluidParticle>(this.smoothingRadius);
    this.refreshKernels();
  }

  private refreshKernels(): void {
    const h = Math.max(4, this.smoothingRadius);
    this.smoothingRadius = h;
    if (h === this.cachedH) return;
    this.cachedH = h;
    this.h2 = h * h;
    // 2D kernel constants scaled so restDensity ~1.0 at typical ~4-6 neighbors inside h
    this.poly6Norm = (4 / (Math.PI * Math.pow(h, 8))) * 1500;
    this.spikyGradNorm = (-30 / (Math.PI * Math.pow(h, 5))) * 60;
    this.viscLapNorm = (40 / (Math.PI * Math.pow(h, 5))) * 18;
    this.grid.setCellSize(h);
  }

  setMaxParticles(limit: number): void {
    this.maxParticles =
      !Number.isFinite(limit) || limit <= 0
        ? Number.POSITIVE_INFINITY
        : Math.max(1, Math.floor(limit));
    if (Number.isFinite(this.maxParticles) && this.particles.length > this.maxParticles) {
      this.particles.splice(0, this.particles.length - this.maxParticles);
    }
  }

  addParticle(
    x: number,
    y: number,
    vx = 0,
    vy = 0,
    options: { color?: string; radius?: number; mass?: number; life?: number } = {}
  ): FluidParticle | null {
    if (this.particles.length >= this.maxParticles) return null;
    const p: FluidParticle = {
      id: nextFluidId++,
      x: Number.isFinite(x) ? x : 0,
      y: Number.isFinite(y) ? y : 0,
      vx: Number.isFinite(vx) ? vx : 0,
      vy: Number.isFinite(vy) ? vy : 0,
      ax: 0,
      ay: 0,
      mass: options.mass ?? this.particleMass,
      density: this.restDensity,
      pressure: 0,
      radius: options.radius ?? this.particleRadius,
      color: options.color ?? '#38BDF8',
      life: options.life ?? 0,
    };
    this.particles.push(p);
    return p;
  }

  /** Spawn a rectangular block of SPH particles with slight jitter to avoid exact overlap. */
  spawnBlock(
    x: number,
    y: number,
    cols: number,
    rows: number,
    spacing?: number,
    color = '#38BDF8'
  ): FluidParticle[] {
    const gap = Math.max(this.particleRadius * 1.45, spacing ?? this.smoothingRadius * 0.52);
    const created: FluidParticle[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (this.particles.length >= this.maxParticles) return created;
        const jx = ((r * 7 + c * 13) % 5 - 2) * 0.25;
        const jy = ((r * 11 + c * 3) % 5 - 2) * 0.25;
        const p = this.addParticle(x + c * gap + jx, y + r * gap + jy, 0, 0, { color });
        if (p) created.push(p);
      }
    }
    return created;
  }

  addEmitter(config: FluidEmitterConfig): string {
    const id = config.id ?? `fluid_emit_${nextFluidId++}`;
    const dir = Vec2.normalize(config.direction ?? { x: 0, y: 1 });
    this.emitters.push({
      id,
      x: config.x,
      y: config.y,
      dirX: dir.x || 0,
      dirY: dir.y || (dir.x === 0 ? 1 : 0),
      speed: config.speed ?? 190,
      rate: Math.max(1, Number.isFinite(config.rate) ? config.rate! : 24),
      spread: Math.max(0, Number.isFinite(config.spread) ? config.spread! : 0.22),
      color: config.color ?? '#38BDF8',
      life: Math.max(0, config.life ?? 0),
      enabled: config.enabled ?? true,
      accumulator: 0,
    });
    return id;
  }

  removeEmitter(id: string): boolean {
    const idx = this.emitters.findIndex((e) => e.id === id);
    if (idx >= 0) {
      this.emitters.splice(idx, 1);
      return true;
    }
    return false;
  }

  addContainer(config: FluidContainerConfig): string {
    const id = config.id ?? `fluid_box_${nextFluidId++}`;
    this.containers.push({
      id,
      x: config.x,
      y: config.y,
      width: Math.max(40, config.width),
      height: Math.max(40, config.height),
      restitution: clamp(config.restitution ?? this.boundaryRestitution, 0, 0.95),
      friction: clamp(config.friction ?? 0.08, 0, 1),
      color: config.color ?? '#0EA5E9',
    });
    return id;
  }

  removeContainer(id: string): boolean {
    const idx = this.containers.findIndex((c) => c.id === id);
    if (idx >= 0) {
      this.containers.splice(idx, 1);
      return true;
    }
    return false;
  }

  /** Step SPH simulation using world gravity, containers, emitters, and rigid bodies. */
  step(dt: number, world: World, gravity: IVec2): void {
    if (!this.enabled || !Number.isFinite(dt) || dt <= 0) return;
    this.refreshKernels();

    const safeDt = Math.min(dt, 0.033);
    this.stepEmitters(safeDt);

    if (this.particles.length === 0) {
      this.avgDensity = 0;
      this.maxSpeed = 0;
      return;
    }

    const subDt = safeDt / this.subSteps;
    for (let s = 0; s < this.subSteps; s++) {
      this.stepSub(subDt, world, gravity);
    }

    // Expire temporary particles if configured
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      if (p.life > 0) {
        p.life -= safeDt;
        if (p.life <= 0) {
          this.particles.splice(i, 1);
        }
      }
    }
  }

  private stepEmitters(dt: number): void {
    for (const em of this.emitters) {
      if (!em.enabled) continue;
      em.accumulator += em.rate * dt;
      while (em.accumulator >= 1) {
        em.accumulator -= 1;
        if (this.particles.length >= this.maxParticles) break;
        const baseAngle = Math.atan2(em.dirY, em.dirX);
        const jitter = Math.sin((this.particles.length + nextFluidId) * 2.39996) * em.spread;
        const angle = baseAngle + jitter;
        this.addParticle(
          em.x + Math.cos(angle) * 4,
          em.y + Math.sin(angle) * 4,
          Math.cos(angle) * em.speed,
          Math.sin(angle) * em.speed,
          { color: em.color, life: em.life }
        );
      }
    }
  }

  private stepSub(dt: number, world: World, gravity: IVec2): void {
    const h = this.smoothingRadius;
    const h2 = this.h2;
    const n = this.particles.length;

    // 1. Rebuild spatial hash grid
    this.grid.clear();
    for (let i = 0; i < n; i++) {
      const p = this.particles[i];
      this.grid.insertPoint(p, p.x, p.y, 0);
    }

    // 2. Compute density (Poly6) and pressure (Tait/linear EOS)
    let densitySum = 0;
    for (let i = 0; i < n; i++) {
      const p = this.particles[i];
      this.queryAABB.minX = p.x - h;
      this.queryAABB.minY = p.y - h;
      this.queryAABB.maxX = p.x + h;
      this.queryAABB.maxY = p.y + h;
      const neighbors = this.grid.queryAABBInto(this.queryAABB, this.queryOut, this.querySeen);

      let rho = p.mass * this.poly6Norm * Math.pow(h2, 3) * 0.25;
      for (let j = 0; j < neighbors.length; j++) {
        const q = neighbors[j];
        if (q.id === p.id) continue;
        const dx = p.x - q.x;
        const dy = p.y - q.y;
        const r2 = dx * dx + dy * dy;
        if (r2 < h2) {
          const diff = h2 - r2;
          rho += q.mass * this.poly6Norm * diff * diff * diff;
        }
      }
      p.density = Math.max(0.05, rho);
      // Clamped non-negative pressure prevents particle clumping tensile instability
      p.pressure = Math.max(0, this.gasConstant * (p.density - this.restDensity));
      densitySum += p.density;
    }
    this.avgDensity = n > 0 ? densitySum / n : 0;

    // 3. Compute SPH pressure, viscosity, and surface tension accelerations
    for (let i = 0; i < n; i++) {
      const p = this.particles[i];
      this.queryAABB.minX = p.x - h;
      this.queryAABB.minY = p.y - h;
      this.queryAABB.maxX = p.x + h;
      this.queryAABB.maxY = p.y + h;
      const neighbors = this.grid.queryAABBInto(this.queryAABB, this.queryOut, this.querySeen);

      let fpx = 0;
      let fpy = 0;
      let fvx = 0;
      let fvy = 0;
      let fsx = 0;
      let fsy = 0;

      for (let j = 0; j < neighbors.length; j++) {
        const q = neighbors[j];
        if (q.id === p.id) continue;
        const dx = p.x - q.x;
        const dy = p.y - q.y;
        const r2 = dx * dx + dy * dy;
        if (r2 >= h2 || r2 < 1e-8) continue;

        const r = Math.sqrt(r2);
        const hr = h - r;
        const nx = dx / r;
        const ny = dy / r;

        // Pressure force (Spiky gradient)
        const pTerm = -q.mass * ((p.pressure + q.pressure) / (2 * q.density)) * this.spikyGradNorm * hr * hr;
        fpx += pTerm * nx;
        fpy += pTerm * ny;

        // Viscosity force (Laplacian)
        const vTerm = this.viscosity * q.mass * (1 / q.density) * this.viscLapNorm * hr;
        fvx += (q.vx - p.vx) * vTerm;
        fvy += (q.vy - p.vy) * vTerm;

        // Approximate surface tension cohesion (pulls gently toward neighbor center of mass)
        if (this.surfaceTension > 0 && r > p.radius * 1.15) {
          const coh = this.surfaceTension * q.mass * (1 - r / h) * 140;
          fsx -= nx * coh;
          fsy -= ny * coh;
        }
      }

      const invRho = 1 / p.density;
      p.ax = gravity.x + clamp((fpx + fvx + fsx) * invRho, -4200, 4200);
      p.ay = gravity.y + clamp((fpy + fvy + fsy) * invRho, -4200, 4200);
    }

    // 4. Integrate velocities & positions with velocity safety clamp
    const maxAllowedSpeed = 950;
    let peakSpeed = 0;
    for (let i = 0; i < n; i++) {
      const p = this.particles[i];
      p.vx = (p.vx + p.ax * dt) * 0.996;
      p.vy = (p.vy + p.ay * dt) * 0.996;

      const sp = Math.hypot(p.vx, p.vy);
      if (sp > maxAllowedSpeed) {
        const s = maxAllowedSpeed / sp;
        p.vx *= s;
        p.vy *= s;
      }
      if (sp > peakSpeed) peakSpeed = Math.min(sp, maxAllowedSpeed);

      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.maxSpeed = peakSpeed;

    // 5. Bidirectional rigid-body <-> fluid interaction + buoyancy
    this.resolveRigidBodyCoupling(world, gravity, dt);

    // 6. Enforce container & optional AlphaWindow boundaries
    this.resolveBoundaries(world);
  }

  private resolveRigidBodyCoupling(world: World, gravity: IVec2, dt: number): void {
    const bodies = world.rigidBodies;
    if (bodies.length === 0) return;

    const gravMag = Math.max(10, Math.hypot(gravity.x, gravity.y));
    const gravUpX = -gravity.x / gravMag;
    const gravUpY = -gravity.y / gravMag;

    for (let b = 0; b < bodies.length; b++) {
      const body = bodies[b];
      if (body.isSensor) continue;

      const aabb = body.aabb;
      const pad = this.particleRadius + 2;
      const minX = aabb.minX - pad;
      const maxX = aabb.maxX + pad;
      const minY = aabb.minY - pad;
      const maxY = aabb.maxY + pad;

      let contactCount = 0;
      let forceX = 0;
      let forceY = 0;

      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) continue;

        let nx = 0;
        let ny = 0;
        let pen = 0;

        if (body.shape === 'circle') {
          const dx = p.x - body.position.x;
          const dy = p.y - body.position.y;
          const dist = Math.hypot(dx, dy);
          const minDist = body.radius + p.radius;
          if (dist >= minDist) continue;
          if (dist > 1e-5) {
            nx = dx / dist;
            ny = dy / dist;
          } else {
            nx = 0;
            ny = -1;
          }
          pen = minDist - dist;
        } else {
          // Box / polygon / capsule fast local-box containment check
          const local = body.worldToLocal({ x: p.x, y: p.y });
          const hw =
            body.shape === 'box'
              ? body.width * 0.5
              : body.shape === 'capsule'
                ? body.capsuleLength * 0.5 + body.radius
                : Math.max(body.radius, (aabb.maxX - aabb.minX) * 0.48);
          const hh =
            body.shape === 'box'
              ? body.height * 0.5
              : body.shape === 'capsule'
                ? body.radius
                : Math.max(body.radius, (aabb.maxY - aabb.minY) * 0.48);
          const ox = hw + p.radius - Math.abs(local.x);
          const oy = hh + p.radius - Math.abs(local.y);
          if (ox <= 0 || oy <= 0) continue;

          if (ox < oy) {
            pen = ox;
            const lnx = local.x >= 0 ? 1 : -1;
            const wn = Vec2.rotate({ x: lnx, y: 0 }, body.angle);
            nx = wn.x;
            ny = wn.y;
          } else {
            pen = oy;
            const lny = local.y >= 0 ? 1 : -1;
            const wn = Vec2.rotate({ x: 0, y: lny }, body.angle);
            nx = wn.x;
            ny = wn.y;
          }
        }

        // Push particle out of body surface
        p.x += nx * pen;
        p.y += ny * pen;

        const rvx = p.vx - body.velocity.x;
        const rvy = p.vy - body.velocity.y;
        const vn = rvx * nx + rvy * ny;
        if (vn < 0) {
          const bounce = 0.25;
          const j = -(1 + bounce) * vn;
          p.vx += nx * j;
          p.vy += ny * j;

          if (!body.isStatic) {
            // Equal & opposite impulse transfer scaled for fluid mass ratio
            const transfer = clamp((p.mass * 0.35) / Math.max(0.25, body.mass), 0.002, 0.35);
            forceX -= nx * j * transfer / Math.max(1e-4, dt);
            forceY -= ny * j * transfer / Math.max(1e-4, dt);
          }
        }
        contactCount++;
      }

      // Apply buoyancy + drag feedback on dynamic rigid bodies immersed in fluid
      if (!body.isStatic && contactCount > 0 && this.buoyancyScale > 0) {
        const buoyMag = contactCount * this.particleMass * gravMag * 0.16 * this.buoyancyScale;
        const dragScale = clamp(contactCount * 0.06, 0, 0.65);
        body.applyForce({
          x: clamp(forceX + gravUpX * buoyMag - body.velocity.x * dragScale * body.mass, -12000, 12000),
          y: clamp(forceY + gravUpY * buoyMag - body.velocity.y * dragScale * body.mass, -12000, 12000),
        });
      }
    }
  }

  private resolveBoundaries(world: World): void {
    const win = this.useWindowBounds ? world.windows[0] : null;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const r = p.radius;

      // Prefer explicit fluid containers when configured
      if (this.containers.length > 0) {
        let best = this.containers[0];
        let bestDist = Infinity;
        for (let c = 0; c < this.containers.length; c++) {
          const box = this.containers[c];
          const cx = box.x + box.width * 0.5;
          const cy = box.y + box.height * 0.5;
          const d = Math.hypot(p.x - cx, p.y - cy);
          if (d < bestDist) {
            bestDist = d;
            best = box;
          }
        }
        const left = best.x + r;
        const right = best.x + best.width - r;
        const top = best.y + r;
        const bottom = best.y + best.height - r;

        if (p.x < left) {
          p.x = left;
          if (p.vx < 0) p.vx = -p.vx * best.restitution;
          p.vy *= 1 - best.friction;
        } else if (p.x > right) {
          p.x = right;
          if (p.vx > 0) p.vx = -p.vx * best.restitution;
          p.vy *= 1 - best.friction;
        }
        if (p.y < top) {
          p.y = top;
          if (p.vy < 0) p.vy = -p.vy * best.restitution;
          p.vx *= 1 - best.friction;
        } else if (p.y > bottom) {
          p.y = bottom;
          if (p.vy > 0) p.vy = -p.vy * best.restitution;
          p.vx *= 1 - best.friction;
        }
        continue;
      }

      if (win && win.wallMode !== 'open') {
        const left = win.x + r;
        const right = win.x + win.width - r;
        const top = win.y + r;
        const bottom = win.y + win.height - r;
        if (p.x < left) {
          p.x = left;
          if (p.vx < 0) p.vx = -p.vx * this.boundaryRestitution;
        } else if (p.x > right) {
          p.x = right;
          if (p.vx > 0) p.vx = -p.vx * this.boundaryRestitution;
        }
        if (p.y < top) {
          p.y = top;
          if (p.vy < 0) p.vy = -p.vy * this.boundaryRestitution;
        } else if (p.y > bottom) {
          p.y = bottom;
          if (p.vy > 0) p.vy = -p.vy * this.boundaryRestitution;
        }
      }
    }
  }

  getStats(): FluidStats {
    return {
      enabled: this.enabled,
      particleCount: this.particles.length,
      maxParticles: this.maxParticles,
      emitterCount: this.emitters.length,
      containerCount: this.containers.length,
      averageDensity: this.avgDensity,
      maxSpeed: this.maxSpeed,
    };
  }

  clearParticles(): void {
    this.particles.length = 0;
    this.avgDensity = 0;
    this.maxSpeed = 0;
  }

  clear(): void {
    this.clearParticles();
    this.emitters.length = 0;
    this.containers.length = 0;
    this.grid.clear();
  }
}
