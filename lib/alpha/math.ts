export interface IVec2 {
  x: number;
  y: number;
}

/** Check if a value is a valid finite number */
export function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** Return finite number or fallback */
export function safeNumber(v: unknown, fallback: number = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/** Safe division preventing division by zero, NaN, and Infinity */
export function safeDiv(num: number, denom: number, fallback: number = 0): number {
  if (!Number.isFinite(num) || !Number.isFinite(denom) || Math.abs(denom) < 1e-12) {
    return fallback;
  }
  const result = num / denom;
  return Number.isFinite(result) ? result : fallback;
}

/** Parse output window size percentage (declared in "%", clamped 10..100; 100% = full landscape screen) */
export function parseSizePercent(value: string | number | undefined, fallback: number = 100): number {
  const safeFallback =
    typeof fallback === 'number' && Number.isFinite(fallback)
      ? Math.min(100, Math.max(10, fallback))
      : 100;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return safeFallback;
    return Math.min(100, Math.max(10, Math.round(value * 100) / 100));
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return safeFallback;
    const match = trimmed.match(/^([+-]?(?:\d+\.?\d*|\.\d+))\s*%?$/);
    if (!match) return safeFallback;
    const num = Number(match[1]);
    if (!Number.isFinite(num)) return safeFallback;
    return Math.min(100, Math.max(10, Math.round(num * 100) / 100));
  }
  return safeFallback;
}

/** Format an output window size value as a canonical percentage string (e.g. "100%") */
export function formatSizePercent(value: string | number | undefined, fallback: number = 100): string {
  return `${parseSizePercent(value, fallback)}%`;
}

export class Vec2 implements IVec2 {
  x: number;
  y: number;

  constructor(x: number = 0, y: number = 0) {
    this.x = Number.isFinite(x) ? x : 0;
    this.y = Number.isFinite(y) ? y : 0;
  }

  static zero(): Vec2 {
    return new Vec2(0, 0);
  }

  static from(v?: IVec2 | null): Vec2 {
    if (!v) return Vec2.zero();
    return new Vec2(Number.isFinite(v.x) ? v.x : 0, Number.isFinite(v.y) ? v.y : 0);
  }

  static add(a: IVec2, b: IVec2): Vec2 {
    const ax = Number.isFinite(a?.x) ? a.x : 0;
    const ay = Number.isFinite(a?.y) ? a.y : 0;
    const bx = Number.isFinite(b?.x) ? b.x : 0;
    const by = Number.isFinite(b?.y) ? b.y : 0;
    return new Vec2(ax + bx, ay + by);
  }

  static sub(a: IVec2, b: IVec2): Vec2 {
    const ax = Number.isFinite(a?.x) ? a.x : 0;
    const ay = Number.isFinite(a?.y) ? a.y : 0;
    const bx = Number.isFinite(b?.x) ? b.x : 0;
    const by = Number.isFinite(b?.y) ? b.y : 0;
    return new Vec2(ax - bx, ay - by);
  }

  static scale(v: IVec2, s: number): Vec2 {
    if (!Number.isFinite(s)) return Vec2.zero();
    const vx = Number.isFinite(v?.x) ? v.x : 0;
    const vy = Number.isFinite(v?.y) ? v.y : 0;
    return new Vec2(vx * s, vy * s);
  }

  static dot(a: IVec2, b: IVec2): number {
    const ax = Number.isFinite(a?.x) ? a.x : 0;
    const ay = Number.isFinite(a?.y) ? a.y : 0;
    const bx = Number.isFinite(b?.x) ? b.x : 0;
    const by = Number.isFinite(b?.y) ? b.y : 0;
    const d = ax * bx + ay * by;
    return Number.isFinite(d) ? d : 0;
  }

  static cross(a: IVec2, b: IVec2): number {
    const ax = Number.isFinite(a?.x) ? a.x : 0;
    const ay = Number.isFinite(a?.y) ? a.y : 0;
    const bx = Number.isFinite(b?.x) ? b.x : 0;
    const by = Number.isFinite(b?.y) ? b.y : 0;
    const c = ax * by - ay * bx;
    return Number.isFinite(c) ? c : 0;
  }

