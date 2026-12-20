import {
  PartAnimationTrack,
  PartAnimationTrackConfig,
  RigPoseName,
  getRagdollPosePreset,
} from './animation';
import type { Joint } from './joints';
import { IVec2, Vec2, createRegularPolygonVertices } from './math';
import type { RigidBody } from './rigidBody';
import type { RagdollSpriteMap, SpriteConfig } from './types';
import type { World } from './world';

export interface SkeletonBoneSpec {
  name: string;
  parentIndex: number;
  position: [number, number];
  capsule: {
    center1: [number, number];
    center2: [number, number];
    radius: number;
  };
  frictionScale?: number;
  linearDamping?: number;
  foot?: 'left' | 'right';
}

export interface SkeletonJointSpec {
  boneName: string;
  pivot: [number, number];
  limits: [number, number] | null;
}

export interface SkeletonSpec {
  BONE_DATA: SkeletonBoneSpec[];
  JOINT_DATA: SkeletonJointSpec[];
}

/**
 * Articulated ragdoll skeletons ported from PhaserBox2D (sideViewHuman11, frontViewHuman11, sideViewElephant).
 */
export const Skeletons: Record<'sideViewHuman11' | 'frontViewHuman11' | 'sideViewElephant', SkeletonSpec> = {
  sideViewHuman11: {
    BONE_DATA: [
      { name: 'hip', parentIndex: -1, position: [0, 0.95], capsule: { center1: [0, -0.02], center2: [0, 0.02], radius: 0.095 } },
      { name: 'torso', parentIndex: 0, position: [0, 1.2], capsule: { center1: [0, -0.135], center2: [0, 0.135], radius: 0.09 }, frictionScale: 0.5 },
      { name: 'head', parentIndex: 1, position: [0, 1.5], capsule: { center1: [0, -0.0325], center2: [0, 0.0325], radius: 0.08 }, frictionScale: 0.25, linearDamping: 0.1 },
      { name: 'upperLeftLeg', parentIndex: 0, position: [0, 0.775], capsule: { center1: [0, -0.125], center2: [0, 0.125], radius: 0.06 } },
      { name: 'lowerLeftLeg', parentIndex: 3, position: [0, 0.475], capsule: { center1: [0, -0.14], center2: [0, 0.125], radius: 0.05 }, frictionScale: 0.5, foot: 'right' },
      { name: 'upperRightLeg', parentIndex: 0, position: [0, 0.775], capsule: { center1: [0, -0.125], center2: [0, 0.125], radius: 0.06 } },
      { name: 'lowerRightLeg', parentIndex: 5, position: [0, 0.475], capsule: { center1: [0, -0.14], center2: [0, 0.125], radius: 0.05 }, frictionScale: 0.5, foot: 'right' },
      { name: 'upperLeftArm', parentIndex: 1, position: [0, 1.225], capsule: { center1: [0, -0.125], center2: [0, 0.125], radius: 0.035 }, frictionScale: 0.5 },
      { name: 'lowerLeftArm', parentIndex: 7, position: [0, 0.975], capsule: { center1: [0, -0.125], center2: [0, 0.125], radius: 0.03 }, frictionScale: 0.1, linearDamping: 0.1 },
      { name: 'upperRightArm', parentIndex: 1, position: [0, 1.225], capsule: { center1: [0, -0.125], center2: [0, 0.125], radius: 0.035 }, frictionScale: 0.5 },
      { name: 'lowerRightArm', parentIndex: 9, position: [0, 0.975], capsule: { center1: [0, -0.125], center2: [0, 0.125], radius: 0.03 }, frictionScale: 0.1, linearDamping: 0.1 },
    ],
    JOINT_DATA: [
      { boneName: 'torso', pivot: [0, 1.0], limits: [-0.25 * Math.PI, 0.1 * Math.PI] },
      { boneName: 'head', pivot: [0, 1.4], limits: [-0.3 * Math.PI, 0.2 * Math.PI] },
      { boneName: 'upperLeftLeg', pivot: [0, 0.9], limits: [-0.15 * Math.PI, 0.45 * Math.PI] },
      { boneName: 'lowerLeftLeg', pivot: [0, 0.625], limits: [-0.55 * Math.PI, 0.05 * Math.PI] },
      { boneName: 'upperRightLeg', pivot: [0, 0.9], limits: [-0.15 * Math.PI, 0.45 * Math.PI] },
      { boneName: 'lowerRightLeg', pivot: [0, 0.625], limits: [-0.55 * Math.PI, 0.05 * Math.PI] },
      { boneName: 'upperLeftArm', pivot: [0, 1.35], limits: [-0.2 * Math.PI, 0.8 * Math.PI] },
      { boneName: 'lowerLeftArm', pivot: [0, 1.1], limits: [0, 0.6 * Math.PI] },
      { boneName: 'upperRightArm', pivot: [0, 1.35], limits: null },
      { boneName: 'lowerRightArm', pivot: [0, 1.1], limits: [0, 0.6 * Math.PI] },
    ],
  },
  frontViewHuman11: {
    BONE_DATA: [
      { name: 'hip', parentIndex: -1, position: [0, 0.95], capsule: { center1: [-0.03, 0], center2: [0.03, 0], radius: 0.095 } },
      { name: 'torso', parentIndex: 0, position: [0, 1.2], capsule: { center1: [0, -0.135], center2: [0, 0.135], radius: 0.09 }, frictionScale: 0.5 },
      { name: 'head', parentIndex: 1, position: [0, 1.5], capsule: { center1: [0, -0.0325], center2: [0, 0.0325], radius: 0.08 }, frictionScale: 0.25, linearDamping: 0.1 },
      { name: 'upperLeftLeg', parentIndex: 0, position: [-0.1, 0.775], capsule: { center1: [0, -0.125], center2: [0, 0.125], radius: 0.06 } },
      { name: 'lowerLeftLeg', parentIndex: 3, position: [-0.1, 0.475], capsule: { center1: [0, -0.14], center2: [0, 0.125], radius: 0.05 }, frictionScale: 0.5, foot: 'left' },
      { name: 'upperRightLeg', parentIndex: 0, position: [0.1, 0.775], capsule: { center1: [0, -0.125], center2: [0, 0.125], radius: 0.06 } },
      { name: 'lowerRightLeg', parentIndex: 5, position: [0.1, 0.475], capsule: { center1: [0, -0.14], center2: [0, 0.125], radius: 0.05 }, frictionScale: 0.5, foot: 'right' },
      { name: 'upperLeftArm', parentIndex: 1, position: [-0.15, 1.22], capsule: { center1: [0, -0.125], center2: [0.05, 0.125], radius: 0.035 }, frictionScale: 0.5 },
      { name: 'lowerLeftArm', parentIndex: 7, position: [-0.15, 0.97], capsule: { center1: [0, -0.125], center2: [0, 0.125], radius: 0.03 }, frictionScale: 0.1, linearDamping: 0.1 },
      { name: 'upperRightArm', parentIndex: 1, position: [0.15, 1.22], capsule: { center1: [0, -0.125], center2: [-0.05, 0.125], radius: 0.035 }, frictionScale: 0.5 },
      { name: 'lowerRightArm', parentIndex: 9, position: [0.15, 0.97], capsule: { center1: [0, -0.125], center2: [0, 0.125], radius: 0.03 }, frictionScale: 0.1, linearDamping: 0.1 },
    ],
    JOINT_DATA: [
      { boneName: 'torso', pivot: [0, 1.0], limits: [-0.15 * Math.PI, 0.15 * Math.PI] },
      { boneName: 'head', pivot: [0, 1.4], limits: [-0.2 * Math.PI, 0.2 * Math.PI] },
      { boneName: 'upperLeftLeg', pivot: [-0.1, 0.9], limits: [-0.3 * Math.PI, 0.15 * Math.PI] },
      { boneName: 'lowerLeftLeg', pivot: [-0.1, 0.625], limits: [-0.1 * Math.PI, 0.5 * Math.PI] },
      { boneName: 'upperRightLeg', pivot: [0.1, 0.9], limits: [-0.15 * Math.PI, 0.3 * Math.PI] },
      { boneName: 'lowerRightLeg', pivot: [0.1, 0.625], limits: [-0.5 * Math.PI, 0.1 * Math.PI] },
      { boneName: 'upperLeftArm', pivot: [-0.12, 1.35], limits: [-0.7 * Math.PI, 0.2 * Math.PI] },
      { boneName: 'lowerLeftArm', pivot: [-0.16, 1.1], limits: [0, 0.75 * Math.PI] },
      { boneName: 'upperRightArm', pivot: [0.12, 1.35], limits: [-0.2 * Math.PI, 0.7 * Math.PI] },
      { boneName: 'lowerRightArm', pivot: [0.14, 1.1], limits: [-0.75 * Math.PI, 0] },
    ],
  },
  sideViewElephant: {
    BONE_DATA: [
      { name: 'torso', parentIndex: -1, position: [0, 1.5], capsule: { center1: [0.8, 0], center2: [-0.8, 0], radius: 0.6 }, frictionScale: 0.5 },
      { name: 'head', parentIndex: 0, position: [-1.4, 2.2], capsule: { center1: [0.3, 0], center2: [-0.3, 0], radius: 0.35 }, frictionScale: 0.25, linearDamping: 0.1 },
      { name: 'trunkBase', parentIndex: 1, position: [-1.95, 1.85], capsule: { center1: [0, -0.2], center2: [0, 0.2], radius: 0.15 } },
      { name: 'trunkMid', parentIndex: 2, position: [-1.95, 1.4], capsule: { center1: [0, -0.2], center2: [0, 0.2], radius: 0.12 } },
      { name: 'trunkTip', parentIndex: 3, position: [-1.95, 1.05], capsule: { center1: [0, -0.2], center2: [0, 0.2], radius: 0.08 }, frictionScale: 0.1, linearDamping: 0.1 },
      { name: 'upperFrontLeg', parentIndex: 0, position: [-0.6, 0.8], capsule: { center1: [0, -0.3], center2: [0, 0.3], radius: 0.2 } },
      { name: 'lowerFrontLeg', parentIndex: 5, position: [-0.6, 0.2], capsule: { center1: [0, -0.3], center2: [0, 0.3], radius: 0.18 }, frictionScale: 0.5 },
      { name: 'upperBackLeg', parentIndex: 0, position: [0.7, 0.8], capsule: { center1: [0, -0.3], center2: [0, 0.3], radius: 0.22 } },
      { name: 'lowerBackLeg', parentIndex: 7, position: [0.7, 0.2], capsule: { center1: [0, -0.3], center2: [0, 0.3], radius: 0.2 }, frictionScale: 0.5 },
      { name: 'tail', parentIndex: 0, position: [1.2, 1.6], capsule: { center1: [0, -0.3], center2: [0, 0.3], radius: 0.05 }, frictionScale: 0.1, linearDamping: 0.1 },
      { name: 'ear', parentIndex: 1, position: [-1.1, 2.0], capsule: { center1: [0, -0.15], center2: [0, 0.15], radius: 0.3 }, frictionScale: 0.1, linearDamping: 0.1 },
    ],
    JOINT_DATA: [
      { boneName: 'head', pivot: [-1.0, 2.0], limits: [-0.1 * Math.PI, 0.3 * Math.PI] },
      { boneName: 'trunkBase', pivot: [-1.95, 2], limits: [-0.5 * Math.PI, 0.5 * Math.PI] },
      { boneName: 'trunkMid', pivot: [-1.95, 1.55], limits: [-0.7 * Math.PI, 0.7 * Math.PI] },
      { boneName: 'trunkTip', pivot: [-1.95, 1.15], limits: [-0.9 * Math.PI, 0.9 * Math.PI] },
      { boneName: 'upperFrontLeg', pivot: [-0.6, 1.1], limits: [-0.2 * Math.PI, 0.2 * Math.PI] },
      { boneName: 'lowerFrontLeg', pivot: [-0.6, 0.5], limits: [-0.3 * Math.PI, 0.1 * Math.PI] },
      { boneName: 'upperBackLeg', pivot: [0.7, 1.1], limits: [-0.2 * Math.PI, 0.2 * Math.PI] },
      { boneName: 'lowerBackLeg', pivot: [0.7, 0.5], limits: [-0.1 * Math.PI, 0.3 * Math.PI] },
      { boneName: 'tail', pivot: [1.2, 1.9], limits: [-0.4 * Math.PI, 0.4 * Math.PI] },
      { boneName: 'ear', pivot: [-1.1, 2.2], limits: [-0.3 * Math.PI, 0.9 * Math.PI] },
    ],
  },
};

