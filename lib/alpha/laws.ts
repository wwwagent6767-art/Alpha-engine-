import { Vec2, clamp } from './math';
import type {
  FluidRegionConfig,
  ForceFieldConfig,
  Law,
  PhysicsContext,
} from './types';

export function createLaw(law: Law): Law {
  return {
    priority: 0,
    ...law,
  };
}

/**
 * Standard directional gravity law (F = m * g), respecting per-body gravityScale and per-window overrides.
 */
export function createGravityLaw(gx: number = 0, gy: number = 480): Law {
  const params = { gx, gy };
  return {
    id: 'gravity',
    name: 'Uniform Gravity',
    description: 'Applies directional gravitational acceleration F = m * g to rigid bodies, soft bodies, and particles.',
    enabled: true,
    priority: 10,
    params,
    applyForces(ctx: PhysicsContext) {
      const baseGx = clamp(Number(params.gx) || 0, -20000, 20000);
      const baseGy = clamp(Number(params.gy) || 0, -20000, 20000);

      for (const body of ctx.rigidBodies) {
        if (body.isStatic || (body.enableSleep && !body.isAwake) || body.gravityScale === 0 || body.mass <= 0) continue;
        let gxVal = baseGx;
        let gyVal = baseGy;
        if (body.windowId) {
          const win = ctx.windows.find((w) => w.id === body.windowId);
          if (win?.gravityOverride) {
            gxVal = clamp(Number(win.gravityOverride.x) || 0, -20000, 20000);
            gyVal = clamp(Number(win.gravityOverride.y) || 0, -20000, 20000);
          }
        }
        const gScale = clamp(body.gravityScale, -100, 100);
        body.applyForce({
          x: gxVal * body.mass * gScale,
          y: gyVal * body.mass * gScale,
        });
      }

      for (const soft of ctx.softBodies) {
        let gxVal = baseGx;
        let gyVal = baseGy;
        if (soft.windowId) {
          const win = ctx.windows.find((w) => w.id === soft.windowId);
          if (win?.gravityOverride) {
            gxVal = clamp(Number(win.gravityOverride.x) || 0, -20000, 20000);
            gyVal = clamp(Number(win.gravityOverride.y) || 0, -20000, 20000);
          }
        }
        for (const node of soft.nodes) {
          if (node.pinned || node.mass <= 0) continue;
          node.force.x += clamp(gxVal * node.mass, -1e5, 1e5);
          node.force.y += clamp(gyVal * node.mass, -1e5, 1e5);
        }
      }

      for (const p of ctx.particles.particles) {
        if (p.mass <= 0) continue;
        p.force.x += clamp(baseGx * p.mass, -1e4, 1e4);
        p.force.y += clamp(baseGy * p.mass, -1e4, 1e4);
      }
    },
  };
}

/**
 * Newtonian pairwise universal gravitation (F = G * m1 * m2 / r^2) with Plummer softening.
 */