  /** Cross product of vector v and scalar s: v x s = (s * v.y, -s * v.x) */
  static crossVS(v: IVec2, s: number): Vec2 {
    if (!Number.isFinite(s)) return Vec2.zero();
    const vx = Number.isFinite(v?.x) ? v.x : 0;
    const vy = Number.isFinite(v?.y) ? v.y : 0;
    return new Vec2(s * vy, -s * vx);
  }

  /** Cross product of scalar s and vector v: s x v = (-s * v.y, s * v.x) */
  static crossSV(s: number, v: IVec2): Vec2 {
    if (!Number.isFinite(s)) return Vec2.zero();
    const vx = Number.isFinite(v?.x) ? v.x : 0;
    const vy = Number.isFinite(v?.y) ? v.y : 0;
    return new Vec2(-s * vy, s * vx);
  }

  static lenSq(v: IVec2): number {
    const x = Number.isFinite(v?.x) ? v.x : 0;
    const y = Number.isFinite(v?.y) ? v.y : 0;
    const sq = x * x + y * y;
    return Number.isFinite(sq) ? sq : 0;
  }

  static len(v: IVec2): number {
    const x = Number.isFinite(v?.x) ? v.x : 0;
    const y = Number.isFinite(v?.y) ? v.y : 0;
    const l = Math.hypot(x, y);
    return Number.isFinite(l) ? l : 0;
  }

  static dist(a: IVec2, b: IVec2): number {
    const ax = Number.isFinite(a?.x) ? a.x : 0;
    const ay = Number.isFinite(a?.y) ? a.y : 0;
    const bx = Number.isFinite(b?.x) ? b.x : 0;
    const by = Number.isFinite(b?.y) ? b.y : 0;
    const d = Math.hypot(ax - bx, ay - by);
    return Number.isFinite(d) ? d : 0;
  }

  static distSq(a: IVec2, b: IVec2): number {
    const ax = Number.isFinite(a?.x) ? a.x : 0;
    const ay = Number.isFinite(a?.y) ? a.y : 0;
    const bx = Number.isFinite(b?.x) ? b.x : 0;
    const by = Number.isFinite(b?.y) ? b.y : 0;
    const dx = ax - bx;
    const dy = ay - by;
    const sq = dx * dx + dy * dy;
    return Number.isFinite(sq) ? sq : 0;
  }

  static normalize(v: IVec2): Vec2 {
    if (!v) return Vec2.zero();
    const vx = Number.isFinite(v.x) ? v.x : 0;
    const vy = Number.isFinite(v.y) ? v.y : 0;
    const l = Math.hypot(vx, vy);
    if (l < 1e-12 || !Number.isFinite(l)) return Vec2.zero();
    return new Vec2(vx / l, vy / l);
  }

  static perp(v: IVec2): Vec2 {
    const vx = Number.isFinite(v?.x) ? v.x : 0;
    const vy = Number.isFinite(v?.y) ? v.y : 0;
    return new Vec2(-vy, vx);
  }

  static rotate(v: IVec2, angle: number): Vec2 {
    const safeAngle = Number.isFinite(angle) ? angle : 0;
    const c = Math.cos(safeAngle);
    const s = Math.sin(safeAngle);
    const vx = Number.isFinite(v?.x) ? v.x : 0;
    const vy = Number.isFinite(v?.y) ? v.y : 0;
    return new Vec2(vx * c - vy * s, vx * s + vy * c);
  }

  static lerp(a: IVec2, b: IVec2, t: number): Vec2 {
    const safeT = Number.isFinite(t) ? t : 0;
    const ax = Number.isFinite(a?.x) ? a.x : 0;
    const ay = Number.isFinite(a?.y) ? a.y : 0;
    const bx = Number.isFinite(b?.x) ? b.x : 0;
    const by = Number.isFinite(b?.y) ? b.y : 0;
    return new Vec2(ax + (bx - ax) * safeT, ay + (by - ay) * safeT);
  }

  clone(): Vec2 {
    return new Vec2(this.x, this.y);
  }

  set(x: number, y: number): this {
    this.x = Number.isFinite(x) ? x : 0;
    this.y = Number.isFinite(y) ? y : 0;
    return this;
  }

  copy(v: IVec2): this {
    if (v) {
      this.x = Number.isFinite(v.x) ? v.x : 0;
      this.y = Number.isFinite(v.y) ? v.y : 0;
    }
    return this;
  }

  add(v: IVec2): this {
    if (v) {
      if (Number.isFinite(v.x)) this.x += v.x;
      if (Number.isFinite(v.y)) this.y += v.y;
    }
    return this;
  }

