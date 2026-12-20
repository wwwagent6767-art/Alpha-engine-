// @ts-ignore - PhaserBox2D is a pure ES module JS file ported from Box2D v3
import * as B2 from '../../phaser-box2d-main/vite-template/src/PhaserBox2D.js';
import { Vec2 } from './math';
import type { IVec2 } from './math';

export const Box2D = B2;

let box2dInitialized = false;

/**
 * Ensures Box2D v3 global pools and arrays are initialized.
 */
export function ensureBox2DInitialized(): void {
  if (!box2dInitialized && typeof B2.b2CreateWorldArray === 'function') {
    B2.b2CreateWorldArray();
    box2dInitialized = true;
  }
}

/**
 * Pixel to Meter conversion (standard 30 px per meter).
 */
export function pxm(pixels: number): number {
  const safe = Number.isFinite(pixels) ? pixels : 0;
  return typeof B2.pxm === 'function' ? B2.pxm(safe) : safe / 30;
}

/**
 * Meter to Pixel conversion (standard 30 px per meter).
 */
export function mpx(meters: number): number {
  const safe = Number.isFinite(meters) ? meters : 0;
  return typeof B2.mpx === 'function' ? B2.mpx(safe) : safe * 30;
}

/**
 * Convert Alpha IVec2 ({ x, y } in px) to Box2D Vec2 in meters.
 */
export function toBox2DVec(v?: IVec2 | null): any {
  return new B2.b2Vec2(pxm(v?.x ?? 0), pxm(v?.y ?? 0));
}

/**
 * Convert Box2D Vec2 (in meters) to Alpha Vec2 (in pixels).
 */
export function toAlphaVec(b2v?: { x: number; y: number } | null): Vec2 {
  return new Vec2(mpx(b2v?.x ?? 0), mpx(b2v?.y ?? 0));
}

export interface Box2DWorldOptions {
  gravity?: IVec2;
  contactIterations?: number;
  enableContinuous?: boolean;
  enableSleep?: boolean;
}

/**
 * Creates and initializes a Box2D v3 World with safe defaults.
 */
export function createBox2DWorld(options: Box2DWorldOptions = {}): any {
  ensureBox2DInitialized();
  const def = B2.b2DefaultWorldDef();
  const g = options.gravity ?? { x: 0, y: -10 };
  const gx = Number.isFinite(g.x) ? g.x : 0;
  const gy = Number.isFinite(g.y) ? g.y : -10;
  def.gravity = new B2.b2Vec2(gx, gy);
  if (options.enableSleep !== undefined) {
    def.enableSleep = options.enableSleep;
  }
  if (options.enableContinuous !== undefined) {
    def.enableContinuous = options.enableContinuous;
  }
  return B2.b2CreateWorld(def);
}

/**
 * Safely steps a Box2D v3 world.
 */
export function stepBox2DWorld(worldId: any, timeStep: number = 1 / 60, subStepCount: number = 4): void {
  if (B2.b2World_IsValid(worldId)) {
    const safeDt = Number.isFinite(timeStep) && timeStep > 0 ? Math.min(timeStep, 0.1) : 1 / 60;
    const safeSub = Number.isFinite(subStepCount) ? Math.max(1, Math.min(16, Math.floor(subStepCount))) : 4;
    B2.b2World_Step(worldId, safeDt, safeSub);
  }
}

/**
 * Destroys a Box2D v3 world instance.
 */
export function destroyBox2DWorld(worldId: any): void {
  if (B2.b2World_IsValid(worldId)) {
    B2.b2DestroyWorld(worldId);
  }
}

/**
 * Triggers a native Box2D v3 radial explosion (b2World_Explode).
 */
export function explodeBox2DWorld(
  worldId: any,
  positionMeters: IVec2,
  radiusMeters: number,
  magnitude: number
): void {
  if (B2.b2World_IsValid(worldId) && positionMeters) {
    const px = Number.isFinite(positionMeters.x) ? positionMeters.x : 0;
    const py = Number.isFinite(positionMeters.y) ? positionMeters.y : 0;
    const r = Number.isFinite(radiusMeters) ? Math.max(0.05, radiusMeters) : 1;
    const mag = Number.isFinite(magnitude) ? Math.max(-1e5, Math.min(1e5, magnitude)) : 0;
    B2.b2World_Explode(
      worldId,
      new B2.b2Vec2(px, py),
      r,
      mag
    );
  }
}