export function createOrbitalGravityLaw(G: number = 18000, softening: number = 35): Law {
  const params = { G, softening };
  return {
    id: 'orbital_gravity',
    name: 'N-Body Orbital Gravity',
    description: 'Newtonian inverse-square attraction between all massive rigid bodies.',
    enabled: false,
    priority: 12,
    params,
    applyForces(ctx: PhysicsContext) {
      const gConst = clamp(Number(params.G) || 0, 0, 1e8);
      const softSq = Math.max(100, (Number(params.softening) || 35) ** 2);
      const bodies = ctx.rigidBodies;

      for (let i = 0; i < bodies.length; i++) {
        const a = bodies[i];
        const rawMa = a.isStatic ? Number(a.userData.orbitalMass ?? 80) : a.mass;
        const mA = Number.isFinite(rawMa) && rawMa > 0 ? clamp(rawMa, 0.05, 1e6) : 0;
        if (mA <= 0) continue;

        for (let j = i + 1; j < bodies.length; j++) {
          const b = bodies[j];
          const rawMb = b.isStatic ? Number(b.userData.orbitalMass ?? 80) : b.mass;
          const mB = Number.isFinite(rawMb) && rawMb > 0 ? clamp(rawMb, 0.05, 1e6) : 0;
          if (mB <= 0) continue;

          const dx = b.position.x - a.position.x;
          const dy = b.position.y - a.position.y;
          const distSq = dx * dx + dy * dy + softSq;
          const dist = Math.sqrt(distSq);
          if (dist < 1e-4) continue;

          const rawFMag = (gConst * mA * mB) / distSq;
          const maxFMag = 50000 * Math.min(mA, mB);
          const fMag = Math.min(rawFMag, maxFMag);
          const fx = (dx / dist) * fMag;
          const fy = (dy / dist) * fMag;

          if (!a.isStatic && Number.isFinite(fx) && Number.isFinite(fy)) a.applyForce({ x: fx, y: fy });
          if (!b.isStatic && Number.isFinite(fx) && Number.isFinite(fy)) b.applyForce({ x: -fx, y: -fy });
        }

        // Attract soft bodies & particles toward massive rigid bodies
        for (const soft of ctx.softBodies) {
          for (const node of soft.nodes) {
            if (node.pinned || node.mass <= 0) continue;
            const dx = a.position.x - node.position.x;
            const dy = a.position.y - node.position.y;
            const distSq = dx * dx + dy * dy + softSq;
            const dist = Math.sqrt(distSq);
            if (dist < 1e-4) continue;
            const rawFMag = (gConst * mA * node.mass) / distSq;
            const fMag = Math.min(rawFMag, 25000 * node.mass);
            node.force.x += (dx / dist) * fMag;
            node.force.y += (dy / dist) * fMag;
          }
        }

        for (const p of ctx.particles.particles) {
          if (p.mass <= 0) continue;
          const dx = a.position.x - p.position.x;
          const dy = a.position.y - p.position.y;
          const distSq = dx * dx + dy * dy + softSq;
          const dist = Math.sqrt(distSq);
          if (dist < 1e-4) continue;
          const rawFMag = (gConst * mA * p.mass) / distSq;
          const fMag = Math.min(rawFMag, 25000 * p.mass);
          p.force.x += (dx / dist) * fMag;
          p.force.y += (dy / dist) * fMag;
        }
      }
    },
  };
}

/**
 * Global aerodynamic drag & surface friction scaling law (unconditionally non-inverting).
 */
export function createFrictionAndDragLaw(
  airDrag: number = 0.015,
  angularDrag: number = 0.02,
  frictionMultiplier: number = 1.0
): Law {
  const params = { airDrag, angularDrag, frictionMultiplier };
  return {
    id: 'friction_drag',
    name: 'Friction & Air Drag',
    description: 'Applies linear/angular aerodynamic drag forces and scales surface friction.',
    enabled: true,
    priority: 20,
    params,
    applyForces(ctx: PhysicsContext) {
      const linDrag = clamp(Number(params.airDrag) || 0, 0, 5);
      const angDrag = clamp(Number(params.angularDrag) || 0, 0, 10);
      const safeDt = Math.max(1e-4, ctx.dt);

      for (const body of ctx.rigidBodies) {
        if (body.isStatic || (body.enableSleep && !body.isAwake)) continue;

        // Quadratic air resistance for high-speed bodies with non-inverting velocity clamp
        const speed = body.velocity.len();
        if (speed > 1e-4 && linDrag > 0) {
          const maxDragForce = (body.mass * speed) / safeDt * 0.45;
          const qForce = Math.min(maxDragForce, linDrag * 0.004 * speed * speed * body.mass);
          const fx = -(body.velocity.x / speed) * qForce;
          const fy = -(body.velocity.y / speed) * qForce;
          body.applyForce({ x: fx, y: fy });
        }

        const angSpeed = Math.abs(body.angularVelocity);
        if (angSpeed > 1e-4 && angDrag > 0 && !body.fixedRotation) {
          const maxDragTorque = (body.inertia * angSpeed) / safeDt * 0.45;
          const qTorque = Math.min(maxDragTorque, angDrag * 0.002 * angSpeed * angSpeed * body.inertia);
          body.applyTorque(-Math.sign(body.angularVelocity) * qTorque);
        }
      }
    },
  };
}

/**
 * Hard speed & angular velocity limit law (analogous to c / terminal velocity cap).
 */