  sub(v: IVec2): this {
    if (v) {
      if (Number.isFinite(v.x)) this.x -= v.x;
      if (Number.isFinite(v.y)) this.y -= v.y;
    }
    return this;
  }

  scale(s: number): this {
    if (Number.isFinite(s)) {
      this.x *= s;
      this.y *= s;
    } else {
      this.x = 0;
      this.y = 0;
    }
    return this;
  }

  addScaled(v: IVec2, s: number): this {
    if (v && Number.isFinite(s)) {
      if (Number.isFinite(v.x)) this.x += v.x * s;
      if (Number.isFinite(v.y)) this.y += v.y * s;
    }
    return this;
  }

  len(): number {
    const l = Math.hypot(this.x, this.y);
    return Number.isFinite(l) ? l : 0;
  }

  lenSq(): number {
    const sq = this.x * this.x + this.y * this.y;
    return Number.isFinite(sq) ? sq : 0;
  }

  normalize(): this {
    const l = this.len();
    if (l > 1e-12 && Number.isFinite(l)) {
      this.x /= l;
      this.y /= l;
    } else {
      this.x = 0;
      this.y = 0;
    }
    return this;
  }
}

export class Mat2 {
  c: number = 1;
  s: number = 0;

  constructor(angle: number = 0) {
    this.setAngle(angle);
  }

  setAngle(angle: number): this {
    const safeAngle = Number.isFinite(angle) ? angle : 0;
    this.c = Math.cos(safeAngle);
    this.s = Math.sin(safeAngle);
    return this;
  }

  mulVec(v: IVec2): Vec2 {
    if (!v) return Vec2.zero();
    const vx = Number.isFinite(v.x) ? v.x : 0;
    const vy = Number.isFinite(v.y) ? v.y : 0;
    return new Vec2(this.c * vx - this.s * vy, this.s * vx + this.c * vy);
  }

  mulVecInto(v: IVec2, out: Vec2): Vec2 {
    if (!v) {
      out.x = 0;
      out.y = 0;
      return out;
    }
    const vx = Number.isFinite(v.x) ? v.x : 0;
    const vy = Number.isFinite(v.y) ? v.y : 0;
    out.x = this.c * vx - this.s * vy;
    out.y = this.s * vx + this.c * vy;
    return out;
  }

  mulVecTranspose(v: IVec2): Vec2 {
    if (!v) return Vec2.zero();
    const vx = Number.isFinite(v.x) ? v.x : 0;
    const vy = Number.isFinite(v.y) ? v.y : 0;
    return new Vec2(this.c * vx + this.s * vy, -this.s * vx + this.c * vy);
  }
}

export interface AABB {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function aabbOverlaps(a: AABB, b: AABB): boolean {
  if (!a || !b) return false;
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

export function aabbContainsPoint(a: AABB, p: IVec2): boolean {
  if (!a || !p) return false;
  const px = Number.isFinite(p.x) ? p.x : 0;
  const py = Number.isFinite(p.y) ? p.y : 0;
  return px >= a.minX && px <= a.maxX && py >= a.minY && py <= a.maxY;
}

export function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return Number.isFinite(min) ? min : 0;
  const safeMin = Number.isFinite(min) ? min : -Infinity;
  const safeMax = Number.isFinite(max) ? max : Infinity;
  if (safeMin > safeMax) return safeMin;
  return val < safeMin ? safeMin : val > safeMax ? safeMax : val;
}

export function createBoxVertices(width: number, height: number): Vec2[] {
  const w = Math.max(1e-3, Number.isFinite(width) ? Math.abs(width) : 60);
  const h = Math.max(1e-3, Number.isFinite(height) ? Math.abs(height) : 60);
  const hw = w * 0.5;
  const hh = h * 0.5;
  // Counter-clockwise in standard Y-down/Y-up math (consistent signed area > 0)
  return [
    new Vec2(-hw, -hh),
    new Vec2(hw, -hh),
    new Vec2(hw, hh),
    new Vec2(-hw, hh),
  ];
}

export function createRegularPolygonVertices(sides: number, radius: number): Vec2[] {
  const n = clamp(Math.floor(Number.isFinite(sides) ? sides : 5), 3, 128);
  const r = Math.max(1e-3, Number.isFinite(radius) ? Math.abs(radius) : 30);
  const verts: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
    verts.push(new Vec2(Math.cos(angle) * r, Math.sin(angle) * r));
  }
  return ensureCCW(verts);
}