export interface Box2DRenderOptions {
  scale?: number;
  originX?: number;
  originY?: number;
  drawShapes?: boolean;
  drawJoints?: boolean;
  drawAABBs?: boolean;
  drawContacts?: boolean;
  yUp?: boolean;
}

/**
 * Creates a non-mutating b2DebugDraw instance bound to an Alpha 2D canvas context.
 * Converts Box2D meters -> pixels cleanly without resizing the canvas DOM element.
 */
export function createAlphaBox2DDraw(
  ctx: CanvasRenderingContext2D,
  options: Box2DRenderOptions = {}
): any {
  const scale = options.scale ?? 30;
  const originX = options.originX ?? 450;
  const originY = options.originY ?? 480;
  const ySign = options.yUp === false ? 1 : -1;

  const toCanvasX = (mx: number) => originX + mx * scale;
  const toCanvasY = (my: number) => originY + my * scale * ySign;

  const hexToRgb = (col: number) => {
    const r = (col >> 16) & 0xff;
    const g = (col >> 8) & 0xff;
    const b = col & 0xff;
    return `${r}, ${g}, ${b}`;
  };

  const draw = new B2.b2DebugDraw();
  draw.context = ctx;
  draw.drawShapes = options.drawShapes ?? true;
  draw.drawJoints = options.drawJoints ?? true;
  draw.drawAABBs = options.drawAABBs ?? false;
  draw.drawContacts = options.drawContacts ?? false;

  draw.DrawPolygon = function (xf: any, vs: any[], ps: number, col: number, c: CanvasRenderingContext2D) {
    if (!c || !xf?.p || !xf?.q || !Array.isArray(vs) || ps < 2) return;
    c.beginPath();
    let started = false;
    for (let i = 0; i < ps; i++) {
      const v = vs[i];
      if (!v) continue;
      const vx = xf.p.x + (xf.q.c * v.x - xf.q.s * v.y);
      const vy = xf.p.y + (xf.q.s * v.x + xf.q.c * v.y);
      const x = toCanvasX(vx);
      const y = toCanvasY(vy);
      if (!started) {
        c.moveTo(x, y);
        started = true;
      } else {
        c.lineTo(x, y);
      }
    }
    if (!started) return;
    c.closePath();
    c.strokeStyle = `rgb(${hexToRgb(col)})`;
    c.lineWidth = 1.5;
    c.stroke();
  };

  draw.DrawSolidPolygon = function (xf: any, vs: any[], ps: number, _rad: number, col: number, c: CanvasRenderingContext2D) {
    if (!c || !xf?.p || !xf?.q || !Array.isArray(vs) || ps < 2) return;
    c.beginPath();
    let started = false;
    for (let i = 0; i < ps; i++) {
      const v = vs[i];
      if (!v) continue;
      const vx = xf.p.x + (xf.q.c * v.x - xf.q.s * v.y);
      const vy = xf.p.y + (xf.q.s * v.x + xf.q.c * v.y);
      const x = toCanvasX(vx);
      const y = toCanvasY(vy);
      if (!started) {
        c.moveTo(x, y);
        started = true;
      } else {
        c.lineTo(x, y);
      }
    }
    if (!started) return;
    c.closePath();
    const rgb = hexToRgb(col);
    c.fillStyle = `rgba(${rgb}, 0.28)`;
    c.fill();
    c.strokeStyle = `rgb(${rgb})`;
    c.lineWidth = 1.75;
    c.stroke();
  };

  draw.DrawCircle = function (center: any, rad: number, col: number, c: CanvasRenderingContext2D) {
    if (!c || !center) return;
    c.beginPath();
    c.arc(toCanvasX(center.x), toCanvasY(center.y), rad * scale, 0, Math.PI * 2);
    c.strokeStyle = `rgb(${hexToRgb(col)})`;
    c.lineWidth = 1.5;
    c.stroke();
  };

  draw.DrawSolidCircle = function (xf: any, rad: number, col: number, c: CanvasRenderingContext2D) {
    if (!c || !xf?.p || !xf?.q) return;
    const cx = toCanvasX(xf.p.x);
    const cy = toCanvasY(xf.p.y);
    const rgb = hexToRgb(col);
    c.beginPath();
    c.arc(cx, cy, rad * scale, 0, Math.PI * 2);
    c.fillStyle = `rgba(${rgb}, 0.28)`;
    c.fill();
    c.strokeStyle = `rgb(${rgb})`;
    c.lineWidth = 1.75;
    c.stroke();

    // Orientation spoke
    const angle = Math.atan2(xf.q.s, xf.q.c) * ySign;
    c.beginPath();
    c.moveTo(cx, cy);
    c.lineTo(cx + Math.cos(angle) * rad * scale, cy + Math.sin(angle) * rad * scale);
    c.strokeStyle = `rgba(${rgb}, 0.9)`;
    c.lineWidth = 1.25;
    c.stroke();
  };

  draw.DrawSolidCapsule = function (p1: any, p2: any, radius: number, col: number, c: CanvasRenderingContext2D) {
    if (!c || !p1 || !p2) return;
    const x1 = toCanvasX(p1.x);
    const y1 = toCanvasY(p1.y);
    const x2 = toCanvasX(p2.x);
    const y2 = toCanvasY(p2.y);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx);
    const rPx = radius * scale;
    const rgb = hexToRgb(col);

    c.save();
    c.translate(x1, y1);
    c.rotate(ang);
    c.beginPath();
    c.arc(0, 0, rPx, Math.PI / 2, -Math.PI / 2);
    c.lineTo(len, -rPx);
    c.arc(len, 0, rPx, -Math.PI / 2, Math.PI / 2);
    c.closePath();
    c.fillStyle = `rgba(${rgb}, 0.32)`;
    c.fill();
    c.strokeStyle = `rgb(${rgb})`;
    c.lineWidth = 1.75;
    c.stroke();
    c.restore();
  };

  draw.DrawSegment = function (p1: any, p2: any, col: number, c: CanvasRenderingContext2D) {
    if (!c || !p1 || !p2) return;
    c.beginPath();
    c.moveTo(toCanvasX(p1.x), toCanvasY(p1.y));
    c.lineTo(toCanvasX(p2.x), toCanvasY(p2.y));
    c.strokeStyle = `rgb(${hexToRgb(col)})`;
    c.lineWidth = 1.75;
    c.stroke();
  };

  draw.DrawPoint = function (x: number, y: number, radius: number, col: number, c: CanvasRenderingContext2D) {
    if (!c || !Number.isFinite(x) || !Number.isFinite(y)) return;
    c.beginPath();
    c.arc(toCanvasX(x), toCanvasY(y), Math.max(2, radius), 0, Math.PI * 2);
    c.fillStyle = `rgb(${hexToRgb(col)})`;
    c.fill();
  };

  draw.DrawTransform = function (xf: any, c: CanvasRenderingContext2D) {
    if (!c || !xf?.p || !xf?.q) return;
    const cx = toCanvasX(xf.p.x);
    const cy = toCanvasY(xf.p.y);
    const len = 14;
    c.beginPath();
    c.moveTo(cx, cy);
    c.lineTo(cx + xf.q.c * len, cy + xf.q.s * len * ySign);
    c.strokeStyle = '#EF4444';
    c.lineWidth = 1.5;
    c.stroke();
  };

  draw.DrawCapsule = function (p1: any, p2: any, radius: number, col: number, c: CanvasRenderingContext2D) {
    draw.DrawSolidCapsule(p1, p2, radius, col, c);
  };

  draw.DrawString = function (p: any, str: string, c: CanvasRenderingContext2D) {
    if (!c || !p) return;
    c.fillStyle = '#E2E8F0';
    c.font = '500 11px "JetBrains Mono", monospace';
    c.fillText(str, toCanvasX(p.x ?? 0), toCanvasY(p.y ?? 0));
  };

  return draw;
}

/**
 * Draws an entire native Box2D v3 world directly into an Alpha 2D canvas context.
 */
export function renderBox2DWorld(
  ctx: CanvasRenderingContext2D,
  worldId: any,
  options: Box2DRenderOptions = {}
): void {
  if (!B2.b2World_IsValid(worldId)) return;
  const draw = createAlphaBox2DDraw(ctx, options);
  B2.b2World_Draw(worldId, draw);
}