let nextRagdollGroup = 1;

export interface RagdollConfig {
  skeleton?: SkeletonSpec;
  position: IVec2;
  scale?: number;
  color?: string;
  strokeColor?: string;
  /** Map bone names ('head', 'torso', 'hip', 'upperLeftArm', etc.) or group aliases ('arms', 'legs', 'all') to image paths or SpriteConfigs */
  sprites?: RagdollSpriteMap;
  groupIndex?: number;
  jointStiffnessHz?: number;
  dampingRatio?: number;
  windowId?: string;
}

export class Ragdoll {
  readonly bones: Array<{ name: string; body: RigidBody; joint: Joint | null }> = [];
  readonly bodies: RigidBody[] = [];
  readonly joints: Joint[] = [];
  readonly groupIndex: number;
  private world: World;

  constructor(world: World, config: RagdollConfig) {
    this.world = world;
    const skeleton = config.skeleton ?? Skeletons.frontViewHuman11;
    const scale = Math.max(10, Number.isFinite(config.scale) ? config.scale! : 80);
    const basePos = Vec2.from(config.position);
    const color = config.color ?? '#F59E0B';
    const strokeColor = config.strokeColor ?? '#FDE68A';
    this.groupIndex = config.groupIndex ?? nextRagdollGroup++;

    // Note: PhaserBox2D uses Y-up coordinates for skeletons (head y=1.5 > foot y=0.475),
    // so we flip Y relative to anchor y=1.0 for screen-space (Y-down).
    const toScreenPos = (nx: number, ny: number): Vec2 =>
      new Vec2(basePos.x + nx * scale, basePos.y + (1.0 - ny) * scale);

    for (const boneSpec of skeleton.BONE_DATA) {
      const c1x = boneSpec.capsule.center1[0] * scale;
      const c1y = -boneSpec.capsule.center1[1] * scale;
      const c2x = boneSpec.capsule.center2[0] * scale;
      const c2y = -boneSpec.capsule.center2[1] * scale;
      const dx = c2x - c1x;
      const dy = c2y - c1y;
      const segLen = Math.max(2, Math.hypot(dx, dy));
      const angle = Math.atan2(dy, dx);
      const radius = Math.max(2.5, boneSpec.capsule.radius * scale);

      const pos = toScreenPos(boneSpec.position[0], boneSpec.position[1]);
      const body = world.addRigidBody({
        label: `Ragdoll:${boneSpec.name}`,
        shape: 'capsule',
        position: pos,
        length: segLen,
        radius,
        angle,
        density: 1.0,
        friction: 0.3,
        restitution: 0.1,
        linearDamping: boneSpec.linearDamping ?? 0.05,
        angularDamping: 0.48,
        groupIndex: -this.groupIndex,
        color,
        strokeColor,
        windowId: config.windowId,
        userData: { ragdollGroup: this.groupIndex, boneName: boneSpec.name },
      });

      this.bones.push({ name: boneSpec.name, body, joint: null });
      this.bodies.push(body);
    }

    for (const jSpec of skeleton.JOINT_DATA) {
      const boneIdx = skeleton.BONE_DATA.findIndex((b) => b.name === jSpec.boneName);
      if (boneIdx < 0) continue;
      const boneSpec = skeleton.BONE_DATA[boneIdx];
      const parentEntry = this.bones[boneSpec.parentIndex];
      const childEntry = this.bones[boneIdx];
      if (!parentEntry || !childEntry) continue;

      const pivotWorld = toScreenPos(jSpec.pivot[0], jSpec.pivot[1]);
      const localAnchorA = parentEntry.body.worldToLocal(pivotWorld);
      const localAnchorB = childEntry.body.worldToLocal(pivotWorld);

      const refAngle = Math.atan2(
        Math.sin(childEntry.body.angle - parentEntry.body.angle),
        Math.cos(childEntry.body.angle - parentEntry.body.angle)
      );

      const joint = world.addJoint({
        type: 'revolute',
        bodyA: parentEntry.body,
        bodyB: childEntry.body,
        localAnchorA,
        localAnchorB,
        referenceAngle: refAngle,
        collideConnected: false,
        enableLimit: Boolean(jSpec.limits),
        lowerAngle: jSpec.limits ? jSpec.limits[0] : -Math.PI,
        upperAngle: jSpec.limits ? jSpec.limits[1] : Math.PI,
        enableSpring: (config.jointStiffnessHz ?? 0) > 0,
        hertz: config.jointStiffnessHz ?? 0,
        dampingRatio: config.dampingRatio ?? 0.65,
        enableMotor: true,
        motorSpeed: 0,
        maxMotorTorque: Math.min(200, (boneSpec.frictionScale ?? 1) * 65),
        color: strokeColor,
      });

      childEntry.joint = joint;
      this.joints.push(joint);
    }

    if (config.sprites) {
      this.setSprites(config.sprites);
    }

    world.ragdolls.push(this);
  }

