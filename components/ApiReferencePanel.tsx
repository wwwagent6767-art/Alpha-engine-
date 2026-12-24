'use client';

import React from 'react';

const API_SECTIONS = [
  {
    title: 'Developer Console, Rigidness & createBody()',
    snippet: `import { alphaConsole, World } from 'alpha';

alphaConsole.log('World initialized', { bodies: 4 });
alphaConsole.info('Info');
alphaConsole.debug('Debug payload', { dt: 1 / 60 });
alphaConsole.warn('Low memory warning');
alphaConsole.error(new Error('Something failed'));

// createBody supports 'dynamic' | 'static' | 'kinematic' | 'sensor' + rigidness (0..1)
const rubber = world.createBody({
  type: 'dynamic',
  shape: 'box',
  position: { x: 240, y: 120 },
  rigidness: 0.15, // 0 = highly flexible/compliant, 1 = rigid/stiff
});
rubber.setRigidness(0.85);`,
  },
  {
    title: 'Native JS/TS Built-ins, HTML5 & React TSX (Same Output Window)',
    snippet: `import { useState } from 'react';
import { World } from 'alpha';

// Full native JS/TS libs work out of the box: Math, Date, JSON, Map, Set, Promise, console, etc.
// console.log/info/debug/warn/error mirror directly into Alpha's Developer Console.
export function build() {
  const world = new World({ width: 900, height: 540 });
  const r = Math.round(24 + Math.sin(Math.PI / 3) * 12);
  console.log('Radius from Math:', r);

  // Option A: Mount standard HTML5 elements directly on the world
  const btn = document.createElement('button');
  btn.textContent = 'Spawn';
  btn.onclick = () => world.createBody({ type: 'dynamic', shape: 'circle', radius: r, position: { x: 450, y: 100 } });
  world.mountHTML(btn);

  // Option B: Return a React component/JSX overlay rendered inside the SAME output window
  function Overlay() {
    const [open, setOpen] = useState(false);
    return (
      <div>
        <h2>HUD</h2>
        <button onClick={() => setOpen(true)}>Dialog</button>
        <dialog open={open}><p>Live over physics!</p><button onClick={() => setOpen(false)}>Close</button></dialog>
      </div>
    );
  }
  return { world, ui: Overlay };
}`,
  },
  {
    title: 'Destructible World (Deferred Fragmentation & Breakable Joints)',
    snippet: `// Make any rigid body destructible with collision-based damage
world.destruction.maxFragments = Infinity; // unlimited by default (pass number to cap)
world.destruction.makeDestructible(crateBody, {
  maxHealth: 80,
  damageThreshold: 90,
  fragmentCount: 5,
  fragmentLife: 12, // seconds (0 = permanent)
  shatterImpulse: 110,
});
world.destruction.makeBreakableJoint(ropeJoint, {
  maxImpulse: 2200,
  maxStretch: 36,
});
// Manual shatter (always deferred safely until after stepSub):
world.destruction.shatterBody(crateBody);`,
  },
  {
    title: 'SPH 2D Fluid Simulator (Separate from ParticleSystem)',
    snippet: `world.fluid.setMaxParticles(Infinity); // unlimited by default (0 or Infinity = uncapped)
world.fluid.gasConstant = 1800;   // pressure stiffness
world.fluid.viscosity = 140;      // dynamic viscosity
world.fluid.surfaceTension = 0.35;
world.fluid.addContainer({ x: 60, y: 260, width: 360, height: 240 });
world.fluid.spawnBlock(140, 290, 9, 6, 15, '#38BDF8');
world.fluid.addEmitter({
  x: 240, y: 110, direction: { x: 0.1, y: 1 }, speed: 220, rate: 28,
});`,
  },
  {
    title: 'Nature: Image to Physics (rigid | softbody | ragdoll)',
    snippet: `const softSprite = world.createSprite({
  image: 'assets/sprites/bird_hero.svg',
  nature: 'softbody', // 'rigid' | 'softbody' | 'ragdoll'
  position: { x: 450, y: 180 },
  width: 110, height: 110,
  rigidness: 0.4,
  meshCols: 4, meshRows: 4,
  pinnedIndices: [0, 3],
});
softSprite.updateMeshNode(1, { x: 450, y: 130 });
// Note: Flat single images in 'ragdoll' mode map to torso; supply boneSprites for full limbs.`,
  },
  {
    title: 'Imported Images, Sprites, Ragdolls & Conditional Audio',
    snippet: `import { createRagdoll, playAudio, stopAudio, stopAllAudio, listAssets } from 'alpha';

// Use any file imported in the Assets tab (relative path, ID, unique filename, or URL)
world.setBackgroundImage('assets/sprites/night_sky.svg', {
  fit: 'cover', // 'cover' | 'contain' | 'stretch' | 'tile'
  opacity: 0.9,
});

// Rigid body sprite
const hero = world.addRigidBody({
  shape: 'circle',
  position: { x: 240, y: 180 },
  radius: 26,
  sprite: { src: 'assets/sprites/bird_hero.svg', scale: 1.2, flipX: false },
});
hero.setSprite('assets/sprites/gold_coin.svg'); // swap at runtime

// Ragdoll with sprites on individual bones or group aliases ('all', 'arms', 'legs')
const doll = createRagdoll(world, {
  position: { x: 450, y: 180 },
  sprites: {
    head: { src: 'assets/sprites/bird_hero.svg', width: 42, height: 42 },
    torso: 'assets/sprites/gold_coin.svg',
  },
});
doll.setPartSprite('head', 'assets/sprites/spiky_enemy.svg');

// Play audio on collision, speed threshold, or any condition
world.playAudioOnCollision('assets/sounds/coin.wav', {
  bodyA: hero, minSpeed: 60, volume: 0.7, cooldownMs: 100,
});
hero.playAudioOnCollision(world, 'assets/sounds/jump.wav', { minSpeed: 90 });

world.playAudioOnCondition(
  () => hero.velocity.len() > 420,
  'assets/sounds/laser.wav',
  { edgeTrigger: true, volume: 0.5 }
);

const loop = playAudio('assets/sounds/ambient_loop.wav', { loop: true, id: 'bgm', volume: 0.3 });
stopAudio('bgm'); // or stopAllAudio()
console.log(listAssets('image'), listAssets('audio'));`,
  },
  {
    title: 'Ink & Bones Skeletal Puppets (@sero-ai/ink-and-bones)',
    snippet: `import { Skeleton, Motion, Paint, hex, type CharacterSpec } from 'ink-and-bones';
// Or import all symbols directly from 'alpha'

const S = new Skeleton();
S.rootPos = [108, 92];
S.bone('body', '', [0, 0], 90, 26);
S.bone('wing_near', 'body', [6, -2], 165, 32);
S.chain('scarf', 'body', [8, -10], 6, 8, [-1100, 120], 750, 0.94);

const flap = new Motion('flap', 0.24, true);
flap.bakeFps = 24;
flap.airborne = true;
flap.key('wing_near', { 0: -78, 0.11: 86, 0.24: -78 });

// Attach to RigidBody with repeat count + tilt lock
const puppet = world.attachPuppet(birdBody, spec, {
  id: 'aviator_bird_puppet',
  scale: 1.15,
  hideBodyShape: true,
  tiltClampDeg: [-35, 70],
});
puppet.play('flap', { repeat: 2, speed: 1.25, fallbackClip: 'glide' });
puppet.fixTilt(-24, { unit: 'deg', duration: 0.16 });`,
  },
  {
    title: 'Syntax-Based Animation: fixTilt, fixAngle & Fluent animate()',
    snippet: `import { animate, fixTilt, fixAngle, deg } from 'alpha';

// Fix tilt or joint angle in degrees (or { unit: 'rad' })
fixTilt(world, birdBody, -22, { unit: 'deg', duration: 0.4 });
fixAngle(world, armJoint, 45, { unit: 'deg', stiffness: 220, damping: 24 });

// Fluent wave / keyframe animation with repeat count & yoyo
animate(world, shoulderJoint)
  .keyframes(
    [
      { time: 0.0, value: -50, easing: 'easeInOut' },
      { time: 1.2, value: 45, easing: 'easeInOut' },
      { time: 2.4, value: -50, easing: 'easeInOut' },
    ],
    2.4,
    'deg'
  )
  .repeat(4)
  .yoyo(true)
  .onComplete((track) => console.log('Finished', track.name))
  .start();`,
  },
  {
    title: 'World, Explosions & Queries',
    snippet: `import { World } from 'alpha';

const world = new World({
  width: 900,
  height: 540,
  gravity: { x: 0, y: 480 },
  velocityIterations: 12,
});

// Radial shockwave + particle burst
world.explode({ x: 450, y: 300 }, 240, 1500, true);

// Spatial queries & raycasting
const hits = world.overlapCircle({ x: 450, y: 270 }, 90);
const rayHit = world.raycastClosest({ x: 100, y: 100 }, { x: 800, y: 400 });`,
  },
  {
    title: 'Box2D Assemblies: Ragdoll, Rover, Spinner, Gun & Terrain',
    snippet: `import {
  Skeletons,
  createRagdoll,
  createWheeledVehicle,
  createSpinner,
  createGun,
  createTerrainChain,
} from 'alpha';

createTerrainChain(world, [{ x: 20, y: 480 }, { x: 450, y: 440 }, { x: 880, y: 480 }]);
const rover = createWheeledVehicle(world, { position: { x: 160, y: 360 } });
rover.setDriveSpeed(12);

const ragdoll = createRagdoll(world, {
  skeleton: Skeletons.frontViewHuman11,
  position: { x: 480, y: 180 },
  scale: 80,
});
createSpinner(world, { position: { x: 340, y: 230 }, motorSpeed: 3.5 });
const gun = createGun(world, { position: { x: 90, y: 140 }, interval: 1.0 });`,
  },
  {
    title: 'Joints: Revolute, Wheel, Motor, Prismatic, Spring, Mouse & Weld',
    snippet: `const wheelJoint = world.addJoint({
  type: 'wheel',
  bodyA: chassis,
  bodyB: wheel,
  axis: { x: 0, y: 1 },
  enableSpring: true, hertz: 5.5, dampingRatio: 0.7,
  enableMotor: true, motorSpeed: 10, maxMotorTorque: 24000,
});

const motorJoint = world.addJoint({
  type: 'motor',
  bodyA: anchor, bodyB: platform,
  linearOffset: { x: 80, y: 0 }, angularOffset: 0.25,
  maxForce: 4000, maxTorque: 8000,
});`,
  },
  {
    title: 'Built-in & Custom Physics Laws',
    snippet: `import {
  createElectrostaticLaw,
  createMagneticLorentzLaw,
  createWindAndTurbulenceLaw,
  createAerodynamicPitchLaw,
} from 'alpha';

world.addLaw(createElectrostaticLaw(62000));
world.addLaw(createMagneticLorentzLaw(1.35));
world.addLaw(createWindAndTurbulenceLaw(40, 0, 55));
world.addLaw(createAerodynamicPitchLaw(5.5, 0.35, 10));`,
  },
  {
    title: 'Collision, Sensor & Input Events (AlphaGame)',
    snippet: `import { AlphaGame } from 'alpha';

const game = new AlphaGame(world, {
  title: 'Flappy Aviator',
  initialStatus: 'ready',
  onKeyDown(ev) {
    if (ev.code === 'Space' || ev.key === 'ArrowUp') flap();
  },
  onPointerDown() {
    flap(); // fires for mouse clicks and screen touches
  },
});
return { world, game };`,
  },
];

export default function ApiReferencePanel() {
  return (
    <div className="space-y-4 text-xs">
      <p className="text-slate-400 leading-relaxed">
        Alpha uses standard TypeScript alongside{' '}
        <code className="font-mono text-sky-300">@sero-ai/ink-and-bones</code>. Export a{' '}
        <code className="font-mono text-sky-300">build()</code> function returning a{' '}
        <code className="font-mono text-sky-300">World</code> or{' '}
        <code className="font-mono text-sky-300">{'{ world, game }'}</code>.
      </p>

      {API_SECTIONS.map((sec) => (
        <div
          key={sec.title}
          className="rounded-md border border-slate-800 bg-slate-900/40 overflow-hidden"
        >
          <div className="px-3 py-2 border-b border-slate-800 font-medium text-slate-200">
            {sec.title}
          </div>
          <pre className="p-3 font-mono text-[11px] leading-relaxed text-slate-300 overflow-x-auto">
            <code>{sec.snippet}</code>
          </pre>
        </div>
      ))}
    </div>
  );
}
