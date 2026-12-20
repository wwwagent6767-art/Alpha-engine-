import { Vec2, clamp } from './math';
import type { IVec2 } from './math';
import type { RigidBody } from './rigidBody';
import type { Joint } from './joints';
import type { World } from './world';

let nextChainCounter = 1;

export interface ChainConfig {
  /** World coordinates where the top/start of the chain begins */
  startPoint: IVec2;
  /** Number of links in the chain (default: 8) */
  linkCount?: number;
  /** Length of each link capsule/box (default: 26) */
  linkLength?: number;
  /** Radius of each capsule or half-width of box (default: 6) */
  linkRadius?: number;
  /** Shape type of links: 'capsule' | 'box' (default: 'capsule') */
  shape?: 'capsule' | 'box';
  /** Direction vector along which the chain initially hangs (default: { x: 0, y: 1 }) */
  direction?: IVec2;
  /** Whether to pin the top/start link to a fixed world point (default: true) */
  pinStart?: boolean;
  /** Whether to pin the bottom/end link to a fixed world point (default: false) */
  pinEnd?: boolean;
  /** Optional heavy rigid body to attach to the end of the chain (e.g. wrecking ball) */
  endBody?: RigidBody;
  /** Density of each link in kg/px^2 (default: 1.0) */
  density?: number;
  /** Friction coefficient for links (default: 0.3) */
  friction?: number;
  /** Restitution / bounciness of links (default: 0.1) */
  restitution?: number;
  /** Color theme for link bodies (default: '#38BDF8') */
  color?: string;
  /** Color theme for joint indicators (default: '#94A3B8') */
  jointColor?: string;
  /** AlphaWindow ID if scoped to a specific chamber */
  windowId?: string;
  /** Collision category layer and mask bits */
  layer?: number;
  mask?: number;
}

export interface ChainResult {
  links: RigidBody[];
  joints: Joint[];
  startPinJoint: Joint | null;
  endPinJoint: Joint | null;
  endBodyJoint: Joint | null;
}

/**
 * Creates an interconnected kinematic/dynamic chain of capsule or box rigid bodies joined by revolute joints.
 */
export function createChain(world: World, config: ChainConfig): ChainResult {
  const chainId = nextChainCounter++;
  const count = clamp(Math.floor(Number.isFinite(config.linkCount) ? config.linkCount! : 8), 1, 128);
  const length = Math.max(4, Number.isFinite(config.linkLength) ? config.linkLength! : 26);
  const radius = Math.max(1.5, Number.isFinite(config.linkRadius) ? config.linkRadius! : 6);
  const shape = config.shape ?? 'capsule';
  const density = Math.max(0.01, Number.isFinite(config.density) ? config.density! : 1.0);
  const friction = clamp(Number.isFinite(config.friction) ? config.friction! : 0.3, 0, 10);
  const restitution = clamp(Number.isFinite(config.restitution) ? config.restitution! : 0.1, 0, 1);
  const color = config.color ?? '#38BDF8';
  const jointColor = config.jointColor ?? '#94A3B8';
  const windowId = config.windowId;

  const rawDir = config.direction ?? { x: 0, y: 1 };
  const dirVec = Vec2.normalize(rawDir);
  const dirX = dirVec.lenSq() > 1e-8 ? dirVec.x : 0;
  const dirY = dirVec.lenSq() > 1e-8 ? dirVec.y : 1;
  const linkAngle = Math.atan2(dirY, dirX);

  const startX = Number.isFinite(config.startPoint?.x) ? config.startPoint.x : 0;
  const startY = Number.isFinite(config.startPoint?.y) ? config.startPoint.y : 0;

  const links: RigidBody[] = [];
  const joints: Joint[] = [];

  // Half-length vector along link direction
  const halfLen = length * 0.5;

  for (let i = 0; i < count; i++) {
    // Center of link i
    const centerX = startX + dirX * (halfLen + i * length);
    const centerY = startY + dirY * (halfLen + i * length);

    const link = world.addRigidBody({
      id: `chain_${chainId}_link_${i}`,
      shape: shape,
      position: { x: centerX, y: centerY },
      angle: linkAngle,
      length: shape === 'capsule' ? length : undefined,
      radius: shape === 'capsule' ? radius : undefined,
      width: shape === 'box' ? length : undefined,
      height: shape === 'box' ? radius * 2 : undefined,
      density,
      friction,
      restitution,
      color,
      windowId,
      layer: config.layer,
      mask: config.mask,
      userData: { isChainLink: true, linkIndex: i },
    });

    links.push(link);

    if (i > 0) {
      // Connect previous link to current link with revolute joint
      const prevLink = links[i - 1];
      const joint = world.addJoint({
        type: 'revolute',
        bodyA: prevLink,
        bodyB: link,
        localAnchorA: { x: halfLen, y: 0 },
        localAnchorB: { x: -halfLen, y: 0 },
        collideConnected: false,
        color: jointColor,
      });
      joints.push(joint);
    }
  }

  // Pin start to world
  let startPinJoint: Joint | null = null;
  if (config.pinStart !== false && links.length > 0) {
    startPinJoint = world.addJoint({
      type: 'pin',
      bodyA: links[0],
      localAnchorA: { x: -halfLen, y: 0 },
      worldPoint: { x: startX, y: startY },
      color: '#F59E0B',
    });
    joints.push(startPinJoint);
  }

  // Pin end to world
  let endPinJoint: Joint | null = null;
  if (config.pinEnd && links.length > 0) {
    const lastLink = links[links.length - 1];
    const endX = startX + dirX * (count * length);
    const endY = startY + dirY * (count * length);
    endPinJoint = world.addJoint({
      type: 'pin',
      bodyA: lastLink,
      localAnchorA: { x: halfLen, y: 0 },
      worldPoint: { x: endX, y: endY },
      color: '#F59E0B',
    });
    joints.push(endPinJoint);
  }

  // Attach end body
  let endBodyJoint: Joint | null = null;
  if (config.endBody && links.length > 0) {
    const lastLink = links[links.length - 1];
    endBodyJoint = world.addJoint({
      type: 'revolute',
      bodyA: lastLink,
      bodyB: config.endBody,
      localAnchorA: { x: halfLen, y: 0 },
      localAnchorB: { x: 0, y: 0 },
      collideConnected: false,
      color: '#EC4899',
    });
    joints.push(endBodyJoint);
  }

  return {
    links,
    joints,
    startPinJoint,
    endPinJoint,
    endBodyJoint,
  };
}