export function createSpeedLimitLaw(
  maxLinearSpeed: number = 1600,
  maxAngularSpeed: number = 22
): Law {
  const params = { maxLinearSpeed, maxAngularSpeed };
  return {
    id: 'speed_limit',
    name: 'Speed Limit Law',
    description: 'Clamps maximum linear speed and angular velocity across all dynamic entities.',
    enabled: true,
    priority: 90,
    params,
    postIntegrate(ctx: PhysicsContext) {
      const maxV = clamp(Number(params.maxLinearSpeed) || 1600, 10, 50000);
      const maxW = clamp(Number(params.maxAngularSpeed) || 22, 0.5, 1000);

      for (const body of ctx.rigidBodies) {
        if (body.isStatic) continue;
        if (!Number.isFinite(body.velocity.x) || !Number.isFinite(body.velocity.y)) {
          body.velocity.set(0, 0);
        }
        const speed = body.velocity.len();
        if (speed > maxV && speed > 1e-6) {
          body.velocity.scale(maxV / speed);
        }
        const w = Number.isFinite(body.angularVelocity) ? body.angularVelocity : 0;
        body.angularVelocity = clamp(w, -maxW, maxW);
      }

      for (const soft of ctx.softBodies) {
        for (const node of soft.nodes) {
          if (node.pinned) continue;
          if (!Number.isFinite(node.velocity.x) || !Number.isFinite(node.velocity.y)) {
            node.velocity.set(0, 0);
          }
          const speed = node.velocity.len();
          if (speed > maxV && speed > 1e-6) {
            node.velocity.scale(maxV / speed);
          }
        }
      }

      for (const p of ctx.particles.particles) {
        if (!Number.isFinite(p.velocity.x) || !Number.isFinite(p.velocity.y)) {
          p.velocity.set(0, 0);
        }
        const speed = p.velocity.len();
        if (speed > maxV && speed > 1e-6) {
          p.velocity.scale(maxV / speed);
        }
      }
    },
  };
}

/**
 * Hydrostatic pressure, buoyancy, and ambient soft-body pressure multiplier law.
 */