  getBone(name: string): { name: string; body: RigidBody; joint: Joint | null } | undefined {
    return this.bones.find((b) => b.name === name);
  }

  getJoint(boneName: string): Joint | null {
    return this.getBone(boneName)?.joint ?? null;
  }

  setColor(color: string, strokeColor?: string): void {
    for (const b of this.bodies) {
      b.color = color;
      if (strokeColor) b.strokeColor = strokeColor;
    }
  }

  /**
   * Assigns an image sprite to a single ragdoll bone (e.g. 'head', 'torso', 'upperLeftArm').
   */
  setPartSprite(boneName: string, srcOrConfig: string | SpriteConfig): boolean {
    const entry = this.getBone(boneName);
    if (!entry) return false;
    entry.body.setSprite(srcOrConfig);
    return true;
  }

  /**
   * Assigns sprites across multiple ragdoll bones or group aliases ('all', 'arms', 'legs', 'upperArms', 'lowerArms', 'upperLegs', 'lowerLegs').
   */
  setSprites(map: RagdollSpriteMap): void {
    const aliases: Record<string, string[]> = {
      all: this.bones.map((b) => b.name),
      arms: ['upperLeftArm', 'lowerLeftArm', 'upperRightArm', 'lowerRightArm'],
      upperArms: ['upperLeftArm', 'upperRightArm'],
      lowerArms: ['lowerLeftArm', 'lowerRightArm'],
      legs: ['upperLeftLeg', 'lowerLeftLeg', 'upperRightLeg', 'lowerRightLeg'],
      upperLegs: ['upperLeftLeg', 'upperRightLeg'],
      lowerLegs: ['lowerLeftLeg', 'lowerRightLeg'],
    };

    // Apply 'all' first, then group aliases, then specific bones so explicit overrides win
    if (map.all) {
      for (const boneName of aliases.all) {
        this.setPartSprite(boneName, map.all);
      }
    }
    for (const [key, cfg] of Object.entries(map)) {
      if (key === 'all' || !aliases[key]) continue;
      for (const boneName of aliases[key]) {
        this.setPartSprite(boneName, cfg);
      }
    }
    for (const [key, cfg] of Object.entries(map)) {
      if (aliases[key]) continue;
      this.setPartSprite(key, cfg);
    }
  }

