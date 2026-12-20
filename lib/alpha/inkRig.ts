import {
  AuditReport,
  BakedClip,
  CharacterSpec,
  ClipPlayer,
  Img,
  Pose,
  SS,
  auditCharacter,
  bakeAllClips,
  bakeClip,
  bakeRest,
  renderPose,
} from '../../ink-and-bones-main/src/index';
import { IVec2, Vec2, clamp } from './math';
import type { RigidBody } from './rigidBody';

export interface PlayClipOptions {
  /** Number of times to repeat this clip (e.g., 1, 2, 3, or Infinity). */
  repeat?: number;
  /** Playback speed multiplier (default 1.0). */
  speed?: number;
  /** Starting frame index (default 0). */
  startFrame?: number;
  /** Optional clip name to play automatically after finite repeats finish. */
  fallbackClip?: string;
  /** Callback fired when finite repeats finish. */
  onComplete?: (puppet: InkPuppetRig, clipName: string) => void;
}

export interface TiltFixOptions {
  /** Angle unit for input angle (default 'deg'). */
  unit?: 'deg' | 'rad';
  /** Hold fixed tilt for N seconds, then release automatically. Omit for persistent hold. */
  duration?: number;
  /** Sync attached RigidBody angle and angularVelocity (default true). */
  syncBody?: boolean;
}

export interface InkPuppetOptions {
  id?: string;
  name?: string;
  initialClip?: string;
  position?: IVec2;
  body?: RigidBody | null;
  scale?: number;
  offset?: IVec2;
  anchor?: IVec2;
  flipX?: boolean;
  hideBodyShape?: boolean;
  syncBodyAngle?: boolean;
  bakeOnCreate?: boolean;
  tiltClampDeg?: [number, number];
}

export interface InkPuppetInfo {
  id: string;
  name: string;
  activeClip: string;
  frameIndex: number;
  totalFrames: number;
  completedRepeats: number;
  repeatTarget: number;
  speed: number;
  playing: boolean;
  tiltDeg: number;
  tiltFixed: boolean;
  boneCount: number;
  availableClips: string[];
}

const frameCanvasCache = new WeakMap<Img, HTMLCanvasElement>();

function imgToCanvas(img: Img): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const cached = frameCanvasCache.get(img);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = img.w;
  canvas.height = img.h;
  const c2d = canvas.getContext('2d');
  if (!c2d) return null;

  const rgba = img.toRGBA8();
  const imageData = new ImageData(rgba, img.w, img.h);
  c2d.putImageData(imageData, 0, 0);
  frameCanvasCache.set(img, canvas);
  return canvas;
}

function toRad(angle: number, unit: 'deg' | 'rad' = 'deg'): number {
  return unit === 'deg' ? (angle * Math.PI) / 180 : angle;
}

let nextPuppetId = 1;

/**
 * Runtime puppet rig powered by @sero-ai/ink-and-bones.
 * Handles deterministic frame baking, offscreen canvas caching, finite/infinite
 * repeat playback, and programmatic tilt/angle constraints.
 */
export class InkPuppetRig {
  readonly id: string;
  name: string;
  readonly spec: CharacterSpec;
  readonly bakedClips: Map<string, BakedClip> = new Map();
  restImg: Img | null = null;

  player: ClipPlayer | null = null;
  activeClipName: string = '';
  repeatTarget: number = Infinity;
  completedRepeats: number = 0;
  speed: number = 1.0;
  playing: boolean = true;
  fallbackClip: string | null = null;
  onCompleteCb?: (puppet: InkPuppetRig, clipName: string) => void;

  body: RigidBody | null = null;
  position: Vec2 = Vec2.zero();
  tiltRad: number = 0;
  tiltOffsetRad: number = 0;
  tiltFixed: boolean = false;
  tiltFixRemaining: number = Infinity;
  tiltClampRad: [number, number] | null = null;

  scale: number = 1;
  offset: Vec2 = Vec2.zero();
  anchor: Vec2 = new Vec2(0.5, 0.5);
  flipX: boolean = false;
  syncBodyAngle: boolean = true;
  hideBodyShape: boolean = true;

  private overridePose: Pose | null = null;
  private overrideImg: Img | null = null;
  private lastPlayerFrame: number = 0;
  private customAccum: number = 0;