export function createPressureAndBuoyancyLaw(ambientPressureScale: number = 1.0): Law {
  const params = { ambientPressureScale };
  return {
    id: 'pressure_buoyancy',
    name: 'Pressure & Buoyancy',
    description: 'Applies hydrostatic buoyancy inside FluidRegions and scales soft-body internal gas pressure.',
    enabled: true,
    priority: 30,
    params,
    applyForces(ctx: PhysicsContext) {
      const gravityLaw = ctx.world.getLaw('gravity');
      const gy = gravityLaw?.enabled ? clamp(Number(gravityLaw.params?.gy) || 480, -20000, 20000) : 480;
      const gx = gravityLaw?.enabled ? clamp(Number(gravityLaw.params?.gx) || 0, -20000, 20000) : 0;
      const safeDt = Math.max(1e-4, ctx.dt);

      for (const region of ctx.world.fluidRegions) {
        const flowX = Number.isFinite(region.flowVelocity?.x) ? region.flowVelocity!.x : 0;
        const flowY = Number.isFinite(region.flowVelocity?.y) ? region.flowVelocity!.y : 0;
        const rDensity = clamp(Number(region.density) || 0, 0, 50);
        const rViscosity = clamp(Number(region.viscosity) || 0, 0, 20);
        const pScale = clamp(Number(region.pressureScale) || 1.0, 0, 10);
        const rRight = region.x + region.width;
        const rBottom = region.y + region.height;

        // Rigid body buoyancy proportional to submerged AABB fraction
        for (const body of ctx.rigidBodies) {
          if (body.isStatic || (body.enableSleep && !body.isAwake) || body.mass <= 0) continue;
          const overlapX = Math.max(
            0,
            Math.min(body.aabb.maxX, rRight) - Math.max(body.aabb.minX, region.x)
          );
          const overlapY = Math.max(
            0,
            Math.min(body.aabb.maxY, rBottom) - Math.max(body.aabb.minY, region.y)
          );
          const overlapArea = overlapX * overlapY;
          if (overlapArea <= 0) continue;

          const bodyBoxArea = Math.max(
            1,
            (body.aabb.maxX - body.aabb.minX) * (body.aabb.maxY - body.aabb.minY)
          );
          const submergedRatio = clamp(overlapArea / bodyBoxArea, 0, 1);

          // Buoyant force F_b = -rho_fluid * V_submerged * g
          const displacedMass = (body.area * 0.0025) * rDensity * submergedRatio;
          const maxBuoyantAcc = 5000;
          const fbX = clamp(-gx * displacedMass * pScale, -maxBuoyantAcc * body.mass, maxBuoyantAcc * body.mass);
          const fbY = clamp(-gy * displacedMass * pScale, -maxBuoyantAcc * body.mass, maxBuoyantAcc * body.mass);
          body.applyForce({ x: fbX, y: fbY });

          // Viscous fluid drag + flow current (non-inverting)
          const relVx = flowX - body.velocity.x;
          const relVy = flowY - body.velocity.y;
          const relSpeed = Math.hypot(relVx, relVy);
          if (relSpeed > 1e-4 && rViscosity > 0) {
            const maxViscForce = (body.mass * relSpeed) / safeDt * 0.45;
            const viscMag = Math.min(maxViscForce, rViscosity * submergedRatio * body.mass * relSpeed);
            body.applyForce({
              x: (relVx / relSpeed) * viscMag,
              y: (relVy / relSpeed) * viscMag,
            });
          }

          if (Math.abs(body.angularVelocity) > 1e-4 && body.inertia > 0) {
            const maxViscTorque = (body.inertia * Math.abs(body.angularVelocity)) / safeDt * 0.45;
            const torqueMag = Math.min(
              maxViscTorque,
              Math.abs(body.angularVelocity) * rViscosity * submergedRatio * body.inertia * 0.4
            );
            body.applyTorque(-Math.sign(body.angularVelocity) * torqueMag);
          }
        }

        // Soft body nodes inside fluid
        for (const soft of ctx.softBodies) {
          for (const node of soft.nodes) {
            if (node.pinned || node.mass <= 0) continue;
            if (
              node.position.x >= region.x &&
              node.position.x <= rRight &&
              node.position.y >= region.y &&
              node.position.y <= rBottom
            ) {
              const depthRatio = clamp((node.position.y - region.y) / Math.max(1, region.height), 0, 1);
              const buoyancy = rDensity * (1 + depthRatio * 0.25) * node.mass * pScale;
              const maxBuoyantAcc = 5000;
              node.force.x += clamp(-gx * buoyancy, -maxBuoyantAcc * node.mass, maxBuoyantAcc * node.mass);
              node.force.y += clamp(-gy * buoyancy, -maxBuoyantAcc * node.mass, maxBuoyantAcc * node.mass);

              const relVx = flowX - node.velocity.x;
              const relVy = flowY - node.velocity.y;
              const relSpeed = Math.hypot(relVx, relVy);
              if (relSpeed > 1e-4) {
                const maxF = (node.mass * relSpeed) / safeDt * 0.45;
                const vMag = Math.min(maxF, rViscosity * node.mass * relSpeed);
                node.force.x += (relVx / relSpeed) * vMag;
                node.force.y += (relVy / relSpeed) * vMag;
              }
            }
          }
        }

        // Particles inside fluid
        for (const p of ctx.particles.particles) {
          if (p.mass <= 0) continue;
          if (
            p.position.x >= region.x &&
            p.position.x <= rRight &&
            p.position.y >= region.y &&
            p.position.y <= rBottom
          ) {
            const buoyancy = rDensity * 0.9 * p.mass;
            p.force.x += clamp(-gx * buoyancy, -5000 * p.mass, 5000 * p.mass);
            p.force.y += clamp(-gy * buoyancy, -5000 * p.mass, 5000 * p.mass);

            const relVx = flowX - p.velocity.x;
            const relVy = flowY - p.velocity.y;
            const relSpeed = Math.hypot(relVx, relVy);
            if (relSpeed > 1e-4) {
              const maxF = (p.mass * relSpeed) / safeDt * 0.45;
              const vMag = Math.min(maxF, rViscosity * p.mass * relSpeed);
              p.force.x += (relVx / relSpeed) * vMag;
              p.force.y += (relVy / relSpeed) * vMag;
            }
          }
        }
      }
    },
  };
}

/**
 * Applies all active ForceFields (radial attractors, vortices, directional wind/thruster zones).
 */