  clearSprites(): void {
    for (const b of this.bodies) {
      b.clearSprite();
    }
  }

  /**
   * Direct rig manipulation: holds a bone joint at target angle (in radians) using the animation law.
   */
  setBoneAngle(boneName: string, angleRad: number, stiffness: number = 190): void {
    const entry = this.getBone(boneName);
    if (!entry) return;
    if (entry.joint) {
      this.world.animateBodyPart(entry.joint, {
        id: `ragdoll_${this.groupIndex}_${boneName}`,
        name: `${boneName} (Rig)`,
        mode: 'target',
        baseValue: angleRad,
        amplitude: 0,
        stiffness,
        damping: 22,
        enabled: true,
      });
    } else {
      this.world.animateBodyPart(entry.body, {
        id: `ragdoll_${this.groupIndex}_${boneName}`,
        name: `${boneName} (Root)`,
        mode: 'target',
        baseValue: angleRad,
        amplitude: 0,
        stiffness,
        damping: 22,
        enabled: true,
      });
    }
  }

  /**
   * Animates a single bone/body part via procedural waves, keyframes, or custom law evaluator.
   */
  animateBone(
    boneName: string,
    config: Partial<PartAnimationTrackConfig> = {}
  ): PartAnimationTrack | null {
    const entry = this.getBone(boneName);
    if (!entry) return null;
    const target = entry.joint ?? entry.body;
    return this.world.animateBodyPart(target, {
      id: config.id ?? `ragdoll_${this.groupIndex}_${boneName}`,
      name: config.name ?? `${boneName}`,
      ...config,
    });
  }