  constructor(spec: CharacterSpec, opts: InkPuppetOptions = {}) {
    this.id = opts.id ?? `puppet_${nextPuppetId++}`;
    this.name = opts.name ?? `InkPuppet ${this.id}`;
    this.spec = spec;

    this.scale = opts.scale ?? 1;
    this.offset = Vec2.from(opts.offset ?? { x: 0, y: 0 });
    this.anchor = Vec2.from(opts.anchor ?? { x: 0.5, y: 0.5 });
    this.flipX = opts.flipX ?? false;
    this.syncBodyAngle = opts.syncBodyAngle ?? true;
    this.hideBodyShape = opts.hideBodyShape ?? true;

    if (opts.tiltClampDeg) {
      this.clampTilt(opts.tiltClampDeg[0], opts.tiltClampDeg[1], 'deg');
    }

    if (opts.body) {
      this.followBody(opts.body, {
        hideBodyShape: this.hideBodyShape,
        syncBodyAngle: this.syncBodyAngle,
      });
    } else if (opts.position) {
      this.position = Vec2.from(opts.position);
    }

    if (opts.bakeOnCreate !== false) {
      this.bakeAll();
    }

    const firstClip = opts.initialClip ?? Array.from(spec.clips.keys())[0];
    if (firstClip && spec.clips.has(firstClip)) {
      this.play(firstClip);
    } else {
      this.restImg = bakeRest(spec);
    }
  }

  bakeAll(): void {
    const all = bakeAllClips(this.spec);
    this.bakedClips.clear();
    for (const [k, v] of all) {
      this.bakedClips.set(k, v);
    }
    this.restImg = bakeRest(this.spec);
  }

  ensureClipBaked(name: string): BakedClip | null {
    const existing = this.bakedClips.get(name);
    if (existing) return existing;
    if (!this.spec.clips.has(name)) return null;
    const baked = bakeClip(this.spec, name);
    this.bakedClips.set(name, baked);
    return baked;
  }

  followBody(
    body: RigidBody,
    opts: { hideBodyShape?: boolean; syncBodyAngle?: boolean } = {}
  ): this {
    this.body = body;
    this.position = body.position.clone();
    if (opts.hideBodyShape !== undefined) this.hideBodyShape = opts.hideBodyShape;
    if (opts.syncBodyAngle !== undefined) this.syncBodyAngle = opts.syncBodyAngle;
    if (!body.userData) body.userData = {};
    if (this.hideBodyShape) {
      body.userData.hideBodyShape = true;
    }
    return this;
  }

  /**
   * Play a named Ink & Bones Motion clip with programmable repeat count, speed, and fallback clip.
   */
  play(clipName: string, opts: PlayClipOptions = {}): this {
    const baked = this.ensureClipBaked(clipName);
    if (!baked) {
      throw new Error(`InkPuppetRig: clip "${clipName}" is not defined on this puppet.`);
    }

    this.overridePose = null;
    this.overrideImg = null;
    this.activeClipName = clipName;
    this.repeatTarget = opts.repeat !== undefined ? Math.max(0, opts.repeat) : baked.loop ? Infinity : 1;
    this.completedRepeats = 0;
    this.speed = opts.speed ?? 1.0;
    this.fallbackClip = opts.fallbackClip ?? null;
    this.onCompleteCb = opts.onComplete;
    this.playing = this.repeatTarget > 0;
    this.customAccum = 0;

    if (!this.player) {
      this.player = new ClipPlayer(baked);
    } else {
      this.player.set(baked);
    }

    if (opts.startFrame !== undefined && baked.frames.length > 0) {
      const f = Math.max(0, Math.min(baked.frames.length - 1, Math.floor(opts.startFrame)));
      this.player.frame = f;
    }
    this.player.playing = this.playing;
    this.lastPlayerFrame = this.player.frame;
    return this;
  }

  pause(): this {
    this.playing = false;
    if (this.player) this.player.playing = false;
    return this;
  }

  resume(): this {
    this.playing = true;
    if (this.player) this.player.playing = true;
    return this;
  }

  stop(): this {
    this.playing = false;
    if (this.player) {
      this.player.playing = false;
      this.player.frame = 0;
    }
    this.completedRepeats = 0;
    return this;
  }

  setSpeed(speed: number): this {
    this.speed = clamp(speed, 0.05, 8);
    return this;
  }

