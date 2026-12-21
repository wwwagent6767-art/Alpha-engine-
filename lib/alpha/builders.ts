import {
  createGun,
  createNGonBody,
  createRagdoll,
  createSpinner,
  createTerrainChain,
  createWheeledVehicle,
} from './assemblies';
import { createChain } from './chains';
import { createInkPuppet } from './inkRig';
import type { ForceFieldEntity, FluidRegionEntity } from './laws';
import { IVec2, createRegularPolygonVertices } from './math';
import type { RigidBody } from './rigidBody';
import type { SoftBody } from './softBody';
import type {
  FluidRegionConfig,
  ForceFieldConfig,
  RigidBodyConfig,
  SoftBodyConfig,
} from './types';
import type { World } from './world';

/** Every interactive spawn/action tool available in the Alpha Playground & standalone runtime. */
export type AlphaTool =
  | 'drag'
  | 'explode'
  | 'box'
  | 'circle'
  | 'capsule'
  | 'polygon'
  | 'chain'
  | 'ragdoll'
  | 'spinner'
  | 'soft_blob'
  | 'soft_grid'
  | 'vortex'
  | 'particles';

export type SpawnableObjectTool = Exclude<AlphaTool, 'drag'>;

function resolveWindowId(world: World, point: IVec2, explicitWindowId?: string): string | undefined {
  if (explicitWindowId !== undefined) return explicitWindowId;
  const hit = world.windows.find((win) => win.containsPoint(point));
  return hit?.id;
}

/**
 * Spawns a rigid rectangular box body.
 */
export function createBox(
  world: World,
  position: IVec2,
  options: Omit<Partial<RigidBodyConfig>, 'shape' | 'position'> = {}
): RigidBody {
  const windowId = resolveWindowId(world, position, options.windowId);
  return world.addRigidBody({
    shape: 'box',
    position,
    width: options.width ?? 48,
    height: options.height ?? 48,
    restitution: options.restitution ?? 0.3,
    friction: options.friction ?? 0.4,
    color: options.color ?? '#38BDF8',
    ...options,
    windowId,
  });
}

/**
 * Spawns a rigid circle body.
 */
export function createCircle(
  world: World,
  position: IVec2,
  options: Omit<Partial<RigidBodyConfig>, 'shape' | 'position'> = {}
): RigidBody {
  const windowId = resolveWindowId(world, position, options.windowId);
  return world.addRigidBody({
    shape: 'circle',
    position,
    radius: options.radius ?? 22,
    restitution: options.restitution ?? 0.55,
    friction: options.friction ?? 0.3,
    color: options.color ?? '#818CF8',
    ...options,
    windowId,
  });
}

/**
 * Spawns a rigid capsule body.
 */
export function createCapsule(
  world: World,
  position: IVec2,
  options: Omit<Partial<RigidBodyConfig>, 'shape' | 'position'> = {}
): RigidBody {
  const windowId = resolveWindowId(world, position, options.windowId);
  return world.addRigidBody({
    shape: 'capsule',
    position,
    length: options.length ?? 40,
    radius: options.radius ?? 13,
    angle: options.angle ?? 0,
    restitution: options.restitution ?? 0.35,
    friction: options.friction ?? 0.4,
    color: options.color ?? '#F472B6',
    ...options,
    windowId,
  });
}

/**
 * Spawns a convex polygon body (uses regular polygon vertices when `vertices` is omitted).
 */
export function createPolygon(
  world: World,
  position: IVec2,
  options: Omit<Partial<RigidBodyConfig>, 'shape' | 'position'> & { sides?: number } = {}
): RigidBody {
  const { sides = 6, radius = 26, vertices, ...rest } = options;
  const windowId = resolveWindowId(world, position, rest.windowId);
  const polyVerts =
    vertices && vertices.length >= 3
      ? vertices
      : createRegularPolygonVertices(Math.max(3, Math.floor(sides)), radius);

  return world.addRigidBody({
    shape: 'polygon',
    position,
    vertices: polyVerts,
    restitution: rest.restitution ?? 0.35,
    friction: rest.friction ?? 0.4,
    color: rest.color ?? '#34D399',
    ...rest,
    windowId,
  });
}

