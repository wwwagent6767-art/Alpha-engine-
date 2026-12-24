import type { IVec2, Vec2 } from './math';
import type { RigidBody } from './rigidBody';
import type { SoftBody } from './softBody';
import type { ParticleSystem } from './particles';
import type { AlphaWindow } from './window';
import type { World } from './world';

export type BodyShapeType = 'circle' | 'box' | 'polygon' | 'capsule' | 'segment';

export interface PhysicsMaterial {
  /** Dynamic/kinetic friction coefficient (0..1+) */
  friction: number;
  /** Static friction coefficient (0..1+) */
  staticFriction: number;
  /** Restitution / bounciness (0..1) */
  restitution: number;
  /** Material density (used if mass not explicitly specified) */
  density: number;
}

export interface RigidBodyConfig {
  id?: string;
  label?: string;
  shape: BodyShapeType;
  position: IVec2;
  velocity?: IVec2;
  angle?: number;
  angularVelocity?: number;
  radius?: number;
  /** Length between cap centers (for capsule) */
  length?: number;
  /** Local segment start endpoint (relative to position, for 'segment' shape) */
  p1?: IVec2;
  /** Local segment end endpoint (relative to position, for 'segment' shape) */
  p2?: IVec2;
  width?: number;
  height?: number;
  vertices?: IVec2[];
  mass?: number;
  isStatic?: boolean;
  isSensor?: boolean;
  fixedRotation?: boolean;
  /** Enables continuous sub-step swept protection for fast projectiles */
  bullet?: boolean;
  /** Enables low-velocity sleeping optimization */
  enableSleep?: boolean;
  sleepThreshold?: number;
  friction?: number;
  staticFriction?: number;
  restitution?: number;
  density?: number;
  linearDamping?: number;
  angularDamping?: number;
  gravityScale?: number;
  /**
   * Configurable rigidness in [0, 1] (0 = highly flexible/compliant, 1 = highly rigid).
   * Separate from density, mass, strength, and fracture resistance.
   */
  rigidness?: number;
  layer?: number;
  mask?: number;
  /** Negative groupIndex prevents self-collision among bodies sharing the same negative group (Box2D rule) */
  groupIndex?: number;
  color?: string;
  strokeColor?: string;
  sprite?: string | SpriteConfig;
  windowId?: string;
  userData?: Record<string, unknown>;
}

export type BodyTypeOption = 'dynamic' | 'static' | 'kinematic' | 'sensor';

export interface CreateBodyConfig extends Partial<Omit<RigidBodyConfig, 'shape' | 'position'>> {
  type?: BodyTypeOption;
  shape?: BodyShapeType;
  position?: IVec2;
}

export interface SpriteConfig {
  /** Asset ID, project-relative path (e.g. 'assets/sprites/bird_hero.svg'), unique filename, or image URL/data URI */
  src: string;
  /** Explicit draw width in pixels (defaults to body width / diameter) */
  width?: number;
  /** Explicit draw height in pixels (defaults to body height / diameter) */
  height?: number;
  /** Uniform scale multiplier (applied on top of width/height) */
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  /** Offset in body-local pixels */
  offsetX?: number;
  offsetY?: number;
  /** Additional rotation offset in radians */
  rotationOffset?: number;
  flipX?: boolean;
  flipY?: boolean;
  opacity?: number;
  fit?: 'stretch' | 'contain' | 'cover';
  /** When true (default when sprite is set), hides the underlying wireframe/fill shape unless debug AABBs are on */
  hideShape?: boolean;
}

export interface BackgroundImageConfig {
  /** Asset ID, project-relative path (e.g. 'assets/sprites/night_sky.svg'), unique filename, or image URL/data URI */
  src: string;
  fit?: 'cover' | 'contain' | 'stretch' | 'tile';
  opacity?: number;
  tint?: string;
  offsetX?: number;
  offsetY?: number;
  scale?: number;
}

export interface AudioPlayOptions {
  /** Volume from 0.0 to 1.0 */
  volume?: number;
  /** Playback rate multiplier (e.g. 0.5..2.0) */
  rate?: number;
  loop?: boolean;
  /** Minimum milliseconds between retriggers for the same sound */
  cooldownMs?: number;
  /** Optional handle ID for stopping later via stopAudio(id) */
  id?: string;
}

export interface CollisionAudioOptions extends AudioPlayOptions {
  /** Only play if relative impact speed >= minSpeed (px/s) */
  minSpeed?: number;
  /** Filter by a specific body or body ID/label */
  bodyA?: RigidBody | string;
  bodyB?: RigidBody | string;
  /** If true, trigger only on initial contact begin rather than every substep */
  beginOnly?: boolean;
}