export function createForceFieldLaw(): Law {
  return {
    id: 'force_fields',
    name: 'Force Fields',
    description: 'Evaluates radial, vortex, directional, and drag ForceFields on bodies and particles.',
    enabled: true,
    priority: 25,
    applyForces(ctx: PhysicsContext) {
      const safeDt = Math.max(1e-4, ctx.dt);

      for (const field of ctx.world.forceFields) {
        if (field.enabled === false) continue;
        const rMax = Math.max(8, Number(field.radius) || 100);
        const rMaxSq = rMax * rMax;
        const strength = clamp(Number(field.strength) || 0, -1e6, 1e6);

        const computeFieldForce = (pos: Vec2, vel: Vec2, mass: number): Vec2 | null => {
          if (mass <= 0) return null;
          const dx = field.position.x - pos.x;
          const dy = field.position.y - pos.y;
          const dSq = dx * dx + dy * dy;
          if (dSq > rMaxSq) return null;

          const dist = Math.max(6, Math.sqrt(dSq));
          const falloffPow = field.falloff ?? 1;
          const normDist = clamp(dist / rMax, 0, 1);
          const attenuation =
            falloffPow === 0 ? 1 : falloffPow === 1 ? 1 - normDist : (1 - normDist) ** 2;

          const maxFieldAcc = 20000;
          const maxForce = maxFieldAcc * mass;

          if (field.type === 'radial') {
            const rawF = strength * attenuation * mass;
            const f = clamp(rawF, -maxForce, maxForce);
            return new Vec2((dx / dist) * f, (dy / dist) * f);
          }
          if (field.type === 'vortex') {
            const tx = -dy / dist;
            const ty = dx / dist;
            const rawF = strength * attenuation * mass;
            const f = clamp(rawF, -maxForce, maxForce);
            return new Vec2(tx * f + (dx / dist) * f * 0.2, ty * f + (dy / dist) * f * 0.2);
          }
          if (field.type === 'directional') {
            const rawDir = field.direction ?? { x: 1, y: 0 };
            const dir = Vec2.normalize(rawDir);
            if (dir.lenSq() < 1e-4) dir.set(1, 0);
            const rawF = strength * attenuation * mass;
            const f = clamp(rawF, -maxForce, maxForce);
            return new Vec2(dir.x * f, dir.y * f);
          }
          // drag field
          const speed = vel.len();
          if (speed < 1e-4) return null;
          const maxDForce = (mass * speed) / safeDt * 0.45;
          const rawDForce = Math.abs(strength) * attenuation * mass * 0.02 * speed;
          const fMag = Math.min(maxDForce, rawDForce);
          return new Vec2(-(vel.x / speed) * fMag, -(vel.y / speed) * fMag);
        };

        for (const body of ctx.rigidBodies) {
          if (body.isStatic) continue;
          const f = computeFieldForce(body.position, body.velocity, body.mass);
          if (f) body.applyForce(f);
        }

        for (const soft of ctx.softBodies) {
          for (const node of soft.nodes) {
            if (node.pinned) continue;
            const f = computeFieldForce(node.position, node.velocity, node.mass);
            if (f) {
              node.force.x += f.x;
              node.force.y += f.y;
            }
          }
        }

        for (const p of ctx.particles.particles) {
          const f = computeFieldForce(p.position, p.velocity, p.mass);
          if (f) {
            p.force.x += f.x;
            p.force.y += f.y;
          }
        }
      }
    },
  };
}

/**
 * Enforces AlphaWindow boundaries across all entities.
 */
export function createWindowBoundaryLaw(): Law {
  return {
    id: 'window_boundary',
    name: 'Window Boundaries',
    description: 'Enforces solid bounce, toroidal wrap, or open boundaries on AlphaWindow chambers.',
    enabled: true,
    priority: 100,
    postIntegrate(ctx: PhysicsContext) {
      if (ctx.windows.length === 0) return;

      for (const body of ctx.rigidBodies) {
        const win = body.windowId
          ? ctx.windows.find((w) => w.id === body.windowId)
          : ctx.windows[0];
        if (win) win.enforceRigidBody(body);
      }

      for (const soft of ctx.softBodies) {
        const win = soft.windowId
          ? ctx.windows.find((w) => w.id === soft.windowId)
          : ctx.windows[0];
        if (win) win.enforceSoftBody(soft);
      }

      const defaultWin = ctx.windows[0];
      if (defaultWin) {
        for (const p of ctx.particles.particles) {
          defaultWin.enforceParticle(p);
        }
      }
    },
  };
}

/**
 * Aerodynamic Lift Law (F_L = 0.5 * C_L * rho * v^2 * Area).
 * Generates lift force perpendicular to velocity, with angle-of-attack dependence.
 */
