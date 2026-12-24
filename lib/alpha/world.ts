import {
  AnimatableTarget,
  AnimationController,
  FixTiltScriptOptions,
  FluentAnimator,
  PartAnimationTrack,
  PartAnimationTrackConfig,
  animate as animateFn,
  createRigAnimationLaw,
  fixTilt as fixTiltFn,
} from './animation';
import {
  SpatialHashGrid,
  TOIResult,
  bodyOverlapsCircle,
  canCollide,
  computeSweptAABB,
  computeTimeOfImpact,
  detectRigidCollision,
  pointInBody,
  raycastBody,
} from './collision';
import type { CharacterSpec } from '../../ink-and-bones-main/src/index';
import { InkPuppetOptions, InkPuppetRig, createInkPuppet } from './inkRig';
import { Joint } from './joints';
import {
  FluidRegionEntity,
  ForceFieldEntity,
  createForceFieldLaw,
  createFrictionAndDragLaw,
  createGravityLaw,
  createOrbitalGravityLaw,
  createPressureAndBuoyancyLaw,
  createSpeedLimitLaw,
  createWindowBoundaryLaw,
} from './laws';
import { AABB, IVec2, Vec2, aabbOverlaps, clamp, formatSizePercent, parseSizePercent } from './math';
import { ParticleSystem } from './particles';
import { RigidBody } from './rigidBody';
import { SoftBody, SoftNode } from './softBody';
import {
  AudioHandle,
  listAssets as listAssetsFn,
  playAudio as playAudioFn,
  stopAllAudio as stopAllAudioFn,
  stopAudio as stopAudioFn,
} from './media';
import { alphaConsole } from './console';
import { DestructionManager } from './destruction';
import { FluidSimulator } from './fluid';
import { NatureEntityHandle, SpriteNatureConfig, buildSpriteEntity } from './nature';
import type {
  AudioPlayOptions,
  BackgroundImageConfig,
  BroadphaseDiagnostics,
  CCDDiagnostics,
  CollisionAudioOptions,
  CollisionEvent,
  CollisionManifold,
  ConditionalAudioOptions,
  ContactDiagnostics,
  CreateBodyConfig,
  FluidRegionConfig,
  ForceFieldConfig,
  JointConfig,
  Law,
  PhysicsContext,
  RaycastHit,
  RigidBodyConfig,
  SensorEvent,
  SimulationMetrics,
  SoftBodyConfig,
  TimeStepDiagnostics,
  TimeStepOverflowPolicy,
  WindowConfig,
  WorldOrientationMode,
} from './types';
import type { AssetCategory, AssetFile } from '../file-explorer/types/AssetTypes';
import { AlphaWindow } from './window';

/** Stride for exact numeric pair keys: minId * PAIR_STRIDE + maxId (safe integer up to 67,108,863) */
const PAIR_STRIDE = 67108864;
const SOFT_NODE_STRIDE = 4096;

interface CachedManifold {
  normal: Vec2;
  contacts: Array<{ position: Vec2; normalImpulse: number; tangentImpulse: number }>;
}

export interface WorldConfig {
  /** Breadth (horizontal span) of the physics simulation & collision area */
  width?: number;
  /** Length/height (vertical span) of the physics simulation & collision area */
  height?: number;
  /** Output window size declared in "%" (e.g. "100%"). 100% covers the entire device screen in landscape mode. */
  size?: string | number;
  /** Viewport orientation created with the World: 'landscape' (default) or 'portrait'. */
  mode?: WorldOrientationMode;
  gravity?: IVec2;
  backgroundColor?: string;
  backgroundImage?: string | BackgroundImageConfig;
  velocityIterations?: number;
  positionIterations?: number;
  subSteps?: number;
  timeScale?: number;
  enableDefaultWindow?: boolean;
  maxManifolds?: number;
  /** Fixed simulation timestep (seconds) used by World.update(). Default: 1/60 */
  fixedTimeStep?: number;
  /** Maximum frame delta (seconds) accepted by World.update() before overflow policy applies. Default: 0.25 */
  maxFrameTime?: number;
  /** Maximum fixed simulation steps executed per World.update() call (spiral-of-death guard). Default: 4 */
  maxAccumulatedSteps?: number;
  /** Behavior when frame delta exceeds maxFrameTime or maxAccumulatedSteps. Default: 'clamp' */
  overflowPolicy?: TimeStepOverflowPolicy;
  /** Optional integer PRNG seed for deterministic explode() scatter within a session */
  randomSeed?: number | null;
}

export function getSafePhysicsBounds(world: unknown): { x: number; y: number; width: number; height: number } {
  if (
    world &&
    typeof (world as { getPhysicsBounds?: () => { x: number; y: number; width: number; height: number } })
      .getPhysicsBounds === 'function'
  ) {
    try {
      return (
        world as { getPhysicsBounds: () => { x: number; y: number; width: number; height: number } }
      ).getPhysicsBounds();
    } catch {
      // Fall through to fallback extraction if calling getPhysicsBounds fails
    }
  }
  const obj = (world ?? {}) as {
    windows?: Array<{ x?: number; y?: number; width?: number; height?: number; left?: number; top?: number; right?: number; bottom?: number }>;
    defaultPhysicsWidth?: number;
    defaultPhysicsHeight?: number;
    width?: number;
    height?: number;
  };
  const wins = Array.isArray(obj.windows) ? obj.windows : [];
  if (wins.length === 1 && wins[0] && Number.isFinite(wins[0].width) && Number.isFinite(wins[0].height)) {
    const w = wins[0];
    return { x: w.x ?? 0, y: w.y ?? 0, width: Math.max(80, w.width!), height: Math.max(80, w.height!) };
  }
  if (wins.length > 1) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const win of wins) {
      const left = win.left ?? win.x ?? 0;
      const top = win.top ?? win.y ?? 0;
      const right = win.right ?? (win.x ?? 0) + (win.width ?? 0);
      const bottom = win.bottom ?? (win.y ?? 0) + (win.height ?? 0);
      if (left < minX) minX = left;
      if (top < minY) minY = top;
      if (right > maxX) maxX = right;
      if (bottom > maxY) maxY = bottom;
    }
    if (Number.isFinite(minX) && Number.isFinite(maxX) && maxX > minX) {
      return {
        x: minX,
        y: minY,
        width: Math.max(80, maxX - minX),
        height: Math.max(80, maxY - minY),
      };
    }
  }
  const defaultW = Number.isFinite(obj.defaultPhysicsWidth)
    ? obj.defaultPhysicsWidth!
    : Number.isFinite(obj.width)
    ? obj.width!
    : 900;
  const defaultH = Number.isFinite(obj.defaultPhysicsHeight)
    ? obj.defaultPhysicsHeight!
    : Number.isFinite(obj.height)
    ? obj.height!
    : 540;
  return { x: 0, y: 0, width: Math.max(80, defaultW), height: Math.max(80, defaultH) };
}

export function getSafeSizePercent(world: unknown, fallback: number = 100): number {
  if (
    world &&
    typeof (world as { getSizePercent?: () => number }).getSizePercent === 'function'
  ) {
    try {
      return (world as { getSizePercent: () => number }).getSizePercent();
    } catch {
      // Fall through to fallback extraction if getSizePercent fails
    }
  }
  const obj = (world ?? {}) as {
    size?: string | number;
    windows?: Array<{ size?: string | number }>;
  };
  const raw = obj.windows?.[0]?.size ?? obj.size;
  return parseSizePercent(raw, fallback);
}

export function normalizeWorldMode(
  mode: unknown,
  fallback: WorldOrientationMode = 'landscape'
): WorldOrientationMode {
  if (typeof mode === 'string') {
    const clean = mode.trim().toLowerCase();
    if (clean === 'portrait') return 'portrait';
    if (clean === 'landscape') return 'landscape';
  }
  return fallback;
}

export function getSafeWorldMode(
  world: unknown,
  fallback: WorldOrientationMode = 'landscape'
): WorldOrientationMode {
  if (
    world &&
    typeof (world as { getMode?: () => WorldOrientationMode }).getMode === 'function'
  ) {
    try {
      return normalizeWorldMode(
        (world as { getMode: () => WorldOrientationMode }).getMode(),
        fallback
      );
    } catch {
      // Fall through to property lookup
    }
  }
  const obj = (world ?? {}) as { mode?: unknown };
  return normalizeWorldMode(obj.mode, fallback);
}

export function ensureWorldCompatibility(world: unknown): void {
  if (!world || typeof world !== 'object') return;
  const anyWorld = world as Record<string, unknown>;
  if (typeof anyWorld.getPhysicsBounds !== 'function') {
    anyWorld.getPhysicsBounds = function (this: unknown) {
      return getSafePhysicsBounds(this);
    };
  }
  if (typeof anyWorld.getSizePercent !== 'function') {
    anyWorld.getSizePercent = function (this: unknown) {
      return getSafeSizePercent(this);
    };
  }
  if (typeof anyWorld.setSize !== 'function') {
    anyWorld.setSize = function (this: unknown, size: string | number) {
      const formatted = formatSizePercent(size, getSafeSizePercent(this));
      (this as { size?: string }).size = formatted;
      const wins = (this as { windows?: Array<{ setSize?: (s: string) => void }> }).windows;
      if (wins && wins[0] && typeof wins[0].setSize === 'function') {
        wins[0].setSize(formatted);
      }
    };
  }
  if (typeof anyWorld.getMode !== 'function') {
    anyWorld.getMode = function (this: unknown) {
      return getSafeWorldMode(this);
    };
  }
  if (typeof anyWorld.setMode !== 'function') {
    anyWorld.setMode = function (this: unknown, mode: WorldOrientationMode) {
      (this as { mode?: WorldOrientationMode }).mode = normalizeWorldMode(
        mode,
        getSafeWorldMode(this)
      );
    };
  }
}

export class World {
  windows: AlphaWindow[] = [];
  rigidBodies: RigidBody[] = [];
  softBodies: SoftBody[] = [];
  joints: Joint[] = [];
  forceFields: ForceFieldEntity[] = [];
  fluidRegions: FluidRegionEntity[] = [];
  particles: ParticleSystem = new ParticleSystem();
  /** Modular Destructible World Subsystem (damage, polygon fragmentation, breakable joints, deferred mutation). */
  destruction: DestructionManager = new DestructionManager();
  /** Modular 2D SPH Fluid Simulator (separate from decorative ParticleSystem). */
  fluid: FluidSimulator = new FluidSimulator();
  laws: Law[] = [];
  animator: AnimationController = new AnimationController();
  puppets: InkPuppetRig[] = [];
  /** HTML5 elements or markup strings mounted inside the same output window as the physics canvas. */
  htmlOverlays: unknown[] = [];
  private htmlOverlayListeners = new Set<() => void>();
  ragdolls: Array<{
    groupIndex: number;
    bones: Array<{ name: string; body: RigidBody; joint: Joint | null }>;
    setColor: (color: string, strokeColor?: string) => void;
    animateBone: (boneName: string, config?: Partial<PartAnimationTrackConfig>) => PartAnimationTrack | null;
    animatePose: (pose: 'idle' | 'wave' | 'walk' | 'kick' | 'jump' | 'tpose', opts?: { frequencyScale?: number; stiffness?: number }) => PartAnimationTrack[];
    setBoneAngle: (boneName: string, angleRad: number) => void;
    clearAnimations: () => void;
  }> = [];

  size: string;
  mode: WorldOrientationMode;
  backgroundColor: string;
  backgroundImage: BackgroundImageConfig | null = null;
  velocityIterations: number;
  positionIterations: number;
  subSteps: number;
  timeScale: number;
  private readonly defaultPhysicsWidth: number;
  private readonly defaultPhysicsHeight: number;

  time: number = 0;
  stepCount: number = 0;
  lastStepMs: number = 0;
  activeManifolds: CollisionManifold[] = [];

  /** Fixed-timestep accumulator state for smooth rendering interpolation */
  fixedTimeStep: number;
  maxFrameTime: number;
  maxAccumulatedSteps: number;
  overflowPolicy: TimeStepOverflowPolicy;
  interpolationAlpha: number = 1;
  private accumulator: number = 0;
  private droppedTime: number = 0;
  private lastStepsExecuted: number = 0;

  private nextSimId: number = 1;
  private nextSoftSimId: number = 1;
  private rngState: number | null = null;

  private broadphase = new SpatialHashGrid<RigidBody>(96);
  private softNodeGrid = new SpatialHashGrid<{ body: SoftBody; node: SoftNode }>(28);
  private broadphaseCandidates: RigidBody[] = [];
  private broadphaseSeen = new Set<RigidBody>();
  private nonCollidingJointPairSet = new Set<number>();
  private jointsDirty: boolean = true;
  private solidBodiesBuf: RigidBody[] = [];
  private sweptAabbBuf: AABB = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  private ccdHandledPairs = new Set<number>();
  private ccdRemainingDt = new Map<number, number>();
  private ccdImpactManifolds: CollisionManifold[] = [];
  private ccdDiagnostics: CCDDiagnostics = {
    candidatesChecked: 0,
    pairsTested: 0,
    impactsResolved: 0,
    bouncesResolved: 0,
  };
  private lastBroadphaseTuneStep: number = -1;
  private lastBroadphaseTuneBodyCount: number = 0;

  private manifoldCapacity: number = 512;
  private readonly maxManifoldsHardLimit: number;
  private peakManifoldsCount: number = 0;
  private droppedManifoldsCount: number = 0;
  private manifoldExpansionCount: number = 0;
  private contactCache = new Map<number, CachedManifold>();
  private nextContactCache = new Map<number, CachedManifold>();