/**
 * Spawns a pressurized soft-body blob membrane.
 */
export function createSoftBlob(
  world: World,
  position: IVec2,
  options: Omit<Partial<SoftBodyConfig>, 'mode' | 'position'> = {}
): SoftBody {
  const windowId = resolveWindowId(world, position, options.windowId);
  return world.addSoftBody({
    mode: 'blob',
    position,
    radius: options.radius ?? 40,
    segments: options.segments ?? 16,
    pressure: options.pressure ?? 210,
    stiffness: options.stiffness ?? 440,
    damping: options.damping ?? 7,
    color: options.color ?? '#F59E0B',
    strokeColor: options.strokeColor ?? '#FDE68A',
    ...options,
    windowId,
  });
}

/**
 * Spawns an elastic soft-body lattice / cloth grid.
 */
export function createSoftGrid(
  world: World,
  position: IVec2,
  options: Omit<Partial<SoftBodyConfig>, 'mode' | 'position'> = {}
): SoftBody {
  const windowId = resolveWindowId(world, position, options.windowId);
  return world.addSoftBody({
    mode: 'grid',
    position,
    cols: options.cols ?? 4,
    rows: options.rows ?? 4,
    spacing: options.spacing ?? 22,
    stiffness: options.stiffness ?? 480,
    damping: options.damping ?? 7,
    color: options.color ?? '#10B981',
    strokeColor: options.strokeColor ?? '#6EE7B7',
    ...options,
    windowId,
  });
}

/**
 * Spawns a soft-body rope/strand.
 */
export function createSoftRope(
  world: World,
  position: IVec2,
  options: Omit<Partial<SoftBodyConfig>, 'mode' | 'position'> = {}
): SoftBody {
  const windowId = resolveWindowId(world, position, options.windowId);
  return world.addSoftBody({
    mode: 'rope',
    position,
    segments: options.segments ?? 10,
    length: options.length ?? 18,
    stiffness: options.stiffness ?? 500,
    damping: options.damping ?? 6,
    color: options.color ?? '#38BDF8',
    strokeColor: options.strokeColor ?? '#BAE6FD',
    ...options,
    windowId,
  });
}

/**
 * Spawns a swirling vortex force field.
 */
export function createVortex(
  world: World,
  position: IVec2,
  options: Omit<Partial<ForceFieldConfig>, 'type' | 'position'> = {}
): ForceFieldEntity {
  return world.addForceField({
    label: options.label ?? 'Vortex',
    type: 'vortex',
    position,
    radius: options.radius ?? 150,
    strength: options.strength ?? 220,
    falloff: options.falloff ?? 1,
    ...options,
  });
}

/**
 * Spawns a radial attractor force field (positive strength pulls inward).
 */
export function createAttractor(
  world: World,
  position: IVec2,
  options: Omit<Partial<ForceFieldConfig>, 'type' | 'position'> = {}
): ForceFieldEntity {
  return world.addForceField({
    label: options.label ?? 'Attractor',
    type: 'radial',
    position,
    radius: options.radius ?? 180,
    strength: Math.abs(options.strength ?? 320),
    falloff: options.falloff ?? 1,
    ...options,
  });
}

/**
 * Spawns a radial repulsor force field (negative strength pushes outward).
 */
export function createRepulsor(
  world: World,
  position: IVec2,
  options: Omit<Partial<ForceFieldConfig>, 'type' | 'position'> = {}
): ForceFieldEntity {
  return world.addForceField({
    label: options.label ?? 'Repulsor',
    type: 'radial',
    position,
    radius: options.radius ?? 180,
    strength: -Math.abs(options.strength ?? 320),
    falloff: options.falloff ?? 1,
    ...options,
  });
}

/**
 * Spawns a directional force field (e.g., jet stream / wind tunnel / lift zone).
 */
export function createDirectionalField(
  world: World,
  position: IVec2,
  options: Omit<Partial<ForceFieldConfig>, 'type' | 'position'> = {}
): ForceFieldEntity {
  return world.addForceField({
    label: options.label ?? 'Directional Field',
    type: 'directional',
    position,
    radius: options.radius ?? 160,
    strength: options.strength ?? 260,
    direction: options.direction ?? { x: 1, y: 0 },
    falloff: options.falloff ?? 0,
    ...options,
  });
}