  /**
   * Applies a multi-bone pose or animation cycle ('idle' | 'wave' | 'walk' | 'kick' | 'jump' | 'tpose').
   */
  animatePose(
    pose: RigPoseName,
    options: { frequencyScale?: number; stiffness?: number; damping?: number } = {}
  ): PartAnimationTrack[] {
    const spec = getRagdollPosePreset(pose);
    const freqScale = options.frequencyScale ?? 1.0;
    const created: PartAnimationTrack[] = [];
    for (const [boneName, boneAnim] of Object.entries(spec)) {
      const track = this.animateBone(boneName, {
        mode: boneAnim.wave === 'hold' ? 'target' : 'procedural',
        wave: boneAnim.wave ?? 'sine',
        baseValue: boneAnim.baseValue,
        amplitude: boneAnim.amplitude,
        frequency: boneAnim.frequency * freqScale,
        phase: boneAnim.phase ?? 0,
        stiffness: options.stiffness ?? 185,
        damping: options.damping ?? 20,
        enabled: true,
      });
      if (track) created.push(track);
    }
    return created;
  }

  clearAnimations(): void {
    const prefix = `ragdoll_${this.groupIndex}_`;
    this.world.animator.tracks = this.world.animator.tracks.filter(
      (t) => !t.id.startsWith(prefix)
    );
  }

