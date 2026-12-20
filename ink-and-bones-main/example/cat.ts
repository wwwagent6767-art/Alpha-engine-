/**
 * "Mackerel", a side-on cat whose walk is a true four-legged gait.
 *
 * The upright examples can share one pair of leg chains. A quadruped cannot:
 * each shoulder and hip owns its own two-bone chain, and the walk offsets the
 * four footfalls by a quarter-cycle. The far legs are darker and attach a
 * little higher so all four remain readable when their paths cross.
 *
 * Canvas 88 x 64 at 1x; skeleton and paint coordinates are supersampled px
 * (4x). The paws plant at y = 220 ss.
 */

import type { CharacterSpec, Color, Part, Pose, Vec } from '../src/index';
import { Motion, Paint, Skeleton, hex } from '../src/index';

export const CANVAS_W = 88;
export const CANVAS_H = 64;
const GROUND_Y = 220;
const GROUND_ROW = 58;

// --- palette ---------------------------------------------------------------

export interface Coat {
  furLight: Color;
  fur: Color;
  furDark: Color;
  marking: Color;
  eye: Color;
}

export const GINGER: Coat = {
  furLight: hex('f3b55f'),
  fur: hex('c97835'),
  furDark: hex('75412c'),
  marking: hex('56302b'),
  eye: hex('a8e063'),
};

export const SILVER: Coat = {
  furLight: hex('d8d7d2'),
  fur: hex('8e929b'),
  furDark: hex('4c5260'),
  marking: hex('343744'),
  eye: hex('78d9c5'),
};

const INK = hex('18131d');
const MUZZLE = hex('efe0c5');
const NOSE = hex('b95f70');
const EYE_CORE = hex('f4fff0');
const SHADOW: Color = [0.04, 0.025, 0.05, 0.42];

// --- dials -----------------------------------------------------------------

export interface Dials {
  /** Distance covered by each paw during the in-place walk, ss px. */
  stride: number;
  /** Upward breeze on the tail, ss px/s^2; negative is screen-up. */
  tailWind: number;
}

export const DEFAULT_DIALS: Dials = { stride: 42, tailWind: -220 };

// --- puppet ----------------------------------------------------------------

export function buildCharacter(coat: Coat = GINGER, dials: Dials = DEFAULT_DIALS): CharacterSpec {
  const S = new Skeleton();
  // The body bone runs west-to-east. In its local frame +Y points east and
  // -X points down; the leg pivots sit inside the torso rather than on its
  // lower edge, with the far pair tucked a little higher for depth.
  S.rootPos = [110, 136];
  S.bone('body', '', [0, 0], 90, 112);

  S.bone('hind_upper_far', 'body', [-4, 14], -90, 42);
  S.bone('hind_lower_far', 'hind_upper_far', S.tip(), 0, 42);
  S.bone('hind_paw_far', 'hind_lower_far', S.tip(), 90, 14);
  S.bone('fore_upper_far', 'body', [-4, 82], -90, 42);
  S.bone('fore_lower_far', 'fore_upper_far', S.tip(), 0, 42);
  S.bone('fore_paw_far', 'fore_lower_far', S.tip(), 90, 14);

  S.bone('hind_upper_near', 'body', [-6, 22], -90, 42);
  S.bone('hind_lower_near', 'hind_upper_near', S.tip(), 0, 42);
  S.bone('hind_paw_near', 'hind_lower_near', S.tip(), 90, 14);
  S.bone('fore_upper_near', 'body', [-6, 90], -90, 42);
  S.bone('fore_lower_near', 'fore_upper_near', S.tip(), 0, 42);
  S.bone('fore_paw_near', 'fore_lower_near', S.tip(), 90, 14);

  // The head keeps the body's east-facing frame but can nod independently.
  S.bone('head', 'body', [8, 106], 0, 0);
  // A moderately stiff chain holds the tail mostly west while gravity gives
  // it a living curve instead of making it a rigid fifth limb.
  S.chain('tail', 'body', [0, 2], 8, 12, [0, 0], 420, 0.965, 0.55, 0.52, [0, -1]);

  const fur: Color[] = [coat.furLight, coat.fur, coat.furDark, coat.marking];
  const face: Color[] = [...fur, MUZZLE, NOSE, coat.eye, EYE_CORE];

  const parts: Part[] = [
    ...legParts('hind', 'far', coat),
    ...legParts('fore', 'far', coat),
    { name: 'tail', chain: 'tail', ramp: fur, painter: tail(coat) },
    { name: 'body', bone: 'body', ramp: fur, paint: body(coat) },
    ...legParts('hind', 'near', coat),
    ...legParts('fore', 'near', coat),
    { name: 'head', bone: 'head', ramp: face, paint: head(coat) },
  ];

  const clips = new Map<string, Motion>();
  clips.set('idle', idle(dials));
  clips.set('walk', walk(dials));
  clips.set('run', run(dials));
  clips.set('jump', jump(dials));
  clips.set('walk_west', Motion.mirror('walk_west', 'walk', clips.get('walk')!));
  clips.set('run_west', Motion.mirror('run_west', 'run', clips.get('run')!));

  const restPose = (): Pose => {
    const pose: Pose = { deg: {} };
    plantRest(S, pose, 'hind', 'near', [118, GROUND_Y]);
    plantRest(S, pose, 'fore', 'near', [211, GROUND_Y]);
    plantRest(S, pose, 'hind', 'far', [134, GROUND_Y]);
    plantRest(S, pose, 'fore', 'far', [184, GROUND_Y]);
    return pose;
  };

  return {
    canvasW: CANVAS_W,
    canvasH: CANVAS_H,
    groundRow: GROUND_ROW,
    // A cat is intentionally long and low; its ears, raised back and planted
    // paws make a clear silhouette without stretching it to a heroic height.
    minFill: 0.6,
    skeleton: S,
    parts,
    clips,
    grade: { ink: INK, shadow: SHADOW, emissiveLone: [coat.eye, EYE_CORE] },
    shadow: { x: 43, y: 60, rx: 27, ry: 2 },
    restPose,
  };
}