  private collisionListeners: Array<(event: CollisionEvent) => void> = [];
  private collisionBeginListeners: Array<(event: CollisionEvent) => void> = [];
  private collisionEndListeners: Array<(bodyA: RigidBody, bodyB: RigidBody) => void> = [];
  private hitListeners: Array<{ minSpeed: number; cb: (event: CollisionEvent) => void }> = [];
  private sensorEnterListeners: Array<(event: SensorEvent) => void> = [];
  private sensorExitListeners: Array<(event: SensorEvent) => void> = [];
  private beforeStepListeners: Array<(dt: number, world: World) => void> = [];
  private afterStepListeners: Array<(dt: number, world: World) => void> = [];
  private renderHooks: Array<(ctx: CanvasRenderingContext2D, world: World) => void> = [];

  private customFilterCallback?: (a: RigidBody, b: RigidBody) => boolean;
  private preSolveCallback?: (manifold: CollisionManifold) => boolean;

  private prevContactPairs = new Map<number, [RigidBody, RigidBody]>();
  private currContactPairsBuf = new Map<number, [RigidBody, RigidBody]>();
  private prevSensorPairs = new Map<number, { sensor: RigidBody; visitor: RigidBody }>();
  private currSensorPairsBuf = new Map<number, { sensor: RigidBody; visitor: RigidBody }>();

  private fieldCounter = 1;
  private fluidCounter = 1;

  constructor(config: WorldConfig = {}) {
    this.mode = normalizeWorldMode(config.mode, 'landscape');
    const fallbackW = this.mode === 'portrait' ? 540 : 900;
    const fallbackH = this.mode === 'portrait' ? 900 : 560;
    this.defaultPhysicsWidth = Math.max(80, Number.isFinite(config.width) ? config.width! : fallbackW);
    this.defaultPhysicsHeight = Math.max(80, Number.isFinite(config.height) ? config.height! : fallbackH);
    this.size = formatSizePercent(config.size, 100);
    this.backgroundColor = config.backgroundColor ?? '#0B111E';
    if (config.backgroundImage) {
      this.setBackgroundImage(config.backgroundImage);
    }
    this.velocityIterations = clamp(Math.floor(config.velocityIterations ?? 10), 1, 64);
    this.positionIterations = clamp(Math.floor(config.positionIterations ?? 4), 1, 32);
    this.subSteps = clamp(Math.floor(config.subSteps ?? 2), 1, 16);
    this.timeScale = Number.isFinite(config.timeScale) ? clamp(config.timeScale!, 0.05, 5) : 1.0;
    this.fixedTimeStep = clamp(
      Number.isFinite(config.fixedTimeStep) ? config.fixedTimeStep! : 1 / 60,
      1 / 240,
      1 / 15
    );
    this.maxFrameTime = clamp(
      Number.isFinite(config.maxFrameTime) ? config.maxFrameTime! : 0.25,
      this.fixedTimeStep,
      1.0
    );
    this.maxAccumulatedSteps = clamp(
      Math.floor(Number.isFinite(config.maxAccumulatedSteps) ? config.maxAccumulatedSteps! : 4),
      1,
      16
    );
    this.overflowPolicy = config.overflowPolicy ?? 'clamp';
    this.setRandomSeed(config.randomSeed ?? null);

    this.maxManifoldsHardLimit = clamp(
      Math.floor(Number.isFinite(config.maxManifolds) ? config.maxManifolds! : 4096),
      512,
      16384
    );
    this.manifoldCapacity = Math.min(512, this.maxManifoldsHardLimit);

    if (config.enableDefaultWindow !== false) {
      this.addWindow({
        id: 'main',
        title: 'Primary Chamber',
        x: 0,
        y: 0,
        width: this.defaultPhysicsWidth,
        height: this.defaultPhysicsHeight,
        size: this.size,
        wallMode: 'solid',
        wallRestitution: 0.45,
        wallFriction: 0.3,
        background: config.backgroundColor ? 'transparent' : 'rgba(15, 23, 42, 0.35)',
      });
    }

    const g = config.gravity ?? { x: 0, y: 480 };
    this.installDefaultLaws(g.x, g.y);

    this.getPhysicsBounds = this.getPhysicsBounds.bind(this);
    this.getSizePercent = this.getSizePercent.bind(this);
    this.setSize = this.setSize.bind(this);
    this.getMode = this.getMode.bind(this);
    this.setMode = this.setMode.bind(this);
    ensureWorldCompatibility(this);
  }

  /** Sets an optional Mulberry32 PRNG seed for deterministic explode() scatter; pass null for Math.random. */
  setRandomSeed(seed: number | null): void {
    this.rngState = seed !== null && Number.isFinite(seed) ? seed >>> 0 : null;
  }