export function createLiftLaw(
  liftCoefficient: number = 0.85,
  airDensity: number = 0.0012,
  stallAngleRad: number = 0.35
): Law {
  const params = { liftCoefficient, airDensity, stallAngleRad };
  return {
    id: 'aerodynamic_lift',
    name: 'Aerodynamic Lift',
    description: 'Generates lift perpendicular to body velocity based on angle of attack and relative airspeed.',
    enabled: true,
    priority: 22,
    params,
    applyForces(ctx: PhysicsContext) {
      const cL = clamp(Number(params.liftCoefficient) || 0.85, 0, 20);
      const rho = clamp(Number(params.airDensity) || 0.0012, 0, 0.05);
      const stallAngle = clamp(Number(params.stallAngleRad) || 0.35, 0.05, 1.5);
      if (cL <= 0 || rho <= 0) return;

      for (const body of ctx.rigidBodies) {
        if (body.isStatic || body.mass <= 0) continue;
        const speedSq = body.velocity.lenSq();
        if (speedSq < 100) continue; // Minimum speed threshold (10 px/s)
        const speed = clamp(Math.sqrt(speedSq), 10, 3000);

        // Flight vector angle
        const flightAngle = Math.atan2(body.velocity.y, body.velocity.x);
        const rawAlpha = body.angle - flightAngle;
        if (!Number.isFinite(rawAlpha)) continue;
        const alpha = Math.atan2(Math.sin(rawAlpha), Math.cos(rawAlpha));

        // Lift curve with stall drop-off
        let effectiveCL = Math.sin(2 * alpha);
        if (Math.abs(alpha) > stallAngle) {
          effectiveCL *= Math.exp(-(Math.abs(alpha) - stallAngle) * 3);
        }

        const area = clamp(body.area, 20, 50000);
        const rawLiftMag = 0.5 * rho * speed * speed * area * cL * effectiveCL;
        const maxLiftMag = 10000 * body.mass;
        const liftMag = clamp(rawLiftMag, -maxLiftMag, maxLiftMag);

        // Perpendicular unit vector (-vy / speed, vx / speed)
        const perpX = -body.velocity.y / speed;
        const perpY = body.velocity.x / speed;

        body.applyForce({
          x: perpX * liftMag,
          y: perpY * liftMag,
        });
      }
    },
  };
}

/**
 * Magnus Effect Law (F_M = S * omega x v).
 * Curved trajectory generated by spinning bodies moving through fluid/air.
 */
export function createMagnusLaw(magnusScale: number = 0.0035): Law {
  const params = { magnusScale };
  return {
    id: 'magnus_effect',
    name: 'Magnus Effect',
    description: 'Generates sideways trajectory curve on spinning bodies moving through the medium.',
    enabled: true,
    priority: 23,
    params,
    applyForces(ctx: PhysicsContext) {
      const s = clamp(Number(params.magnusScale) || 0, -0.5, 0.5);
      if (s === 0) return;

      for (const body of ctx.rigidBodies) {
        if (body.isStatic || body.mass <= 0 || Math.abs(body.angularVelocity) < 0.05) continue;
        const speed = clamp(body.velocity.len(), 5, 3000);
        const w = clamp(body.angularVelocity, -50, 50);

        const maxMag = 8000 * body.mass;
        const fx = clamp(-body.velocity.y * w * s * body.mass, -maxMag, maxMag);
        const fy = clamp(body.velocity.x * w * s * body.mass, -maxMag, maxMag);

        body.applyForce({ x: fx, y: fy });
      }
    },
  };
}

/**
 * Aerodynamic Pitch Alignment Law.
 * Weather-vaning aerodynamic torque aligning body angle with the current flight direction.
 */
export function createAerodynamicPitchLaw(
  alignmentRate: number = 4.5,
  pitchDamping: number = 0.25,
  speedThreshold: number = 25
): Law {
  const params = { alignmentRate, pitchDamping, speedThreshold };
  return {
    id: 'aerodynamic_pitch',
    name: 'Aerodynamic Pitch Alignment',
    description: 'Weather-vaning aerodynamic torque aligning body angle with the current flight direction.',
    enabled: true,
    priority: 24,
    params,
    applyForces(ctx: PhysicsContext) {
      const rate = clamp(Number(params.alignmentRate) || 4.5, 0, 50);
      const damping = clamp(Number(params.pitchDamping) || 0.25, 0, 10);
      const minSpeed = clamp(Number(params.speedThreshold) || 25, 5, 500);
      if (rate <= 0) return;

      for (const body of ctx.rigidBodies) {
        if (body.isStatic || body.fixedRotation || body.inertia <= 0) continue;
        if (body.userData?.aerodynamicPitch === false) continue;

        const speed = body.velocity.len();
        if (speed < minSpeed) continue;

        const targetAngle = Math.atan2(body.velocity.y, body.velocity.x);
        const rawDiff = targetAngle - body.angle;
        if (!Number.isFinite(rawDiff)) continue;
        const diff = Math.atan2(Math.sin(rawDiff), Math.cos(rawDiff));

        const speedFactor = Math.min(2.5, speed / 120);
        const rawTorque = diff * rate * body.inertia * speedFactor - body.angularVelocity * damping * body.inertia;
        const torque = clamp(rawTorque, -1e6, 1e6);
        body.applyTorque(torque);
      }
    },
  };
}

/**
 * Wind & Gust Turbulence Law (time-varying wind + spatial eddies across rigid bodies, soft bodies, and particles).
 */
