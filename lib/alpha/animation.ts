import type { InkPuppetRig, PlayClipOptions, TiltFixOptions } from './inkRig';
import type { Joint } from './joints';
import { IVec2, Vec2, clamp } from './math';
import type { RigidBody } from './rigidBody';
import type { SoftBody } from './softBody';
import type { Law, PhysicsContext } from './types';
import type { World } from './world';

export type AnimationWave = 'sine' | 'cosine' | 'triangle' | 'square' | 'sawtooth' | 'hold';
export type AnimationMode = 'procedural' | 'keyframes' | 'target';
export type AnimationTargetKind =
  | 'joint_angle'
  | 'body_angle'
  | 'body_position'
  | 'soft_pressure'
  | 'soft_node';

export type AngleUnit = 'rad' | 'deg';

export function deg(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function rad(radians: number): number {
  return radians;
}

export function toDegrees(radians: number): number {
  return (radians * 180) / Math.PI;
}

export interface AnimationKeyframe {
  /** Time in seconds within the track duration */
  time: number;
  /** Scalar target (radians by default, or degrees when track.unit === 'deg') */
  value: number;
  /** Optional 2D offset or position target for body_position / soft_node tracks */
  x?: number;
  y?: number;
  easing?: 'linear' | 'easeInOut' | 'step';
}

export interface PartAnimationTrackConfig {
  id?: string;
  name?: string;
  enabled?: boolean;
  mode?: AnimationMode;
  targetKind: AnimationTargetKind;
  /** Joint target (for joint_angle) */
  joint?: Joint | null;
  /** RigidBody target (for body_angle, body_position, or fallback for joint_angle) */
  body?: RigidBody | null;
  /** SoftBody target (for soft_pressure or soft_node) */
  softBody?: SoftBody | null;
  /** Node index inside SoftBody (for soft_node) */
  nodeIndex?: number;
  /** Angle unit for rotational baseValue, amplitude, and keyframes (default 'rad') */
  unit?: AngleUnit;
  /** Procedural wave shape */
  wave?: AnimationWave;
  /** Base scalar value (radians/degrees, Pa, etc.) */
  baseValue?: number;
  /** Oscillation amplitude (radians/degrees, px, Pa) */
  amplitude?: number;
  /** Oscillation frequency in Hz */
  frequency?: number;
  /** Phase offset in radians */
  phase?: number;
  /** 2D amplitude for whole-body oscillation (body_position / soft_node) */
  amplitudeX?: number;
  amplitudeY?: number;
  /** Base world anchor for body_position / soft_node */
  basePosition?: IVec2;
  /** PD controller stiffness (spring strength toward target angle/pos) */
  stiffness?: number;
  /** PD controller damping */
  damping?: number;
  /** Max torque clamp for rotational tracks */
  maxTorque?: number;
  /** Max force clamp for positional tracks */
  maxForce?: number;
  /** Duration for keyframe or finite target tracks in seconds */
  duration?: number;
  loop?: boolean;
  /** Number of cycles/repeats before completing (e.g., 1, 3, or Infinity). */
  repeat?: number;
  /** Alternate direction every other repeat cycle. */
  yoyo?: boolean;
  /** Delay before track starts advancing (seconds). */
  delay?: number;
  /** Keep holding final/target value after finite repeats complete (default true). */
  holdAfterComplete?: boolean;
  /** Callback when finite repeats finish. */
  onComplete?: (track: PartAnimationTrack) => void;
  keyframes?: AnimationKeyframe[];
  /** Custom user evaluator overriding procedural/keyframe math */
  customEvaluator?: (time: number, ctx: PhysicsContext, track: PartAnimationTrack) => number;
}

let nextTrackId = 1;

function evalWave(wave: AnimationWave, phaseRad: number): number {
  switch (wave) {
    case 'sine':
      return Math.sin(phaseRad);
    case 'cosine':
      return Math.cos(phaseRad);
    case 'triangle': {
      const t = ((phaseRad / (Math.PI * 2)) % 1 + 1) % 1;
      return t < 0.25 ? t * 4 : t < 0.75 ? 2 - t * 4 : t * 4 - 4;
    }
    case 'square':
      return Math.sin(phaseRad) >= 0 ? 1 : -1;
    case 'sawtooth': {
      const t = ((phaseRad / (Math.PI * 2)) % 1 + 1) % 1;
      return t * 2 - 1;
    }
    case 'hold':
    default:
      return 0;
  }
}

function interpolateKeyframes(
  keyframes: AnimationKeyframe[],
  cycleTime: number,
  duration: number
): { value: number; x?: number; y?: number } {
  if (keyframes.length === 0) return { value: 0 };
  if (keyframes.length === 1) return { value: keyframes[0].value, x: keyframes[0].x, y: keyframes[0].y };

  let sorted = keyframes;
  for (let i = 1; i < keyframes.length; i++) {
    if (keyframes[i].time < keyframes[i - 1].time) {
      sorted = [...keyframes].sort((a, b) => a.time - b.time);
      break;
    }
  }
  const safeDur = Math.max(0.001, duration || sorted[sorted.length - 1].time || 1);
  const t = clamp(cycleTime, 0, safeDur);

  if (t <= sorted[0].time) {
    return { value: sorted[0].value, x: sorted[0].x, y: sorted[0].y };
  }
  const last = sorted[sorted.length - 1];
  if (t >= last.time) {
    return { value: last.value, x: last.x, y: last.y };
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const k0 = sorted[i];
    const k1 = sorted[i + 1];
    if (t >= k0.time && t <= k1.time) {
      const span = Math.max(1e-6, k1.time - k0.time);
      let u = clamp((t - k0.time) / span, 0, 1);
      if (k0.easing === 'step') u = 0;
      else if (k0.easing === 'easeInOut') u = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;

      const value = k0.value + (k1.value - k0.value) * u;
      const x = k0.x !== undefined && k1.x !== undefined ? k0.x + (k1.x - k0.x) * u : k0.x;
      const y = k0.y !== undefined && k1.y !== undefined ? k0.y + (k1.y - k0.y) * u : k0.y;
      return { value, x, y };
    }
  }

  return { value: last.value, x: last.x, y: last.y };
}

function wrapAngle(a: number): number {
  if (!Number.isFinite(a)) return 0;
  return Math.atan2(Math.sin(a), Math.cos(a));
}

export class PartAnimationTrack {
  readonly id: string;
  name: string;
  enabled: boolean;
  mode: AnimationMode;
  targetKind: AnimationTargetKind;

  joint: Joint | null;
  body: RigidBody | null;
  softBody: SoftBody | null;
  nodeIndex: number;

  unit: AngleUnit;
  wave: AnimationWave;
  baseValue: number;
  amplitude: number;
  frequency: number;
  phase: number;

  amplitudeX: number;
  amplitudeY: number;
  basePosition: Vec2;

  stiffness: number;
  damping: number;
  maxTorque: number;
  maxForce: number;

  duration: number;
  loop: boolean;
  repeat: number;
  yoyo: boolean;
  delay: number;
  holdAfterComplete: boolean;
  onComplete?: (track: PartAnimationTrack) => void;

  keyframes: AnimationKeyframe[];
  customEvaluator?: (time: number, ctx: PhysicsContext, track: PartAnimationTrack) => number;

  currentValue: number = 0;
  currentTargetPos: Vec2 = Vec2.zero();
  localTime: number = 0;
  completedRepeats: number = 0;
  finished: boolean = false;
  private startGlobalTime: number | null = null;
  private firedComplete: boolean = false;

  constructor(config: PartAnimationTrackConfig) {
    this.id = config.id ?? `anim_${nextTrackId++}`;
    this.name = config.name ?? `Track ${this.id}`;
    this.enabled = config.enabled ?? true;
    this.mode = config.mode ?? (config.keyframes?.length ? 'keyframes' : 'procedural');
    this.targetKind = config.targetKind;

    this.joint = config.joint ?? null;
    this.body = config.body ?? this.joint?.bodyB ?? null;
    this.softBody = config.softBody ?? null;
    this.nodeIndex = config.nodeIndex ?? 0;

    this.unit = config.unit ?? 'rad';
    const scaleAngle =
      this.unit === 'deg' && (this.targetKind === 'joint_angle' || this.targetKind === 'body_angle')
        ? Math.PI / 180
        : 1;

    this.wave = config.wave ?? 'sine';
    this.baseValue = (config.baseValue ?? 0) * scaleAngle;
    this.amplitude = (config.amplitude ?? (scaleAngle < 1 ? 35 : 0.65)) * scaleAngle;
    this.frequency = config.frequency ?? 1.0;
    this.phase = config.phase ?? 0;

    this.amplitudeX = config.amplitudeX ?? 0;
    this.amplitudeY = config.amplitudeY ?? 0;

    const fallbackPos =
      config.basePosition ??
      this.body?.position ??
      (this.softBody?.nodes[this.nodeIndex]?.position ?? { x: 0, y: 0 });
    this.basePosition = Vec2.from(fallbackPos);
    this.currentTargetPos = this.basePosition.clone();

    this.stiffness = config.stiffness ?? (config.targetKind === 'body_position' || config.targetKind === 'soft_node' ? 95 : 140);
    this.damping = config.damping ?? (config.targetKind === 'body_position' || config.targetKind === 'soft_node' ? 14 : 18);
    this.maxTorque = config.maxTorque ?? 650000;
    this.maxForce = config.maxForce ?? 18000;

    this.duration = config.duration ?? 2.0;
    this.loop = config.loop ?? (config.repeat === undefined ? true : config.repeat > 1);
    this.repeat = config.repeat !== undefined ? Math.max(1, config.repeat) : this.loop ? Infinity : 1;
    this.yoyo = config.yoyo ?? false;
    this.delay = Math.max(0, config.delay ?? 0);
    this.holdAfterComplete = config.holdAfterComplete ?? true;
    this.onComplete = config.onComplete;

    this.keyframes = config.keyframes
      ? config.keyframes.map((k) => ({
          ...k,
          value: k.value * scaleAngle,
        }))
      : [];
    this.customEvaluator = config.customEvaluator;
  }

  restart(): this {
    this.startGlobalTime = null;
    this.localTime = 0;
    this.completedRepeats = 0;
    this.finished = false;
    this.firedComplete = false;
    this.enabled = true;
    return this;
  }

  setRepeat(count: number): this {
    this.repeat = Math.max(1, count);
    this.loop = this.repeat > 1;
    this.finished = false;
    this.firedComplete = false;
    return this;
  }

  private computeCycleTime(elapsed: number): { cycleTime: number; done: boolean; repeatsDone: number } {
    const tAfterDelay = elapsed - this.delay;
    if (tAfterDelay <= 0) {
      return { cycleTime: 0, done: false, repeatsDone: 0 };
    }

    const cycleLen =
      this.mode === 'keyframes' || this.mode === 'target'
        ? Math.max(0.001, this.duration)
        : 1 / Math.max(0.01, this.frequency);

    const rawCycleIndex = Math.floor(tAfterDelay / cycleLen);
    if (Number.isFinite(this.repeat) && rawCycleIndex >= this.repeat) {
      const lastIndex = Math.max(0, Math.floor(this.repeat) - 1);
      const reversed = this.yoyo && lastIndex % 2 === 1;
      return {
        cycleTime: reversed ? 0 : cycleLen,
        done: true,
        repeatsDone: this.repeat,
      };
    }

    const within = tAfterDelay - rawCycleIndex * cycleLen;
    const reversed = this.yoyo && rawCycleIndex % 2 === 1;
    return {
      cycleTime: reversed ? cycleLen - within : within,
      done: false,
      repeatsDone: rawCycleIndex,
    };
  }

  evaluate(time: number, ctx: PhysicsContext): { value: number; pos?: Vec2 } {
    if (this.startGlobalTime === null) {
      this.startGlobalTime = time;
    }
    const elapsed = Math.max(0, time - this.startGlobalTime);
    this.localTime = elapsed;

    const { cycleTime, done, repeatsDone } = this.computeCycleTime(elapsed);
    this.completedRepeats = repeatsDone;

    if (done && !this.finished) {
      this.finished = true;
      if (!this.holdAfterComplete) {
        this.enabled = false;
      }
      if (!this.firedComplete) {
        this.firedComplete = true;
        this.onComplete?.(this);
      }
    }

    if (this.customEvaluator) {
      return { value: this.customEvaluator(elapsed, ctx, this) };
    }

    if (this.mode === 'target') {
      return { value: this.baseValue, pos: this.basePosition.clone() };
    }

    if (this.mode === 'keyframes' && this.keyframes.length > 0) {
      const kf = interpolateKeyframes(this.keyframes, cycleTime, this.duration);
      const pos =
        kf.x !== undefined || kf.y !== undefined
          ? new Vec2(kf.x ?? this.basePosition.x, kf.y ?? this.basePosition.y)
          : undefined;
      return { value: kf.value, pos };
    }

    const evalT = Number.isFinite(this.repeat) || this.yoyo ? cycleTime : Math.max(0, elapsed - this.delay);
    const phaseRad = evalT * Math.PI * 2 * this.frequency + this.phase;
    const w = evalWave(this.wave, phaseRad);
    const value = this.baseValue + this.amplitude * w;
    if (this.targetKind === 'body_position' || this.targetKind === 'soft_node') {
      return {
        value,
        pos: new Vec2(
          this.basePosition.x + this.amplitudeX * w,
          this.basePosition.y + this.amplitudeY * evalWave(this.wave, phaseRad + Math.PI * 0.5)
        ),
      };
    }
    return { value };
  }

  apply(time: number, ctx: PhysicsContext): void {
    if (!this.enabled) return;
    const res = this.evaluate(time, ctx);
    if (!this.enabled) return;
    this.currentValue = res.value;

    if (this.targetKind === 'joint_angle' && this.joint && this.joint.bodyB) {
      const j = this.joint;
      const bodyB = j.bodyB;
      if (!bodyB || bodyB.isStatic) return;
      bodyB.wakeUp();

      let targetRelAngle = res.value;
      if (j.enableLimit) {
        targetRelAngle = clamp(targetRelAngle, j.lowerAngle, j.upperAngle);
      }

      const currentRel = bodyB.angle - j.bodyA.angle - j.referenceAngle;
      const err = wrapAngle(targetRelAngle - currentRel);
      const relOmega = bodyB.angularVelocity - j.bodyA.angularVelocity;
      const torque = clamp(
        (err * this.stiffness - relOmega * this.damping) * Math.max(1, bodyB.inertia * 0.08),
        -this.maxTorque,
        this.maxTorque
      );
      bodyB.applyTorque(torque);
      if (!j.bodyA.isStatic) {
        j.bodyA.applyTorque(-torque * 0.35);
      }
      return;
    }

    if (this.targetKind === 'body_angle' && this.body && !this.body.isStatic) {
      const b = this.body;
      b.wakeUp();
      const err = wrapAngle(res.value - b.angle);
      const torque = clamp(
        (err * this.stiffness - b.angularVelocity * this.damping) * Math.max(1, b.inertia * 0.08),
        -this.maxTorque,
        this.maxTorque
      );
      b.applyTorque(torque);
      return;
    }

    if (this.targetKind === 'body_position' && this.body && !this.body.isStatic) {
      const b = this.body;
      b.wakeUp();
      const targetPos = res.pos ?? this.basePosition;
      this.currentTargetPos.copy(targetPos);
      const dx = targetPos.x - b.position.x;
      const dy = targetPos.y - b.position.y;
      const fx = clamp((dx * this.stiffness - b.velocity.x * this.damping) * b.mass, -this.maxForce, this.maxForce);
      const fy = clamp((dy * this.stiffness - b.velocity.y * this.damping) * b.mass, -this.maxForce, this.maxForce);
      b.applyForce({ x: fx, y: fy });
      return;
    }

    if (this.targetKind === 'soft_pressure' && this.softBody) {
      this.softBody.pressure = Math.max(0, res.value);
      return;
    }

    if (this.targetKind === 'soft_node' && this.softBody) {
      const node = this.softBody.nodes[this.nodeIndex];
      if (!node || node.pinned) return;
      const targetPos = res.pos ?? this.basePosition;
      this.currentTargetPos.copy(targetPos);
      const dx = targetPos.x - node.position.x;
      const dy = targetPos.y - node.position.y;
      node.force.x += clamp((dx * this.stiffness - node.velocity.x * this.damping) * node.mass, -this.maxForce, this.maxForce);
      node.force.y += clamp((dy * this.stiffness - node.velocity.y * this.damping) * node.mass, -this.maxForce, this.maxForce);
    }
  }

  addKeyframe(kf: AnimationKeyframe): void {
    const scaleAngle =
      this.unit === 'deg' && (this.targetKind === 'joint_angle' || this.targetKind === 'body_angle')
        ? Math.PI / 180
        : 1;
    this.keyframes.push({ ...kf, value: kf.value * scaleAngle });
    this.keyframes.sort((a, b) => a.time - b.time);
    if (kf.time > this.duration) this.duration = kf.time;
    this.mode = 'keyframes';
  }

  clearKeyframes(): void {
    this.keyframes = [];
  }
}

export class AnimationController {
  tracks: PartAnimationTrack[] = [];
  playing: boolean = true;
  speed: number = 1.0;
  time: number = 0;

  addTrack(config: PartAnimationTrackConfig | PartAnimationTrack): PartAnimationTrack {
    const track = config instanceof PartAnimationTrack ? config : new PartAnimationTrack(config);
    const existingIdx = this.tracks.findIndex((t) => t.id === track.id);
    if (existingIdx >= 0) {
      this.tracks[existingIdx] = track;
    } else {
      this.tracks.push(track);
    }
    return track;
  }

  removeTrack(id: string): boolean {
    const idx = this.tracks.findIndex((t) => t.id === id);
    if (idx < 0) return false;
    this.tracks.splice(idx, 1);
    return true;
  }

  getTrack(id: string): PartAnimationTrack | undefined {
    return this.tracks.find((t) => t.id === id);
  }

  clear(): void {
    this.tracks = [];
    this.time = 0;
  }

  isBodyAnimated(bodyId: string): boolean {
    return this.tracks.some(
      (t) => t.enabled && (t.body?.id === bodyId || t.joint?.bodyB?.id === bodyId)
    );
  }

  isJointAnimated(jointId: string): boolean {
    return this.tracks.some((t) => t.enabled && t.joint?.id === jointId);
  }

  step(dt: number, ctx: PhysicsContext): void {
    if (this.playing) {
      this.time += dt * this.speed;
    }
    for (const track of this.tracks) {
      track.apply(this.time, ctx);
    }
  }
}

export interface FixTiltScriptOptions extends TiltFixOptions {
  stiffness?: number;
  damping?: number;
  hardLock?: boolean;
  id?: string;
}

function isInkPuppet(target: unknown): target is InkPuppetRig {
  return Boolean(target && typeof target === 'object' && 'bakedClips' in target && 'fixTilt' in target);
}

/**
 * Fix the tilt / angle of a RigidBody, Joint, or InkPuppetRig via code.
 * Defaults to degrees (`unit: 'deg'`) so `fixTilt(world, target, -25)` works intuitively.
 */
export function fixTilt(
  world: World,
  target: RigidBody | Joint | InkPuppetRig,
  angle: number,
  opts: FixTiltScriptOptions = {}
): PartAnimationTrack | InkPuppetRig {
  const unit = opts.unit ?? 'deg';
  if (isInkPuppet(target)) {
    return target.fixTilt(angle, opts);
  }

  const radVal = unit === 'deg' ? deg(angle) : angle;
  const isJoint = 'localAnchorA' in target;

  if (!isJoint && opts.hardLock) {
    target.angle = radVal;
    target.angularVelocity = 0;
    target.fixedRotation = true;
    target.updateGeometry();
  }

  return world.animator.addTrack({
    id: opts.id ?? (isJoint ? `fix_${target.id}` : `fix_tilt_${target.id}`),
    name: isJoint ? `Fix Angle (${target.bodyB?.label ?? target.id})` : `Fix Tilt (${target.label})`,
    targetKind: isJoint ? 'joint_angle' : 'body_angle',
    joint: isJoint ? target : null,
    body: isJoint ? target.bodyB ?? null : target,
    mode: 'target',
    baseValue: radVal,
    unit: 'rad',
    stiffness: opts.stiffness ?? 260,
    damping: opts.damping ?? 26,
    duration: opts.duration ?? 1,
    repeat: opts.duration !== undefined ? 1 : Infinity,
    holdAfterComplete: opts.duration === undefined,
  });
}

/** Alias for fixTilt */
export const fixAngle = fixTilt;

export type AnimatableTarget = Joint | RigidBody | SoftBody | InkPuppetRig;

/**
 * Fluent syntax-based animator for rigid bodies, skeletal joints, soft bodies, and Ink & Bones puppets.
 * Example:
 *   animate(world, armJoint).wave('sine', { amplitude: 45, unit: 'deg' }).repeat(3).yoyo().start();
 *   animate(world, birdPuppet).clip('flap', { repeat: 2, fallbackClip: 'glide' }).fixTilt(-18).start();
 */
export class FluentAnimator {
  private world: World;
  private target: AnimatableTarget;
  private cfg: Partial<PartAnimationTrackConfig> = {};
  private clipReq?: { name: string; opts: PlayClipOptions };
  private tiltReq?: { angle: number; opts: FixTiltScriptOptions };

  constructor(world: World, target: AnimatableTarget) {
    this.world = world;
    this.target = target;
  }

  id(id: string): this {
    this.cfg.id = id;
    return this;
  }

  name(name: string): this {
    this.cfg.name = name;
    return this;
  }

  unit(unit: AngleUnit): this {
    this.cfg.unit = unit;
    return this;
  }

  wave(
    wave: AnimationWave,
    opts: { base?: number; amplitude?: number; frequency?: number; phase?: number; unit?: AngleUnit } = {}
  ): this {
    this.cfg.mode = 'procedural';
    this.cfg.wave = wave;
    if (opts.unit !== undefined) this.cfg.unit = opts.unit;
    if (opts.base !== undefined) this.cfg.baseValue = opts.base;
    if (opts.amplitude !== undefined) this.cfg.amplitude = opts.amplitude;
    if (opts.frequency !== undefined) this.cfg.frequency = opts.frequency;
    if (opts.phase !== undefined) this.cfg.phase = opts.phase;
    return this;
  }

  move(opts: { base?: IVec2; amplitudeX?: number; amplitudeY?: number; frequency?: number; wave?: AnimationWave }): this {
    this.cfg.targetKind = 'body_position';
    this.cfg.mode = 'procedural';
    if (opts.base) this.cfg.basePosition = opts.base;
    if (opts.amplitudeX !== undefined) this.cfg.amplitudeX = opts.amplitudeX;
    if (opts.amplitudeY !== undefined) this.cfg.amplitudeY = opts.amplitudeY;
    if (opts.frequency !== undefined) this.cfg.frequency = opts.frequency;
    if (opts.wave) this.cfg.wave = opts.wave;
    return this;
  }

  keyframes(frames: AnimationKeyframe[], duration?: number, unit?: AngleUnit): this {
    this.cfg.mode = 'keyframes';
    this.cfg.keyframes = frames;
    if (duration !== undefined) this.cfg.duration = duration;
    if (unit !== undefined) this.cfg.unit = unit;
    return this;
  }

  fixTilt(angle: number, opts: FixTiltScriptOptions = {}): this {
    this.tiltReq = { angle, opts };
    this.cfg.mode = 'target';
    this.cfg.baseValue = angle;
    this.cfg.unit = opts.unit ?? 'deg';
    if (opts.stiffness !== undefined) this.cfg.stiffness = opts.stiffness;
    if (opts.damping !== undefined) this.cfg.damping = opts.damping;
    if (opts.duration !== undefined) {
      this.cfg.duration = opts.duration;
      this.cfg.repeat = 1;
      this.cfg.holdAfterComplete = false;
    }
    return this;
  }

  fixAngle(angle: number, opts: FixTiltScriptOptions = {}): this {
    return this.fixTilt(angle, opts);
  }

  clip(clipName: string, opts: PlayClipOptions = {}): this {
    this.clipReq = { name: clipName, opts };
    return this;
  }

  repeat(count: number): this {
    this.cfg.repeat = count;
    this.cfg.loop = count > 1;
    if (this.clipReq) this.clipReq.opts.repeat = count;
    return this;
  }

  yoyo(enabled: boolean = true): this {
    this.cfg.yoyo = enabled;
    return this;
  }

  duration(seconds: number): this {
    this.cfg.duration = seconds;
    return this;
  }

  frequency(hz: number): this {
    this.cfg.frequency = hz;
    return this;
  }

  amplitude(value: number, unit?: AngleUnit): this {
    this.cfg.amplitude = value;
    if (unit) this.cfg.unit = unit;
    return this;
  }

  stiffness(stiffness: number, damping?: number): this {
    this.cfg.stiffness = stiffness;
    if (damping !== undefined) this.cfg.damping = damping;
    return this;
  }

  delay(seconds: number): this {
    this.cfg.delay = seconds;
    return this;
  }

  hold(holdAfterComplete: boolean = true): this {
    this.cfg.holdAfterComplete = holdAfterComplete;
    return this;
  }

  onComplete(cb: (track: PartAnimationTrack) => void): this {
    this.cfg.onComplete = cb;
    return this;
  }

  start(): PartAnimationTrack | InkPuppetRig {
    if (isInkPuppet(this.target)) {
      if (this.clipReq) {
        this.target.play(this.clipReq.name, this.clipReq.opts);
      }
      if (this.tiltReq) {
        this.target.fixTilt(this.tiltReq.angle, this.tiltReq.opts);
      }
      return this.target;
    }

    if ('localAnchorA' in this.target) {
      return this.world.animateBodyPart(this.target, this.cfg);
    }
    if ('nodes' in this.target) {
      return this.world.animateWholeBody(this.target, this.cfg);
    }
    if (this.cfg.targetKind === 'body_position') {
      return this.world.animateWholeBody(this.target, this.cfg);
    }
    return this.world.animateBodyPart(this.target, this.cfg);
  }
}

export function animate(world: World, target: AnimatableTarget): FluentAnimator {
  return new FluentAnimator(world, target);
}

/**
 * Physics law that drives skeletal/rig and whole-body animation tracks inside the solver loop.
 */
export function createRigAnimationLaw(controller: AnimationController): Law {
  const params = { speed: controller.speed };
  return {
    id: 'rig_animation',
    name: 'Rig & Body Animation Law',
    description: 'Drives individual body parts (joints/bones) and whole bodies via procedural waves, keyframes, or target poses.',
    enabled: true,
    priority: 15,
    params,
    applyForces(ctx: PhysicsContext) {
      controller.speed = Number(params.speed ?? 1);
      controller.step(ctx.dt, ctx);
    },
  };
}

export type RigPoseName = 'idle' | 'wave' | 'walk' | 'kick' | 'jump' | 'tpose';

export interface BonePoseSpec {
  baseValue: number;
  amplitude: number;
  frequency: number;
  phase?: number;
  wave?: AnimationWave;
}

/**
 * Built-in procedural bone animations for human ragdoll skeletons.
 */
export function getRagdollPosePreset(pose: RigPoseName): Record<string, BonePoseSpec> {
  switch (pose) {
    case 'wave':
      return {
        head: { baseValue: -0.05, amplitude: 0.14, frequency: 0.9, phase: 0 },
        torso: { baseValue: 0, amplitude: 0.08, frequency: 0.9, phase: 0 },
        upperRightArm: { baseValue: 1.9, amplitude: 0.35, frequency: 2.2, phase: 0 },
        lowerRightArm: { baseValue: -0.95, amplitude: 0.75, frequency: 2.2, phase: 0.4 },
        upperLeftArm: { baseValue: -0.25, amplitude: 0.12, frequency: 0.9, phase: Math.PI },
        lowerLeftArm: { baseValue: 0.25, amplitude: 0.1, frequency: 0.9, phase: 0 },
        upperLeftLeg: { baseValue: 0.08, amplitude: 0.04, frequency: 0.9 },
        upperRightLeg: { baseValue: -0.08, amplitude: 0.04, frequency: 0.9 },
      };
    case 'walk':
      return {
        torso: { baseValue: 0.06, amplitude: 0.07, frequency: 1.8 },
        head: { baseValue: 0, amplitude: 0.06, frequency: 1.8, phase: Math.PI },
        upperLeftLeg: { baseValue: 0, amplitude: 0.58, frequency: 1.8, phase: 0 },
        lowerLeftLeg: { baseValue: 0.25, amplitude: 0.35, frequency: 1.8, phase: 1.2 },
        upperRightLeg: { baseValue: 0, amplitude: 0.58, frequency: 1.8, phase: Math.PI },
        lowerRightLeg: { baseValue: -0.25, amplitude: 0.35, frequency: 1.8, phase: Math.PI + 1.2 },
        upperLeftArm: { baseValue: -0.2, amplitude: 0.48, frequency: 1.8, phase: Math.PI },
        lowerLeftArm: { baseValue: 0.35, amplitude: 0.2, frequency: 1.8, phase: Math.PI },
        upperRightArm: { baseValue: 0.2, amplitude: 0.48, frequency: 1.8, phase: 0 },
        lowerRightArm: { baseValue: -0.35, amplitude: 0.2, frequency: 1.8, phase: 0 },
      };
    case 'kick':
      return {
        torso: { baseValue: -0.15, amplitude: 0.08, frequency: 1.4 },
        upperRightLeg: { baseValue: 0.65, amplitude: 0.8, frequency: 1.4, phase: 0 },
        lowerRightLeg: { baseValue: -0.15, amplitude: 0.45, frequency: 1.4, phase: 0.5 },
        upperLeftLeg: { baseValue: -0.15, amplitude: 0.12, frequency: 1.4, phase: Math.PI },
        upperLeftArm: { baseValue: -0.7, amplitude: 0.25, frequency: 1.4 },
        upperRightArm: { baseValue: 0.65, amplitude: 0.3, frequency: 1.4, phase: Math.PI },
      };
    case 'jump':
      return {
        torso: { baseValue: 0, amplitude: 0.1, frequency: 1.6 },
        upperLeftArm: { baseValue: -1.45, amplitude: 0.55, frequency: 1.6, phase: 0 },
        upperRightArm: { baseValue: 1.45, amplitude: 0.55, frequency: 1.6, phase: 0 },
        upperLeftLeg: { baseValue: -0.2, amplitude: 0.42, frequency: 1.6, phase: Math.PI },
        upperRightLeg: { baseValue: 0.2, amplitude: 0.42, frequency: 1.6, phase: Math.PI },
      };
    case 'tpose':
      return {
        torso: { baseValue: 0, amplitude: 0, frequency: 1, wave: 'hold' },
        head: { baseValue: 0, amplitude: 0, frequency: 1, wave: 'hold' },
        upperLeftArm: { baseValue: -1.5, amplitude: 0, frequency: 1, wave: 'hold' },
        lowerLeftArm: { baseValue: 0, amplitude: 0, frequency: 1, wave: 'hold' },
        upperRightArm: { baseValue: 1.5, amplitude: 0, frequency: 1, wave: 'hold' },
        lowerRightArm: { baseValue: 0, amplitude: 0, frequency: 1, wave: 'hold' },
        upperLeftLeg: { baseValue: 0, amplitude: 0, frequency: 1, wave: 'hold' },
        lowerLeftLeg: { baseValue: 0, amplitude: 0, frequency: 1, wave: 'hold' },
        upperRightLeg: { baseValue: 0, amplitude: 0, frequency: 1, wave: 'hold' },
        lowerRightLeg: { baseValue: 0, amplitude: 0, frequency: 1, wave: 'hold' },
      };
    case 'idle':
    default:
      return {
        torso: { baseValue: 0, amplitude: 0.05, frequency: 0.7 },
        head: { baseValue: 0, amplitude: 0.08, frequency: 0.5, phase: 0.4 },
        upperLeftArm: { baseValue: -0.2, amplitude: 0.08, frequency: 0.7, phase: 0 },
        upperRightArm: { baseValue: 0.2, amplitude: 0.08, frequency: 0.7, phase: Math.PI },
        upperLeftLeg: { baseValue: 0.05, amplitude: 0.04, frequency: 0.7 },
        upperRightLeg: { baseValue: -0.05, amplitude: 0.04, frequency: 0.7 },
      };
  }
}
