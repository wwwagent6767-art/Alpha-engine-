/**
 * "Forgebeard", a dwarf warrior carrying a broad bearded axe.
 *
 * The short limbs, deep chest and forward belly make the body read as a dwarf
 * before the details land. A horned iron cap, a large copper beard and the
 * hooked edge of the axe supply the three silhouette cues. The axe is a rigid
 * child of the near hand, so the cleave drives shoulder, elbow, haft and head
 * together.
 *
 * Canvas 64 x 80 at 1x; skeleton and paint coordinates are supersampled px
 * (4x). The ankles plant at y = 288 ss.
 */

import type { CharacterSpec, Color, Part, Pose } from '../src/index';
import { Motion, Paint, Skeleton, hex } from '../src/index';

export const CANVAS_W = 64;
export const CANVAS_H = 80;
const GROUND_Y = 288;
const GROUND_ROW = 75;

// --- palette ---------------------------------------------------------------

export interface Clan {
  ironLight: Color;
  iron: Color;
  ironDark: Color;
  clothLight: Color;
  cloth: Color;
  clothDark: Color;
}

export const EMBER_CLAN: Clan = {
  ironLight: hex('d5d1c5'),
  iron: hex('8f918d'),
  ironDark: hex('50545a'),
  clothLight: hex('df6b4f'),
  cloth: hex('a83c35'),
  clothDark: hex('622936'),
};

export const FROST_CLAN: Clan = {
  ironLight: hex('dbe4e2'),
  iron: hex('93a5a7'),
  ironDark: hex('4d6067'),
  clothLight: hex('72b9cf'),
  cloth: hex('397d9a'),
  clothDark: hex('285064'),
};

const INK = hex('17131b');
const SKIN = hex('d9a06f');
const SKIN_DARK = hex('a4674f');
const BEARD_LIGHT = hex('e9a24b');
const BEARD = hex('b96232');
const BEARD_DARK = hex('71352b');
const LEATHER_LIGHT = hex('9a7047');
const LEATHER = hex('68452f');
const LEATHER_DARK = hex('3e2c28');
const AXE_EDGE = hex('f1ead4');
const SHADOW: Color = [0.04, 0.025, 0.035, 0.48];

// --- dials -----------------------------------------------------------------

export interface Dials {
  /** March stride, ss px. */
  stride: number;
  /** Angle covered by the axe during the cleave, degrees. */
  axeArc: number;
}

export const DEFAULT_DIALS: Dials = { stride: 36, axeArc: 112 };

// --- puppet ----------------------------------------------------------------

