export const ALPHA_ENGINE_VERSION = '1.1.0';

export {
  Vec2,
  Vector2,
  Mat2,
  clamp,
  isFiniteNumber,
  safeNumber,
  safeDiv,
  parseSizePercent,
  formatSizePercent,
  aabbOverlaps,
  aabbContainsPoint,
  createBoxVertices,
  createRegularPolygonVertices,
  computeSignedArea,
  ensureCCW,
  centerPolygonAtOrigin,
  computePolygonInertia,
} from './math';
export type { IVec2, IVector2, AABB } from './math';

export { RigidBody } from './rigidBody';
export { SoftBody } from './softBody';
export type { SoftNode, SoftSpring } from './softBody';
export { ParticleSystem } from './particles';
export type { Particle } from './particles';
export { Joint } from './joints';
export { AlphaWindow } from './window';
export {
  World,
  ensureWorldCompatibility,
  getSafePhysicsBounds,
  getSafeSizePercent,
  getSafeWorldMode,
  normalizeWorldMode,
} from './world';
export type { WorldConfig } from './world';
export {
  AlphaConsole,
  alphaConsole,
  installGlobalConsole,
} from './console';
export type {
  ConsoleLevel,
  ConsoleSource,
  ConsoleEntry,
  ConsoleFilter,
  AlphaConsoleOptions,
} from './console';
export {
  DestructionManager,
  signedPolygonArea,
  polygonCentroid,
  ensureCCW as ensurePolygonCCW,
  clipPolygonByHalfPlane,
  bodyShapeToLocalPolygon,
  fragmentConvexPolygon,
} from './destruction';
export type {
  DestructibleBodyConfig,
  BreakableJointConfig,
  DestructionManagerConfig,
  DestructionEvent,
  DestructionStats,
} from './destruction';
export { FluidSimulator } from './fluid';
export type {
  FluidParticle,
  FluidEmitterConfig,
  FluidContainerConfig,
  FluidSimulatorConfig,
  FluidStats,
} from './fluid';
export {
  computeConvexHull,
  extractColliderFromImageData,
  generateEditableSoftMesh,
  buildSpriteEntity,
} from './nature';
export type {
  NatureMode,
  SimpleImageData,
  EditableMeshNode,
  EditableMeshData,
  SpriteNatureConfig,
  NatureEntityHandle,
} from './nature';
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
export { CanvasRenderer2D, DEFAULT_DEBUG_OPTIONS, computeViewportTransform } from './renderer';
export type { PointerDragVisual, WorldViewportTransform } from './renderer';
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

export * as InkAndBones from '../../ink-and-bones-main/src/index';
export {
  ENGINE_VERSION,
  AUTHORING_GUIDE,
  API_REFERENCE,
  add,
  apply,
  basisXform,
  clamp as inkClamp,
  degToRad,
  dist,
  fposmod,
  fromRot,
  identity,
  inverse,
  lerp,
  mul,
  normalize,
  radToDeg,
  smoothstep,
  sub,
  unit,
  Skeleton,
  Motion,
  Paint,
  Img,
  MAX_IMG_PIXELS,
  TRANSPARENT,
  limitImgAllocations,
  sameColor,
  worldDirToLocal,
  ClipPlayer,
  hex,
  shade,
  darkened,
  SS,
  SS_PER_PIXEL,
  bake,
  despeckle,
  bakeClip,
  bakeAllClips,
  bakeRest,
  renderPose,
  renderRest,
  assertClipTiming,
  settleChains,
  simulateChains,
  assertGradeAndShadow,
  colorKey,
  vocabulary,
  changed,
  cxWobble,
  edgeFill,
  islands,
  offVocabPx,
  pocketPx,
  specklePx,
  stats,
  DEFAULT_MIN_FILL,
  auditCharacter,
  auditClip,
  formatReport,
  frameStrip,
  frameStripScaled,
  poseGrid,
  scaleNearest,
  sideBySide,
  zoom,
} from '../../ink-and-bones-main/src/index';
export type {
  CharacterSpec,
  BakedClip,
  Pose,
  Part,
  ChainPart,
  RigidPart,
  ChainDef,
  GradeConfig,
  Shadow,
  Color,
  Vec,
  Affine,
  Rect,
  Ease,
  FrameStats,
  AuditCheck,
  AuditCheckId,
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
export type { AlphaRuntimeOptions, AlphaRuntimeHandle, AlphaSceneMountOptions } from './runtime';

export {
  setAssetBaseUrl,
  setActiveScriptDirectory,
  getAssetBaseUrl,
  getActiveScriptDirectory,
  registerAssets,
  clearRegisteredAssets,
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
export type { AudioHandle, AssetCategory, AssetFile, ResolvedMediaAsset } from './media';

export type {
  BodyShapeType,
  BodyTypeOption,
  CreateBodyConfig,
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
  WorldOrientationMode,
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