  applyImpulse(impulse: IVec2): void {
    for (const b of this.bodies) {
      b.applyImpulse(impulse);
    }
  }

  destroy(): void {
    this.clearAnimations();
    this.world.ragdolls = this.world.ragdolls.filter((r) => r !== this);
    for (const j of this.joints) this.world.removeJoint(j.id);
    for (const b of this.bodies) this.world.removeRigidBody(b.id);
    this.joints.length = 0;
    this.bodies.length = 0;
    this.bones.length = 0;
  }
}

export function createRagdoll(world: World, config: RagdollConfig): Ragdoll {
  return new Ragdoll(world, config);
}

export interface SpinnerConfig {
  position: IVec2;
  length?: number;
  thickness?: number;
  motorSpeed?: number;
  maxMotorTorque?: number;
  color?: string;
  hubColor?: string;
  windowId?: string;
}

export interface SpinnerResult {
  hub: RigidBody;
  blade: RigidBody;
  joint: Joint;
}

/**
 * Creates a motorized rotating Spinner blade anchored to a static hub (ported from PhaserBox2D Spinner).
 */
export function createSpinner(world: World, config: SpinnerConfig): SpinnerResult {
  const bladeLen = config.length ?? 170;
  const bladeThick = config.thickness ?? 14;
  const color = config.color ?? '#38BDF8';

  const hub = world.addRigidBody({
    label: 'Spinner Hub',
    shape: 'circle',
    position: config.position,
    radius: Math.max(8, bladeThick * 0.8),
    isStatic: true,
    layer: 0,
    mask: 0,
    color: config.hubColor ?? '#94A3B8',
    windowId: config.windowId,
  });

  const blade = world.addRigidBody({
    label: 'Spinner Blade',
    shape: 'box',
    position: config.position,
    width: bladeLen,
    height: bladeThick,
    density: 2.2,
    friction: 0.6,
    restitution: 0.4,
    color,
    windowId: config.windowId,
  });

  const joint = world.addJoint({
    type: 'revolute',
    bodyA: hub,
    bodyB: blade,
    localAnchorA: { x: 0, y: 0 },
    localAnchorB: { x: 0, y: 0 },
    enableMotor: true,
    motorSpeed: config.motorSpeed ?? 3.8,
    maxMotorTorque: config.maxMotorTorque ?? 80000,
    collideConnected: false,
    color: '#F59E0B',
  });

  return { hub, blade, joint };
}

export interface GunConfig {
  position: IVec2;
  velocity?: IVec2;
  spread?: number;
  interval?: number;
  life?: number;
  radius?: number;
  density?: number;
  restitution?: number;
  color?: string;
  bullet?: boolean;
  windowId?: string;
}

/**
 * Timed projectile launcher (ported from PhaserBox2D Gun). Automatically steps via world.afterStep.
 */