export function buildCharacter(
  clan: Clan = EMBER_CLAN,
  dials: Dials = DEFAULT_DIALS,
): CharacterSpec {
  const S = new Skeleton();
  // A low, wide stack and short legs establish the proportions. The hips sit
  // just under the legs' full reach so the knees stay stout but nearly straight.
  S.rootPos = [84, 218];
  S.bone('pelvis', '', [0, 0], 0, 0);
  S.bone('thigh_near', 'pelvis', [16, 3], 0, 34);
  S.bone('shin_near', 'thigh_near', S.tip(), 0, 34);
  S.bone('foot_near', 'shin_near', S.tip(), 90, 16);
  S.bone('thigh_far', 'pelvis', [-16, 5], 0, 34);
  S.bone('shin_far', 'thigh_far', S.tip(), 0, 34);
  S.bone('foot_far', 'shin_far', S.tip(), 90, 16);
  S.bone('spine', 'pelvis', [0, -4], 177, 26);
  S.bone('chest', 'spine', S.tip(), 1, 24);
  S.bone('head', 'chest', S.tip(), 2, 44);
  S.bone('upper_arm_far', 'chest', [27, 21], 176, 25);
  S.bone('forearm_far', 'upper_arm_far', S.tip(), 9, 24);
  // The weapon arm reaches east. The axe turns back upward from the fist and
  // sits outside the beard and chest rather than disappearing into either.
  S.bone('upper_arm_near', 'chest', [-29, 21], -151, 25);
  S.bone('forearm_near', 'upper_arm_near', S.tip(), 44, 23);
  S.bone('axe', 'forearm_near', S.tip(), 98, 54);

  const iron: Color[] = [clan.ironLight, clan.iron, clan.ironDark];
  const cloth: Color[] = [clan.clothLight, clan.cloth, clan.clothDark];
  const leather: Color[] = [LEATHER_LIGHT, LEATHER, LEATHER_DARK];
  const beard: Color[] = [BEARD_LIGHT, BEARD, BEARD_DARK];
  const axeRamp: Color[] = [AXE_EDGE, clan.ironLight, clan.iron, clan.ironDark, ...leather];

  const parts: Part[] = [
    { name: 'upper_arm_far', bone: 'upper_arm_far', ramp: [...cloth, ...iron], paint: upperArm(clan, true) },
    { name: 'forearm_far', bone: 'forearm_far', ramp: [...iron, ...leather], paint: forearm(clan, true) },
    { name: 'thigh_far', bone: 'thigh_far', ramp: cloth, paint: thigh(clan, true) },
    { name: 'shin_far', bone: 'shin_far', ramp: [...cloth, ...leather], paint: shin(clan, true) },
    { name: 'foot_far', bone: 'foot_far', ramp: leather, paint: foot(true) },
    { name: 'torso', bone: 'spine', ramp: [...cloth, ...leather], paint: torso(clan) },
    { name: 'chest', bone: 'chest', ramp: [...iron, ...cloth, ...leather], paint: chest(clan) },
    { name: 'head', bone: 'head', ramp: [...iron, ...beard, SKIN, SKIN_DARK, LEATHER_DARK], paint: head(clan) },
    { name: 'thigh_near', bone: 'thigh_near', ramp: cloth, paint: thigh(clan, false) },
    { name: 'shin_near', bone: 'shin_near', ramp: [...cloth, ...leather], paint: shin(clan, false) },
    { name: 'foot_near', bone: 'foot_near', ramp: leather, paint: foot(false) },
    { name: 'upper_arm_near', bone: 'upper_arm_near', ramp: [...cloth, ...iron], paint: upperArm(clan, false) },
    { name: 'forearm_near', bone: 'forearm_near', ramp: [...iron, ...leather], paint: forearm(clan, false) },
    { name: 'axe', bone: 'axe', ramp: axeRamp, paint: axe(clan) },
  ];

  const clips = new Map<string, Motion>();
  clips.set('idle', idle());
  clips.set('march', march(dials));
  clips.set('cleave', cleave(dials));
  clips.set('march_west', Motion.mirror('march_west', 'march', clips.get('march')!));

  const restPose = (): Pose => {
    const pose: Pose = { deg: {} };
    S.solveChain(pose, 'thigh_near', 'shin_near', [99, GROUND_Y], 1, 'foot_near', 90);
    S.solveChain(pose, 'thigh_far', 'shin_far', [69, GROUND_Y], 1, 'foot_far', 88);
    return pose;
  };

  return {
    canvasW: CANVAS_W,
    canvasH: CANVAS_H,
    groundRow: GROUND_ROW,
    // Forgebeard is deliberately squat: the horns and axe still give him a
    // clear silhouette, but his body should not be stretched to the usual
    // heroic height merely to satisfy the default fill floor.
    minFill: 0.65,
    skeleton: S,
    parts,
    clips,
    grade: { ink: INK, shadow: SHADOW, emissiveLone: [] },
    shadow: { x: 23, y: 78, rx: 15, ry: 2 },
    restPose,
  };
}

// --- paints (bone-local, +Y along the bone) --------------------------------