  private nextRandom(): number {
    if (this.rngState === null) return Math.random();
    let t = (this.rngState += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private bodyPairKey(a: RigidBody, b: RigidBody): number {
    return a.simId < b.simId ? a.simId * PAIR_STRIDE + b.simId : b.simId * PAIR_STRIDE + a.simId;
  }

  /** Resets the fixed-timestep accumulator (call on browser tab resume or pause/play toggle). */
  resetAccumulator(): void {
    this.accumulator = 0;
    this.interpolationAlpha = 1;
    this.lastStepsExecuted = 0;
    for (let i = 0; i < this.rigidBodies.length; i++) {
      this.rigidBodies[i].snapshotTransform();
    }
  }

  getContactDiagnostics(): ContactDiagnostics {
    let activeContacts = 0;
    for (let i = 0; i < this.activeManifolds.length; i++) {
      activeContacts += this.activeManifolds[i].contacts.length;
    }
    return {
      activeManifolds: this.activeManifolds.length,
      activeContacts,
      capacity: this.manifoldCapacity,
      hardLimit: this.maxManifoldsHardLimit,
      peakManifolds: this.peakManifoldsCount,
      droppedManifolds: this.droppedManifoldsCount,
      expansionCount: this.manifoldExpansionCount,
    };
  }

  getTimeStepDiagnostics(): TimeStepDiagnostics {
    return {
      fixedTimeStep: this.fixedTimeStep,
      maxFrameTime: this.maxFrameTime,
      maxAccumulatedSteps: this.maxAccumulatedSteps,
      overflowPolicy: this.overflowPolicy,
      accumulator: this.accumulator,
      interpolationAlpha: this.interpolationAlpha,
      lastStepsExecuted: this.lastStepsExecuted,
      droppedTime: this.droppedTime,
      totalSimulatedTime: this.time,
    };
  }

  getBroadphaseDiagnostics(): BroadphaseDiagnostics {
    return this.broadphase.getStats();
  }

  getCCDDiagnostics(): CCDDiagnostics {
    return { ...this.ccdDiagnostics };
  }

  private installDefaultLaws(gx: number, gy: number): void {
    this.laws = [
      createRigAnimationLaw(this.animator),
      createGravityLaw(gx, gy),
      createOrbitalGravityLaw(18000, 35),
      createFrictionAndDragLaw(0.015, 0.02, 1.0),
      createForceFieldLaw(),
      createPressureAndBuoyancyLaw(1.0),
      createSpeedLimitLaw(1600, 24),
      createWindowBoundaryLaw(),
    ];
    this.sortLaws();
  }

  private sortLaws(): void {
    this.laws.sort((a, b) => {
      const diff = (a.priority ?? 0) - (b.priority ?? 0);
      if (diff !== 0) return diff;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
  }

  // --- Laws API ---
  addLaw(law: Law): Law {
    const existingIdx = this.laws.findIndex((l) => l.id === law.id);
    if (existingIdx >= 0) {
      this.laws[existingIdx] = law;
    } else {
      this.laws.push(law);
    }
    this.sortLaws();
    return law;
  }

  removeLaw(id: string): boolean {
    const idx = this.laws.findIndex((l) => l.id === id);
    if (idx < 0) return false;
    this.laws.splice(idx, 1);
    return true;
  }

  getLaw(id: string): Law | undefined {
    return this.laws.find((l) => l.id === id);
  }

  setLawEnabled(id: string, enabled: boolean): void {
    const law = this.getLaw(id);
    if (law) law.enabled = enabled;
  }

  setLawParam(id: string, key: string, value: number | boolean | string): void {
    const law = this.getLaw(id);
    if (law) {
      if (!law.params) law.params = {};
      law.params[key] = value;
    }
  }

  setTimeScale(scale: number): void {
    this.timeScale = clamp(scale, 0.05, 5);
  }

  setAnimationPlaying(playing: boolean): void {
    this.animator.playing = playing;
  }

  setAnimationSpeed(speed: number): void {
    const clamped = clamp(speed, 0.05, 5);
    this.animator.speed = clamped;
    this.setLawParam('rig_animation', 'speed', clamped);
  }

  setSolverIterations(velocityIterations: number, positionIterations?: number): void {
    this.velocityIterations = Math.max(1, Math.floor(velocityIterations));
    if (positionIterations !== undefined) {
      this.positionIterations = Math.max(1, Math.floor(positionIterations));
    }
  }

  setBackgroundColor(color: string, syncPrimaryWindow: boolean = true): void {
    this.backgroundColor = color;
    if (syncPrimaryWindow) {
      const mainWin = this.getWindow('main');
      if (mainWin) {
        mainWin.background = 'transparent';
      }
    }
  }

  /**
   * Sets an imported Asset Explorer image (path/ID/filename) or URL/data URI as the world background.
   */
  setBackgroundImage(
    srcOrConfig: string | BackgroundImageConfig,
    options: Omit<BackgroundImageConfig, 'src'> = {}
  ): this {
    if (typeof srcOrConfig === 'string') {
      this.backgroundImage = {
        src: srcOrConfig,
        fit: options.fit ?? 'cover',
        opacity: options.opacity ?? 1,
        tint: options.tint,
        offsetX: options.offsetX ?? 0,
        offsetY: options.offsetY ?? 0,
        scale: options.scale ?? 1,
      };
    } else {
      this.backgroundImage = {
        fit: 'cover',
        opacity: 1,
        offsetX: 0,
        offsetY: 0,
        scale: 1,
        ...srcOrConfig,
      };
    }
    const mainWin = this.getWindow('main');
    if (mainWin) {
      mainWin.background = 'transparent';
    }
    return this;
  }

  clearBackgroundImage(): this {
    this.backgroundImage = null;
    return this;
  }

  /**
   * Mount a standard HTML5 element (or HTML string) inside the same output window as the physics canvas.
   * Returns a cleanup function that removes the mounted overlay.
   */
  mountHTML(elementOrHtml: unknown): () => void {
    this.htmlOverlays.push(elementOrHtml);
    this.notifyHTMLOverlayListeners();
    return () => {
      const idx = this.htmlOverlays.indexOf(elementOrHtml);
      if (idx >= 0) {
        this.htmlOverlays.splice(idx, 1);
        this.notifyHTMLOverlayListeners();
      }
    };
  }

  /** Remove all HTML5 overlays mounted on this world. */
  clearHTML(): this {
    if (this.htmlOverlays.length === 0) return this;
    this.htmlOverlays = [];
    this.notifyHTMLOverlayListeners();
    return this;
  }

  getHTMLOverlays(): readonly unknown[] {
    return this.htmlOverlays;
  }

  onHTMLOverlayChange(listener: () => void): () => void {
    this.htmlOverlayListeners.add(listener);
    return () => {
      this.htmlOverlayListeners.delete(listener);
    };
  }

  private notifyHTMLOverlayListeners(): void {
    for (const listener of this.htmlOverlayListeners) {
      try {
        listener();
      } catch {
        // Never allow overlay subscribers to disrupt physics stepping
      }
    }
  }

  /**
   * Plays an audio asset from the Asset Explorer (path/ID/unique filename) or direct URL.
   */
  playAudio(ref: string, options: AudioPlayOptions = {}): AudioHandle | null {
    return playAudioFn(ref, options);
  }

  stopAudio(id: string): boolean {
    return stopAudioFn(id);
  }

  stopAllAudio(): void {
    stopAllAudioFn();
  }

  listAssets(category?: AssetCategory): AssetFile[] {
    return listAssetsFn(category);
  }

  /**
   * Plays an audio asset whenever a collision matching the optional filter/speed threshold occurs.
   * Returns an unsubscribe function.
   */
  playAudioOnCollision(ref: string, options: CollisionAudioOptions = {}): () => void {
    const minSpeed = options.minSpeed ?? 40;
    const matchesBody = (body: RigidBody, filter?: RigidBody | string): boolean => {
      if (!filter) return true;
      if (typeof filter === 'string') {
        return body.id === filter || body.label === filter;
      }
      return body === filter || body.id === filter.id;
    };

    const handler = (evt: CollisionEvent) => {
      if (evt.relativeSpeed < minSpeed) return;
      if (options.bodyA || options.bodyB) {
        const direct =
          matchesBody(evt.bodyA, options.bodyA) && matchesBody(evt.bodyB, options.bodyB);
        const swapped =
          matchesBody(evt.bodyB, options.bodyA) && matchesBody(evt.bodyA, options.bodyB);
        if (!direct && !swapped) return;
      }
      this.playAudio(ref, {
        volume: options.volume,
        rate: options.rate,
        loop: options.loop,
        cooldownMs: options.cooldownMs ?? 90,
        id: options.id,
      });
    };

    return options.beginOnly ? this.onCollisionBegin(handler) : this.onCollision(handler);
  }

  /**
   * Plays an audio asset whenever a user condition predicate evaluates to true.
   * By default (`edgeTrigger: true`), triggers once on each false -> true transition.
   * Returns an unsubscribe function.
   */
  playAudioOnCondition(
    condition: (world: World) => boolean,
    ref: string,
    options: ConditionalAudioOptions = {}
  ): () => void {
    const edgeTrigger = options.edgeTrigger ?? true;
    let wasTrue = false;

    return this.afterStep((_dt, w) => {
      let isTrue = false;
      try {
        isTrue = Boolean(condition(w));
      } catch {
        return;
      }
      const shouldFire = edgeTrigger ? isTrue && !wasTrue : isTrue;
      wasTrue = isTrue;
      if (shouldFire) {
        w.playAudio(ref, {
          volume: options.volume,
          rate: options.rate,
          loop: options.loop,
          cooldownMs: options.cooldownMs ?? 120,
          id: options.id,
        });
      }
    });
  }

  setObjectColor(id: string, color: string, strokeColor?: string): void {
    const rb = this.rigidBodies.find((b) => b.id === id);
    if (rb) {
      rb.color = color;
      if (strokeColor) rb.strokeColor = strokeColor;
      return;
    }
    const sb = this.softBodies.find((s) => s.id === id);
    if (sb) {
      sb.color = color;
      if (strokeColor) sb.strokeColor = strokeColor;
    }
  }

  setGroupColor(groupIndex: number, color: string, strokeColor?: string): void {
    for (const rb of this.rigidBodies) {
      if (rb.groupIndex === groupIndex || rb.userData?.ragdollGroup === Math.abs(groupIndex)) {
        rb.color = color;
        if (strokeColor) rb.strokeColor = strokeColor;
      }
    }
  }

  setAllObjectsColor(color: string, strokeColor?: string): void {
    for (const rb of this.rigidBodies) {
      if (rb.isSensor && rb.color === 'transparent') continue;
      rb.color = color;
      if (strokeColor) rb.strokeColor = strokeColor;
    }
    for (const sb of this.softBodies) {
      sb.color = color;
      if (strokeColor) sb.strokeColor = strokeColor;
    }
  }

  /**
   * Animates a single body part (a Joint or RigidBody) via the world's Rig Animation Law.
   */
  animateBodyPart(
    target: Joint | RigidBody,
    config: Partial<PartAnimationTrackConfig> = {}
  ): PartAnimationTrack {
    const isJoint = 'localAnchorA' in target;
    const track = this.animator.addTrack({
      id: config.id ?? (isJoint ? `part_${target.id}` : `body_ang_${target.id}`),
      name: config.name ?? (isJoint ? `${target.bodyB?.label ?? target.id} (Joint)` : target.label),
      targetKind: config.targetKind ?? (isJoint ? 'joint_angle' : 'body_angle'),
      joint: isJoint ? target : config.joint ?? null,
      body: isJoint ? target.bodyB ?? null : target,
      mode: config.mode ?? (config.keyframes?.length ? 'keyframes' : 'procedural'),
      wave: config.wave ?? 'sine',
      baseValue: config.baseValue ?? 0,
      amplitude: config.amplitude ?? 0.65,
      frequency: config.frequency ?? 1.2,
      phase: config.phase ?? 0,
      stiffness: config.stiffness ?? 150,
      damping: config.damping ?? 18,
      maxTorque: config.maxTorque ?? 650000,
      keyframes: config.keyframes,
      duration: config.duration,
      loop: config.loop,
      customEvaluator: config.customEvaluator,
      enabled: config.enabled ?? true,
    });
    return track;
  }

  /**
   * Animates a whole body (RigidBody or SoftBody) with position/rotation waves or keyframes.
   */
  animateWholeBody(
    target: RigidBody | SoftBody,
    config: Partial<PartAnimationTrackConfig> = {}
  ): PartAnimationTrack {
    const isSoft = 'nodes' in target;
    return this.animator.addTrack({
      id: config.id ?? `whole_${target.id}`,
      name: config.name ?? `${target.label} (Whole)`,
      targetKind: config.targetKind ?? (isSoft ? 'soft_pressure' : 'body_position'),
      body: isSoft ? null : target,
      softBody: isSoft ? target : null,
      basePosition: config.basePosition ?? (isSoft ? undefined : target.position.clone()),
      amplitudeX: config.amplitudeX ?? 60,
      amplitudeY: config.amplitudeY ?? 25,
      baseValue: config.baseValue ?? (isSoft ? target.pressure : 0),
      amplitude: config.amplitude ?? (isSoft ? 80 : 0.4),
      frequency: config.frequency ?? 0.8,
      phase: config.phase ?? 0,
      wave: config.wave ?? 'sine',
      mode: config.mode ?? (config.keyframes?.length ? 'keyframes' : 'procedural'),
      stiffness: config.stiffness ?? 95,
      damping: config.damping ?? 14,
      maxForce: config.maxForce ?? 18000,
      keyframes: config.keyframes,
      duration: config.duration,
      loop: config.loop,
      repeat: config.repeat,
      yoyo: config.yoyo,
      delay: config.delay,
      holdAfterComplete: config.holdAfterComplete,
      onComplete: config.onComplete,
      unit: config.unit,
      customEvaluator: config.customEvaluator,
      enabled: config.enabled ?? true,
    });
  }

  /**
   * Attach an @sero-ai/ink-and-bones CharacterSpec or InkPuppetRig to a RigidBody or world position.
   */
  attachPuppet(
    target: RigidBody | IVec2 | null,
    specOrPuppet: CharacterSpec | InkPuppetRig,
    opts: InkPuppetOptions = {}
  ): InkPuppetRig {
    const isBody = target !== null && 'shape' in target && 'position' in target;
    const puppet =
      specOrPuppet instanceof InkPuppetRig
        ? specOrPuppet
        : createInkPuppet(specOrPuppet, {
            ...opts,
            body: isBody ? (target as RigidBody) : opts.body ?? null,
            position: !isBody && target ? (target as IVec2) : opts.position,
          });

    if (specOrPuppet instanceof InkPuppetRig) {
      if (isBody) {
        puppet.followBody(target as RigidBody, {
          hideBodyShape: opts.hideBodyShape,
          syncBodyAngle: opts.syncBodyAngle,
        });
      } else if (target) {
        puppet.position.set((target as IVec2).x, (target as IVec2).y);
      }
    }

    const idx = this.puppets.findIndex((p) => p.id === puppet.id);
    if (idx >= 0) this.puppets[idx] = puppet;
    else this.puppets.push(puppet);
    return puppet;
  }

  getPuppet(id: string): InkPuppetRig | undefined {
    return this.puppets.find((p) => p.id === id);
  }

  removePuppet(id: string): boolean {
    const idx = this.puppets.findIndex((p) => p.id === id);
    if (idx < 0) return false;
    this.puppets.splice(idx, 1);
    return true;
  }

  fixTilt(
    target: RigidBody | Joint | InkPuppetRig,
    angle: number,
    opts: FixTiltScriptOptions = {}
  ): PartAnimationTrack | InkPuppetRig {
    return fixTiltFn(this, target, angle, opts);
  }

  fixAngle(
    target: RigidBody | Joint | InkPuppetRig,
    angle: number,
    opts: FixTiltScriptOptions = {}
  ): PartAnimationTrack | InkPuppetRig {
    return fixTiltFn(this, target, angle, opts);
  }

  animate(target: AnimatableTarget): FluentAnimator {
    return animateFn(this, target);
  }

  setMode(mode: WorldOrientationMode): void {
    this.mode = normalizeWorldMode(mode, this.mode);
  }

  getMode(): WorldOrientationMode {
    return this.mode;
  }

  setSize(size: string | number): void {
    const formatted = formatSizePercent(size, this.getSizePercent());
    this.size = formatted;
    if (this.windows[0]) {
      this.windows[0].setSize(formatted);
    }
  }

  getSizePercent(): number {
    return parseSizePercent(this.windows[0]?.size ?? this.size, 100);
  }

  getPhysicsBounds(): { x: number; y: number; width: number; height: number } {
    if (this.windows.length === 0) {
      return {
        x: 0,
        y: 0,
        width: this.defaultPhysicsWidth,
        height: this.defaultPhysicsHeight,
      };
    }
    if (this.windows.length === 1) {
      const w = this.windows[0];
      return { x: w.x, y: w.y, width: w.width, height: w.height };
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const win of this.windows) {
      if (win.left < minX) minX = win.left;
      if (win.top < minY) minY = win.top;
      if (win.right > maxX) maxX = win.right;
      if (win.bottom > maxY) maxY = win.bottom;
    }
    return {
      x: Number.isFinite(minX) ? minX : 0,
      y: Number.isFinite(minY) ? minY : 0,
      width: Math.max(80, maxX - minX),
      height: Math.max(80, maxY - minY),
    };
  }

  setWindowProperties(
    id: string,
    updates: {
      x?: number;
      y?: number;
      width?: number;
      height?: number;
      size?: string | number;
      wallMode?: AlphaWindow['wallMode'];
      wallRestitution?: number;
      wallFriction?: number;
      background?: string;
      borderColor?: string;
    }
  ): void {
    const win = this.getWindow(id);
    if (!win) return;
    if (updates.x !== undefined && Number.isFinite(updates.x)) win.x = updates.x;
    if (updates.y !== undefined && Number.isFinite(updates.y)) win.y = updates.y;
    if (updates.width !== undefined || updates.height !== undefined) {
      win.setDimensions(updates.width ?? win.width, updates.height ?? win.height);
    }
    if (updates.size !== undefined) {
      win.setSize(updates.size);
      if (win === this.windows[0] || win.id === 'main') {
        this.size = win.size;
      }
    }
    if (updates.wallMode !== undefined) win.wallMode = updates.wallMode;
    if (updates.wallRestitution !== undefined) win.wallRestitution = updates.wallRestitution;
    if (updates.wallFriction !== undefined) win.wallFriction = updates.wallFriction;
    if (updates.background !== undefined) win.background = updates.background;
    if (updates.borderColor !== undefined) win.borderColor = updates.borderColor;
  }

  setSoftBodyProperties(
    id: string,
    updates: { pressure?: number; stiffness?: number; damping?: number; color?: string; strokeColor?: string }
  ): void {
    const sb = this.softBodies.find((s) => s.id === id);
    if (!sb) return;
    if (updates.pressure !== undefined) sb.pressure = updates.pressure;
    if (updates.color !== undefined) sb.color = updates.color;
    if (updates.strokeColor !== undefined) sb.strokeColor = updates.strokeColor;
    if (updates.stiffness !== undefined) {
      sb.stiffness = updates.stiffness;
      for (const sp of sb.springs) {
        if (sp.kind === 'structural') sp.stiffness = updates.stiffness;
      }
    }
    if (updates.damping !== undefined) {
      sb.damping = updates.damping;
      for (const sp of sb.springs) {
        if (sp.kind === 'structural') sp.damping = updates.damping;
      }
    }
  }

  toggleRigidBodyStatic(id: string): void {
    const rb = this.rigidBodies.find((b) => b.id === id);
    if (rb) {
      rb.setStatic(!rb.isStatic, rb.mass || 4);
    }
  }

  setGravity(x: number, y: number): void {
    const gLaw = this.getLaw('gravity');
    if (gLaw?.params) {
      gLaw.params.gx = x;
      gLaw.params.gy = y;
    }
  }

  // --- Windows API ---
  addWindow(config: WindowConfig): AlphaWindow {
    const win = new AlphaWindow(config);
    this.windows.push(win);
    return win;
  }

  getWindow(id: string): AlphaWindow | undefined {
    return this.windows.find((w) => w.id === id);
  }

  removeWindow(id: string): void {
    this.windows = this.windows.filter((w) => w.id !== id);
  }

  // --- Entities API ---
  addRigidBody(config: RigidBodyConfig): RigidBody {
    const body = new RigidBody(config);
    body.simId = this.nextSimId++;
    body.snapshotTransform();
    this.rigidBodies.push(body);
    return body;
  }

  /** Convenience factory supporting `type: 'dynamic' | 'static' | 'kinematic' | 'sensor'` and `rigidness` (0..1). */
  createBody(config: CreateBodyConfig = {}): RigidBody {
    const bodyType = config.type ?? (config.isSensor ? 'sensor' : config.isStatic ? 'static' : 'dynamic');
    const shape = config.shape ?? 'box';
    const isStatic = bodyType === 'static' || bodyType === 'kinematic';
    const isSensor = bodyType === 'sensor';
    const width = config.width ?? (shape === 'box' ? 48 : undefined);
    const height = config.height ?? (shape === 'box' ? 48 : undefined);
    const radius = config.radius ?? (shape === 'circle' || shape === 'capsule' ? 22 : undefined);
    const body = this.addRigidBody({
      ...config,
      shape,
      position: config.position ?? { x: 200, y: 200 },
      width,
      height,
      radius,
      isStatic,
      isSensor,
      rigidness: config.rigidness ?? (isStatic ? 1 : 0.85),
    });
    if (bodyType === 'kinematic') {
      body.userData = { ...body.userData, kinematic: true };
    }
    return body;
  }

  /** Build a physics entity from an image according to its `nature` ('rigid' | 'softbody' | 'ragdoll'). */
  createSprite(config: SpriteNatureConfig): NatureEntityHandle {
    return buildSpriteEntity(this, config);
  }

  getRigidBodyById(id: string): RigidBody | undefined {
    return this.rigidBodies.find((b) => b.id === id);
  }

  removeRigidBody(id: string): void {
    const removedBody = this.rigidBodies.find((b) => b.id === id);
    const removedSimId = removedBody?.simId;
    const removedJointIds = new Set<string>();
    for (const j of this.joints) {
      if (j.bodyA.id === id || j.bodyB?.id === id) {
        removedJointIds.add(j.id);
        if (j.bodyA.id !== id) j.bodyA.wakeUp();
        if (j.bodyB && j.bodyB.id !== id) j.bodyB.wakeUp();
      }
    }
    for (const m of this.activeManifolds) {
      if (m.bodyA.id === id && !m.bodyB.isStatic) m.bodyB.wakeUp();
      if (m.bodyB.id === id && !m.bodyA.isStatic) m.bodyA.wakeUp();
    }

    this.rigidBodies = this.rigidBodies.filter((b) => b.id !== id);
    if (removedJointIds.size > 0) {
      this.joints = this.joints.filter((j) => !removedJointIds.has(j.id));
      this.jointsDirty = true;
    }
    this.puppets = this.puppets.filter((p) => p.body?.id !== id);
    this.animator.tracks = this.animator.tracks.filter(
      (t) =>
        t.body?.id !== id &&
        (!t.joint || !removedJointIds.has(t.joint.id))
    );
    this.activeManifolds = this.activeManifolds.filter((m) => m.bodyA.id !== id && m.bodyB.id !== id);
    for (const [key, pair] of Array.from(this.prevContactPairs.entries())) {
      if (pair[0].id === id || pair[1].id === id) {
        this.prevContactPairs.delete(key);
        this.contactCache.delete(key);
      }
    }
    if (removedSimId !== undefined) {
      for (const key of Array.from(this.contactCache.keys())) {
        const hi = Math.floor(key / PAIR_STRIDE);
        const lo = key - hi * PAIR_STRIDE;
        if (hi === removedSimId || lo === removedSimId) {
          this.contactCache.delete(key);
        }
      }
    }
    for (const [key, pair] of Array.from(this.prevSensorPairs.entries())) {
      if (pair.sensor.id === id || pair.visitor.id === id) {
        this.prevSensorPairs.delete(key);
      }
    }
    for (const rag of this.ragdolls) {
      rag.bones = rag.bones.filter((b) => b.body.id !== id);
    }
  }

  addSoftBody(config: SoftBodyConfig): SoftBody {
    const soft = new SoftBody(config);
    soft.simId = this.nextSoftSimId++;
    this.softBodies.push(soft);
    return soft;
  }

  removeSoftBody(id: string): void {
    this.softBodies = this.softBodies.filter((s) => s.id !== id);
    this.animator.tracks = this.animator.tracks.filter((t) => t.softBody?.id !== id);
  }

  addJoint(config: JointConfig): Joint {
    const joint = new Joint(config);
    this.joints.push(joint);
    this.jointsDirty = true;
    return joint;
  }

  removeJoint(id: string): boolean {
    const before = this.joints.length;
    this.joints = this.joints.filter((j) => j.id !== id);
    const removed = this.joints.length !== before;
    if (removed) this.jointsDirty = true;
    this.animator.tracks = this.animator.tracks.filter((t) => t.joint?.id !== id);
    return removed;
  }

  addForceField(config: ForceFieldConfig): ForceFieldEntity {
    const entity: ForceFieldEntity = {
      ...config,
      id: config.id ?? `field_${this.fieldCounter++}`,
      enabled: config.enabled ?? true,
    };
    this.forceFields.push(entity);
    return entity;
  }

  removeForceField(id: string): void {
    this.forceFields = this.forceFields.filter((f) => f.id !== id);
  }

  addFluidRegion(config: FluidRegionConfig): FluidRegionEntity {
    const entity: FluidRegionEntity = {
      ...config,
      id: config.id ?? `fluid_${this.fluidCounter++}`,
    };
    this.fluidRegions.push(entity);
    return entity;
  }

  removeFluidRegion(id: string): void {
    this.fluidRegions = this.fluidRegions.filter((f) => f.id !== id);
  }

  // --- Event Hooks & Box2D-Parity Callbacks ---
  onCollision(listener: (event: CollisionEvent) => void): () => void {
    this.collisionListeners.push(listener);
    return () => {
      this.collisionListeners = this.collisionListeners.filter((l) => l !== listener);
    };
  }

  onCollisionBegin(listener: (event: CollisionEvent) => void): () => void {
    this.collisionBeginListeners.push(listener);
    return () => {
      this.collisionBeginListeners = this.collisionBeginListeners.filter((l) => l !== listener);
    };
  }

  onCollisionEnd(listener: (bodyA: RigidBody, bodyB: RigidBody) => void): () => void {
    this.collisionEndListeners.push(listener);
    return () => {
      this.collisionEndListeners = this.collisionEndListeners.filter((l) => l !== listener);
    };
  }

  onHit(minRelativeSpeed: number, listener: (event: CollisionEvent) => void): () => void {
    const entry = { minSpeed: minRelativeSpeed, cb: listener };
    this.hitListeners.push(entry);
    return () => {
      this.hitListeners = this.hitListeners.filter((e) => e !== entry);
    };
  }

  onSensorEnter(listener: (event: SensorEvent) => void): () => void {
    this.sensorEnterListeners.push(listener);
    return () => {
      this.sensorEnterListeners = this.sensorEnterListeners.filter((l) => l !== listener);
    };
  }

  onSensorExit(listener: (event: SensorEvent) => void): () => void {
    this.sensorExitListeners.push(listener);
    return () => {
      this.sensorExitListeners = this.sensorExitListeners.filter((l) => l !== listener);
    };
  }

  setCustomFilterCallback(cb?: (a: RigidBody, b: RigidBody) => boolean): void {
    this.customFilterCallback = cb;
  }

  setPreSolveCallback(cb?: (manifold: CollisionManifold) => boolean): void {
    this.preSolveCallback = cb;
  }

  beforeStep(listener: (dt: number, world: World) => void): () => void {
    this.beforeStepListeners.push(listener);
    return () => {
      this.beforeStepListeners = this.beforeStepListeners.filter((l) => l !== listener);
    };
  }

  afterStep(listener: (dt: number, world: World) => void): () => void {
    this.afterStepListeners.push(listener);
    return () => {
      this.afterStepListeners = this.afterStepListeners.filter((l) => l !== listener);
    };
  }

  onRender(listener: (ctx: CanvasRenderingContext2D, world: World) => void): () => void {
    this.renderHooks.push(listener);
    return () => {
      this.renderHooks = this.renderHooks.filter((l) => l !== listener);
    };
  }

  invokeRenderHooks(ctx: CanvasRenderingContext2D): void {
    for (const hook of this.renderHooks) {
      hook(ctx, this);
    }
  }

  // --- Box2D-Parity Spatial Queries & Radial Explosion ---
  /**
   * Radial explosion impulse matching Box2D's b2World_Explode.
   * Applies radial falloff impulse + angular scatter to rigid bodies, soft bodies, and particles.
   */
  explode(
    position: IVec2,
    radius: number,
    magnitude: number = 1400,
    emitParticles: boolean = true
  ): RigidBody[] {
    if (!Number.isFinite(position.x) || !Number.isFinite(position.y)) return [];
    const rMax = clamp(radius, 4, 10000);
    const mag = clamp(magnitude, -100000, 100000);
    const affected: RigidBody[] = [];

    for (const body of this.rigidBodies) {
      if (body.isStatic) continue;
      const dx = body.position.x - position.x;
      const dy = body.position.y - position.y;
      const dist = Math.hypot(dx, dy);
      if (dist > rMax + Math.max(body.radius, body.width * 0.5)) continue;

      const falloff = clamp(1 - dist / rMax, 0.08, 1);
      const nx = dist > 1e-4 ? dx / dist : 0;
      const ny = dist > 1e-4 ? dy / dist : -1;
      const impulseMag = clamp(mag * falloff * Math.sqrt(Math.max(0.5, body.mass)), -50000, 50000);

      body.applyImpulse({ x: nx * impulseMag, y: ny * impulseMag });
      body.applyAngularImpulse(clamp((this.nextRandom() - 0.5) * mag * 0.25 * falloff, -10000, 10000));
      affected.push(body);
    }

    for (const soft of this.softBodies) {
      for (const node of soft.nodes) {
        if (node.pinned) continue;
        const dx = node.position.x - position.x;
        const dy = node.position.y - position.y;
        const dist = Math.hypot(dx, dy);
        if (dist > rMax) continue;
        const falloff = clamp(1 - dist / rMax, 0.1, 1);
        const nx = dist > 1e-4 ? dx / dist : 0;
        const ny = dist > 1e-4 ? dy / dist : -1;
        const deltaV = clamp(mag * 0.35 * falloff, -1500, 1500);
        node.velocity.x += nx * deltaV;
        node.velocity.y += ny * deltaV;
      }
    }

    for (const p of this.particles.particles) {
      const dx = p.position.x - position.x;
      const dy = p.position.y - position.y;
      const dist = Math.hypot(dx, dy);
      if (dist > rMax) continue;
      const falloff = clamp(1 - dist / rMax, 0.1, 1);
      const nx = dist > 1e-4 ? dx / dist : 0;
      const ny = dist > 1e-4 ? dy / dist : -1;
      const deltaV = clamp(mag * 0.45 * falloff, -2000, 2000);
      p.velocity.x += nx * deltaV;
      p.velocity.y += ny * deltaV;
    }

    if (emitParticles) {
      this.particles.burst({
        position,
        count: 26,
        speed: Math.min(480, Math.max(120, Math.abs(mag) * 0.22)),
        radius: 4.5,
        life: 0.48,
        color: mag >= 0 ? '#F97316' : '#38BDF8',
      });
    }

    return affected;
  }

  overlapAABB(aabb: AABB): RigidBody[] {
    return this.rigidBodies.filter((b) => aabbOverlaps(b.aabb, aabb));
  }

  overlapCircle(center: IVec2, radius: number): RigidBody[] {
    return this.rigidBodies.filter((b) => bodyOverlapsCircle(b, center, radius));
  }

  queryPoint(point: IVec2): RigidBody[] {
    return this.rigidBodies.filter((b) => pointInBody(b, point));
  }

  querySoftNode(point: IVec2, maxRadius: number = 22): { body: SoftBody; node: SoftNode } | null {
    let best: { body: SoftBody; node: SoftNode } | null = null;
    let bestDistSq = maxRadius * maxRadius;
    for (const body of this.softBodies) {
      for (const node of body.nodes) {
        const dSq = Vec2.distSq(node.position, point);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          best = { body, node };
        }
      }
    }
    return best;
  }

  raycast(origin: IVec2, direction: IVec2, maxDistance: number = 2000): RaycastHit | null {
    let closest: RaycastHit | null = null;
    for (const body of this.rigidBodies) {
      const hit = raycastBody(body, origin, direction, maxDistance);
      if (hit && (!closest || hit.distance < closest.distance)) {
        closest = hit;
      }
    }
    return closest;
  }

  raycastClosest(origin: IVec2, direction: IVec2, maxDistance: number = 2000): RaycastHit | null {
    return this.raycast(origin, direction, maxDistance);
  }

  raycastAll(origin: IVec2, direction: IVec2, maxDistance: number = 2000): RaycastHit[] {
    const hits: RaycastHit[] = [];
    for (const body of this.rigidBodies) {
      const hit = raycastBody(body, origin, direction, maxDistance);
      if (hit) hits.push(hit);
    }
    hits.sort((a, b) => a.distance - b.distance);
    return hits;
  }

  // --- Fixed-Timestep Accumulator & Simulation Step ---

  /**
   * Advances simulation using a fixed-timestep accumulator with overflow policies,
   * spiral-of-death protection, and interpolation alpha for smooth rendering.
   * Returns the number of fixed steps executed this frame.
   */
  update(
    frameDt: number,
    onBeforeFixedStep?: (fixedDt: number, world: World) => void
  ): number {
    let rawDt = Number.isFinite(frameDt) && frameDt > 0 ? frameDt : 0;
    if (rawDt > this.maxFrameTime) {
      if (this.overflowPolicy === 'drop') {
        this.droppedTime += rawDt;
        this.lastStepsExecuted = 0;
        return 0;
      }
      this.droppedTime += rawDt - this.maxFrameTime;
      rawDt = this.maxFrameTime;
    }

    this.accumulator += rawDt * this.timeScale;
    let steps = 0;
    while (this.accumulator >= this.fixedTimeStep && steps < this.maxAccumulatedSteps) {
      if (onBeforeFixedStep) {
        onBeforeFixedStep(this.fixedTimeStep, this);
      }
      this.stepUnscaled(this.fixedTimeStep);
      this.accumulator -= this.fixedTimeStep;
      steps++;
    }

    if (this.accumulator >= this.fixedTimeStep) {
      if (this.overflowPolicy === 'drop') {
        this.droppedTime += this.accumulator;
        this.accumulator = 0;
      } else if (this.overflowPolicy === 'clamp') {
        const retained = this.fixedTimeStep * 0.9999;
        this.droppedTime += this.accumulator - retained;
        this.accumulator = retained;
      } else {
        // 'slowdown': retain up to 2 fixed steps so brief spikes drain smoothly without runaway lag
        const maxRetained = this.fixedTimeStep * 2;
        if (this.accumulator > maxRetained) {
          this.droppedTime += this.accumulator - maxRetained;
          this.accumulator = maxRetained;
        }
      }
    }

    this.interpolationAlpha = clamp(this.accumulator / this.fixedTimeStep, 0, 1);
    this.lastStepsExecuted = steps;
    return steps;
  }

  /**
   * Direct simulation step (backward compatible). Scales dt by timeScale and splits
   * large deltas (> 0.05s) safely into bounded chunks rather than silently discarding them.
   */
  step(dt: number = 1 / 60): void {
    const rawScaled = Number.isFinite(dt) && dt > 0 ? dt * this.timeScale : 0;
    if (rawScaled <= 0) return;

    let remaining = rawScaled;
    if (remaining > this.maxFrameTime) {
      this.droppedTime += remaining - this.maxFrameTime;
      remaining = this.maxFrameTime;
    }

    const chunkCount =
      remaining > 0.05 ? Math.min(Math.max(this.maxAccumulatedSteps, 5), Math.ceil(remaining / 0.05)) : 1;
    const chunkDt = remaining / chunkCount;
    for (let c = 0; c < chunkCount; c++) {
      this.stepUnscaled(chunkDt);
    }
    this.lastStepsExecuted = chunkCount;
    this.interpolationAlpha = 1;
  }

  private stepUnscaled(scaledDt: number): void {
    if (!Number.isFinite(scaledDt) || scaledDt <= 0) return;
    const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

    for (let i = 0; i < this.rigidBodies.length; i++) {
      this.rigidBodies[i].snapshotTransform();
    }

    const subSteps = Math.max(1, Math.floor(this.subSteps));
    const subDt = scaledDt / subSteps;

    for (const cb of this.beforeStepListeners) {
      cb(scaledDt, this);
    }

    this.ccdDiagnostics.candidatesChecked = 0;
    this.ccdDiagnostics.pairsTested = 0;
    this.ccdDiagnostics.impactsResolved = 0;
    this.ccdDiagnostics.bouncesResolved = 0;

    for (let s = 0; s < subSteps; s++) {
      this.stepSub(subDt);
    }

    // Flush deferred destruction operations (fractures, joint breaks, expired shards) strictly after stepping
    this.destruction.stepFragmentLifetimes(scaledDt);
    this.destruction.flushDeferred(this);

    for (const puppet of this.puppets) {
      puppet.step(scaledDt);
    }

    this.time += scaledDt;
    this.stepCount++;

    for (const cb of this.afterStepListeners) {
      try {
        cb(scaledDt, this);
      } catch (err) {
        alphaConsole.reportPhysicsError('physics', err, 'afterStep listener threw');
      }
    }

    const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.lastStepMs = endMs - startMs;
  }

  private rebuildNonCollidingJointPairs(): void {
    this.nonCollidingJointPairSet.clear();
    for (let i = 0; i < this.joints.length; i++) {
      const j = this.joints[i];
      if (!j.collideConnected && j.bodyB) {
        this.nonCollidingJointPairSet.add(this.bodyPairKey(j.bodyA, j.bodyB));
      }
    }
    this.jointsDirty = false;
  }

  private tuneBroadphaseCellSize(): void {
    const count = this.rigidBodies.length;
    if (count < 8) return;
    const shouldTune =
      this.lastBroadphaseTuneStep < 0 ||
      this.stepCount - this.lastBroadphaseTuneStep >= 60 ||
      Math.abs(count - this.lastBroadphaseTuneBodyCount) >= 32;
    if (!shouldTune) return;

    let sumExtent = 0;
    let dynamicSample = 0;
    for (let i = 0; i < count; i++) {
      const b = this.rigidBodies[i];
      const extX = b.aabb.maxX - b.aabb.minX;
      const extY = b.aabb.maxY - b.aabb.minY;
      const ext = Math.max(extX, extY);
      if (Number.isFinite(ext) && ext > 0 && ext < 1024) {
        sumExtent += ext;
        dynamicSample++;
      }
    }
    if (dynamicSample > 0) {
      const avgExtent = sumExtent / dynamicSample;
      this.broadphase.setCellSize(clamp(avgExtent * 1.8, 32, 256));
    }
    this.lastBroadphaseTuneStep = this.stepCount;
    this.lastBroadphaseTuneBodyCount = count;
  }

  private rebuildBroadphase(maxSpeed: number, maxAngSpeed: number): void {
    this.broadphase.clear();
    for (let i = 0; i < this.rigidBodies.length; i++) {
      const body = this.rigidBodies[i];
      body.sanitize(maxSpeed, maxAngSpeed, 50000);
      body.updateGeometry();
      this.broadphase.insertAABB(body, body.aabb);
    }
  }

  /**
   * Swept continuous collision detection (TOI) pass executed after velocity integration
   * and before discrete position integration. Advances bullet/fast bodies to exact impact
   * time, applies normal restitution + friction impulse, wakes sleeping targets, and records
   * handled pair keys so the discrete velocity solver does not double-resolve impulses.
   */
  private resolveCCD(dt: number, maxSpeed: number, maxAngSpeed: number): boolean {
    const MAX_CCD_BOUNCES = 2;
    let anyMoved = false;
    this.ccdHandledPairs.clear();
    this.ccdImpactManifolds.length = 0;
    this.ccdRemainingDt.clear();

    for (let i = 0; i < this.rigidBodies.length; i++) {
      const a = this.rigidBodies[i];
      if (a.isStatic || a.isSensor || (a.enableSleep && !a.isAwake)) continue;
      if (a.ccdIntegrated) continue;

      const minExtent = a.getMinExtent();
      const linDisp = Math.hypot(a.velocity.x * dt, a.velocity.y * dt);
      const rotDisp = a.fixedRotation ? 0 : Math.abs(a.angularVelocity * dt) * a.getBoundingRadius();
      const threshold = Math.max(2, minExtent * 0.5);
      if (!a.bullet && linDisp < threshold && rotDisp < threshold) continue;

      this.ccdDiagnostics.candidatesChecked++;
      let remDt = this.ccdRemainingDt.get(a.simId) ?? dt;
      let bounces = 0;

      while (remDt > 1e-6 && bounces < MAX_CCD_BOUNCES) {
        const dx = a.velocity.x * remDt;
        const dy = a.velocity.y * remDt;
        const rotMargin = a.fixedRotation ? 0 : Math.abs(a.angularVelocity * remDt) * a.getBoundingRadius();
        computeSweptAABB(a, dx, dy, rotMargin, this.sweptAabbBuf);

        const candidates = this.broadphase.queryAABBInto(
          this.sweptAabbBuf,
          this.broadphaseCandidates,
          this.broadphaseSeen
        );

        let bestTarget: RigidBody | null = null;
        let bestResult: TOIResult | null = null;

        for (let j = 0; j < candidates.length; j++) {
          const b = candidates[j];
          if (b === a || b.isSensor) continue;
          if (!canCollide(a, b)) continue;
          if (this.customFilterCallback && !this.customFilterCallback(a, b)) continue;
          const pairKey = this.bodyPairKey(a, b);
          if (this.nonCollidingJointPairSet.has(pairKey)) continue;

          this.ccdDiagnostics.pairsTested++;
          const hit = computeTimeOfImpact(a, b, remDt);
          if (hit && (!bestResult || hit.toi < bestResult.toi)) {
            bestTarget = b;
            bestResult = hit;
          }
        }

        if (!bestTarget || !bestResult) {
          break;
        }

        const tHit = clamp(bestResult.toi, 0, 1);
        const hitDt = tHit * remDt;
        anyMoved = true;

        // Advance body A to impact time
        a.position.x += a.velocity.x * hitDt;
        a.position.y += a.velocity.y * hitDt;
        if (!a.fixedRotation) {
          a.angle += a.angularVelocity * hitDt;
        }
        a.sanitize(maxSpeed, maxAngSpeed, 50000);
        a.updateGeometry();
        a.ccdIntegrated = true;

        // If target is dynamic, wake and advance to the same impact instant
        const target = bestTarget;
        if (!target.isStatic) {
          if (target.enableSleep && !target.isAwake) {
            target.wakeUp();
          }
          if (!target.ccdIntegrated) {
            target.position.x += target.velocity.x * hitDt;
            target.position.y += target.velocity.y * hitDt;
            if (!target.fixedRotation) {
              target.angle += target.angularVelocity * hitDt;
            }
            target.sanitize(maxSpeed, maxAngSpeed, 50000);
            target.updateGeometry();
            target.ccdIntegrated = true;
            this.ccdRemainingDt.set(target.simId, Math.max(0, remDt - hitDt));
          }
        }

        // Apply impact-time normal restitution & tangential friction impulse (normal points a -> target)
        const nx = bestResult.normal.x;
        const ny = bestResult.normal.y;
        const cp = bestResult.contactPoint;
        const rAX = cp.x - a.position.x;
        const rAY = cp.y - a.position.y;
        const rBX = cp.x - target.position.x;
        const rBY = cp.y - target.position.y;

        const vAX = a.velocity.x - a.angularVelocity * rAY;
        const vAY = a.velocity.y + a.angularVelocity * rAX;
        const vBX = target.velocity.x - target.angularVelocity * rBY;
        const vBY = target.velocity.y + target.angularVelocity * rBX;
        const vn = (vBX - vAX) * nx + (vBY - vAY) * ny;

        const invMassSum = a.invMass + target.invMass;
        if (vn < 0 && invMassSum > 0 && Number.isFinite(vn)) {
          const rACrossN = rAX * ny - rAY * nx;
          const rBCrossN = rBX * ny - rBY * nx;
          const effMassN =
            invMassSum + rACrossN * rACrossN * a.invInertia + rBCrossN * rBCrossN * target.invInertia;
          const e = clamp(Math.max(a.restitution, target.restitution), 0, 1);
          const jN = clamp((-(1 + e) * vn) / Math.max(1e-8, effMassN), 0, (1 / Math.max(1e-5, invMassSum)) * 10000);
          if (jN > 0 && Number.isFinite(jN)) {
            a.applyImpulse({ x: -nx * jN, y: -ny * jN }, { x: rAX, y: rAY });
            if (!target.isStatic) {
              target.applyImpulse({ x: nx * jN, y: ny * jN }, { x: rBX, y: rBY });
            }

            // Coulomb tangential friction at impact point
            const tx = -ny;
            const ty = nx;
            const vAX2 = a.velocity.x - a.angularVelocity * rAY;
            const vAY2 = a.velocity.y + a.angularVelocity * rAX;
            const vBX2 = target.velocity.x - target.angularVelocity * rBY;
            const vBY2 = target.velocity.y + target.angularVelocity * rBX;
            const vt = (vBX2 - vAX2) * tx + (vBY2 - vAY2) * ty;
            const mu = Math.max(0, Math.sqrt(Math.max(0, a.friction) * Math.max(0, target.friction)));
            if (mu > 0 && Number.isFinite(vt)) {
              const rACrossT = rAX * ty - rAY * tx;
              const rBCrossT = rBX * ty - rBY * tx;
              const effMassT =
                invMassSum + rACrossT * rACrossT * a.invInertia + rBCrossT * rBCrossT * target.invInertia;
              const jT = clamp(-vt / Math.max(1e-8, effMassT), -jN * mu, jN * mu);
              if (jT !== 0 && Number.isFinite(jT)) {
                a.applyImpulse({ x: -tx * jT, y: -ty * jT }, { x: rAX, y: rAY });
                if (!target.isStatic) {
                  target.applyImpulse({ x: tx * jT, y: ty * jT }, { x: rBX, y: rBY });
                }
              }
            }
          }
        }

        // Subtle separation nudge prevents re-detecting exact tangent hit on the next bounce iteration
        if (!target.isStatic) {
          const shareA = a.invMass / invMassSum;
          const shareB = target.invMass / invMassSum;
          a.position.x -= nx * 0.05 * shareA;
          a.position.y -= ny * 0.05 * shareA;
          target.position.x += nx * 0.05 * shareB;
          target.position.y += ny * 0.05 * shareB;
          target.updateGeometry();
        } else {
          a.position.x -= nx * 0.05;
          a.position.y -= ny * 0.05;
        }
        a.updateGeometry();

        const orderedA = a.simId < target.simId ? a : target;
        const orderedB = a.simId < target.simId ? target : a;
        const pairKey = orderedA.simId * PAIR_STRIDE + orderedB.simId;
        this.ccdHandledPairs.add(pairKey);
        this.ccdImpactManifolds.push({
          bodyA: orderedA,
          bodyB: orderedB,
          normal: orderedA === a ? bestResult.normal.clone() : Vec2.scale(bestResult.normal, -1),
          penetration: 0,
          contacts: [{ position: cp.clone(), penetration: 0 }],
          restitution: clamp(Math.max(orderedA.restitution, orderedB.restitution), 0, 1),
          staticFriction: Math.max(
            0,
            Math.sqrt(Math.max(0, orderedA.staticFriction) * Math.max(0, orderedB.staticFriction))
          ),
          dynamicFriction: Math.max(
            0,
            Math.sqrt(Math.max(0, orderedA.friction) * Math.max(0, orderedB.friction))
          ),
        });

        this.ccdDiagnostics.impactsResolved++;
        if (bounces > 0) this.ccdDiagnostics.bouncesResolved++;
        remDt = Math.max(0, remDt - hitDt);
        this.ccdRemainingDt.set(a.simId, remDt);
        bounces++;
      }

      // Finish integrating any body that experienced a CCD hit so total elapsed time equals exactly dt
      if (a.ccdIntegrated && remDt > 1e-6) {
        a.position.x += a.velocity.x * remDt;
        a.position.y += a.velocity.y * remDt;
        if (!a.fixedRotation) {
          a.angle += a.angularVelocity * remDt;
        }
        a.sanitize(maxSpeed, maxAngSpeed, 50000);
        a.updateGeometry();
        this.ccdRemainingDt.set(a.simId, 0);
      }
    }

    // Complete remaining integration time for dynamic targets woken/advanced by another body's CCD hit
    for (const [simId, rem] of this.ccdRemainingDt) {
      if (rem <= 1e-6) continue;
      for (let i = 0; i < this.rigidBodies.length; i++) {
        const b = this.rigidBodies[i];
        if (b.simId === simId && b.ccdIntegrated && !b.isStatic) {
          b.position.x += b.velocity.x * rem;
          b.position.y += b.velocity.y * rem;
          if (!b.fixedRotation) {
            b.angle += b.angularVelocity * rem;
          }
          b.sanitize(maxSpeed, maxAngSpeed, 50000);
          b.updateGeometry();
          anyMoved = true;
          break;
        }
      }
    }

    return anyMoved;
  }

  private stepSub(dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    const ctx: PhysicsContext = {
      world: this,
      dt,
      time: this.time,
      rigidBodies: this.rigidBodies,
      softBodies: this.softBodies,
      particles: this.particles,
      windows: this.windows,
    };

    // 1. Apply all active Physics Laws
    for (let i = 0; i < this.laws.length; i++) {
      const law = this.laws[i];
      if (law.enabled && law.applyForces) {
        law.applyForces(ctx);
      }
    }

    // 2. Apply Joint forces & Soft Body internal spring/pressure forces
    for (let i = 0; i < this.joints.length; i++) {
      this.joints[i].applyForces();
    }

    const pressureLaw = this.getLaw('pressure_buoyancy');
    const pressureEnabled = pressureLaw ? pressureLaw.enabled : true;
    const ambientPressureScale = pressureEnabled
      ? Number(pressureLaw?.params?.ambientPressureScale ?? 1.0)
      : 0;

    const defaultWin = this.windows[0];
    for (let i = 0; i < this.softBodies.length; i++) {
      const soft = this.softBodies[i];
      const win = soft.windowId ? this.getWindow(soft.windowId) : defaultWin;
      const winPressure = win ? win.pressureMultiplier : 1;
      soft.applyInternalForces(ambientPressureScale * winPressure);
    }

    // 3. Semi-implicit Euler velocity integration for Rigid Bodies with combined exponential damping
    const frictionLaw = this.getLaw('friction_drag');
    const frictionEnabled = frictionLaw?.enabled ?? true;
    const frictionScale = frictionEnabled
      ? Math.max(0, Number(frictionLaw?.params?.frictionMultiplier ?? 1.0))
      : 0;
    const airDrag = frictionEnabled ? Math.max(0, Number(frictionLaw?.params?.airDrag ?? 0.015)) : 0;
    const angDrag = frictionEnabled ? Math.max(0, Number(frictionLaw?.params?.angularDrag ?? 0.02)) : 0;

    const speedLimitLaw = this.getLaw('speed_limit');
    const maxSafeSpeed =
      speedLimitLaw && speedLimitLaw.enabled
        ? Math.max(2000, Number(speedLimitLaw.params?.maxLinearSpeed) || 1600)
        : 10000;
    const maxSafeAngSpeed =
      speedLimitLaw && speedLimitLaw.enabled
        ? Math.max(24, Number(speedLimitLaw.params?.maxAngularSpeed) || 24)
        : 100;

    for (let i = 0; i < this.rigidBodies.length; i++) {
      const body = this.rigidBodies[i];
      body.ccdIntegrated = false;
      if (body.isStatic) {
        body.clearForces();
        continue;
      }
      if (body.enableSleep && !body.isAwake) {
        if (body.force.lenSq() > 1e-4 || Math.abs(body.torque) > 1e-4) {
          body.wakeUp();
        } else {
          body.clearForces();
          continue;
        }
      }
      const totalLinDamp = Math.max(0, body.linearDamping) + airDrag;
      const totalAngDamp = Math.max(0, body.angularDamping) + angDrag;
      const linDamp = Math.exp(-totalLinDamp * dt);
      const angDamp = Math.exp(-totalAngDamp * dt);

      if (Number.isFinite(body.force.x) && Number.isFinite(body.force.y)) {
        body.velocity.x = (body.velocity.x + body.force.x * body.invMass * dt) * linDamp;
        body.velocity.y = (body.velocity.y + body.force.y * body.invMass * dt) * linDamp;
      } else {
        body.velocity.x *= linDamp;
        body.velocity.y *= linDamp;
      }
      if (Number.isFinite(body.torque)) {
        body.angularVelocity = (body.angularVelocity + body.torque * body.invInertia * dt) * angDamp;
      } else {
        body.angularVelocity *= angDamp;
      }
      body.clearForces();
      body.sanitize(maxSafeSpeed, maxSafeAngSpeed, 50000);
    }

    // Rebuild cached non-colliding joint pairs only when joints mutated
    if (this.jointsDirty) {
      this.rebuildNonCollidingJointPairs();
    }

    // Adaptive spatial hash cell sizing + broadphase population
    this.tuneBroadphaseCellSize();
    this.rebuildBroadphase(maxSafeSpeed, maxSafeAngSpeed);

    // 3b. Swept Continuous Collision Detection (TOI) for bullets & high-speed bodies
    const ccdMoved = this.resolveCCD(dt, maxSafeSpeed, maxSafeAngSpeed);
    if (ccdMoved) {
      this.rebuildBroadphase(maxSafeSpeed, maxSafeAngSpeed);
    }

    // 4. Broadphase & Narrowphase Rigid Body collision detection (numeric simId pair keys, upper-triangle dedup)
    const physicalManifolds: CollisionManifold[] = [];
    const sensorManifolds: CollisionManifold[] = [];
    const sleepingPreservedPairs: Array<[number, RigidBody, RigidBody]> = [];

    for (let i = 0; i < this.rigidBodies.length; i++) {
      const a = this.rigidBodies[i];
      const candidates = this.broadphase.queryAABBInto(
        a.aabb,
        this.broadphaseCandidates,
        this.broadphaseSeen
      );
      for (let j = 0; j < candidates.length; j++) {
        const b = candidates[j];
        // Upper-triangle filter eliminates global checkedPairSet completely
        if (b.simId <= a.simId) continue;
        if (!canCollide(a, b)) continue;
        if (this.customFilterCallback && !this.customFilterCallback(a, b)) continue;

        const pairKey = a.simId * PAIR_STRIDE + b.simId;
        if (this.nonCollidingJointPairSet.has(pairKey)) continue;

        // Skip narrowphase for sleeping-sleeping / sleeping-static non-sensor pairs while preserving contact events
        if (!a.isSensor && !b.isSensor) {
          const aLocked = a.isStatic || (a.enableSleep && !a.isAwake);
          const bLocked = b.isStatic || (b.enableSleep && !b.isAwake);
          if (aLocked && bLocked) {
            if (this.prevContactPairs.has(pairKey)) {
              sleepingPreservedPairs.push([pairKey, a, b]);
            }
            continue;
          }
        }

        const manifold = detectRigidCollision(a, b);
        if (!manifold) continue;
        if (this.preSolveCallback && !this.preSolveCallback(manifold)) continue;

        if (manifold.bodyA.isSensor || manifold.bodyB.isSensor) {
          sensorManifolds.push(manifold);
          continue;
        }

        // Wake a sleeping dynamic body only when struck by an awake moving dynamic body or deeply penetrated
        if (!a.isStatic && !b.isStatic) {
          const aSleep = a.enableSleep && !a.isAwake;
          const bSleep = b.enableSleep && !b.isAwake;
          if (aSleep && !bSleep) {
            if (b.velocity.lenSq() > 9 || Math.abs(b.angularVelocity) > 0.15 || manifold.penetration > 1.0) {
              a.wakeUp();
            }
          } else if (bSleep && !aSleep) {
            if (a.velocity.lenSq() > 9 || Math.abs(a.angularVelocity) > 0.15 || manifold.penetration > 1.0) {
              b.wakeUp();
            }
          }
        }

        physicalManifolds.push(manifold);
      }
    }

    // Dynamic capacity expansion and deterministic prioritization if hard ceiling is reached
    if (physicalManifolds.length > this.peakManifoldsCount) {
      this.peakManifoldsCount = physicalManifolds.length;
    }
    while (
      physicalManifolds.length > this.manifoldCapacity &&
      this.manifoldCapacity < this.maxManifoldsHardLimit
    ) {
      this.manifoldCapacity = Math.min(this.maxManifoldsHardLimit, this.manifoldCapacity * 2);
      this.manifoldExpansionCount++;
    }

    let keptPhysical = physicalManifolds;
    if (physicalManifolds.length > this.maxManifoldsHardLimit) {
      const dropped = physicalManifolds.length - this.maxManifoldsHardLimit;
      this.droppedManifoldsCount += dropped;
      physicalManifolds.sort((m1, m2) => {
        const score = (m: CollisionManifold): number => {
          let s = Math.min(m.penetration, 200);
          if (m.bodyA.bullet || m.bodyB.bullet) s += 1e6;
          if (m.bodyA.isStatic || m.bodyB.isStatic) s += 1e4;
          if (m.bodyA.isAwake || m.bodyB.isAwake) s += 1e2;
          return s;
        };
        const diff = score(m2) - score(m1);
        if (Math.abs(diff) > 1e-6) return diff;
        if (m1.bodyA.simId !== m2.bodyA.simId) return m1.bodyA.simId - m2.bodyA.simId;
        return m1.bodyB.simId - m2.bodyB.simId;
      });
      keptPhysical = physicalManifolds.slice(0, this.maxManifoldsHardLimit);
    }

    // Deterministic solver ordering independent of broadphase iteration order
    if (keptPhysical.length > 1) {
      keptPhysical.sort((m1, m2) => {
        if (m1.bodyA.simId !== m2.bodyA.simId) return m1.bodyA.simId - m2.bodyA.simId;
        return m1.bodyB.simId - m2.bodyB.simId;
      });
    }

    const manifolds: CollisionManifold[] =
      sensorManifolds.length === 0 && this.ccdImpactManifolds.length === 0
        ? keptPhysical
        : [...keptPhysical, ...this.ccdImpactManifolds, ...sensorManifolds];

    const currContactPairs = this.currContactPairsBuf;
    currContactPairs.clear();
    const currSensorPairs = this.currSensorPairsBuf;
    currSensorPairs.clear();

    for (let i = 0; i < sleepingPreservedPairs.length; i++) {
      const [key, bA, bB] = sleepingPreservedPairs[i];
      currContactPairs.set(key, [bA, bB]);
    }
    for (let i = 0; i < manifolds.length; i++) {
      const m = manifolds[i];
      if (m.bodyA.isSensor || m.bodyB.isSensor) {
        if (m.bodyA.isSensor && !m.bodyB.isSensor) {
          currSensorPairs.set(m.bodyA.simId * PAIR_STRIDE + m.bodyB.simId, {
            sensor: m.bodyA,
            visitor: m.bodyB,
          });
        }
        if (m.bodyB.isSensor && !m.bodyA.isSensor) {
          currSensorPairs.set(m.bodyB.simId * PAIR_STRIDE + m.bodyA.simId, {
            sensor: m.bodyB,
            visitor: m.bodyA,
          });
        }
      } else {
        currContactPairs.set(this.bodyPairKey(m.bodyA, m.bodyB), [m.bodyA, m.bodyB]);
      }
    }

    this.activeManifolds = manifolds;

    // Emit sensor enter / exit events
    if (this.sensorEnterListeners.length > 0) {
      for (const [key, pair] of currSensorPairs) {
        if (!this.prevSensorPairs.has(key)) {
          const sEvt: SensorEvent = { sensorBody: pair.sensor, visitorBody: pair.visitor };
          for (const listener of this.sensorEnterListeners) listener(sEvt);
        }
      }
    }
    if (this.sensorExitListeners.length > 0) {
      for (const [key, pair] of this.prevSensorPairs) {
        if (!currSensorPairs.has(key)) {
          const sEvt: SensorEvent = { sensorBody: pair.sensor, visitorBody: pair.visitor };
          for (const listener of this.sensorExitListeners) listener(sEvt);
        }
      }
    }
    this.currSensorPairsBuf = this.prevSensorPairs;
    this.prevSensorPairs = currSensorPairs;

    // Emit collision, begin, end, and high-speed hit events
    if (
      this.collisionListeners.length > 0 ||
      this.collisionBeginListeners.length > 0 ||
      this.hitListeners.length > 0
    ) {
      for (let i = 0; i < manifolds.length; i++) {
        const m = manifolds[i];
        const pairKey = this.bodyPairKey(m.bodyA, m.bodyB);
        const relVx = m.bodyB.velocity.x - m.bodyA.velocity.x;
        const relVy = m.bodyB.velocity.y - m.bodyA.velocity.y;
        const relSpeed = Math.hypot(relVx, relVy);
        const evt: CollisionEvent = {
          bodyA: m.bodyA,
          bodyB: m.bodyB,
          normal: m.normal,
          penetration: m.penetration,
          relativeSpeed: relSpeed,
          contacts: m.contacts,
        };
        for (const listener of this.collisionListeners) {
          listener(evt);
        }
        if (!m.bodyA.isSensor && !m.bodyB.isSensor && !this.prevContactPairs.has(pairKey)) {
          for (const listener of this.collisionBeginListeners) {
            listener(evt);
          }
        }
        if (!m.bodyA.isSensor && !m.bodyB.isSensor) {
          for (const h of this.hitListeners) {
            if (relSpeed >= h.minSpeed) h.cb(evt);
          }
        }
      }
    }

    if (this.collisionEndListeners.length > 0) {
      for (const [pairKey, [bA, bB]] of this.prevContactPairs) {
        if (!currContactPairs.has(pairKey)) {
          for (const listener of this.collisionEndListeners) {
            listener(bA, bB);
          }
        }
      }
    }
    this.currContactPairsBuf = this.prevContactPairs;
    this.prevContactPairs = currContactPairs;

    // 4b. Evaluate collision-based destruction damage (deferred mutations only)
    if (this.destruction.enabled && manifolds.length > 0) {
      for (let i = 0; i < manifolds.length; i++) {
        const m = manifolds[i];
        if (m.bodyA.isSensor || m.bodyB.isSensor) continue;
        const relVx = m.bodyB.velocity.x - m.bodyA.velocity.x;
        const relVy = m.bodyB.velocity.y - m.bodyA.velocity.y;
        const relSpeed = Math.hypot(relVx, relVy);
        const cp = m.contacts[0]?.position;
        this.destruction.recordImpact(m.bodyA, m.bodyB, m.normal, relSpeed, cp);
      }
    }

    // 5. Warm-Started Sequential Impulse Velocity Solver (Joints + Rigid Contacts)
    // Filter out pairs whose velocity impulse was already solved at impact time by CCD
    const velManifolds =
      this.ccdHandledPairs.size === 0
        ? keptPhysical
        : keptPhysical.filter((m) => !this.ccdHandledPairs.has(this.bodyPairKey(m.bodyA, m.bodyB)));

    for (let i = 0; i < this.joints.length; i++) {
      this.joints[i].beginSubstep(dt);
    }
    this.prepareManifolds(velManifolds);

    for (let iter = 0; iter < this.velocityIterations; iter++) {
      const reverse = (iter & 1) === 1;
      if (reverse) {
        for (let i = this.joints.length - 1; i >= 0; i--) {
          this.joints[i].solveVelocity(dt);
        }
        for (let i = velManifolds.length - 1; i >= 0; i--) {
          this.solveManifoldVelocity(velManifolds[i], frictionScale);
        }
      } else {
        for (let i = 0; i < this.joints.length; i++) {
          this.joints[i].solveVelocity(dt);
        }
        for (let i = 0; i < velManifolds.length; i++) {
          this.solveManifoldVelocity(velManifolds[i], frictionScale);
        }
      }
    }

    this.commitContactCache(velManifolds);

    // 6. Integrate positions for Rigid Bodies not already integrated by CCD (+ Sleep check)
    for (let i = 0; i < this.rigidBodies.length; i++) {
      const body = this.rigidBodies[i];
      if (body.isStatic || (body.enableSleep && !body.isAwake)) continue;
      if (!body.ccdIntegrated) {
        body.position.x += body.velocity.x * dt;
        body.position.y += body.velocity.y * dt;
        if (!body.fixedRotation) {
          body.angle += body.angularVelocity * dt;
        }
        body.sanitize(maxSafeSpeed, maxSafeAngSpeed, 50000);
        body.updateGeometry();
      }

      if (body.enableSleep) {
        const speedSq = body.velocity.lenSq() + body.angularVelocity * body.angularVelocity * 100;
        if (speedSq < body.sleepThreshold * body.sleepThreshold) {
          body.sleepTimer += dt;
          if (body.sleepTimer >= 0.5) {
            body.sleep();
          }
        } else {
          body.sleepTimer = 0;
        }
      }
    }

    // 7. Nonlinear Gauss-Seidel / Baumgarte Positional Correction for all overlapping manifolds
    if (this.ccdHandledPairs.size > 0) {
      for (let i = 0; i < keptPhysical.length; i++) {
        const m = keptPhysical[i];
        if (!this.ccdHandledPairs.has(this.bodyPairKey(m.bodyA, m.bodyB))) continue;
        for (let ci = 0; ci < m.contacts.length; ci++) {
          const c = m.contacts[ci];
          if (!c.localAnchorA && Number.isFinite(c.position.x) && Number.isFinite(c.position.y)) {
            c.localAnchorA = m.bodyA.worldToLocal(c.position);
          }
          if (!c.localAnchorB && Number.isFinite(c.position.x) && Number.isFinite(c.position.y)) {
            c.localAnchorB = m.bodyB.worldToLocal(c.position);
          }
        }
      }
    }

    for (let iter = 0; iter < this.positionIterations; iter++) {
      const reverse = (iter & 1) === 1;
      if (reverse) {
        for (let i = keptPhysical.length - 1; i >= 0; i--) {
          this.solveManifoldPosition(keptPhysical[i], maxSafeSpeed, maxSafeAngSpeed);
        }
      } else {
        for (let i = 0; i < keptPhysical.length; i++) {
          this.solveManifoldPosition(keptPhysical[i], maxSafeSpeed, maxSafeAngSpeed);
        }
      }
    }

    // 8. Soft Body integration & Soft <-> Rigid & Soft <-> Soft collisions
    this.solidBodiesBuf.length = 0;
    for (let i = 0; i < this.rigidBodies.length; i++) {
      const b = this.rigidBodies[i];
      if (!b.isSensor) this.solidBodiesBuf.push(b);
    }

    for (let i = 0; i < this.softBodies.length; i++) {
      const soft = this.softBodies[i];
      soft.integrate(dt, airDrag);
      for (let j = 0; j < this.solidBodiesBuf.length; j++) {
        soft.collideWithRigidBody(this.solidBodiesBuf[j]);
      }
    }

    this.resolveSoftBodyNodeCollisions();

    // 9. Particle System interactions
    this.particles.step(dt, this.solidBodiesBuf, airDrag);

    // 9b. SPH Fluid Simulation (separate from decorative ParticleSystem)
    if (this.fluid.enabled && (this.fluid.particles.length > 0 || this.fluid.emitters.length > 0)) {
      const gLaw = this.getLaw('gravity');
      const gx = gLaw?.enabled ? Number(gLaw.params?.gx ?? 0) : 0;
      const gy = gLaw?.enabled ? Number(gLaw.params?.gy ?? 480) : 0;
      this.fluid.step(dt, this, { x: gx, y: gy });
    }

    // 9c. Evaluate breakable joints against solved impulses/stretches (queued for deferred flush)
    if (this.destruction.enabled) {
      this.destruction.evaluateBreakableJoints(dt);
    }

    // 10. Post-integrate Laws
    for (let i = 0; i < this.laws.length; i++) {
      const law = this.laws[i];
      if (law.enabled && law.postIntegrate) {
        law.postIntegrate(ctx);
      }
    }
  }

  private prepareManifolds(manifolds: CollisionManifold[]): void {
    const warmFactor = 0.75;
    const matchDistSq = 18 * 18;
    const restitutionSlop = 28;

    for (let mi = 0; mi < manifolds.length; mi++) {
      const m = manifolds[mi];
      const a = m.bodyA;
      const b = m.bodyB;
      const invMassSum = a.invMass + b.invMass;
      if (invMassSum <= 0 || !Number.isFinite(invMassSum)) continue;
      if (!Number.isFinite(m.normal.x) || !Number.isFinite(m.normal.y)) continue;

      const pairKey = this.bodyPairKey(a, b);
      const cached = this.contactCache.get(pairKey);
      const canWarm =
        cached !== undefined &&
        cached.normal.x * m.normal.x + cached.normal.y * m.normal.y > 0.7 &&
        ((!a.isStatic && a.isAwake) || (!b.isStatic && b.isAwake));

      const tx = -m.normal.y;
      const ty = m.normal.x;
      const maxJ = Math.max(800, (1 / Math.max(1e-5, invMassSum)) * 2600);

      for (let ci = 0; ci < m.contacts.length; ci++) {
        const c = m.contacts[ci];
        if (!Number.isFinite(c.position.x) || !Number.isFinite(c.position.y)) {
          c.normalImpulse = 0;
          c.tangentImpulse = 0;
          c.velocityBias = 0;
          continue;
        }

        // Local anchors allow positional solver to measure remaining separation accurately across iterations
        c.localAnchorA = a.worldToLocal(c.position);
        c.localAnchorB = b.worldToLocal(c.position);

        const rAX = c.position.x - a.position.x;
        const rAY = c.position.y - a.position.y;
        const rBX = c.position.x - b.position.x;
        const rBY = c.position.y - b.position.y;

        // Compute pre-warm-start normal velocity for bounce bias
        const vAX = a.velocity.x - a.angularVelocity * rAY;
        const vAY = a.velocity.y + a.angularVelocity * rAX;
        const vBX = b.velocity.x - b.angularVelocity * rBY;
        const vBY = b.velocity.y + b.angularVelocity * rBX;
        const vn0 = (vBX - vAX) * m.normal.x + (vBY - vAY) * m.normal.y;
        const e = clamp(m.restitution, 0, 1);
        c.velocityBias = vn0 < -restitutionSlop && Number.isFinite(vn0) ? -e * vn0 : 0;

        let initN = 0;
        let initT = 0;
        if (canWarm && cached) {
          let bestDistSq = matchDistSq;
          let matchedIdx = -1;
          for (let k = 0; k < cached.contacts.length; k++) {
            const cc = cached.contacts[k];
            const dx = cc.position.x - c.position.x;
            const dy = cc.position.y - c.position.y;
            const dSq = dx * dx + dy * dy;
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              matchedIdx = k;
            }
          }
          if (matchedIdx >= 0) {
            const mc = cached.contacts[matchedIdx];
            initN = Number.isFinite(mc.normalImpulse) ? clamp(mc.normalImpulse * warmFactor, 0, maxJ) : 0;
            initT = Number.isFinite(mc.tangentImpulse)
              ? clamp(mc.tangentImpulse * warmFactor, -maxJ, maxJ)
              : 0;
          }
        }

        c.normalImpulse = initN;
        c.tangentImpulse = initT;

        if (initN !== 0 || initT !== 0) {
          const px = m.normal.x * initN + tx * initT;
          const py = m.normal.y * initN + ty * initT;
          if (!a.isStatic && (!a.enableSleep || a.isAwake)) {
            a.applyImpulse({ x: -px, y: -py }, { x: rAX, y: rAY });
          }
          if (!b.isStatic && (!b.enableSleep || b.isAwake)) {
            b.applyImpulse({ x: px, y: py }, { x: rBX, y: rBY });
          }
        }
      }
    }
  }

  private commitContactCache(manifolds: CollisionManifold[]): void {
    const nextCache = this.nextContactCache;
    nextCache.clear();
    for (let mi = 0; mi < manifolds.length; mi++) {
      const m = manifolds[mi];
      if (m.contacts.length === 0) continue;
      const pairKey = this.bodyPairKey(m.bodyA, m.bodyB);
      const savedContacts = new Array<{ position: Vec2; normalImpulse: number; tangentImpulse: number }>(
        m.contacts.length
      );
      for (let ci = 0; ci < m.contacts.length; ci++) {
        const c = m.contacts[ci];
        savedContacts[ci] = {
          position: c.position.clone(),
          normalImpulse: c.normalImpulse ?? 0,
          tangentImpulse: c.tangentImpulse ?? 0,
        };
      }
      nextCache.set(pairKey, {
        normal: m.normal.clone(),
        contacts: savedContacts,
      });
    }
    this.nextContactCache = this.contactCache;
    this.contactCache = nextCache;
  }

  private solveManifoldVelocity(m: CollisionManifold, frictionScale: number): void {
    const a = m.bodyA;
    const b = m.bodyB;
    const invMassSum = a.invMass + b.invMass;
    if (invMassSum <= 0 || !Number.isFinite(invMassSum)) return;
    if (!Number.isFinite(m.normal.x) || !Number.isFinite(m.normal.y)) return;

    const aLocked = a.isStatic || (a.enableSleep && !a.isAwake);
    const bLocked = b.isStatic || (b.enableSleep && !b.isAwake);
    if (aLocked && bLocked) return;

    const contactCount = m.contacts.length;
    if (contactCount === 0) return;

    const nx = m.normal.x;
    const ny = m.normal.y;
    const tx = -ny;
    const ty = nx;
    const maxJ = Math.max(800, (1 / Math.max(1e-5, invMassSum)) * 2600);
    const muS = Math.max(0, m.staticFriction * Math.max(0, frictionScale));
    const muK = Math.max(0, m.dynamicFriction * Math.max(0, frictionScale));

    for (let i = 0; i < contactCount; i++) {
      const c = m.contacts[i];
      if (!Number.isFinite(c.position.x) || !Number.isFinite(c.position.y)) continue;
      const rAX = c.position.x - a.position.x;
      const rAY = c.position.y - a.position.y;
      const rBX = c.position.x - b.position.x;
      const rBY = c.position.y - b.position.y;

      // 1. Normal constraint with accumulated impulse clamping (>= 0)
      const vAX = a.velocity.x - a.angularVelocity * rAY;
      const vAY = a.velocity.y + a.angularVelocity * rAX;
      const vBX = b.velocity.x - b.angularVelocity * rBY;
      const vBY = b.velocity.y + b.angularVelocity * rBX;
      const rvx = vBX - vAX;
      const rvy = vBY - vAY;
      const vn = rvx * nx + rvy * ny;
      if (!Number.isFinite(vn)) continue;

      const rACrossN = rAX * ny - rAY * nx;
      const rBCrossN = rBX * ny - rBY * nx;
      const effMassN =
        invMassSum + rACrossN * rACrossN * a.invInertia + rBCrossN * rBCrossN * b.invInertia;
      const bias = c.velocityBias ?? 0;
      const deltaN = (bias - vn) / Math.max(1e-8, effMassN);
      const oldN = c.normalImpulse ?? 0;
      const newN = Number.isFinite(deltaN) ? clamp(oldN + deltaN, 0, maxJ) : oldN;
      const appliedN = newN - oldN;
      c.normalImpulse = newN;

      if (appliedN !== 0) {
        const px = nx * appliedN;
        const py = ny * appliedN;
        if (!aLocked) a.applyImpulse({ x: -px, y: -py }, { x: rAX, y: rAY });
        if (!bLocked) b.applyImpulse({ x: px, y: py }, { x: rBX, y: rBY });
      }

      // 2. Tangential Coulomb friction with accumulated impulse clamped to Coulomb cone
      if (muS <= 0 && muK <= 0) continue;
      const vAX2 = a.velocity.x - a.angularVelocity * rAY;
      const vAY2 = a.velocity.y + a.angularVelocity * rAX;
      const vBX2 = b.velocity.x - b.angularVelocity * rBY;
      const vBY2 = b.velocity.y + b.angularVelocity * rBX;
      const vt = (vBX2 - vAX2) * tx + (vBY2 - vAY2) * ty;
      if (!Number.isFinite(vt)) continue;

      const rACrossT = rAX * ty - rAY * tx;
      const rBCrossT = rBX * ty - rBY * tx;
      const effMassT =
        invMassSum + rACrossT * rACrossT * a.invInertia + rBCrossT * rBCrossT * b.invInertia;

      const oldT = c.tangentImpulse ?? 0;
      const rawT = oldT - vt / Math.max(1e-8, effMassT);
      if (!Number.isFinite(rawT)) continue;

      const maxStatic = Math.min(maxJ, newN * muS);
      const maxKinetic = Math.min(maxJ, newN * muK);
      let newT = rawT;
      if (Math.abs(rawT) > maxStatic) {
        newT = clamp(rawT, -maxKinetic, maxKinetic);
      }
      newT = clamp(newT, -maxJ, maxJ);
      const appliedT = newT - oldT;
      c.tangentImpulse = newT;

      if (appliedT !== 0) {
        const fx = tx * appliedT;
        const fy = ty * appliedT;
        if (!aLocked) a.applyImpulse({ x: -fx, y: -fy }, { x: rAX, y: rAY });
        if (!bLocked) b.applyImpulse({ x: fx, y: fy }, { x: rBX, y: rBY });
      }
    }
  }

  private solveManifoldPosition(
    m: CollisionManifold,
    maxSpeed: number = 2000,
    maxAngSpeed: number = 24
  ): void {
    const a = m.bodyA;
    const b = m.bodyB;
    const invMassSum = a.invMass + b.invMass;
    if (invMassSum <= 0 || !Number.isFinite(invMassSum)) return;
    if (!Number.isFinite(m.penetration) || !Number.isFinite(m.normal.x) || !Number.isFinite(m.normal.y)) {
      return;
    }

    const aLocked = a.isStatic || (a.enableSleep && !a.isAwake);
    const bLocked = b.isStatic || (b.enableSleep && !b.isAwake);
    if (aLocked && bLocked) return;

    const slop = 0.05;
    const baumgarte = 0.25;
    const maxLinearCorrection = 12;
    const nx = m.normal.x;
    const ny = m.normal.y;

    if (m.contacts.length === 0) return;

    for (let i = 0; i < m.contacts.length; i++) {
      const c = m.contacts[i];
      if (!c.localAnchorA || !c.localAnchorB) continue;

      const wA = a.localToWorld(c.localAnchorA);
      const wB = b.localToWorld(c.localAnchorB);
      const basePen = clamp(Number.isFinite(c.penetration) ? c.penetration : m.penetration, 0, 120);
      const separation = (wB.x - wA.x) * nx + (wB.y - wA.y) * ny - basePen;
      if (separation >= -slop || !Number.isFinite(separation)) continue;

      const cErr = clamp(baumgarte * (separation + slop), -maxLinearCorrection, 0);
      if (cErr >= 0) continue;

      const rAX = wA.x - a.position.x;
      const rAY = wA.y - a.position.y;
      const rBX = wB.x - b.position.x;
      const rBY = wB.y - b.position.y;
      const rACrossN = rAX * ny - rAY * nx;
      const rBCrossN = rBX * ny - rBY * nx;

      const effK =
        invMassSum + rACrossN * rACrossN * a.invInertia + rBCrossN * rBCrossN * b.invInertia;
      const compliance = (a.getCompliance() + b.getCompliance()) * 0.5;
      const stiffnessFactor = clamp(1 - compliance * 0.72, 0.28, 1);
      const impulse = (-cErr * stiffnessFactor) / Math.max(1e-8, effK);
      if (impulse <= 0 || !Number.isFinite(impulse)) continue;

      const px = nx * impulse;
      const py = ny * impulse;

      if (!aLocked) {
        a.position.x -= px * a.invMass;
        a.position.y -= py * a.invMass;
        if (!a.fixedRotation) {
          a.angle -= clamp(rACrossN * impulse * a.invInertia, -0.25, 0.25);
        }
        a.sanitize(maxSpeed, maxAngSpeed, 50000);
        a.updateGeometry();
      }
      if (!bLocked) {
        b.position.x += px * b.invMass;
        b.position.y += py * b.invMass;
        if (!b.fixedRotation) {
          b.angle += clamp(rBCrossN * impulse * b.invInertia, -0.25, 0.25);
        }
        b.sanitize(maxSpeed, maxAngSpeed, 50000);
        b.updateGeometry();
      }
    }
  }

  private resolveSoftBodyNodeCollisions(): void {
    if (this.softBodies.length === 0) return;
    this.softNodeGrid.clear();

    for (let bi = 0; bi < this.softBodies.length; bi++) {
      const body = this.softBodies[bi];
      for (let ni = 0; ni < body.nodes.length; ni++) {
        const node = body.nodes[ni];
        this.softNodeGrid.insertPoint({ body, node }, node.position.x, node.position.y, node.radius);
      }
    }

    const visited = new Set<number>();
    const pairs: Array<{
      key: number;
      ea: { body: SoftBody; node: SoftNode };
      eb: { body: SoftBody; node: SoftNode };
    }> = [];

    this.softNodeGrid.forEachCell((entries) => {
      for (let i = 0; i < entries.length; i++) {
        const ea = entries[i];
        const idA = ea.body.simId * SOFT_NODE_STRIDE + ea.node.index;
        for (let j = i + 1; j < entries.length; j++) {
          const eb = entries[j];
          if (ea.body === eb.body) {
            if (ea.body.areNodesDirectlyConnected(ea.node.index, eb.node.index)) continue;
          }
          const idB = eb.body.simId * SOFT_NODE_STRIDE + eb.node.index;
          const lo = idA < idB ? idA : idB;
          const hi = idA < idB ? idB : idA;
          const key = lo * PAIR_STRIDE + hi;
          if (visited.has(key)) continue;
          visited.add(key);
          pairs.push(idA < idB ? { key, ea, eb } : { key, ea: eb, eb: ea });
        }
      }
    });

    if (pairs.length > 1) {
      pairs.sort((p1, p2) => p1.key - p2.key);
    }

    for (let p = 0; p < pairs.length; p++) {
      const { ea, eb } = pairs[p];
      const dx = eb.node.position.x - ea.node.position.x;
      const dy = eb.node.position.y - ea.node.position.y;
      const rSum = ea.node.radius + eb.node.radius;
      const dSq = dx * dx + dy * dy;
      if (dSq >= rSum * rSum || dSq < 1e-8) continue;

      const dist = Math.sqrt(dSq);
      const nx = dx / dist;
      const ny = dy / dist;
      const pen = rSum - dist;
      const invMassSum = ea.node.invMass + eb.node.invMass;
      if (invMassSum <= 0 || !Number.isFinite(invMassSum)) continue;

      const rawCorr = pen / invMassSum;
      const corr = Number.isFinite(rawCorr) ? clamp(rawCorr, 0, 50) : 0;
      if (!ea.node.pinned) {
        ea.node.position.x -= nx * corr * ea.node.invMass;
        ea.node.position.y -= ny * corr * ea.node.invMass;
      }
      if (!eb.node.pinned) {
        eb.node.position.x += nx * corr * eb.node.invMass;
        eb.node.position.y += ny * corr * eb.node.invMass;
      }

      const rvx = eb.node.velocity.x - ea.node.velocity.x;
      const rvy = eb.node.velocity.y - ea.node.velocity.y;
      const vn = rvx * nx + rvy * ny;
      if (vn < 0 && Number.isFinite(vn)) {
        const e = clamp(Math.min(ea.body.restitution, eb.body.restitution), 0, 1);
        const rawJ = (-(1 + e) * vn) / invMassSum;
        const jImp = Number.isFinite(rawJ) ? clamp(rawJ, 0, 10000) : 0;
        if (!ea.node.pinned) {
          ea.node.velocity.x -= nx * jImp * ea.node.invMass;
          ea.node.velocity.y -= ny * jImp * ea.node.invMass;
        }
        if (!eb.node.pinned) {
          eb.node.velocity.x += nx * jImp * eb.node.invMass;
          eb.node.velocity.y += ny * jImp * eb.node.invMass;
        }
      }
    }
  }

  getMetrics(): SimulationMetrics {
    let kineticEnergy = 0;
    let potentialEnergy = 0;
    let softNodeCount = 0;
    let pressureSum = 0;
    let pressureCount = 0;

    const gLaw = this.getLaw('gravity');
    const gy = gLaw?.enabled ? Number(gLaw.params?.gy ?? 480) : 0;
    const refBottom = this.windows[0]?.bottom ?? 560;

    for (const b of this.rigidBodies) {
      kineticEnergy += b.getKineticEnergy();
      if (!b.isStatic && gy !== 0) {
        const h = Math.max(0, refBottom - b.position.y);
        potentialEnergy += b.mass * Math.abs(gy) * h * 0.01;
      }
    }

    for (const s of this.softBodies) {
      softNodeCount += s.nodes.length;
      kineticEnergy += s.getKineticEnergy();
      if (s.mode === 'blob') {
        pressureSum += s.internalPressure;
        pressureCount++;
      }
    }

    for (const p of this.particles.particles) {
      kineticEnergy += 0.5 * p.mass * p.velocity.lenSq();
    }

    const safeKE = Number.isFinite(kineticEnergy) ? Math.max(0, kineticEnergy * 0.001) : 0;
    const safePE = Number.isFinite(potentialEnergy) ? Math.max(0, potentialEnergy * 0.1) : 0;
    const avgPressure = pressureCount > 0 && Number.isFinite(pressureSum) ? pressureSum / pressureCount : 0;

    return {
      time: this.time,
      stepCount: this.stepCount,
      rigidBodyCount: this.rigidBodies.length,
      softBodyCount: this.softBodies.length,
      softNodeCount,
      particleCount: this.particles.particles.length,
      fluidParticleCount: this.fluid.particles.length,
      fragmentCount: this.destruction.getStats().activeFragments,
      jointCount: this.joints.length,
      activeCollisionCount: this.activeManifolds.length,
      kineticEnergy: safeKE,
      potentialEnergy: safePE,
      averageSoftPressure: avgPressure,
      lastStepMs: this.lastStepMs,
    };
  }

  clearEntities(): void {
    this.stopAllAudio();
    this.rigidBodies = [];
    this.softBodies = [];
    this.joints = [];
    this.ragdolls = [];
    this.puppets = [];
    this.animator.clear();
    this.forceFields = [];
    this.fluidRegions = [];
    this.particles.clear();
    this.destruction.clear();
    this.fluid.clear();
    this.clearHTML();
    this.activeManifolds = [];
    this.prevContactPairs.clear();
    this.currContactPairsBuf.clear();
    this.prevSensorPairs.clear();
    this.currSensorPairsBuf.clear();
    this.contactCache.clear();
    this.nextContactCache.clear();
    this.nonCollidingJointPairSet.clear();
    this.jointsDirty = true;
    this.ccdHandledPairs.clear();
    this.ccdRemainingDt.clear();
    this.ccdImpactManifolds.length = 0;
    this.solidBodiesBuf.length = 0;
    this.broadphase.clear();
    this.softNodeGrid.clear();
    this.nextSimId = 1;
    this.nextSoftSimId = 1;
    this.lastBroadphaseTuneStep = -1;
    this.lastBroadphaseTuneBodyCount = 0;
    this.manifoldCapacity = Math.min(512, this.maxManifoldsHardLimit);
    this.peakManifoldsCount = 0;
    this.droppedManifoldsCount = 0;
    this.manifoldExpansionCount = 0;
    this.backgroundImage = null;
    this.accumulator = 0;
    this.droppedTime = 0;
    this.lastStepsExecuted = 0;
    this.interpolationAlpha = 1;
    this.time = 0;
    this.stepCount = 0;
  }
}