export interface ConditionalAudioOptions extends AudioPlayOptions {
  /** When true (default), plays only when the condition transitions from false -> true */
  edgeTrigger?: boolean;
}

export type RagdollSpriteMap = Record<string, string | SpriteConfig>;

export type SoftBodyMode = 'blob' | 'grid' | 'rope';

export interface SoftBodyConfig {
  id?: string;
  label?: string;
  mode: SoftBodyMode;
  position: IVec2;
  /** For 'blob': radius and vertex count */
  radius?: number;
  segments?: number;
  /** For 'grid': columns, rows, cell spacing */
  cols?: number;
  rows?: number;
  spacing?: number;
  /** For 'rope': node count and segment length */
  length?: number;
  /** Mass of each node */
  nodeMass?: number;
  /** Node collision radius */
  nodeRadius?: number;
  /** Spring stiffness (Hooke k) */
  stiffness?: number;
  /** Spring damping */
  damping?: number;
  /** Internal gas pressure coefficient (for pressurized blobs) */
  pressure?: number;
  /**
   * Configurable rigidness in [0, 1] (0 = highly flexible/squishy, 1 = highly rigid/stiff).
   * Controls spring stiffness, damping ratio, and strain-limiting iterations independently of mass/density/tear strength.
   */
  rigidness?: number;
  /** Optional strain limit before springs break (e.g. 2.5 = 250% rest length) */
  tearThreshold?: number;
  /** Pin indices (e.g. [0] or top corners of cloth) */
  pinnedIndices?: number[];
  /** Optional sprite texture mapped via UV coordinates onto deformed softbody triangles */
  sprite?: string | SpriteConfig;
  restitution?: number;
  friction?: number;
  color?: string;
  strokeColor?: string;
  windowId?: string;
  userData?: Record<string, unknown>;
}

export type WindowWallMode = 'solid' | 'wrap' | 'open';

export type WorldOrientationMode = 'landscape' | 'portrait';

export interface WindowConfig {
  id?: string;
  title?: string;
  x?: number;
  y?: number;
  /** Breadth (horizontal span) of the physics simulation & collision area */
  width: number;
  /** Length/height (vertical span) of the physics simulation & collision area */
  height: number;
  /** Output window size declared in "%" (e.g. "100%"). 100% covers the entire device screen in landscape mode. */
  size?: string | number;
  wallMode?: WindowWallMode;
  wallRestitution?: number;
  wallFriction?: number;
  wallThickness?: number;
  background?: string;
  borderColor?: string;
  /** Optional per-window law overrides */
  gravityOverride?: IVec2 | null;
  pressureMultiplier?: number;
}

export type ForceFieldType = 'radial' | 'vortex' | 'directional' | 'drag';

export interface ForceFieldConfig {
  id?: string;
  label?: string;
  type: ForceFieldType;
  position: IVec2;
  radius: number;
  /** Positive attracts, negative repels; for directional, magnitude along direction */
  strength: number;
  /** Direction vector for 'directional' fields */
  direction?: IVec2;
  /** Inverse distance falloff power: 0 = constant, 1 = 1/r, 2 = 1/r^2 */
  falloff?: 0 | 1 | 2;
  enabled?: boolean;
  color?: string;
}

export interface FluidRegionConfig {
  id?: string;
  label?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Fluid density (higher than body density => body floats via buoyancy) */
  density: number;
  /** Linear viscosity / drag inside fluid */
  viscosity: number;
  /** Flow velocity (current) */
  flowVelocity?: IVec2;
  /** Hydrostatic pressure gradient scale */
  pressureScale?: number;
  color?: string;
}

export type JointType =
  | 'distance'
  | 'spring'
  | 'pin'
  | 'revolute'
  | 'prismatic'
  | 'weld'
  | 'wheel'
  | 'motor'
  | 'mouse';