type End = 'hind' | 'fore';
type Side = 'near' | 'far';

function names(end: End, side: Side): [string, string, string] {
  return [`${end}_upper_${side}`, `${end}_lower_${side}`, `${end}_paw_${side}`];
}

function plantRest(S: Skeleton, pose: Pose, end: End, side: Side, target: Vec): void {
  const [upper, lower, paw] = names(end, side);
  S.solveChain(pose, upper, lower, target, 1, paw, 90);
}

// --- paints ----------------------------------------------------------------

function legParts(end: End, side: Side, coat: Coat): Part[] {
  const far = side === 'far';
  const [upper, lower, paw] = names(end, side);
  const ramp = [coat.furLight, coat.fur, coat.furDark, coat.marking];
  return [
    { name: upper, bone: upper, ramp, paint: upperLeg(coat, end, far) },
    { name: lower, bone: lower, ramp, paint: lowerLeg(coat, far) },
    { name: paw, bone: paw, ramp, paint: pawPaint(coat, far) },
  ];
}

function upperLeg(coat: Coat, end: End, far: boolean): Paint {
  const p = new Paint({ x: -17, y: -8, w: 34, h: 60 });
  const base = far ? coat.furDark : coat.fur;
  // Cats carry more muscle over the haunch than the shoulder.
  p.capsule([0, 1], [0, 42], end === 'hind' ? 13 : 10, end === 'hind' ? 9 : 7, base);
  if (!far) p.tintToward([-1, -0.3], coat.furLight, 2.5);
  p.occludeAbove(6, 8, 0.2);
  return p;
}

function lowerLeg(coat: Coat, far: boolean): Paint {
  const p = new Paint({ x: -13, y: -7, w: 26, h: 58 });
  const base = far ? coat.furDark : coat.fur;
  p.capsule([0, 0], [0, 42], 8, 5.5, base);
  // A dark ankle band keeps the narrow lower leg readable against the paw.
  p.capsule([0, 33], [0, 43], 6, 5.5, coat.marking);
  if (!far) p.tintToward([-1, -0.3], coat.furLight, 1.8);
  return p;
}

function pawPaint(coat: Coat, far: boolean): Paint {
  // Paw bones point east: local -X is the floor side and +Y is toe-ward.
  const p = new Paint({ x: -13, y: -10, w: 26, h: 38 });
  p.capsule([-2, -3], [-2, 14], 7, 6, far ? coat.furDark : coat.furLight);
  p.capsule([-6, 10], [-5, 17], 3, 3, far ? coat.marking : coat.furLight);
  return p;
}