export function computeSignedArea(vertices: IVec2[]): number {
  if (!Array.isArray(vertices) || vertices.length < 3) return 0;
  let area = 0;
  const n = vertices.length;
  for (let i = 0; i < n; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % n];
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
    area += a.x * b.y - b.x * a.y;
  }
  return Number.isFinite(area) ? area * 0.5 : 0;
}

export function ensureCCW(vertices: IVec2[]): Vec2[] {
  if (!Array.isArray(vertices) || vertices.length === 0) {
    return createBoxVertices(30, 30);
  }
  const valid: Vec2[] = [];
  for (const v of vertices) {
    if (v && Number.isFinite(v.x) && Number.isFinite(v.y)) {
      if (valid.length === 0 || Vec2.distSq(valid[valid.length - 1], v) > 1e-10) {
        valid.push(new Vec2(v.x, v.y));
      }
    }
  }
  if (valid.length > 1 && Vec2.distSq(valid[0], valid[valid.length - 1]) <= 1e-10) {
    valid.pop();
  }
  if (valid.length < 3) {
    return [new Vec2(-15, -15), new Vec2(15, -15), new Vec2(0, 15)];
  }
  const area = computeSignedArea(valid);
  if (area < 0) {
    valid.reverse();
  } else if (Math.abs(area) < 1e-8) {
    return [new Vec2(-15, -15), new Vec2(15, -15), new Vec2(0, 15)];
  }
  return valid;
}

export function centerPolygonAtOrigin(vertices: IVec2[]): {
  vertices: Vec2[];
  centroid: Vec2;
  area: number;
} {
  const ccw = ensureCCW(vertices);
  const n = ccw.length;
  let signedArea2 = 0;
  let cx = 0;
  let cy = 0;

  for (let i = 0; i < n; i++) {
    const p0 = ccw[i];
    const p1 = ccw[(i + 1) % n];
    const cross = p0.x * p1.y - p1.x * p0.y;
    signedArea2 += cross;
    cx += (p0.x + p1.x) * cross;
    cy += (p0.y + p1.y) * cross;
  }

  const area = Math.abs(signedArea2) * 0.5;
  if (area < 1e-8 || !Number.isFinite(area) || Math.abs(signedArea2) < 1e-8) {
    return {
      vertices: createBoxVertices(30, 30),
      centroid: Vec2.zero(),
      area: 900,
    };
  }

  const factor = 1 / (3 * signedArea2);
  const cX = cx * factor;
  const cY = cy * factor;
  const centroid = new Vec2(Number.isFinite(cX) ? cX : 0, Number.isFinite(cY) ? cY : 0);
  const centered = ccw.map((v) => new Vec2(v.x - centroid.x, v.y - centroid.y));
  return { vertices: centered, centroid, area };
}

export function computePolygonInertia(vertices: IVec2[], mass: number): number {
  const safeMass = Number.isFinite(mass) && mass > 0 ? mass : 1;
  if (!Array.isArray(vertices) || vertices.length < 3) return safeMass * 100;
  const n = vertices.length;
  let numerator = 0;
  let denominator = 0;

  for (let i = 0; i < n; i++) {
    const p0 = vertices[i];
    const p1 = vertices[(i + 1) % n];
    if (
      !p0 ||
      !p1 ||
      !Number.isFinite(p0.x) ||
      !Number.isFinite(p0.y) ||
      !Number.isFinite(p1.x) ||
      !Number.isFinite(p1.y)
    ) {
      continue;
    }
    const cross = Math.abs(p0.x * p1.y - p1.x * p0.y);
    const term =
      p0.x * p0.x + p0.x * p1.x + p1.x * p1.x + (p0.y * p0.y + p0.y * p1.y + p1.y * p1.y);
    numerator += cross * term;
    denominator += cross;
  }

  if (denominator < 1e-8 || !Number.isFinite(denominator) || !Number.isFinite(numerator)) {
    return safeMass * 100;
  }
  const inertia = (safeMass / 6) * (numerator / denominator);
  return Number.isFinite(inertia) && inertia > 1e-4 ? inertia : safeMass * 100;
}

export { Vec2 as Vector2 };
export type { IVec2 as IVector2 };