function thigh(clan: Clan, far: boolean): Paint {
  const p = new Paint({ x: -20, y: -7, w: 40, h: 46 });
  p.capsule([0, 2], [0, 32], 15, 11, far ? clan.clothDark : clan.cloth);
  if (!far) p.tintToward([-1, -0.4], clan.clothLight, 3.5);
  p.occludeAbove(6, 8, 0.25);
  return p;
}

function shin(clan: Clan, far: boolean): Paint {
  const p = new Paint({ x: -17, y: -6, w: 34, h: 46 });
  p.capsule([0, 0], [0, 19], 11, 9, far ? clan.clothDark : clan.cloth);
  // Broad leather gaiters make the very short legs read as armoured, not tiny.
  p.polygon([[-11, 13], [11, 13], [12, 33], [7, 36], [-8, 36], [-12, 31]], far ? LEATHER_DARK : LEATHER);
  if (!far) p.tintToward([-1, -0.4], LEATHER_LIGHT, 3);
  return p;
}

function foot(far: boolean): Paint {
  // Foot bone points toe-east: +Y is toe-ward and -X is the sole. Keep the
  // ankle tall but run a long, low toe well past it. The separate toe cap and
  // flat sole make the east-facing end unmistakable at the final pixel scale.
  const p = new Paint({ x: -15, y: -10, w: 30, h: 48 });
  p.polygon(
    [[-8, -8], [7, -8], [8, 5], [5, 19], [2, 31], [-5, 34], [-9, 30], [-11, 3]],
    far ? LEATHER_DARK : LEATHER,
  );
  p.polygon([[-11, -6], [-8, -8], [-5, 34], [-8, 35], [-11, 30]], LEATHER_DARK);
  p.polygon([[2, 23], [2, 31], [-5, 34], [-7, 30], [-5, 24]], far ? LEATHER : LEATHER_LIGHT);
  if (!far) p.tintToward([1, -0.3], LEATHER_LIGHT, 2.5);
  return p;
}

function torso(clan: Clan): Paint {
  const p = new Paint({ x: -44, y: -12, w: 88, h: 48 });
  // On an upward bone local -X faces east: push the lower capsule that way so
  // the belly leads the belt instead of remaining a symmetric barrel.
  p.capsule([-4, -1], [-1, 24], 30, 27, clan.cloth);
  p.polygon([[-31, 1], [29, 1], [30, 12], [-32, 12]], LEATHER_DARK);
  p.polygon([[-8, 1], [8, 1], [9, 15], [-9, 15]], LEATHER_LIGHT);
  p.tintToward([0.8, 0.5], clan.clothLight, 4);
  p.tintToward([-0.8, -0.5], clan.clothDark, 3.5);
  return p;
}

function chest(clan: Clan): Paint {
  const p = new Paint({ x: -55, y: -10, w: 110, h: 51 });
  // A deep, almost square cuirass is the main dwarven proportion cue.
  p.polygon([[-38, 2], [36, 2], [45, 10], [43, 29], [29, 35], [-30, 35], [-44, 28], [-46, 11]], clan.iron);
  p.disc([-46, 25], 15, clan.ironDark);
  p.disc([46, 25], 15, clan.ironDark);
  p.polygon([[-20, 5], [20, 5], [18, 28], [0, 34], [-19, 28]], clan.cloth);
  p.capsule([-25, 12], [25, 12], 4, 4, LEATHER_DARK);
  p.tintToward([0.9, 0.5], clan.ironLight, 4.5);
  p.tintToward([-0.8, -0.5], clan.ironDark, 4);
  p.occludeAbove(5, 9, 0.2);
  return p;
}