  /**
   * Lock the puppet (and optionally its attached body) to an explicit tilt angle.
   */
  fixTilt(angle: number, opts: TiltFixOptions = {}): this {
    const unit = opts.unit ?? 'deg';
    const rad = toRad(angle, unit);
    this.tiltRad = rad;
    this.tiltFixed = true;
    this.tiltFixRemaining = opts.duration !== undefined ? Math.max(0, opts.duration) : Infinity;

    if (opts.syncBody !== false && this.body) {
      this.body.angle = rad;
      this.body.angularVelocity = 0;
      this.body.updateGeometry();
    }
    return this;
  }

  /** Alias for fixTilt */
  fixAngle(angle: number, opts: TiltFixOptions = {}): this {
    return this.fixTilt(angle, opts);
  }

  releaseTilt(): this {
    this.tiltFixed = false;
    this.tiltFixRemaining = 0;
    return this;
  }

  clampTilt(minAngle: number, maxAngle: number, unit: 'deg' | 'rad' = 'deg'): this {
    const a = toRad(minAngle, unit);
    const b = toRad(maxAngle, unit);
    this.tiltClampRad = [Math.min(a, b), Math.max(a, b)];
    return this;
  }

  clearTiltClamp(): this {
    this.tiltClampRad = null;
    return this;
  }

  setTiltOffset(angle: number, unit: 'deg' | 'rad' = 'deg'): this {
    this.tiltOffsetRad = toRad(angle, unit);
    return this;
  }

  setScale(scale: number): this {
    this.scale = Math.max(0.1, scale);
    return this;
  }

  setFlipX(flip: boolean): this {
    this.flipX = flip;
    return this;
  }

  setOffset(x: number, y: number): this {
    this.offset.set(x, y);
    return this;
  }

  /**
   * Render a live programmatic skeletal Pose directly via Ink & Bones' compositor.
   */
  setPose(pose: Pose | null): this {
    this.overridePose = pose;
    if (!pose) {
      this.overrideImg = null;
      return this;
    }
    this.overrideImg = renderPose(
      this.spec.skeleton,
      this.spec.parts,
      pose,
      this.spec.canvasW,
      this.spec.canvasH,
      this.spec.grade,
      this.spec.shadow,
      undefined,
      undefined,
      this.spec.superSample ?? SS
    );
    return this;
  }

  audit(): AuditReport[] {
    return auditCharacter(this.spec);
  }

  step(dt: number): void {
    if (dt <= 0 || !Number.isFinite(dt)) return;

    // 1. Handle finite tilt lock countdown
    if (this.tiltFixed && Number.isFinite(this.tiltFixRemaining)) {
      this.tiltFixRemaining -= dt;
      if (this.tiltFixRemaining <= 0) {
        this.tiltFixed = false;
        this.tiltFixRemaining = 0;
      }
    }

    // 2. Sync position & tilt with attached RigidBody
    if (this.body) {
      this.position.copy(this.body.position);
      if (this.tiltFixed) {
        if (this.syncBodyAngle) {
          this.body.angle = this.tiltRad;
          this.body.angularVelocity = 0;
          this.body.updateGeometry();
        }
      } else if (this.syncBodyAngle) {
        if (this.tiltClampRad) {
          const [minA, maxA] = this.tiltClampRad;
          const clamped = clamp(this.body.angle, minA, maxA);
          if (clamped !== this.body.angle) {
            this.body.angle = clamped;
            if ((clamped === minA && this.body.angularVelocity < 0) || (clamped === maxA && this.body.angularVelocity > 0)) {
              this.body.angularVelocity = 0;
            }
            this.body.updateGeometry();
          }
        }
        this.tiltRad = this.body.angle;
      }
    } else if (this.tiltClampRad && !this.tiltFixed) {
      this.tiltRad = clamp(this.tiltRad, this.tiltClampRad[0], this.tiltClampRad[1]);
    }

    // 3. Step ClipPlayer + exact repeat count tracking
    if (!this.overridePose && this.player && this.playing) {
      const clip = this.player.current();
      const totalFrames = clip.frames.length;
      if (totalFrames > 0 && clip.fps > 0) {
        const scaledDt = dt * this.speed;
        const spf = 1 / clip.fps;
        this.customAccum += scaledDt;
        const stepFrames = Math.floor(this.customAccum / spf);
        if (stepFrames > 0) {
          this.customAccum -= stepFrames * spf;
          const prev = this.player.frame;
          const nextAbs = prev + stepFrames;
          const wrappedCycles = Math.floor(nextAbs / totalFrames);

          if (wrappedCycles > 0) {
            this.completedRepeats += wrappedCycles;
            if (this.completedRepeats >= this.repeatTarget) {
              this.completedRepeats = this.repeatTarget;
              this.playing = false;
              this.player.playing = false;
              this.player.frame = totalFrames - 1;
              this.lastPlayerFrame = this.player.frame;

              const finishedName = this.activeClipName;
              const cb = this.onCompleteCb;
              const fb = this.fallbackClip;
              if (fb && this.spec.clips.has(fb)) {
                this.play(fb);
              }
              if (cb) cb(this, finishedName);
              return;
            }
          }

          this.player.frame = nextAbs % totalFrames;
          this.lastPlayerFrame = this.player.frame;
        }
      }
    }
  }