export class Gun {
  position: Vec2;
  velocity: Vec2;
  spread: number;
  interval: number;
  life: number;
  radius: number;
  density: number;
  restitution: number;
  color: string;
  bullet: boolean;
  enabled: boolean = true;
  readonly activeProjectiles: Array<{ body: RigidBody; createdAt: number }> = [];

  private world: World;
  private timer: number = 0;
  private unsubscribe: () => void;
  private windowId?: string;

  constructor(world: World, config: GunConfig) {
    this.world = world;
    this.position = Vec2.from(config.position);
    this.velocity = config.velocity ? Vec2.from(config.velocity) : new Vec2(520, -180);
    this.spread = config.spread ?? 0.14;
    this.interval = Math.max(0.05, config.interval ?? 0.6);
    this.life = config.life ?? 4.0;
    this.radius = config.radius ?? 9;
    this.density = config.density ?? 1.8;
    this.restitution = config.restitution ?? 0.55;
    this.color = config.color ?? '#FB7185';
    this.bullet = config.bullet ?? true;
    this.windowId = config.windowId;

    this.unsubscribe = world.afterStep((dt) => this.update(dt));
  }

  fire(): RigidBody {
    const baseAngle = Math.atan2(this.velocity.y, this.velocity.x);
    const speed = this.velocity.len();
    const angle = baseAngle + (Math.random() - 0.5) * this.spread;
    const vx = Math.cos(angle) * speed;
    const vy = Math.sin(angle) * speed;

    const proj = this.world.addRigidBody({
      label: 'Gun Projectile',
      shape: 'circle',
      position: this.position,
      velocity: { x: vx, y: vy },
      radius: this.radius,
      density: this.density,
      restitution: this.restitution,
      friction: 0.1,
      bullet: this.bullet,
      color: this.color,
      windowId: this.windowId,
      userData: { role: 'projectile' },
    });

    this.activeProjectiles.push({ body: proj, createdAt: this.world.time });
    return proj;
  }

  update(dt: number): void {
    if (!this.enabled) return;
    this.timer += dt;
    if (this.timer >= this.interval) {
      this.timer -= this.interval;
      this.fire();
    }

    for (let i = this.activeProjectiles.length - 1; i >= 0; i--) {
      const entry = this.activeProjectiles[i];
      if (this.world.time - entry.createdAt >= this.life) {
        this.world.removeRigidBody(entry.body.id);
        this.activeProjectiles.splice(i, 1);
      }
    }
  }

  destroy(): void {
    this.unsubscribe();
    for (const p of this.activeProjectiles) {
      this.world.removeRigidBody(p.body.id);
    }
    this.activeProjectiles.length = 0;
  }
}

export function createGun(world: World, config: GunConfig): Gun {
  return new Gun(world, config);
}

export interface WheelVehicleConfig {
  position: IVec2;
  chassisWidth?: number;
  chassisHeight?: number;
  wheelRadius?: number;
  wheelOffset?: number;
  suspensionHertz?: number;
  suspensionDamping?: number;
  maxMotorTorque?: number;
  color?: string;
  windowId?: string;
}

export interface WheelVehicleResult {
  chassis: RigidBody;
  rearWheel: RigidBody;
  frontWheel: RigidBody;
  rearJoint: Joint;
  frontJoint: Joint;
  setDriveSpeed: (speed: number) => void;
}

/**
 * Builds a suspended 2-wheel rover using Box2D-style WheelJoints (axis suspension + motorized drive).
 */