export function createWindAndTurbulenceLaw(
  windX: number = 95,
  windY: number = 0,
  gustAmplitude: number = 55,
  frequency: number = 1.6
): Law {
  const params = { windX, windY, gustAmplitude, frequency };
  return {
    id: 'wind_turbulence',
    name: 'Wind & Gust Turbulence',
    description: 'Applies directional wind gusts and spatial eddies to rigid bodies, soft bodies, and particles.',
    enabled: true,
    priority: 26,
    params,
    applyForces(ctx: PhysicsContext) {
      const wx = clamp(Number(params.windX) || 0, -2000, 2000);
      const wy = clamp(Number(params.windY) || 0, -2000, 2000);
      const amp = clamp(Number(params.gustAmplitude) || 0, 0, 1000);
      const freq = clamp(Number(params.frequency) || 1.6, 0.01, 20);
      const t = Number.isFinite(ctx.time) ? ctx.time : 0;

      for (const body of ctx.rigidBodies) {
        if (body.isStatic || (body.enableSleep && !body.isAwake) || body.mass <= 0) continue;
        const safeY = clamp(body.position.y, -10000, 10000);
        const safeX = clamp(body.position.x, -10000, 10000);
        const eddyX = Math.sin(t * freq + safeY * 0.015) * amp;
        const eddyY = Math.cos(t * freq * 0.8 + safeX * 0.012) * amp * 0.5;
        body.applyForce({
          x: (wx + eddyX) * body.mass,
          y: (wy + eddyY) * body.mass,
        });
      }

      for (const soft of ctx.softBodies) {
        for (const node of soft.nodes) {
          if (node.pinned || node.mass <= 0) continue;
          const safeY = clamp(node.position.y, -10000, 10000);
          const safeX = clamp(node.position.x, -10000, 10000);
          const eddyX = Math.sin(t * freq + safeY * 0.018) * amp;
          const eddyY = Math.cos(t * freq * 0.8 + safeX * 0.015) * amp * 0.5;
          node.force.x += (wx + eddyX) * node.mass;
          node.force.y += (wy + eddyY) * node.mass;
        }
      }

      for (const p of ctx.particles.particles) {
        if (p.mass <= 0) continue;
        const safeY = clamp(p.position.y, -10000, 10000);
        const safeX = clamp(p.position.x, -10000, 10000);
        const eddyX = Math.sin(t * freq + safeY * 0.02) * amp;
        const eddyY = Math.cos(t * freq * 0.8 + safeX * 0.02) * amp * 0.5;
        p.force.x += (wx + eddyX) * p.mass;
        p.force.y += (wy + eddyY) * p.mass;
      }
    },
  };
}

/**
 * Electrostatic Coulomb Law (F = k_e * q1 * q2 / r^2).
 * Set userData.charge (e.g. +1 or -1) on bodies. Opposite charges attract, like charges repel.
 */
export function createElectrostaticLaw(coulombConstant: number = 950000, softening: number = 28): Law {
  const params = { coulombConstant, softening };
  return {
    id: 'electrostatic',
    name: 'Electrostatic Coulomb Law',
    description: 'Applies inverse-square attraction/repulsion between charged bodies (userData.charge).',
    enabled: true,
    priority: 27,
    params,
    applyForces(ctx: PhysicsContext) {
      const k = clamp(Number(params.coulombConstant) || 0, 0, 1e8);
      const softSq = Math.max(64, (Number(params.softening) || 28) ** 2);
      const bodies = ctx.rigidBodies;

      for (let i = 0; i < bodies.length; i++) {
        const a = bodies[i];
        const qA = clamp(Number(a.userData?.charge ?? 0), -100, 100);
        if (qA === 0) continue;

        for (let j = i + 1; j < bodies.length; j++) {
          const b = bodies[j];
          const qB = clamp(Number(b.userData?.charge ?? 0), -100, 100);
          if (qB === 0) continue;

          const dx = b.position.x - a.position.x;
          const dy = b.position.y - a.position.y;
          const distSq = dx * dx + dy * dy + softSq;
          const dist = Math.sqrt(distSq);
          if (dist < 1e-4) continue;

          const rawFMag = (k * qA * qB) / distSq;
          const maxAcc = 20000;
          const fMag = clamp(rawFMag, -maxAcc * Math.min(a.mass, b.mass), maxAcc * Math.min(a.mass, b.mass));
          const fx = (dx / dist) * fMag;
          const fy = (dy / dist) * fMag;

          if (!a.isStatic) a.applyForce({ x: -fx, y: -fy });
          if (!b.isStatic) b.applyForce({ x: fx, y: fy });
        }
      }
    },
  };
}