function head(clan: Clan): Paint {
  // Upward bone: local -X is the east-facing side of the head.
  const p = new Paint({ x: -43, y: -8, w: 86, h: 78 });
  // Neck and face sit behind the beard.
  p.capsule([0, 0], [0, 22], 10, 12, SKIN_DARK);
  p.disc([-8, 30], 16, SKIN);
  p.disc([-20, 33], 2.8, LEATHER_DARK);
  // Iron cap with a low brow and two pale metal horns.
  p.polygon([[-25, 27], [-20, 43], [-10, 51], [12, 52], [24, 43], [27, 27], [20, 20], [-18, 20]], clan.iron);
  p.polygon([[-26, 31], [-5, 34], [-6, 39], [-27, 36]], clan.ironDark);
  p.polygon([[15, 45], [29, 57], [38, 60], [31, 49], [25, 39]], clan.ironLight);
  p.polygon([[-13, 47], [-25, 60], [-35, 62], [-29, 51], [-23, 41]], clan.ironLight);
  // The beard breaks into two heavy points and hangs well below the face.
  p.polygon([[-28, 28], [-21, 9], [-14, -4], [-3, 10], [7, -6], [18, 10], [15, 31], [2, 39], [-14, 38]], BEARD);
  p.polygon([[-22, 26], [-15, 1], [-6, 13], [-3, 34], [-13, 37]], BEARD_LIGHT);
  p.polygon([[2, 34], [7, 0], [15, 12], [14, 30]], BEARD_DARK);
  p.capsule([-14, 4], [-10, -3], 4.5, 3, LEATHER_DARK);
  p.capsule([7, 3], [7, -4], 4.5, 3, LEATHER_DARK);
  // A nose and eye on the east edge keep the head in profile instead of
  // letting the beard turn it into a front-facing orange mask.
  p.polygon([[-15, 34], [-24, 32], [-29, 27], [-23, 23], [-14, 26]], SKIN);
  p.disc([-18, 35], 2.6, LEATHER_DARK);
  p.tintToward([0.8, 0.7], clan.ironLight, 3);
  p.tintToward([0, -1], clan.ironDark, 3);
  return p;
}

function upperArm(clan: Clan, far: boolean): Paint {
  const p = new Paint({ x: -17, y: -7, w: 34, h: 44 });
  p.disc([0, 2], 13, far ? clan.ironDark : clan.iron);
  p.capsule([0, 5], [0, 30], 10, 8, far ? clan.clothDark : clan.cloth);
  if (!far) p.tintToward([-1, -0.3], clan.ironLight, 3.5);
  p.occludeAbove(5, 8, 0.2);
  return p;
}

function forearm(clan: Clan, far: boolean): Paint {
  const p = new Paint({ x: -16, y: -7, w: 32, h: 44 });
  p.capsule([0, 0], [0, 24], 9, 7, far ? clan.ironDark : clan.iron);
  p.polygon([[-10, 7], [10, 7], [9, 23], [-8, 27], [-11, 18]], far ? clan.ironDark : clan.iron);
  p.disc([0, 28], 7, far ? LEATHER_DARK : LEATHER);
  if (!far) p.tintToward([-1, -0.3], clan.ironLight, 3);
  return p;
}

function axe(clan: Clan): Paint {
  const p = new Paint({ x: -41, y: -15, w: 82, h: 98 });
  p.disc([0, -7], 6, clan.ironDark);
  p.capsule([0, -5], [0, 61], 5, 4, LEATHER);
  p.capsule([0, 3], [0, 36], 2.2, 2.2, LEATHER_LIGHT);
  // The hooked lower edge is the silhouette cue that separates an axe from a
  // hammer. Its pale cutting edge survives the grade as one hard line.
  p.polygon([[-7, 51], [-18, 48], [-27, 37], [-35, 43], [-38, 57], [-33, 67], [-10, 63], [1, 56]], clan.iron);
  p.polygon([[5, 48], [19, 49], [24, 56], [18, 62], [5, 60], [-1, 56]], clan.ironDark);
  p.polygon([[-35, 43], [-38, 57], [-33, 67], [-30, 63], [-35, 56], [-32, 45]], clan.ironLight);
  return p;
}

// --- clips -----------------------------------------------------------------