/**
 * Spawns a buoyancy/drag fluid region.
 */
export function createFluidRegion(
  world: World,
  config: FluidRegionConfig
): FluidRegionEntity {
  return world.addFluidRegion(config);
}

/**
 * Spawns a burst of particles at a world position.
 */
export function createParticles(
  world: World,
  position: IVec2,
  count: number = 28,
  options: {
    speedMin?: number;
    speedMax?: number;
    radius?: number;
    mass?: number;
    life?: number;
    color?: string;
    spreadAngle?: number;
    baseAngle?: number;
  } = {}
): void {
  world.particles.spawnBurst(position, count, {
    speedMin: options.speedMin ?? 40,
    speedMax: options.speedMax ?? 220,
    radius: options.radius ?? 4.5,
    color: options.color ?? '#38BDF8',
    mass: options.mass,
    life: options.life,
    spreadAngle: options.spreadAngle,
    baseAngle: options.baseAngle,
  });
}

/**
 * Triggers a radial explosion impulse (and optional particle shockwave) at a world position.
 */
export function explodeAt(
  world: World,
  position: IVec2,
  radius: number = 220,
  strength: number = 1450,
  spawnShockwaveParticles: boolean = true
): void {
  world.explode(position, radius, strength, spawnShockwaveParticles);
}

/**
 * Executes any interactive Playground spawn/action tool programmatically at a world position.
 * Guarantees 100% parity between Playground toolbar actions and standalone code.
 */
export function spawnToolObject(
  world: World,
  tool: SpawnableObjectTool,
  position: IVec2
): unknown {
  const windowId = resolveWindowId(world, position);

  switch (tool) {
    case 'explode':
      explodeAt(world, position, 220, 1450, true);
      return null;
    case 'box':
      return createBox(world, position, {
        width: 44 + Math.random() * 18,
        height: 44 + Math.random() * 18,
        windowId,
      });
    case 'circle':
      return createCircle(world, position, {
        radius: 18 + Math.random() * 10,
        windowId,
      });
    case 'capsule':
      return createCapsule(world, position, {
        angle: (Math.random() - 0.5) * 0.8,
        windowId,
      });
    case 'polygon':
      return createPolygon(world, position, {
        sides: 5 + Math.floor(Math.random() * 3),
        radius: 26,
        windowId,
      });
    case 'chain':
      return createChain(world, {
        startPoint: position,
        linkCount: 6,
        linkLength: 24,
        linkRadius: 6,
        shape: 'capsule',
        pinStart: true,
        color: '#CBD5E1',
        windowId,
      });
    case 'ragdoll':
      return createRagdoll(world, {
        position,
        scale: 72,
        color: '#F59E0B',
        strokeColor: '#FDE68A',
        windowId,
      });
    case 'spinner':
      return createSpinner(world, {
        position,
        length: 145,
        thickness: 14,
        motorSpeed: 4.0,
        windowId,
      });
    case 'soft_blob':
      return createSoftBlob(world, position, { windowId });
    case 'soft_grid':
      return createSoftGrid(world, position, { windowId });
    case 'vortex':
      return createVortex(world, position);
    case 'particles':
      createParticles(world, position, 28);
      return null;
  }
}

/**
 * Convenience namespace aggregating every object builder and assembly factory in Alpha.
 */
export const spawn = {
  box: createBox,
  circle: createCircle,
  capsule: createCapsule,
  polygon: createPolygon,
  ngon: createNGonBody,
  chain: createChain,
  ragdoll: createRagdoll,
  spinner: createSpinner,
  vehicle: createWheeledVehicle,
  gun: createGun,
  terrain: createTerrainChain,
  softBlob: createSoftBlob,
  softGrid: createSoftGrid,
  softRope: createSoftRope,
  vortex: createVortex,
  attractor: createAttractor,
  repulsor: createRepulsor,
  directionalField: createDirectionalField,
  fluid: createFluidRegion,
  particles: createParticles,
  explode: explodeAt,
  puppet: createInkPuppet,
  tool: spawnToolObject,
};