/**
 * Magnetic Lorentz Force Law (F = q * (v x B_z)).
 * Curves moving charged bodies (userData.charge) perpendicular to their velocity.
 */
export function createMagneticLorentzLaw(magneticFieldB: number = 2.8): Law {
  const params = { magneticFieldB };
  return {
    id: 'magnetic_lorentz',
    name: 'Magnetic Lorentz Force',
    description: 'Curves moving charged bodies (F = q * v x B) perpendicular to velocity.',
    enabled: true,
    priority: 28,
    params,
    applyForces(ctx: PhysicsContext) {
      const B = clamp(Number(params.magneticFieldB) || 0, -20, 20);
      if (B === 0) return;

      for (const body of ctx.rigidBodies) {
        if (body.isStatic || body.mass <= 0) continue;
        const q = clamp(Number(body.userData?.charge ?? 0), -100, 100);
        if (q === 0) continue;

        const maxF = 15000 * body.mass;
        const fx = clamp(q * body.velocity.y * B, -maxF, maxF);
        const fy = clamp(-q * body.velocity.x * B, -maxF, maxF);

        body.applyForce({ x: fx, y: fy });
      }
    },
  };
}

/**
 * Rotating Reference Frame Law (Centrifugal + Coriolis fictitious forces around an origin).
 */
export function createCentrifugalLaw(
  centerX: number = 450,
  centerY: number = 270,
  angularVelocity: number = 1.2
): Law {
  const params = { centerX, centerY, angularVelocity };
  return {
    id: 'centrifugal_coriolis',
    name: 'Centrifugal & Coriolis Frame',
    description: 'Applies outward centrifugal and sideways Coriolis forces in a rotating reference frame.',
    enabled: true,
    priority: 29,
    params,
    applyForces(ctx: PhysicsContext) {
      const cx = Number.isFinite(params.centerX) ? Number(params.centerX) : 450;
      const cy = Number.isFinite(params.centerY) ? Number(params.centerY) : 270;
      const omega = clamp(Number(params.angularVelocity) || 0, -10, 10);
      const omegaSq = omega * omega;

      for (const body of ctx.rigidBodies) {
        if (body.isStatic || (body.enableSleep && !body.isAwake) || body.mass <= 0) continue;
        const rx = clamp(body.position.x - cx, -2000, 2000);
        const ry = clamp(body.position.y - cy, -2000, 2000);
        const maxAcc = 20000;
        const fx = clamp(body.mass * (omegaSq * rx + 2 * omega * body.velocity.y), -maxAcc * body.mass, maxAcc * body.mass);
        const fy = clamp(body.mass * (omegaSq * ry - 2 * omega * body.velocity.x), -maxAcc * body.mass, maxAcc * body.mass);
        body.applyForce({ x: fx, y: fy });
      }
    },
  };
}

/**
 * Harmonic Anchor Restoring Law (F = -k*(x - anchor) - c*v for bodies with userData.anchorPoint).
 */
export function createHarmonicAnchorLaw(stiffness: number = 65, damping: number = 4): Law {
  const params = { stiffness, damping };
  return {
    id: 'harmonic_anchor',
    name: 'Harmonic Hooke Anchor',
    description: 'Applies spring-like restoring forces toward userData.anchorPoint for magnetic levitation or oscillations.',
    enabled: true,
    priority: 31,
    params,
    applyForces(ctx: PhysicsContext) {
      const k = clamp(Number(params.stiffness) || 0, 0, 2000);
      const c = clamp(Number(params.damping) || 0, 0, 100);

      for (const body of ctx.rigidBodies) {
        if (body.isStatic || (body.enableSleep && !body.isAwake) || body.mass <= 0) continue;
        const anchor = body.userData?.anchorPoint as { x: number; y: number } | undefined;
        if (!anchor || !Number.isFinite(anchor.x) || !Number.isFinite(anchor.y)) continue;

        const dx = clamp(anchor.x - body.position.x, -2000, 2000);
        const dy = clamp(anchor.y - body.position.y, -2000, 2000);
        const maxForce = 25000 * body.mass;
        const fx = clamp((dx * k - body.velocity.x * c) * body.mass, -maxForce, maxForce);
        const fy = clamp((dy * k - body.velocity.y * c) * body.mass, -maxForce, maxForce);
        body.applyForce({ x: fx, y: fy });
      }
    },
  };
}

export interface ForceFieldEntity extends ForceFieldConfig {
  id: string;
}

export interface FluidRegionEntity extends FluidRegionConfig {
  id: string;
}