  currentImg(): Img | null {
    if (this.overrideImg) return this.overrideImg;
    if (this.player) {
      const clip = this.player.current();
      if (clip.frames.length > 0) {
        return clip.frames[clamp(this.player.frame, 0, clip.frames.length - 1)];
      }
    }
    if (!this.restImg) {
      this.restImg = bakeRest(this.spec);
    }
    return this.restImg;
  }

  currentPoseEstimate(): Pose {
    if (this.overridePose) return this.overridePose;
    const motion = this.spec.clips.get(this.activeClipName);
    const baked = this.bakedClips.get(this.activeClipName);
    if (motion && baked && this.player && baked.fps > 0) {
      const t = this.player.frame / baked.fps;
      return motion.poseAt(t, this.spec.skeleton);
    }
    return this.spec.restPose();
  }

  getClipInfo(): InkPuppetInfo {
    const clip = this.player?.current();
    return {
      id: this.id,
      name: this.name,
      activeClip: this.activeClipName || 'rest',
      frameIndex: this.player?.frame ?? 0,
      totalFrames: clip?.frames.length ?? 1,
      completedRepeats: this.completedRepeats,
      repeatTarget: this.repeatTarget,
      speed: this.speed,
      playing: this.playing,
      tiltDeg: (this.tiltRad * 180) / Math.PI,
      tiltFixed: this.tiltFixed,
      boneCount: this.spec.skeleton.names().length,
      availableClips: Array.from(this.spec.clips.keys()),
    };
  }

  draw(ctx: CanvasRenderingContext2D): void {
    const img = this.currentImg();
    if (!img) return;
    const offscreen = imgToCanvas(img);
    if (!offscreen) return;

    const w = this.spec.canvasW * this.scale;
    const h = this.spec.canvasH * this.scale;
    const ax = this.anchor.x * w;
    const ay = this.anchor.y * h;

    ctx.save();
    ctx.translate(this.position.x + this.offset.x, this.position.y + this.offset.y);
    ctx.rotate(this.tiltRad + this.tiltOffsetRad);
    if (this.flipX) ctx.scale(-1, 1);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(offscreen, -ax, -ay, w, h);
    ctx.restore();
  }

  /**
   * Draws live Ink & Bones skeletal bone hierarchy and pivot joints over the puppet.
   */
  drawRigOverlay(ctx: CanvasRenderingContext2D): void {
    const ss = this.spec.superSample ?? SS;
    const pose = this.currentPoseEstimate();
    const xfs = this.spec.skeleton.transforms(pose);
    const w = this.spec.canvasW * this.scale;
    const h = this.spec.canvasH * this.scale;
    const ax = this.anchor.x * w;
    const ay = this.anchor.y * h;
    const ssToWorld = this.scale / ss;

    ctx.save();
    ctx.translate(this.position.x + this.offset.x, this.position.y + this.offset.y);
    ctx.rotate(this.tiltRad + this.tiltOffsetRad);
    if (this.flipX) ctx.scale(-1, 1);
    ctx.translate(-ax, -ay);

    // Draw bones as crisp cyan/amber segments
    for (const name of this.spec.skeleton.names()) {
      const xf = xfs.get(name);
      if (!xf) continue;
      const len = this.spec.skeleton.lengthOf(name);
      const sx = xf.tx * ssToWorld;
      const sy = xf.ty * ssToWorld;
      const ex = (xf.tx + xf.c * len) * ssToWorld;
      const ey = (xf.ty + xf.d * len) * ssToWorld;

      if (len > 0) {
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
      }

      ctx.fillStyle = name === 'root' || name === 'pelvis' || name === 'body' ? '#F59E0B' : '#E2E8F0';
      ctx.beginPath();
      ctx.arc(sx, sy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

export function createInkPuppet(spec: CharacterSpec, opts: InkPuppetOptions = {}): InkPuppetRig {
  return new InkPuppetRig(spec, opts);
}