function body(coat: Coat): Paint {
  const p = new Paint({ x: -42, y: -18, w: 84, h: 148 });
  // Rounded haunch, tucked waist and full shoulder: three overlapping masses
  // avoid the sausage silhouette a single capsule would produce.
  p.capsule([0, 3], [0, 58], 29, 25, coat.fur);
  p.capsule([0, 50], [1, 109], 24, 28, coat.fur);
  p.disc([-1, 13], 32, coat.fur);
  p.capsule([-20, 34], [-18, 82], 7, 6, coat.furLight);
  // Short mackerel bars break up the long back without punching holes through
  // the silhouette when the torso rotates.
  for (const y of [28, 48, 68, 88]) {
    p.capsule([22, y], [11, y + 3], 3.5, 3, coat.marking);
  }
  p.tintToward([1, -0.2], coat.furLight, 3.5);
  p.tintToward([-1, 0.3], coat.furDark, 3);
  return p;
}

function head(coat: Coat): Paint {
  const p = new Paint({ x: -35, y: -12, w: 90, h: 82 });
  // On this east-facing bone local +X points up and local +Y points forward.
  p.capsule([1, -3], [1, 8], 14, 17, coat.furDark); // neck
  p.disc([5, 25], 25, coat.fur);
  p.polygon([[19, 8], [52, 13], [25, 27]], coat.fur);
  p.polygon([[22, 29], [50, 42], [15, 43]], coat.fur);
  p.polygon([[23, 12], [45, 14], [25, 23]], NOSE);
  p.polygon([[24, 32], [43, 40], [17, 40]], NOSE);
  // The pale muzzle projects east far enough to give the face a cat profile.
  p.capsule([-4, 34], [-3, 49], 11, 8, MUZZLE);
  p.disc([-1, 52], 5, NOSE);
  p.capsule([13, 33], [13, 42], 5, 4, coat.eye);
  p.disc([14, 40], 2.2, EYE_CORE);
  p.capsule([8, 24], [10, 42], 2.5, 2.5, coat.marking); // brow
  p.tintToward([0.8, -0.3], coat.furLight, 3);
  p.tintToward([-0.7, 0.4], coat.furDark, 2.5);
  return p;
}

function tail(coat: Coat): (p: Paint, pts: readonly Vec[]) => void {
  return (p: Paint, pts: readonly Vec[]) => {
    p.ribbon(pts, 12, 6.5, coat.furDark);
    // Broad alternating bands survive the downsample while following the
    // simulated curve; each disc overlaps the ribbon, so no stripe detaches.
    for (let i = 2; i < pts.length; i += 2) p.disc(pts[i], Math.max(4, 8 - i * 0.45), coat.marking);
  };
}

// --- clips -----------------------------------------------------------------

function plantAll(c: Motion): void {
  c.plant('hind_upper_near', 'hind_lower_near', 'hind_paw_near', { 0: [118, GROUND_Y, 90] });
  c.plant('fore_upper_near', 'fore_lower_near', 'fore_paw_near', { 0: [211, GROUND_Y, 90] });
  c.plant('hind_upper_far', 'hind_lower_far', 'hind_paw_far', { 0: [134, GROUND_Y, 90] });
  c.plant('fore_upper_far', 'fore_lower_far', 'fore_paw_far', { 0: [184, GROUND_Y, 90] });
}

function idle(dials: Dials): Motion {
  const c = new Motion('idle', 2.2);
  c.bakeFps = 12;
  c.wind = [0, dials.tailWind];
  plantAll(c);
  c.key('root_y', { 0: 0, 1.1: 2 });
  c.key('body', { 0: -1, 1.1: 1 });
  c.key('head', { 0.2: 2, 1.3: -2 });
  return c;
}

function walk(dials: Dials): Motion {
  const c = new Motion('walk', 1.05);
  c.bakeFps = 15;
  c.wind = [0, dials.tailWind * 1.15];
  c.wobbleBudget = 3.5;
  // Four distinct phases produce a feline four-beat walk. With 72% contact,
  // at least two paws remain planted while the other two advance.
  c.gait('hind_upper_near', 'hind_lower_near', 'hind_paw_near', dials.stride, 18, 0, GROUND_Y, 22, 0.72);
  c.gait('fore_upper_far', 'fore_lower_far', 'fore_paw_far', dials.stride, 16, 0.25, GROUND_Y, 82, 0.72);
  c.gait('hind_upper_far', 'hind_lower_far', 'hind_paw_far', dials.stride, 16, 0.5, GROUND_Y, 14, 0.72);
  c.gait('fore_upper_near', 'fore_lower_near', 'fore_paw_near', dials.stride, 18, 0.75, GROUND_Y, 90, 0.72);
  c.key('root_y', { 0: 1, 0.2625: -2, 0.525: 1, 0.7875: -2 });
  c.key('body', { 0: -2, 0.525: 2 });
  c.key('head', { 0: 2.5, 0.525: -2.5 });
  return c;
}