export function createWheeledVehicle(world: World, config: WheelVehicleConfig): WheelVehicleResult {
  const cw = config.chassisWidth ?? 120;
  const ch = config.chassisHeight ?? 28;
  const wr = config.wheelRadius ?? 18;
  const offset = config.wheelOffset ?? cw * 0.36;
  const color = config.color ?? '#38BDF8';
  const group = -nextRagdollGroup++;

  const chassis = world.addRigidBody({
    label: 'Rover Chassis',
    shape: 'box',
    position: config.position,
    width: cw,
    height: ch,
    density: 1.5,
    friction: 0.4,
    groupIndex: group,
    color,
    windowId: config.windowId,
  });

  const rearPos = { x: config.position.x - offset, y: config.position.y + ch * 0.5 + 8 };
  const frontPos = { x: config.position.x + offset, y: config.position.y + ch * 0.5 + 8 };

  const rearWheel = world.addRigidBody({
    label: 'Rear Wheel',
    shape: 'circle',
    position: rearPos,
    radius: wr,
    density: 1.8,
    friction: 1.4,
    restitution: 0.15,
    groupIndex: group,
    color: '#F59E0B',
    windowId: config.windowId,
  });

  const frontWheel = world.addRigidBody({
    label: 'Front Wheel',
    shape: 'circle',
    position: frontPos,
    radius: wr,
    density: 1.8,
    friction: 1.4,
    restitution: 0.15,
    groupIndex: group,
    color: '#F59E0B',
    windowId: config.windowId,
  });

  const rearJoint = world.addJoint({
    type: 'wheel',
    bodyA: chassis,
    bodyB: rearWheel,
    localAnchorA: { x: -offset, y: ch * 0.5 + 8 },
    localAnchorB: { x: 0, y: 0 },
    axis: { x: 0, y: 1 },
    enableSpring: true,
    hertz: config.suspensionHertz ?? 5.5,
    dampingRatio: config.suspensionDamping ?? 0.65,
    enableLimit: true,
    lowerTranslation: -16,
    upperTranslation: 16,
    enableMotor: true,
    motorSpeed: 0,
    maxMotorTorque: config.maxMotorTorque ?? 24000,
    collideConnected: false,
    color: '#94A3B8',
  });

  const frontJoint = world.addJoint({
    type: 'wheel',
    bodyA: chassis,
    bodyB: frontWheel,
    localAnchorA: { x: offset, y: ch * 0.5 + 8 },
    localAnchorB: { x: 0, y: 0 },
    axis: { x: 0, y: 1 },
    enableSpring: true,
    hertz: config.suspensionHertz ?? 5.5,
    dampingRatio: config.suspensionDamping ?? 0.65,
    enableLimit: true,
    lowerTranslation: -16,
    upperTranslation: 16,
    enableMotor: true,
    motorSpeed: 0,
    maxMotorTorque: config.maxMotorTorque ?? 24000,
    collideConnected: false,
    color: '#94A3B8',
  });

  return {
    chassis,
    rearWheel,
    frontWheel,
    rearJoint,
    frontJoint,
    setDriveSpeed(speed: number) {
      rearJoint.setMotorSpeed(speed);
      frontJoint.setMotorSpeed(speed);
    },
  };
}

/**
 * Creates a continuous static terrain chain using 'segment' RigidBodies across a polyline of points.
 */
export function createTerrainChain(
  world: World,
  points: IVec2[],
  options: { thickness?: number; friction?: number; restitution?: number; color?: string; windowId?: string } = {}
): RigidBody[] {
  const segments: RigidBody[] = [];
  if (!Array.isArray(points) || points.length < 2) return segments;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (
      !a ||
      !b ||
      !Number.isFinite(a.x) ||
      !Number.isFinite(a.y) ||
      !Number.isFinite(b.x) ||
      !Number.isFinite(b.y)
    ) {
      continue;
    }
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (dx * dx + dy * dy < 1e-4) continue;

    const mid = { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
    const seg = world.addRigidBody({
      label: `Terrain Seg ${i + 1}`,
      shape: 'segment',
      position: mid,
      p1: { x: a.x - mid.x, y: a.y - mid.y },
      p2: { x: b.x - mid.x, y: b.y - mid.y },
      radius: Math.max(0.5, options.thickness ?? 4),
      isStatic: true,
      friction: options.friction ?? 0.85,
      restitution: options.restitution ?? 0.2,
      color: options.color ?? '#475569',
      windowId: options.windowId,
    });
    segments.push(seg);
  }
  return segments;
}

export function createNGonBody(
  world: World,
  position: IVec2,
  sides: number,
  radius: number,
  options: { color?: string; density?: number; restitution?: number; isStatic?: boolean; windowId?: string } = {}
): RigidBody {
  return world.addRigidBody({
    label: `${sides}-Gon`,
    shape: 'polygon',
    position,
    vertices: createRegularPolygonVertices(sides, radius),
    density: options.density ?? 1.0,
    restitution: options.restitution ?? 0.3,
    isStatic: options.isStatic ?? false,
    color: options.color ?? '#818CF8',
    windowId: options.windowId,
  });
}
