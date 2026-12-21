export { Vec2, Mat2, clamp, createBoxVertices, createRegularPolygonVertices, computeSignedArea, ensureCCW } from './math';
export type { IVec2, AABB } from './math';

export { RigidBody } from './rigidBody';
export { SoftBody } from './softBody';
export type { SoftNode, SoftSpring } from './softBody';
export { ParticleSystem } from './particles';
export type { Particle } from './particles';
export { Joint } from './joints';
export { AlphaWindow } from './window';
export { World } from './world';
export type { WorldConfig } from './world';
export { AlphaGame, createInputState } from './game';
export type {
  AlphaGameConfig,
  AlphaGameEventMap,
  AlphaKeyEventPayload,
  AlphaPointerEventPayload,
  GameInputState,
  GameStatus,
  TouchPoint,
} from './game';
export { CanvasRenderer2D, DEFAULT_DEBUG_OPTIONS } from './renderer';
export type { PointerDragVisual } from './renderer';
export {
  SpatialHashGrid,
  bodyOverlapsCircle,
  canCollide,
  closestPointOnSegment,
  closestPointsBetweenSegments,
  computeSweptAABB,
  computeTimeOfImpact,
  detectRigidCollision,
  pointInBody,
  raycastBody,
} from './collision';
export type { TOIResult } from './collision';

export {
  createLaw,
  createGravityLaw,
  createOrbitalGravityLaw,
  createFrictionAndDragLaw,
  createSpeedLimitLaw,
  createPressureAndBuoyancyLaw,
  createForceFieldLaw,
  createWindowBoundaryLaw,
  createLiftLaw,
  createMagnusLaw,
  createAerodynamicPitchLaw,
  createWindAndTurbulenceLaw,
  createElectrostaticLaw,
  createMagneticLorentzLaw,
  createCentrifugalLaw,
  createHarmonicAnchorLaw,
} from './laws';
export type { ForceFieldEntity, FluidRegionEntity } from './laws';

export { createChain } from './chains';
export type { ChainConfig, ChainResult } from './chains';

export {
  AnimationController,
  PartAnimationTrack,
  FluentAnimator,
  animate,
  fixTilt,
  fixAngle,
  deg,
  rad,
  toDegrees,
  createRigAnimationLaw,
  getRagdollPosePreset,
} from './animation';
export type {
  AnimationWave,
  AnimationMode,
  AnimationTargetKind,
  AnimationKeyframe,
  AngleUnit,
  PartAnimationTrackConfig,
  FixTiltScriptOptions,
  AnimatableTarget,
  RigPoseName,
  BonePoseSpec,
} from './animation';

export { InkPuppetRig, createInkPuppet } from './inkRig';
export type {
  PlayClipOptions,
  TiltFixOptions,
  InkPuppetOptions,
  InkPuppetInfo,
} from './inkRig';

export {
  Skeleton,
  Motion,
  Paint,
  Img,
  ClipPlayer,
  hex,
  shade,
  darkened,
  SS,
  SS_PER_PIXEL,
  bake,
  bakeClip,
  bakeAllClips,
  bakeRest,
  renderPose,
  renderRest,
  auditCharacter,
  auditClip,
  formatReport,
} from '../../ink-and-bones-main/src/index';
export type {
  CharacterSpec,
  BakedClip,
  Pose,
  Part,
  GradeConfig,
  Shadow,
  Color,
  Vec,
  Ease,
  AuditReport,
} from '../../ink-and-bones-main/src/index';

export {
  Skeletons,
  Ragdoll,
  createRagdoll,
  createSpinner,
  Gun,
  createGun,
  createWheeledVehicle,
  createTerrainChain,
  createNGonBody,
} from './assemblies';
export type {
  SkeletonBoneSpec,
  SkeletonJointSpec,
  SkeletonSpec,
  RagdollConfig,
  SpinnerConfig,
  SpinnerResult,
  GunConfig,
  WheelVehicleConfig,
  WheelVehicleResult,
} from './assemblies';

export {
  Box2D,
  ensureBox2DInitialized,
  pxm,
  mpx,
  toBox2DVec,
  toAlphaVec,
  createBox2DWorld,
  stepBox2DWorld,
  destroyBox2DWorld,
  explodeBox2DWorld,
  createAlphaBox2DDraw,
  renderBox2DWorld,
} from './box2d';
export type { Box2DWorldOptions, Box2DRenderOptions } from './box2d';

export {
  createBox,
  createCircle,
  createCapsule,
  createPolygon,
  createSoftBlob,
  createSoftGrid,
  createSoftRope,
  createVortex,
  createAttractor,
  createRepulsor,
  createDirectionalField,
  createFluidRegion,
  createParticles,
  explodeAt,
  spawnToolObject,
  spawn,
} from './builders';
export type { AlphaTool, SpawnableObjectTool } from './builders';

export { mountAlpha } from './runtime';
export type { AlphaRuntimeOptions, AlphaRuntimeHandle } from './runtime';

export {
  resolveAsset,
  listAssets,
  getImageSync,
  loadImage,
  preloadAudio,
  playAudio,
  stopAudio,
  stopAllAudio,
  audio,
} from './media';
export type { AudioHandle } from './media';

export type {
  BodyShapeType,
  PhysicsMaterial,
  RigidBodyConfig,
  SpriteConfig,
  BackgroundImageConfig,
  AudioPlayOptions,
  CollisionAudioOptions,
  ConditionalAudioOptions,
  RagdollSpriteMap,
  SoftBodyMode,
  SoftBodyConfig,
  WindowWallMode,
  WindowConfig,
  ForceFieldType,
  ForceFieldConfig,
  FluidRegionConfig,
  JointType,
  JointConfig,
  ParticleConfig,
  ContactPoint,
  ContactDiagnostics,
  TimeStepOverflowPolicy,
  TimeStepDiagnostics,
  BroadphaseDiagnostics,
  CCDDiagnostics,
  CollisionManifold,
  CollisionEvent,
  SensorEvent,
  RaycastHit,
  PhysicsContext,
  Law,
  SimulationMetrics,
  DebugRenderOptions,
} from './types';