function run(dials: Dials): Motion {
  const c = new Motion('run', 0.62);
  c.bakeFps = 15;
  c.airborne = true;
  c.wind = [0, dials.tailWind * 1.4];
  c.wobbleBudget = 4;
  const stride = dials.stride * 1.5;
  // A bound rather than a sped-up walk: the hind pair drives together, then
  // the fore pair catches together, leaving a real flight phase between them.
  c.gait('hind_upper_near', 'hind_lower_near', 'hind_paw_near', stride, 27, 0, GROUND_Y, 22, 0.34);
  c.gait('hind_upper_far', 'hind_lower_far', 'hind_paw_far', stride, 25, 0.06, GROUND_Y, 14, 0.34);
  c.gait('fore_upper_near', 'fore_lower_near', 'fore_paw_near', stride, 27, 0.5, GROUND_Y, 90, 0.34);
  c.gait('fore_upper_far', 'fore_lower_far', 'fore_paw_far', stride, 25, 0.56, GROUND_Y, 82, 0.34);
  c.key('root_y', { 0: 2, 0.155: -7, 0.31: 2, 0.465: -7 });
  c.key('body', { 0: -5, 0.155: 3, 0.31: 5, 0.465: -3 });
  c.key('head', { 0: 4, 0.155: -3, 0.31: -4, 0.465: 3 });
  return c;
}

function jump(dials: Dials): Motion {
  const c = new Motion('jump', 1.2, false);
  c.bakeFps = 15;
  c.airborne = true;
  // A leaping cat flags its tail upward for balance. The dial still adds to
  // the pose, but the action itself supplies the strong upward sweep.
  c.wind = [0, dials.tailWind - 2200];
  // Unlike an in-place gait, the action deliberately lands ahead of where it
  // launched. Its measured travel is part of the leap, not cycle drift.
  c.wobbleBudget = 10;

  // Crouch, push, STRETCH, catch. At full extension the back paws trail west
  // of the hips while the forepaws reach east of the shoulders — the long
  // airborne line that separates a feline leap from a vertical hop.
  c.plant('hind_upper_near', 'hind_lower_near', 'hind_paw_near', {
    0: [118, GROUND_Y, 90],
    0.16: [122, GROUND_Y, 82],
    0.34: [108, 214, -25],
    0.52: [121, 171, -42],
    0.68: [136, 184, -20],
    0.82: [155, 200, 55],
    0.96: [170, GROUND_Y, 90],
    1.2: [170, GROUND_Y, 90],
  });
  c.plant('hind_upper_far', 'hind_lower_far', 'hind_paw_far', {
    0: [134, GROUND_Y, 90],
    0.16: [136, GROUND_Y, 82],
    0.34: [115, 216, -22],
    0.52: [112, 174, -38],
    0.68: [143, 187, -18],
    0.82: [169, 202, 58],
    0.96: [186, GROUND_Y, 90],
    1.2: [186, GROUND_Y, 90],
  });
  c.plant('fore_upper_near', 'fore_lower_near', 'fore_paw_near', {
    0: [211, GROUND_Y, 90],
    0.16: [198, GROUND_Y, 98],
    0.34: [226, 176, 110],
    0.52: [301, 124, 84],
    0.68: [296, 190, 88],
    0.78: [278, GROUND_Y, 90],
    1.2: [278, GROUND_Y, 90],
  });
  c.plant('fore_upper_far', 'fore_lower_far', 'fore_paw_far', {
    0: [184, GROUND_Y, 90],
    0.16: [174, GROUND_Y, 98],
    0.34: [210, 180, 108],
    0.52: [285, 128, 84],
    0.68: [282, 194, 88],
    0.78: [251, GROUND_Y, 90],
    1.2: [251, GROUND_Y, 90],
  });
  c.key('root_x', { 0: 0, 0.16: -4, 0.34: 16, 0.52: 36, 0.68: 46, 0.8: 52, 1.2: 52 });
  c.key('root_y', { 0: 0, 0.16: 10, 0.34: -14, 0.52: -28, 0.68: -14, 0.8: 6, 1.0: -2, 1.2: 0 });
  c.key('body', { 0: 0, 0.16: -8, 0.34: 10, 0.52: 8, 0.68: 2, 0.8: -5, 1.0: 2, 1.2: 0 });
  c.key('head', { 0: 0, 0.16: 6, 0.34: -7, 0.52: -5, 0.68: 0, 0.8: 5, 1.0: -2, 1.2: 0 });
  return c;
}