export interface JointConfig {
  id?: string;
  type: JointType;
  bodyA: RigidBody;
  bodyB?: RigidBody | null;
  /** Local anchor on bodyA */
  localAnchorA?: IVec2;
  /** Local anchor on bodyB, or world point if bodyB is null */
  localAnchorB?: IVec2;
  worldPoint?: IVec2;
  /** Target world point (for 'mouse' joint) */
  target?: IVec2;
  length?: number;
  minLength?: number;
  maxLength?: number;
  stiffness?: number;
  damping?: number;
  /** Spring frequency in Hz (Box2D style) */
  enableSpring?: boolean;
  hertz?: number;
  dampingRatio?: number;
  collideConnected?: boolean;
  color?: string;
  /** Revolute / Wheel motor & limits */
  enableMotor?: boolean;
  motorSpeed?: number;
  maxMotorTorque?: number;
  enableLimit?: boolean;
  lowerAngle?: number;
  upperAngle?: number;
  /** Prismatic / Wheel joint axis & limits */
  axis?: IVec2;
  lowerTranslation?: number;
  upperTranslation?: number;
  maxMotorForce?: number;
  /** Weld joint reference angle */
  referenceAngle?: number;
  /** Motor joint offsets & limits */
  linearOffset?: IVec2;
  angularOffset?: number;
  maxForce?: number;
  maxTorque?: number;
  correctionFactor?: number;
  /** Optional joint rigidness in [0, 1] (0 = compliant/soft constraint, 1 = rigid constraint) */
  rigidness?: number;
}

export interface ParticleConfig {
  position: IVec2;
  velocity?: IVec2;
  mass?: number;
  radius?: number;
  restitution?: number;
  life?: number;
  color?: string;
  pressureRadius?: number;
}

export interface ContactPoint {
  position: Vec2;
  penetration: number;
  normalImpulse?: number;
  tangentImpulse?: number;
  localAnchorA?: Vec2;
  localAnchorB?: Vec2;
  velocityBias?: number;
}

export interface ContactDiagnostics {
  activeManifolds: number;
  activeContacts: number;
  capacity: number;
  hardLimit: number;
  peakManifolds: number;
  droppedManifolds: number;
  expansionCount: number;
}

export type TimeStepOverflowPolicy = 'drop' | 'clamp' | 'slowdown';

export interface TimeStepDiagnostics {
  fixedTimeStep: number;
  maxFrameTime: number;
  maxAccumulatedSteps: number;
  overflowPolicy: TimeStepOverflowPolicy;
  accumulator: number;
  interpolationAlpha: number;
  lastStepsExecuted: number;
  droppedTime: number;
  totalSimulatedTime: number;
}

export interface BroadphaseDiagnostics {
  cellSize: number;
  cellCount: number;
  oversizedCount: number;
  itemCount: number;
  maxBucketSize: number;
  poolSize: number;
}

export interface CCDDiagnostics {
  candidatesChecked: number;
  pairsTested: number;
  impactsResolved: number;
  bouncesResolved: number;
}

export interface CollisionManifold {
  bodyA: RigidBody;
  bodyB: RigidBody;
  normal: Vec2;
  penetration: number;
  contacts: ContactPoint[];
  restitution: number;
  staticFriction: number;
  dynamicFriction: number;
}

export interface CollisionEvent {
  bodyA: RigidBody;
  bodyB: RigidBody;
  normal: Vec2;
  penetration: number;
  relativeSpeed: number;
  contacts: ContactPoint[];
}

export interface SensorEvent {
  sensorBody: RigidBody;
  visitorBody: RigidBody;
}

export interface RaycastHit {
  body: RigidBody;
  point: Vec2;
  normal: Vec2;
  distance: number;
}

export interface PhysicsContext {
  world: World;
  dt: number;
  time: number;
  rigidBodies: RigidBody[];
  softBodies: SoftBody[];
  particles: ParticleSystem;
  windows: AlphaWindow[];
}

export interface Law {
  id: string;
  name: string;
  description?: string;
  enabled: boolean;
  priority?: number;
  /** Configurable parameters exposed to inspectors and user code */
  params?: Record<string, number | boolean | string>;
  /** Executed each fixed sub-step before velocity integration */
  applyForces?: (ctx: PhysicsContext) => void;
  /** Executed after velocity integration and constraint solving */
  postIntegrate?: (ctx: PhysicsContext) => void;
}

export interface SimulationMetrics {
  time: number;
  stepCount: number;
  rigidBodyCount: number;
  softBodyCount: number;
  softNodeCount: number;
  particleCount: number;
  fluidParticleCount?: number;
  fragmentCount?: number;
  jointCount: number;
  activeCollisionCount: number;
  kineticEnergy: number;
  potentialEnergy: number;
  averageSoftPressure: number;
  lastStepMs: number;
}

export interface DebugRenderOptions {
  showVelocities: boolean;
  showContacts: boolean;
  showAABBs: boolean;
  showForces: boolean;
  showGrid: boolean;
  showSoftStrain: boolean;
  showRigs: boolean;
  showTelemetryOverlay: boolean;
  showFluidDebug?: boolean;
  showDestructionDebug?: boolean;
}