function plantFeet(c: Motion): void {
  c.plant('thigh_near', 'shin_near', 'foot_near', { 0: [99, GROUND_Y, 90] });
  c.plant('thigh_far', 'shin_far', 'foot_far', { 0: [69, GROUND_Y, 88] });
}

function idle(): Motion {
  const c = new Motion('idle', 1.9);
  c.bakeFps = 12;
  plantFeet(c);
  c.key('root_y', { 0: 0, 0.95: -2 });
  c.key('spine', { 0: -1.5, 0.95: 1.5 });
  c.key('head', { 0.2: 1.5, 1.15: -1.5 });
  c.key('upper_arm_near', { 0: -2, 0.95: 2 });
  c.key('forearm_near', { 0: 2, 0.95: -2 });
  c.key('axe', { 0: -2, 0.95: 2 });
  return c;
}

function march(dials: Dials): Motion {
  const c = new Motion('march', 0.9);
  c.bakeFps = 15;
  // The long toes roll lower than the planted rest boot, so the marching
  // ankle path sits one ss pixel-row higher to keep the sole on groundRow.
  c.gait('thigh_near', 'shin_near', 'foot_near', dials.stride, 14, 0, GROUND_Y - 4, 7, 0.68);
  c.gait('thigh_far', 'shin_far', 'foot_far', dials.stride, 14, 0.5, GROUND_Y - 4, -7, 0.68);
  // Shift the hips over each planted boot and counter-tilt the upper body.
  // Combined with the short stride this reads as a mild armoured waddle,
  // without moving the character far enough to break the in-place gait.
  c.key('root_x', { 0: -3, 0.225: 0, 0.45: 3, 0.675: 0 });
  c.key('root_y', { 0: 3, 0.225: -3, 0.45: 3, 0.675: -3 });
  c.key('spine', { 0: -6, 0.45: 6 });
  c.key('head', { 0: 4, 0.45: -4 });
  c.key('upper_arm_far', { 0: 13, 0.45: -13 });
  c.key('forearm_far', { 0: 8, 0.45: 15 });
  // Keep the axe upright and guarded while the free arm counter-swings.
  c.key('upper_arm_near', { 0: -6, 0.45: 6 });
  c.key('forearm_near', { 0: 4, 0.45: -4 });
  c.key('axe', { 0: -4, 0.45: 4 });
  return c;
}

function cleave(dials: Dials): Motion {
  const c = new Motion('cleave', 1.25, false);
  c.bakeFps = 15;
  c.wobbleBudget = 5;
  plantFeet(c);
  // Wind the hands and axe over the helmet, then send the axe head DOWN in
  // front of the body. The old motion straightened the arm east and read as a
  // push; here the weapon crosses from world-up-left to world-down-right.
  c.key('root_x', { 0: 0, 0.3: -3, 0.58: 2, 0.78: 1, 1.25: 0 });
  c.key('root_y', { 0: 0, 0.3: 3, 0.58: 7, 0.78: 4, 1.25: 0 });
  c.key('spine', { 0: 0, 0.3: 10, 0.58: -10, 0.78: -4, 1.25: 0 });
  c.key('head', { 0: 0, 0.3: -7, 0.58: 7, 0.78: 3, 1.25: 0 });
  c.key('upper_arm_near', { 0: 0, 0.3: 90, 0.58: 42, 0.78: 28, 1.25: 0 }, 'outBack');
  c.key('forearm_near', { 0: 0, 0.3: -55, 0.58: -15, 0.78: -8, 1.25: 0 });
  c.key('axe', { 0: 0, 0.3: dials.axeArc * 0.05, 0.58: -dials.axeArc * 1.34, 0.78: -62, 1.25: 0 });
  // The far hand rises behind the haft so the blow reads as two-handed.
  c.key('upper_arm_far', { 0: 0, 0.3: 94, 0.58: 78, 0.78: 45, 1.25: 0 });
  c.key('forearm_far', { 0: 0, 0.3: -34, 0.58: -24, 0.78: -12, 1.25: 0 });
  return c;
}
