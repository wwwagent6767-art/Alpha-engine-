import * as alpha from './index';
import type { AlphaGame } from './game';
import type { World } from './world';

export interface AlphaPreset {
  id: string;
  name: string;
  category: 'physics' | 'game' | 'laws' | 'windows';
  summary: string;
  code: string;
  build: () => { world: World; game?: AlphaGame };
}

export const ALPHA_PRESETS: AlphaPreset[] = [
  {
    id: 'rigid_soft_lab',
    name: 'Rigid & Pressurized Soft Lab',
    category: 'physics',
    summary:
      'Demonstrates SAT rigid-body stacking, a motorized polygon rotor, a pressurized ideal-gas soft blob, a deformable spring grid, and a spring pendulum.',
    code: `import {
  World,
  Vec2,
  createRegularPolygonVertices,
  createLaw,
} from 'alpha';

export function build() {
  const world = new World({
    width: 900,
    height: 540,
    gravity: { x: 0, y: 460 },
    velocityIterations: 12,
  });

  // Static angled ramp
  world.addRigidBody({
    shape: 'box',
    position: { x: 250, y: 380 },
    width: 260,
    height: 18,
    angle: 0.22,
    isStatic: true,
    friction: 0.35,
    color: '#64748B',
  });

  // Stacked rigid boxes (SAT + 2-point contact clipping)
  for (let i = 0; i < 4; i++) {
    world.addRigidBody({
      shape: 'box',
      position: { x: 640, y: 495 - i * 48 },
      width: 56 - i * 4,
      height: 44,
      restitution: 0.15,
      friction: 0.5,
      color: '#38BDF8',
    });
  }

  // Heavy convex pentagon rolling down ramp
  world.addRigidBody({
    shape: 'polygon',
    position: { x: 180, y: 120 },
    vertices: createRegularPolygonVertices(5, 32),
    density: 1.6,
    restitution: 0.35,
    color: '#818CF8',
  });

  // Pressurized Soft Body Blob (Boyle's law: P * A = const)
  world.addSoftBody({
    mode: 'blob',
    label: 'Pressurized Helium Blob',
    position: { x: 430, y: 180 },
    radius: 52,
    segments: 18,
    pressure: 230,
    stiffness: 460,
    damping: 7,
    color: '#F59E0B',
    strokeColor: '#FDE68A',
  });

  // Deformable Jelly Grid
  world.addSoftBody({
    mode: 'grid',
    label: 'Elastic Lattice',
    position: { x: 440, y: 410 },
    cols: 5,
    rows: 4,
    spacing: 24,
    stiffness: 520,
    damping: 8,
    color: '#10B981',
    strokeColor: '#6EE7B7',
  });

  // Spring Pendulum
  const anchor = world.addRigidBody({
    shape: 'circle',
    position: { x: 760, y: 100 },
    radius: 8,
    isStatic: true,
    color: '#94A3B8',
  });

  const bob = world.addRigidBody({
    shape: 'circle',
    position: { x: 840, y: 210 },
    radius: 22,
    mass: 4.5,
    restitution: 0.7,
    color: '#FB7185',
  });

  world.addJoint({
    type: 'spring',
    bodyA: anchor,
    bodyB: bob,
    length: 130,
    stiffness: 180,
    damping: 4,
    color: '#94A3B8',
  });

  // Custom TypeScript Law: slight horizontal breeze oscillation
  world.addLaw(
    createLaw({
      id: 'harmonic_breeze',
      name: 'Harmonic Breeze',
      enabled: true,
      priority: 40,
      applyForces(ctx) {
        const windX = Math.sin(ctx.time * 1.4) * 38;
        for (const soft of ctx.softBodies) {
          soft.applyForce(new Vec2(windX, 0));
        }
      },
    })
  );

  return world;
}`,
    build: () => {
      const world = new alpha.World({
        width: 900,
        height: 540,
        gravity: { x: 0, y: 460 },
        velocityIterations: 12,
      });

      world.addRigidBody({
        shape: 'box',
        position: { x: 250, y: 380 },
        width: 260,
        height: 18,
        angle: 0.22,
        isStatic: true,
        friction: 0.35,
        color: '#64748B',
      });

      for (let i = 0; i < 4; i++) {
        world.addRigidBody({
          shape: 'box',
          position: { x: 640, y: 495 - i * 48 },
          width: 56 - i * 4,
          height: 44,
          restitution: 0.15,
          friction: 0.5,
          color: '#38BDF8',
        });
      }

      world.addRigidBody({
        shape: 'polygon',
        position: { x: 180, y: 120 },
        vertices: alpha.createRegularPolygonVertices(5, 32),
        density: 1.6,
        restitution: 0.35,
        color: '#818CF8',
      });

      world.addSoftBody({
        mode: 'blob',
        label: 'Pressurized Helium Blob',
        position: { x: 430, y: 180 },
        radius: 52,
        segments: 18,
        pressure: 230,
        stiffness: 460,
        damping: 7,
        color: '#F59E0B',
        strokeColor: '#FDE68A',
      });

      world.addSoftBody({
        mode: 'grid',
        label: 'Elastic Lattice',
        position: { x: 440, y: 410 },
        cols: 5,
        rows: 4,
        spacing: 24,
        stiffness: 520,
        damping: 8,
        color: '#10B981',
        strokeColor: '#6EE7B7',
      });

      const anchor = world.addRigidBody({
        shape: 'circle',
        position: { x: 760, y: 100 },
        radius: 8,
        isStatic: true,
        color: '#94A3B8',
      });

      const bob = world.addRigidBody({
        shape: 'circle',
        position: { x: 840, y: 210 },
        radius: 22,
        mass: 4.5,
        restitution: 0.7,
        color: '#FB7185',
      });

      world.addJoint({
        type: 'spring',
        bodyA: anchor,
        bodyB: bob,
        length: 130,
        stiffness: 180,
        damping: 4,
        color: '#94A3B8',
      });

      world.addLaw(
        alpha.createLaw({
          id: 'harmonic_breeze',
          name: 'Harmonic Breeze',
          enabled: true,
          priority: 40,
          applyForces(ctx) {
            const windX = Math.sin(ctx.time * 1.4) * 38;
            for (const soft of ctx.softBodies) {
              soft.applyForce(new alpha.Vec2(windX, 0));
            }
          },
        })
      );

      return { world };
    },
  },
  {
    id: 'orbital_lander_game',
    name: 'Mini 2D Game: Lunar Cargo Lander',
    category: 'game',
    summary:
      'Playable 2D physics game built in Alpha. Pilot the thruster craft (W/A/D or Arrows) carrying a spring-tethered cargo pod through wind currents onto the emerald pad.',
    code: `import { World, AlphaGame, Vec2 } from 'alpha';

export function build() {
  const world = new World({
    width: 900,
    height: 540,
    gravity: { x: 0, y: 175 },
  });

  // Landing Pad (static rigid body)
  const pad = world.addRigidBody({
    id: 'landing_pad',
    label: 'Landing Pad',
    shape: 'box',
    position: { x: 740, y: 500 },
    width: 140,
    height: 20,
    isStatic: true,
    friction: 0.9,
    color: '#10B981',
  });

  // Canyon obstacle wall
  world.addRigidBody({
    id: 'ridge',
    label: 'Lunar Ridge',
    shape: 'box',
    position: { x: 450, y: 410 },
    width: 44,
    height: 240,
    isStatic: true,
    color: '#475569',
  });

  // Mid-air crosswind force field
  world.addForceField({
    label: 'Jet Stream',
    type: 'directional',
    position: { x: 450, y: 170 },
    radius: 170,
    strength: 125,
    direction: { x: -1, y: -0.15 },
    falloff: 1,
  });

  // Player Lander Craft
  const ship = world.addRigidBody({
    id: 'player_ship',
    label: 'Lander',
    shape: 'polygon',
    position: { x: 140, y: 130 },
    vertices: [
      { x: 0, y: -22 },
      { x: 20, y: 16 },
      { x: -20, y: 16 },
    ],
    mass: 3.2,
    friction: 0.6,
    restitution: 0.15,
    angularDamping: 1.8,
    color: '#38BDF8',
  });

  // Tethered Cargo Pod
  const cargo = world.addRigidBody({
    id: 'cargo_pod',
    label: 'Cargo Pod',
    shape: 'circle',
    position: { x: 140, y: 200 },
    radius: 14,
    mass: 1.4,
    restitution: 0.35,
    color: '#F59E0B',
  });

  world.addJoint({
    type: 'spring',
    bodyA: ship,
    bodyB: cargo,
    localAnchorA: { x: 0, y: 14 },
    length: 58,
    stiffness: 240,
    damping: 12,
    color: '#94A3B8',
  });

  let fuel = 100;

  const game = new AlphaGame(world, {
    title: 'Lunar Cargo Lander',
    subtitle: 'Land upright on the green pad with speed < 145',
    controlsHint: 'W/Up or Hold Top: Thrust · A/D or Hold Left/Right: Rotate · R: Reset',
    onKeyDown(ev) {
      if (ev.key === 'r' || ev.key === 'R') {
        ev.game.reset();
      }
    },
    onPointerDown(ev) {
      if (ev.game.status === 'won' || ev.game.status === 'lost') {
        ev.game.reset();
      }
    },
    onUpdate(dt, input, g) {
      if (g.status !== 'playing') return;

      const thrustPower = 1150;
      const rotTorque = 16500;

      const touchPt = input.touches[0]?.position ?? (input.pointerDown ? input.pointer : null);
      const pointerThrust = input.pointerDown || input.touches.length > 0;
      const touchLeft = Boolean(touchPt && pointerThrust && touchPt.x < 300);
      const touchRight = Boolean(touchPt && pointerThrust && touchPt.x > 600);

      if ((input.isKeyDown('w') || input.isKeyDown('ArrowUp') || pointerThrust) && fuel > 0) {
        const upAngle = ship.angle - Math.PI / 2;
        const dir = new Vec2(Math.cos(upAngle), Math.sin(upAngle));
        ship.applyForce(Vec2.scale(dir, thrustPower));
        fuel = Math.max(0, fuel - dt * 11);

        // Exhaust particles
        const exhaustOrigin = ship.localToWorld({ x: 0, y: 20 });
        world.particles.spawnBurst(exhaustOrigin, 2, {
          baseAngle: ship.angle + Math.PI / 2,
          spreadAngle: 0.45,
          speedMin: 110,
          speedMax: 210,
          radius: 3.5,
          life: 0.35,
          color: '#F59E0B',
        });
      }

      if (input.isKeyDown('a') || input.isKeyDown('ArrowLeft') || touchLeft) {
        ship.applyTorque(-rotTorque);
      }
      if (input.isKeyDown('d') || input.isKeyDown('ArrowRight') || touchRight) {
        ship.applyTorque(rotTorque);
      }
      g.state.fuel = Math.round(fuel);
      g.state.speed = Math.round(ship.velocity.len());
    },
    onRender(ctx, g) {
      ctx.save();
      ctx.fillStyle = '#E2E8F0';
      ctx.font = '600 13px "JetBrains Mono", monospace';
      ctx.fillText(
        \`FUEL: \${g.state.fuel ?? 100}%   SPEED: \${g.state.speed ?? 0} px/s   SCORE: \${g.score}\`,
        20,
        46
      );
      if (g.status === 'won' || g.status === 'lost') {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
        ctx.fillRect(240, 195, 420, 110);
        ctx.strokeStyle = g.status === 'won' ? '#10B981' : '#FB7185';
        ctx.lineWidth = 2;
        ctx.strokeRect(240, 195, 420, 110);
        ctx.fillStyle = g.status === 'won' ? '#34D399' : '#FDA4AF';
        ctx.font = '700 22px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(
          g.status === 'won' ? 'TOUCHDOWN CONFIRMED' : 'HARD IMPACT — HULL BREACH',
          450,
          240
        );
        ctx.fillStyle = '#CBD5E1';
        ctx.font = '500 13px "JetBrains Mono", monospace';
        ctx.fillText(g.hudMessage || 'Press R or Tap to launch next mission', 450, 272);
      }
      ctx.restore();
    },
    onReset(g) {
      fuel = 100;
      ship.position.set(140, 130);
      ship.velocity.set(0, 0);
      ship.angle = 0;
      ship.angularVelocity = 0;
      cargo.position.set(140, 200);
      cargo.velocity.set(0, 0);
      ship.updateGeometry();
      cargo.updateGeometry();
      g.status = 'playing';
      g.hudMessage = '';
    },
  });

  world.onCollision((evt) => {
    if (game.status !== 'playing') return;
    const isShipPad =
      (evt.bodyA === ship && evt.bodyB === pad) ||
      (evt.bodyB === ship && evt.bodyA === pad);

    if (isShipPad) {
      if (evt.relativeSpeed < 145 && Math.abs(ship.angle) < 0.45) {
        game.status = 'won';
        game.score += 500 + Math.round(fuel * 5);
        game.hudMessage = \`Safe landing at \${Math.round(evt.relativeSpeed)} px/s · Press R\`;
      } else {
        game.status = 'lost';
        game.hudMessage = \`Impact speed \${Math.round(evt.relativeSpeed)} px/s (limit 145)\`;
      }
    } else if (
      (evt.bodyA === ship || evt.bodyB === ship) &&
      evt.relativeSpeed > 280
    ) {
      game.status = 'lost';
      game.hudMessage = \`Crashed at \${Math.round(evt.relativeSpeed)} px/s · Press R\`;
    }
  });

  return { world, game };
}`,
    build: () => {
      const world = new alpha.World({
        width: 900,
        height: 540,
        gravity: { x: 0, y: 175 },
      });

      const pad = world.addRigidBody({
        id: 'landing_pad',
        label: 'Landing Pad',
        shape: 'box',
        position: { x: 740, y: 500 },
        width: 140,
        height: 20,
        isStatic: true,
        friction: 0.9,
        color: '#10B981',
      });

      world.addRigidBody({
        id: 'ridge',
        label: 'Lunar Ridge',
        shape: 'box',
        position: { x: 450, y: 410 },
        width: 44,
        height: 240,
        isStatic: true,
        color: '#475569',
      });

      world.addForceField({
        label: 'Jet Stream',
        type: 'directional',
        position: { x: 450, y: 170 },
        radius: 170,
        strength: 125,
        direction: { x: -1, y: -0.15 },
        falloff: 1,
      });

      const ship = world.addRigidBody({
        id: 'player_ship',
        label: 'Lander',
        shape: 'polygon',
        position: { x: 140, y: 130 },
        vertices: [
          { x: 0, y: -22 },
          { x: 20, y: 16 },
          { x: -20, y: 16 },
        ],
        mass: 3.2,
        friction: 0.6,
        restitution: 0.15,
        angularDamping: 1.8,
        color: '#38BDF8',
      });

      const cargo = world.addRigidBody({
        id: 'cargo_pod',
        label: 'Cargo Pod',
        shape: 'circle',
        position: { x: 140, y: 200 },
        radius: 14,
        mass: 1.4,
        restitution: 0.35,
        color: '#F59E0B',
      });

      world.addJoint({
        type: 'spring',
        bodyA: ship,
        bodyB: cargo,
        localAnchorA: { x: 0, y: 14 },
        length: 58,
        stiffness: 240,
        damping: 12,
        color: '#94A3B8',
      });

      let fuel = 100;

      const game = new alpha.AlphaGame(world, {
        title: 'Lunar Cargo Lander',
        subtitle: 'Land upright on the green pad with speed < 145',
        controlsHint: 'W/Up or Hold Top: Thrust · A/D or Hold Left/Right: Rotate · R: Reset',
        onKeyDown(ev) {
          if (ev.key === 'r' || ev.key === 'R') {
            ev.game.reset();
          }
        },
        onPointerDown(ev) {
          if (ev.game.status === 'won' || ev.game.status === 'lost') {
            ev.game.reset();
          }
        },
        onUpdate(dt, input, g) {
          if (g.status !== 'playing') return;

          const thrustPower = 1150;
          const rotTorque = 16500;

          const touchPt = input.touches[0]?.position ?? (input.pointerDown ? input.pointer : null);
          const pointerThrust = input.pointerDown || input.touches.length > 0;
          const touchLeft = Boolean(touchPt && pointerThrust && touchPt.x < 300);
          const touchRight = Boolean(touchPt && pointerThrust && touchPt.x > 600);

          if ((input.isKeyDown('w') || input.isKeyDown('ArrowUp') || pointerThrust) && fuel > 0) {
            const upAngle = ship.angle - Math.PI / 2;
            const dir = new alpha.Vec2(Math.cos(upAngle), Math.sin(upAngle));
            ship.applyForce(alpha.Vec2.scale(dir, thrustPower));
            fuel = Math.max(0, fuel - dt * 11);

            const exhaustOrigin = ship.localToWorld({ x: 0, y: 20 });
            world.particles.spawnBurst(exhaustOrigin, 2, {
              baseAngle: ship.angle + Math.PI / 2,
              spreadAngle: 0.45,
              speedMin: 110,
              speedMax: 210,
              radius: 3.5,
              life: 0.35,
              color: '#F59E0B',
            });
          }

          if (input.isKeyDown('a') || input.isKeyDown('ArrowLeft') || touchLeft) {
            ship.applyTorque(-rotTorque);
          }
          if (input.isKeyDown('d') || input.isKeyDown('ArrowRight') || touchRight) {
            ship.applyTorque(rotTorque);
          }
          g.state.fuel = Math.round(fuel);
          g.state.speed = Math.round(ship.velocity.len());
        },
        onRender(ctx, g) {
          ctx.save();
          ctx.fillStyle = '#E2E8F0';
          ctx.font = '600 13px "JetBrains Mono", monospace';
          ctx.fillText(
            `FUEL: ${g.state.fuel ?? 100}%   SPEED: ${g.state.speed ?? 0} px/s   SCORE: ${g.score}`,
            20,
            46
          );
          if (g.status === 'won' || g.status === 'lost') {
            ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
            ctx.fillRect(240, 195, 420, 110);
            ctx.strokeStyle = g.status === 'won' ? '#10B981' : '#FB7185';
            ctx.lineWidth = 2;
            ctx.strokeRect(240, 195, 420, 110);
            ctx.fillStyle = g.status === 'won' ? '#34D399' : '#FDA4AF';
            ctx.font = '700 22px "Outfit", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(
              g.status === 'won' ? 'TOUCHDOWN CONFIRMED' : 'HARD IMPACT — HULL BREACH',
              450,
              240
            );
            ctx.fillStyle = '#CBD5E1';
            ctx.font = '500 13px "JetBrains Mono", monospace';
            ctx.fillText(g.hudMessage || 'Press R or Tap to launch next mission', 450, 272);
          }
          ctx.restore();
        },
        onReset(g) {
          fuel = 100;
          ship.position.set(140, 130);
          ship.velocity.set(0, 0);
          ship.angle = 0;
          ship.angularVelocity = 0;
          cargo.position.set(140, 200);
          cargo.velocity.set(0, 0);
          ship.updateGeometry();
          cargo.updateGeometry();
          g.status = 'playing';
          g.hudMessage = '';
        },
      });

      world.onCollision((evt) => {
        if (game.status !== 'playing') return;
        const isShipPad =
          (evt.bodyA === ship && evt.bodyB === pad) ||
          (evt.bodyB === ship && evt.bodyA === pad);

        if (isShipPad) {
          if (evt.relativeSpeed < 145 && Math.abs(ship.angle) < 0.45) {
            game.status = 'won';
            game.score += 500 + Math.round(fuel * 5);
            game.hudMessage = `Safe landing at ${Math.round(evt.relativeSpeed)} px/s · Press R`;
          } else {
            game.status = 'lost';
            game.hudMessage = `Impact speed ${Math.round(evt.relativeSpeed)} px/s (limit 145)`;
          }
        } else if ((evt.bodyA === ship || evt.bodyB === ship) && evt.relativeSpeed > 280) {
          game.status = 'lost';
          game.hudMessage = `Crashed at ${Math.round(evt.relativeSpeed)} px/s · Press R`;
        }
      });

      return { world, game };
    },
  },
  {
    id: 'custom_laws_cosmos',
    name: 'Orbital Gravity & Vortex Laws',
    category: 'laws',
    summary:
      'Disables downward gravity, activates Newtonian N-Body orbital gravity, adds a vortex field, orbiting planets, a soft-body comet, and a particle ring.',
    code: `import { World, createLaw } from 'alpha';

export function build() {
  const world = new World({
    width: 900,
    height: 540,
    gravity: { x: 0, y: 0 },
  });

  // Switch gravity laws: disable flat gravity, enable Newtonian N-Body orbital gravity
  world.setLawEnabled('gravity', false);
  world.setLawEnabled('orbital_gravity', true);
  const orbital = world.getLaw('orbital_gravity');
  if (orbital?.params) {
    orbital.params.G = 28000;
  }

  // Central Star
  world.addRigidBody({
    label: 'Central Star',
    shape: 'circle',
    position: { x: 450, y: 270 },
    radius: 34,
    isStatic: true,
    color: '#F59E0B',
    userData: { orbitalMass: 240 },
  });

  // Swirling accretion vortex
  world.addForceField({
    label: 'Accretion Vortex',
    type: 'vortex',
    position: { x: 450, y: 270 },
    radius: 260,
    strength: 120,
    falloff: 1,
  });

  // Orbiting Planets
  world.addRigidBody({
    label: 'Inner Planet',
    shape: 'circle',
    position: { x: 450, y: 135 },
    velocity: { x: 215, y: 0 },
    radius: 14,
    mass: 2.2,
    restitution: 0.85,
    color: '#38BDF8',
  });

  world.addRigidBody({
    label: 'Heavy Planet',
    shape: 'box',
    position: { x: 450, y: 455 },
    velocity: { x: -185, y: 0 },
    width: 28,
    height: 28,
    mass: 6.5,
    restitution: 0.7,
    color: '#818CF8',
  });

  // Deformable Soft-Body Comet
  const comet = world.addSoftBody({
    mode: 'blob',
    label: 'Soft Comet',
    position: { x: 210, y: 270 },
    radius: 26,
    segments: 12,
    pressure: 140,
    stiffness: 380,
    color: '#34D399',
    strokeColor: '#A7F3D0',
  });
  for (const node of comet.nodes) {
    node.velocity.set(0, -175);
  }

  // Particle Ring
  for (let i = 0; i < 45; i++) {
    const angle = (i / 45) * Math.PI * 2;
    const r = 175 + (i % 3) * 14;
    const speed = 190;
    world.particles.spawn({
      position: { x: 450 + Math.cos(angle) * r, y: 270 + Math.sin(angle) * r },
      velocity: { x: -Math.sin(angle) * speed, y: Math.cos(angle) * speed },
      radius: 3.5,
      color: '#BAE6FD',
    });
  }

  // Custom Law: Periodic Solar Pulse
  world.addLaw(
    createLaw({
      id: 'solar_pulse',
      name: 'Solar Radiation Pulse',
      enabled: true,
      priority: 45,
      applyForces(ctx) {
        const pulse = Math.max(0, Math.sin(ctx.time * 2.5));
        if (pulse < 0.85) return;
        for (const p of ctx.particles.particles) {
          const dx = p.position.x - 450;
          const dy = p.position.y - 270;
          const dist = Math.max(20, Math.hypot(dx, dy));
          p.force.x += (dx / dist) * 90 * p.mass;
          p.force.y += (dy / dist) * 90 * p.mass;
        }
      },
    })
  );

  return world;
}`,
    build: () => {
      const world = new alpha.World({
        width: 900,
        height: 540,
        gravity: { x: 0, y: 0 },
      });

      world.setLawEnabled('gravity', false);
      world.setLawEnabled('orbital_gravity', true);
      const orbital = world.getLaw('orbital_gravity');
      if (orbital?.params) {
        orbital.params.G = 28000;
      }

      world.addRigidBody({
        label: 'Central Star',
        shape: 'circle',
        position: { x: 450, y: 270 },
        radius: 34,
        isStatic: true,
        color: '#F59E0B',
        userData: { orbitalMass: 240 },
      });

      world.addForceField({
        label: 'Accretion Vortex',
        type: 'vortex',
        position: { x: 450, y: 270 },
        radius: 260,
        strength: 120,
        falloff: 1,
      });

      world.addRigidBody({
        label: 'Inner Planet',
        shape: 'circle',
        position: { x: 450, y: 135 },
        velocity: { x: 215, y: 0 },
        radius: 14,
        mass: 2.2,
        restitution: 0.85,
        color: '#38BDF8',
      });

      world.addRigidBody({
        label: 'Heavy Planet',
        shape: 'box',
        position: { x: 450, y: 455 },
        velocity: { x: -185, y: 0 },
        width: 28,
        height: 28,
        mass: 6.5,
        restitution: 0.7,
        color: '#818CF8',
      });

      const comet = world.addSoftBody({
        mode: 'blob',
        label: 'Soft Comet',
        position: { x: 210, y: 270 },
        radius: 26,
        segments: 12,
        pressure: 140,
        stiffness: 380,
        color: '#34D399',
        strokeColor: '#A7F3D0',
      });
      for (const node of comet.nodes) {
        node.velocity.set(0, -175);
      }

      for (let i = 0; i < 45; i++) {
        const angle = (i / 45) * Math.PI * 2;
        const r = 175 + (i % 3) * 14;
        const speed = 190;
        world.particles.spawn({
          position: { x: 450 + Math.cos(angle) * r, y: 270 + Math.sin(angle) * r },
          velocity: { x: -Math.sin(angle) * speed, y: Math.cos(angle) * speed },
          radius: 3.5,
          color: '#BAE6FD',
        });
      }

      world.addLaw(
        alpha.createLaw({
          id: 'solar_pulse',
          name: 'Solar Radiation Pulse',
          enabled: true,
          priority: 45,
          applyForces(ctx) {
            const pulse = Math.max(0, Math.sin(ctx.time * 2.5));
            if (pulse < 0.85) return;
            for (const p of ctx.particles.particles) {
              const dx = p.position.x - 450;
              const dy = p.position.y - 270;
              const dist = Math.max(20, Math.hypot(dx, dy));
              p.force.x += (dx / dist) * 90 * p.mass;
              p.force.y += (dy / dist) * 90 * p.mass;
            }
          },
        })
      );

      return { world };
    },
  },
  {
    id: 'hydrostatic_tank',
    name: 'Hydrostatic Pressure & Buoyancy',
    category: 'laws',
    summary:
      'Simulates Archimedes buoyancy, fluid viscosity, and horizontal water currents across low-density floats, heavy blocks, and pressurized soft-body balloons.',
    code: `import { World } from 'alpha';

export function build() {
  const world = new World({
    width: 900,
    height: 540,
    gravity: { x: 0, y: 440 },
  });

  // Water tank with density 1.35 and subtle rightward current
  world.addFluidRegion({
    label: 'Hydrostatic Tank',
    x: 40,
    y: 230,
    width: 820,
    height: 290,
    density: 1.35,
    viscosity: 2.2,
    flowVelocity: { x: 18, y: 0 },
    pressureScale: 1.0,
  });

  // Buoyant Wood Boxes (density 0.45 < 1.35 -> floats!)
  for (let i = 0; i < 3; i++) {
    world.addRigidBody({
      label: \`Wood Crate \${i + 1}\`,
      shape: 'box',
      position: { x: 180 + i * 110, y: 120 },
      width: 48,
      height: 48,
      density: 0.45,
      color: '#F59E0B',
    });
  }

  // Heavy Steel Sphere (density 2.8 > 1.35 -> sinks!)
  world.addRigidBody({
    label: 'Steel Sphere',
    shape: 'circle',
    position: { x: 520, y: 110 },
    radius: 28,
    density: 2.8,
    color: '#94A3B8',
  });

  // Pressurized Soft-Body Balloons submerged at bottom -> rise via buoyancy
  world.addSoftBody({
    mode: 'blob',
    label: 'Submerged Air Bubble',
    position: { x: 690, y: 430 },
    radius: 42,
    segments: 16,
    nodeMass: 0.25,
    pressure: 240,
    stiffness: 400,
    color: '#38BDF8',
    strokeColor: '#BAE6FD',
  });

  return world;
}`,
    build: () => {
      const world = new alpha.World({
        width: 900,
        height: 540,
        gravity: { x: 0, y: 440 },
      });

      world.addFluidRegion({
        label: 'Hydrostatic Tank',
        x: 40,
        y: 230,
        width: 820,
        height: 290,
        density: 1.35,
        viscosity: 2.2,
        flowVelocity: { x: 18, y: 0 },
        pressureScale: 1.0,
      });

      for (let i = 0; i < 3; i++) {
        world.addRigidBody({
          label: `Wood Crate ${i + 1}`,
          shape: 'box',
          position: { x: 180 + i * 110, y: 120 },
          width: 48,
          height: 48,
          density: 0.45,
          color: '#F59E0B',
        });
      }

      world.addRigidBody({
        label: 'Steel Sphere',
        shape: 'circle',
        position: { x: 520, y: 110 },
        radius: 28,
        density: 2.8,
        color: '#94A3B8',
      });

      world.addSoftBody({
        mode: 'blob',
        label: 'Submerged Air Bubble',
        position: { x: 690, y: 430 },
        radius: 42,
        segments: 16,
        nodeMass: 0.25,
        pressure: 240,
        stiffness: 400,
        color: '#38BDF8',
        strokeColor: '#BAE6FD',
      });

      return { world };
    },
  },
  {
    id: 'multi_window_chambers',
    name: 'Custom Windows & Portal Laws',
    category: 'windows',
    summary:
      'Constructs two independent AlphaWindows with distinct boundary modes (Solid Bounce vs Toroidal Portal Wrap) and per-window gravity laws.',
    code: `import { World } from 'alpha';

export function build() {
  const world = new World({
    enableDefaultWindow: false,
    gravity: { x: 0, y: 480 },
  });

  // Chamber A: Solid high-restitution walls, standard downward gravity
  const winA = world.addWindow({
    id: 'chamber_a',
    title: 'Chamber A · Solid High-Bounce',
    x: 20,
    y: 20,
    width: 415,
    height: 500,
    wallMode: 'solid',
    wallRestitution: 0.88,
    borderColor: 'rgba(56, 189, 248, 0.5)',
  });

  // Chamber B: Toroidal Portal Wrap walls, inverted weak gravity
  const winB = world.addWindow({
    id: 'chamber_b',
    title: 'Chamber B · Portal Wrap + Inverted G',
    x: 465,
    y: 20,
    width: 415,
    height: 500,
    wallMode: 'wrap',
    gravityOverride: { x: 40, y: -140 },
    borderColor: 'rgba(245, 158, 11, 0.5)',
  });

  // Populate Chamber A
  world.addSoftBody({
    mode: 'blob',
    position: { x: 220, y: 150 },
    radius: 44,
    segments: 16,
    pressure: 210,
    windowId: winA.id,
    color: '#38BDF8',
    strokeColor: '#BAE6FD',
  });

  for (let i = 0; i < 4; i++) {
    world.addRigidBody({
      shape: i % 2 === 0 ? 'box' : 'circle',
      position: { x: 110 + i * 70, y: 90 },
      velocity: { x: (i - 1.5) * 90, y: 0 },
      width: 38,
      height: 38,
      radius: 20,
      restitution: 0.85,
      windowId: winA.id,
      color: '#818CF8',
    });
  }

  // Populate Chamber B
  world.addSoftBody({
    mode: 'grid',
    position: { x: 670, y: 310 },
    cols: 4,
    rows: 4,
    spacing: 22,
    windowId: winB.id,
    color: '#F59E0B',
    strokeColor: '#FDE68A',
  });

  for (let i = 0; i < 4; i++) {
    world.addRigidBody({
      shape: 'circle',
      position: { x: 560 + i * 65, y: 400 },
      velocity: { x: 60, y: -90 },
      radius: 20,
      restitution: 0.75,
      windowId: winB.id,
      color: '#10B981',
    });
  }

  return world;
}`,
    build: () => {
      const world = new alpha.World({
        enableDefaultWindow: false,
        gravity: { x: 0, y: 480 },
      });

      const winA = world.addWindow({
        id: 'chamber_a',
        title: 'Chamber A · Solid High-Bounce',
        x: 20,
        y: 20,
        width: 415,
        height: 500,
        wallMode: 'solid',
        wallRestitution: 0.88,
        borderColor: 'rgba(56, 189, 248, 0.5)',
      });

      const winB = world.addWindow({
        id: 'chamber_b',
        title: 'Chamber B · Portal Wrap + Inverted G',
        x: 465,
        y: 20,
        width: 415,
        height: 500,
        wallMode: 'wrap',
        gravityOverride: { x: 40, y: -140 },
        borderColor: 'rgba(245, 158, 11, 0.5)',
      });

      world.addSoftBody({
        mode: 'blob',
        position: { x: 220, y: 150 },
        radius: 44,
        segments: 16,
        pressure: 210,
        windowId: winA.id,
        color: '#38BDF8',
        strokeColor: '#BAE6FD',
      });

      for (let i = 0; i < 4; i++) {
        world.addRigidBody({
          shape: i % 2 === 0 ? 'box' : 'circle',
          position: { x: 110 + i * 70, y: 90 },
          velocity: { x: (i - 1.5) * 90, y: 0 },
          width: 38,
          height: 38,
          radius: 20,
          restitution: 0.85,
          windowId: winA.id,
          color: '#818CF8',
        });
      }

      world.addSoftBody({
        mode: 'grid',
        position: { x: 670, y: 310 },
        cols: 4,
        rows: 4,
        spacing: 22,
        windowId: winB.id,
        color: '#F59E0B',
        strokeColor: '#FDE68A',
      });

      for (let i = 0; i < 4; i++) {
        world.addRigidBody({
          shape: 'circle',
          position: { x: 560 + i * 65, y: 400 },
          velocity: { x: 60, y: -90 },
          radius: 20,
          restitution: 0.75,
          windowId: winB.id,
          color: '#10B981',
        });
      }

      return { world };
    },
  },
  {
    id: 'flappy_bird_game',
    name: 'Mini 2D Game: Flappy Aviator (Ink & Bones)',
    category: 'game',
    summary:
      'Arcade Flappy Bird animated with the @sero-ai/ink-and-bones skeletal puppet framework: articulated wing/tail/beak rig, Verlet aviator scarf, programmable repeat-count flap clips, and fixTilt/clampTilt flight control.',
    code: `import {
  World,
  RigidBody,
  AlphaGame,
  Skeleton,
  Motion,
  Paint,
  hex,
  createAerodynamicPitchLaw,
  type CharacterSpec,
  type Part,
  type Pose,
  type Vec,
} from 'alpha';

function createAviatorBirdSpec(): CharacterSpec {
  const S = new Skeleton();
  // 56 x 44 @ 1x => 224 x 176 supersampled (4x)
  S.rootPos = [108, 92];
  S.bone('body', '', [0, 0], 90, 26); // +Y points EAST, +X points UP
  S.bone('tail', 'body', [0, -20], 172, 26); // streams WEST
  S.bone('head', 'body', [14, 16], 90, 28); // world 180 (+Y UP, -X EAST)
  S.bone('beak', 'head', [-16, 12], -90, 22); // world 90 (+Y EAST)
  S.bone('wing_far', 'body', [12, 4], 150, 28);
  S.bone('wing_near', 'body', [6, -2], 165, 32);
  S.chain('scarf', 'body', [8, -10], 6, 8, [-1100, 120], 750, 0.94, 0.25, 0.22, [0.35, -1]);

  const GOLD_LIGHT = hex('fef08a');
  const GOLD = hex('facc15');
  const GOLD_DARK = hex('ca8a04');
  const BELLY = hex('fde68a');
  const WING_LIGHT = hex('fef9c3');
  const WING_DARK = hex('a16207');
  const BEAK_LIGHT = hex('fb923c');
  const BEAK = hex('f97316');
  const BEAK_DARK = hex('c2410c');
  const SCARF_LIGHT = hex('7dd3fc');
  const SCARF = hex('0ea5e9');
  const SCARF_DARK = hex('0369a1');
  const EYE_WHITE = hex('f8fafc');
  const EYE_PUPIL = hex('0f172a');
  const INK = hex('151221');
  const SHADOW: readonly [number, number, number, number] = [0.03, 0.02, 0.1, 0.35];

  const bodyPaint = new Paint({ x: -24, y: -32, w: 50, h: 68 });
  bodyPaint.capsule([0, -18], [2, 18], 19, 17, GOLD);
  bodyPaint.disc([-5, 2], 13, BELLY);
  bodyPaint.tintToward([1, 0.4], GOLD_LIGHT, 3);
  bodyPaint.tintToward([-1, -0.3], GOLD_DARK, 3);

  const headPaint = new Paint({ x: -26, y: -6, w: 52, h: 52 });
  headPaint.disc([0, 14], 18, GOLD);
  headPaint.tintToward([0.5, 0.8], GOLD_LIGHT, 3);
  headPaint.tintToward([-0.4, -0.9], GOLD_DARK, 2.5);
  headPaint.disc([-9, 16], 7, EYE_WHITE);
  headPaint.disc([-11, 16], 3.2, EYE_PUPIL);

  const beakPaint = new Paint({ x: -12, y: -4, w: 24, h: 32 });
  beakPaint.capsule([2, 0], [0, 18], 7.5, 3, BEAK);
  beakPaint.tintToward([1, 0], BEAK_LIGHT, 2);
  beakPaint.tintToward([-1, 0], BEAK_DARK, 2);

  const tailPaint = new Paint({ x: -14, y: -4, w: 28, h: 38 });
  tailPaint.capsule([2, 0], [4, 24], 7.5, 4, GOLD_DARK);
  tailPaint.capsule([-3, 2], [-4, 22], 6.5, 3.5, GOLD);

  const wingPaint = (far: boolean) => {
    const p = new Paint({ x: -14, y: -6, w: 28, h: 46 });
    p.capsule([0, 0], [0, 28], 10.5, 6.5, far ? WING_DARK : GOLD);
    p.tintToward([1, 0.2], far ? GOLD_DARK : WING_LIGHT, 2.5);
    p.tintToward([-1, -0.4], WING_DARK, 2.5);
    return p;
  };

  const parts: Part[] = [
    {
      name: 'scarf',
      chain: 'scarf',
      ramp: [SCARF_LIGHT, SCARF, SCARF_DARK],
      painter: (p: Paint, pts: readonly Vec[]) => {
        p.ribbon(pts, 5.5, 2.2, SCARF);
        p.tintToward([0, -1], SCARF_LIGHT, 1.8);
      },
    },
    { name: 'wing_far', bone: 'wing_far', ramp: [GOLD_DARK, WING_DARK], paint: wingPaint(true) },
    { name: 'tail', bone: 'tail', ramp: [GOLD, GOLD_DARK], paint: tailPaint },
    { name: 'body', bone: 'body', ramp: [GOLD_LIGHT, GOLD, GOLD_DARK, BELLY], paint: bodyPaint },
    { name: 'head', bone: 'head', ramp: [GOLD_LIGHT, GOLD, GOLD_DARK, EYE_WHITE, EYE_PUPIL], paint: headPaint },
    { name: 'beak', bone: 'beak', ramp: [BEAK_LIGHT, BEAK, BEAK_DARK], paint: beakPaint },
    { name: 'wing_near', bone: 'wing_near', ramp: [WING_LIGHT, GOLD, WING_DARK], paint: wingPaint(false) },
  ];

  // Hover loop (ready state)
  const hover = new Motion('hover', 0.6, true);
  hover.bakeFps = 16;
  hover.airborne = true;
  hover.wind = [-900, 0];
  hover.key('root_y', { 0: -3, 0.3: 3 });
  hover.key('wing_near', { 0: -38, 0.3: 42 });
  hover.key('wing_far', { 0: -28, 0.3: 32 });
  hover.key('tail', { 0: -8, 0.3: 10 });
  hover.key('head', { 0: -3, 0.3: 4 });

  // Snappy power flap (triggered N repeats on tap/Space)
  const flap = new Motion('flap', 0.24, true);
  flap.bakeFps = 24;
  flap.airborne = true;
  flap.wind = [-2400, -350];
  flap.key('root_y', { 0: 3, 0.12: -5, 0.24: 2 });
  flap.key('wing_near', { 0: -78, 0.11: 86, 0.24: -78 });
  flap.key('wing_far', { 0: -64, 0.11: 72, 0.24: -64 });
  flap.key('tail', { 0: -14, 0.12: 20, 0.24: -14 });
  flap.key('beak', { 0: -8, 0.11: 10, 0.24: -8 });

  // Smooth aerodynamic glide between flaps
  const glide = new Motion('glide', 0.5, true);
  glide.bakeFps = 12;
  glide.airborne = true;
  glide.wind = [-1500, 0];
  glide.key('wing_near', { 0: -22, 0.25: -10 });
  glide.key('wing_far', { 0: -16, 0.25: -6 });
  glide.key('tail', { 0: 6, 0.25: -4 });

  // Steep dive when falling fast
  const dive = new Motion('dive', 0.4, true);
  dive.bakeFps = 12;
  dive.airborne = true;
  dive.wind = [-1800, -900];
  dive.key('wing_near', { 0: -52, 0.2: -42 });
  dive.key('wing_far', { 0: -44, 0.2: -36 });
  dive.key('head', { 0: -10, 0.2: -6 });

  // One-shot crash pose
  const crash = new Motion('crash', 0.4, false);
  crash.bakeFps = 15;
  crash.airborne = true;
  crash.key('wing_near', { 0: 45, 0.2: 85, 0.4: 65 });
  crash.key('head', { 0: 15, 0.25: 25, 0.4: 20 });
  crash.key('beak', { 0: 12, 0.25: 18, 0.4: 15 });

  const clips = new Map<string, Motion>([
    ['hover', hover],
    ['flap', flap],
    ['glide', glide],
    ['dive', dive],
    ['crash', crash],
  ]);

  return {
    canvasW: 56,
    canvasH: 44,
    groundRow: 38,
    minFill: 0.45,
    skeleton: S,
    parts,
    clips,
    grade: { ink: INK, shadow: SHADOW, emissiveLone: [EYE_WHITE, EYE_PUPIL] },
    restPose: (): Pose => ({ deg: {} }),
  };
}

export function build() {
  const world = new World({
    width: 900,
    height: 540,
    gravity: { x: 0, y: 720 },
    enableDefaultWindow: true,
  });

  world.addLaw(createAerodynamicPitchLaw(5.5, 0.35, 10));

  // Ground barrier
  world.addRigidBody({
    id: 'ground',
    label: 'Ground Barrier',
    shape: 'box',
    position: { x: 450, y: 520 },
    width: 920,
    height: 44,
    isStatic: true,
    friction: 0.8,
    restitution: 0.2,
    color: '#15803D',
  });

  // Player Bird Rigid Body (physics collider)
  const bird = world.addRigidBody({
    id: 'player_bird',
    label: 'Aviator Bird',
    shape: 'circle',
    position: { x: 220, y: 240 },
    radius: 17,
    density: 1.0,
    gravityScale: 0,
    friction: 0.2,
    restitution: 0.15,
    color: '#FACC15',
    strokeColor: '#CA8A04',
    userData: { role: 'player_bird' },
  });

  // Attach @sero-ai/ink-and-bones animated puppet rig to the bird body
  const birdPuppet = world.attachPuppet(bird, createAviatorBirdSpec(), {
    id: 'aviator_bird_puppet',
    name: 'Aviator Bird (Ink & Bones)',
    initialClip: 'hover',
    scale: 1.15,
    hideBodyShape: true,
    tiltClampDeg: [-35, 70],
  });
  birdPuppet.play('hover', { repeat: Infinity });
  birdPuppet.fixTilt(0, { unit: 'deg' });

  interface PipePair {
    id: string;
    top: RigidBody;
    bottom: RigidBody;
    sensor: RigidBody;
    x: number;
    gapY: number;
    passed: boolean;
  }

  let pipes: PipePair[] = [];
  let spawnTimer = 0;
  let highScore = 0;

  function spawnPipePair(x: number) {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    const gapSize = 150;
    const gapY = 150 + Math.random() * 200;
    const pipeWidth = 62;

    const topHeight = Math.max(24, gapY - gapSize / 2);
    const bottomHeight = Math.max(24, 500 - (gapY + gapSize / 2));

    const topPipe = world.addRigidBody({
      id: 'pipe_top_' + id,
      shape: 'box',
      position: { x, y: topHeight / 2 },
      width: pipeWidth,
      height: topHeight,
      isStatic: true,
      color: '#22C55E',
      strokeColor: '#15803D',
      userData: { role: 'pipe' },
    });

    const bottomPipe = world.addRigidBody({
      id: 'pipe_bot_' + id,
      shape: 'box',
      position: { x, y: 500 - bottomHeight / 2 },
      width: pipeWidth,
      height: bottomHeight,
      isStatic: true,
      color: '#22C55E',
      strokeColor: '#15803D',
      userData: { role: 'pipe' },
    });

    const sensor = world.addRigidBody({
      id: 'sensor_' + id,
      shape: 'box',
      position: { x, y: gapY },
      width: 16,
      height: gapSize,
      isStatic: true,
      isSensor: true,
      color: 'transparent',
      userData: { role: 'score_sensor', pipeId: id },
    });

    pipes.push({ id, top: topPipe, bottom: bottomPipe, sensor, x, gapY, passed: false });
  }

  spawnPipePair(640);
  spawnPipePair(940);

  function triggerFlap(g: AlphaGame) {
    if (g.status === 'lost') {
      g.reset();
      return;
    }
    if (g.status === 'ready') {
      g.status = 'playing';
      bird.gravityScale = 1;
      birdPuppet.releaseTilt();
    }
    if (g.status !== 'playing') return;

    bird.wakeUp();
    bird.velocity.y = -305;

    // Programmable Ink & Bones animation: play 2 rapid flaps, then fall back to glide,
    // and fix upward tilt to -24° for 0.16s before aerodynamic pitch resumes.
    birdPuppet.play('flap', { repeat: 2, speed: 1.25, fallbackClip: 'glide' });
    birdPuppet.fixTilt(-24, { unit: 'deg', duration: 0.16 });

    for (let i = 0; i < 4; i++) {
      world.particles.spawn({
        position: { x: bird.position.x - 14, y: bird.position.y + (Math.random() - 0.5) * 8 },
        velocity: { x: -70 - Math.random() * 40, y: (Math.random() - 0.5) * 60 },
        color: '#FEF08A',
        radius: 3.5,
        life: 0.35,
      });
    }
  }

  const game = new AlphaGame(world, {
    title: 'Flappy Aviator (Ink & Bones Rig)',
    subtitle: 'Tap Screen or Press Space to Flap',
    controlsHint: 'Space / Up / W / Tap Screen to Flap · R to Restart · Open Rig tab to script animations',
    initialStatus: 'ready',
    onKeyDown(ev) {
      if (ev.repeat) return;
      if (ev.key === 'r' || ev.key === 'R') {
        ev.game.reset();
        return;
      }
      if (
        ev.key === ' ' ||
        ev.code === 'Space' ||
        ev.key === 'ArrowUp' ||
        ev.key === 'w' ||
        ev.key === 'W'
      ) {
        triggerFlap(ev.game);
      }
    },
    onPointerDown(ev) {
      triggerFlap(ev.game);
    },
    onUpdate(dt, _input, g) {
      if (g.status === 'ready') {
        bird.position.y = 240 + Math.sin(world.time * 4.5) * 8;
        bird.velocity.set(0, 0);
        bird.updateGeometry();
        return;
      }

      if (g.status !== 'playing') return;

      // Switch to dive clip when falling steeply after flap repeats finish
      if (bird.velocity.y > 230 && birdPuppet.activeClipName === 'glide') {
        birdPuppet.play('dive', { repeat: Infinity });
      }

      const scrollSpeed = 140;
      for (let i = pipes.length - 1; i >= 0; i--) {
        const p = pipes[i];
        p.x -= scrollSpeed * dt;
        p.top.position.x = p.x;
        p.bottom.position.x = p.x;
        p.sensor.position.x = p.x;
        p.top.updateGeometry();
        p.bottom.updateGeometry();
        p.sensor.updateGeometry();

        if (!p.passed && p.x < bird.position.x) {
          p.passed = true;
          g.score += 1;
          if (g.score > highScore) highScore = g.score;
        }

        if (p.x < -80) {
          world.removeRigidBody(p.top.id);
          world.removeRigidBody(p.bottom.id);
          world.removeRigidBody(p.sensor.id);
          pipes.splice(i, 1);
        }
      }

      spawnTimer += dt;
      if (spawnTimer >= 1.9) {
        spawnTimer = 0;
        spawnPipePair(940);
      }

      if (bird.position.y < 14) {
        bird.position.y = 14;
        bird.velocity.y = 20;
      }
      if (bird.position.y > 485) {
        g.status = 'lost';
        g.hudMessage = 'Crashed into the ground!';
        birdPuppet.play('crash', { repeat: 1 });
        birdPuppet.fixTilt(72, { unit: 'deg' });
      }
    },
    onRender(ctx, g) {
      ctx.save();

      ctx.textAlign = 'center';
      ctx.font = '800 44px "Outfit", sans-serif';
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillText(String(g.score), 452, 62);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(String(g.score), 450, 60);

      ctx.font = '600 13px "JetBrains Mono", monospace';
      ctx.fillStyle = '#94A3B8';
      ctx.fillText(\`BEST: \${highScore}\`, 450, 84);

      ctx.fillStyle = '#16A34A';
      ctx.strokeStyle = '#14532D';
      ctx.lineWidth = 2;
      for (const p of pipes) {
        const topLipY = p.gapY - 150 / 2 - 20;
        ctx.fillRect(p.x - 34, topLipY, 68, 20);
        ctx.strokeRect(p.x - 34, topLipY, 68, 20);

        const botLipY = p.gapY + 150 / 2;
        ctx.fillRect(p.x - 34, botLipY, 68, 20);
        ctx.strokeRect(p.x - 34, botLipY, 68, 20);
      }

      if (g.status === 'ready') {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.fillRect(265, 190, 370, 84);
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(265, 190, 370, 84);
        ctx.fillStyle = '#FACC15';
        ctx.font = '700 20px "Outfit", sans-serif';
        ctx.fillText('READY TO FLY', 450, 224);
        ctx.fillStyle = '#E2E8F0';
        ctx.font = '500 13px "JetBrains Mono", monospace';
        ctx.fillText('TAP SCREEN OR PRESS SPACE TO FLAP', 450, 252);
      } else if (g.status === 'lost') {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        ctx.fillRect(250, 160, 400, 210);
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 2;
        ctx.strokeRect(250, 160, 400, 210);

        ctx.fillStyle = '#F87171';
        ctx.font = '800 28px "Outfit", sans-serif';
        ctx.fillText('GAME OVER', 450, 205);

        ctx.fillStyle = '#E2E8F0';
        ctx.font = '700 18px "Outfit", sans-serif';
        ctx.fillText(\`SCORE: \${g.score}   |   BEST: \${highScore}\`, 450, 246);

        let medal = 'Participant';
        let medalColor = '#94A3B8';
        if (g.score >= 25) { medal = 'Gold Aviator'; medalColor = '#FACC15'; }
        else if (g.score >= 12) { medal = 'Silver Wing'; medalColor = '#E2E8F0'; }
        else if (g.score >= 5) { medal = 'Bronze Feather'; medalColor = '#D97706'; }

        ctx.fillStyle = medalColor;
        ctx.font = '600 15px "JetBrains Mono", monospace';
        ctx.fillText(\`Medal: \${medal}\`, 450, 282);

        ctx.fillStyle = '#38BDF8';
        ctx.font = '500 13px "JetBrains Mono", monospace';
        ctx.fillText('TAP SCREEN OR PRESS SPACE TO RETRY', 450, 335);
      }

      ctx.restore();
    },
    onReset(g) {
      for (const p of pipes) {
        world.removeRigidBody(p.top.id);
        world.removeRigidBody(p.bottom.id);
        world.removeRigidBody(p.sensor.id);
      }
      pipes = [];
      spawnTimer = 0;
      bird.position.set(220, 240);
      bird.velocity.set(0, 0);
      bird.angle = 0;
      bird.angularVelocity = 0;
      bird.gravityScale = 0;
      bird.updateGeometry();

      birdPuppet.play('hover', { repeat: Infinity });
      birdPuppet.fixTilt(0, { unit: 'deg' });

      spawnPipePair(640);
      spawnPipePair(940);

      g.score = 0;
      g.status = 'ready';
      g.hudMessage = '';
    },
  });

  world.onSensorEnter((evt) => {
    if (game.status !== 'playing') return;
    if (evt.visitorBody !== bird) return;
    const pipe = pipes.find((p) => p.sensor === evt.sensorBody);
    if (pipe && !pipe.passed) {
      pipe.passed = true;
      game.score += 1;
      if (game.score > highScore) highScore = game.score;
      world.particles.burst({
        position: { x: bird.position.x + 12, y: bird.position.y },
        count: 10,
        speed: 120,
        color: '#38BDF8',
        life: 0.4,
      });
    }
  });

  world.onCollision((evt) => {
    if (game.status !== 'playing') return;
    const isBird = evt.bodyA === bird || evt.bodyB === bird;
    if (!isBird) return;

    const other = evt.bodyA === bird ? evt.bodyB : evt.bodyA;
    if (!other || other.isSensor) return;

    game.status = 'lost';
    birdPuppet.play('crash', { repeat: 1 });
    birdPuppet.fixTilt(72, { unit: 'deg' });
    world.particles.burst({
      position: { x: bird.position.x, y: bird.position.y },
      count: 16,
      speed: 150,
      color: '#EF4444',
      life: 0.5,
    });
  });

  return { world, game };
}`,
    build() {
      const S = new alpha.Skeleton();
      S.rootPos = [108, 92];
      S.bone('body', '', [0, 0], 90, 26);
      S.bone('tail', 'body', [0, -20], 172, 26);
      S.bone('head', 'body', [14, 16], 90, 28);
      S.bone('beak', 'head', [-16, 12], -90, 22);
      S.bone('wing_far', 'body', [12, 4], 150, 28);
      S.bone('wing_near', 'body', [6, -2], 165, 32);
      S.chain('scarf', 'body', [8, -10], 6, 8, [-1100, 120], 750, 0.94, 0.25, 0.22, [0.35, -1]);

      const GOLD_LIGHT = alpha.hex('fef08a');
      const GOLD = alpha.hex('facc15');
      const GOLD_DARK = alpha.hex('ca8a04');
      const BELLY = alpha.hex('fde68a');
      const WING_LIGHT = alpha.hex('fef9c3');
      const WING_DARK = alpha.hex('a16207');
      const BEAK_LIGHT = alpha.hex('fb923c');
      const BEAK = alpha.hex('f97316');
      const BEAK_DARK = alpha.hex('c2410c');
      const SCARF_LIGHT = alpha.hex('7dd3fc');
      const SCARF = alpha.hex('0ea5e9');
      const SCARF_DARK = alpha.hex('0369a1');
      const EYE_WHITE = alpha.hex('f8fafc');
      const EYE_PUPIL = alpha.hex('0f172a');
      const INK = alpha.hex('151221');
      const SHADOW: readonly [number, number, number, number] = [0.03, 0.02, 0.1, 0.35];

      const bodyPaint = new alpha.Paint({ x: -24, y: -32, w: 50, h: 68 });
      bodyPaint.capsule([0, -18], [2, 18], 19, 17, GOLD);
      bodyPaint.disc([-5, 2], 13, BELLY);
      bodyPaint.tintToward([1, 0.4], GOLD_LIGHT, 3);
      bodyPaint.tintToward([-1, -0.3], GOLD_DARK, 3);

      const headPaint = new alpha.Paint({ x: -26, y: -6, w: 52, h: 52 });
      headPaint.disc([0, 14], 18, GOLD);
      headPaint.tintToward([0.5, 0.8], GOLD_LIGHT, 3);
      headPaint.tintToward([-0.4, -0.9], GOLD_DARK, 2.5);
      headPaint.disc([-9, 16], 7, EYE_WHITE);
      headPaint.disc([-11, 16], 3.2, EYE_PUPIL);

      const beakPaint = new alpha.Paint({ x: -12, y: -4, w: 24, h: 32 });
      beakPaint.capsule([2, 0], [0, 18], 7.5, 3, BEAK);
      beakPaint.tintToward([1, 0], BEAK_LIGHT, 2);
      beakPaint.tintToward([-1, 0], BEAK_DARK, 2);

      const tailPaint = new alpha.Paint({ x: -14, y: -4, w: 28, h: 38 });
      tailPaint.capsule([2, 0], [4, 24], 7.5, 4, GOLD_DARK);
      tailPaint.capsule([-3, 2], [-4, 22], 6.5, 3.5, GOLD);

      const wingPaint = (far: boolean) => {
        const p = new alpha.Paint({ x: -14, y: -6, w: 28, h: 46 });
        p.capsule([0, 0], [0, 28], 10.5, 6.5, far ? WING_DARK : GOLD);
        p.tintToward([1, 0.2], far ? GOLD_DARK : WING_LIGHT, 2.5);
        p.tintToward([-1, -0.4], WING_DARK, 2.5);
        return p;
      };

      const parts: alpha.Part[] = [
        {
          name: 'scarf',
          chain: 'scarf',
          ramp: [SCARF_LIGHT, SCARF, SCARF_DARK],
          painter: (p: alpha.Paint, pts: readonly alpha.Vec[]) => {
            p.ribbon(pts, 5.5, 2.2, SCARF);
            p.tintToward([0, -1], SCARF_LIGHT, 1.8);
          },
        },
        { name: 'wing_far', bone: 'wing_far', ramp: [GOLD_DARK, WING_DARK], paint: wingPaint(true) },
        { name: 'tail', bone: 'tail', ramp: [GOLD, GOLD_DARK], paint: tailPaint },
        { name: 'body', bone: 'body', ramp: [GOLD_LIGHT, GOLD, GOLD_DARK, BELLY], paint: bodyPaint },
        { name: 'head', bone: 'head', ramp: [GOLD_LIGHT, GOLD, GOLD_DARK, EYE_WHITE, EYE_PUPIL], paint: headPaint },
        { name: 'beak', bone: 'beak', ramp: [BEAK_LIGHT, BEAK, BEAK_DARK], paint: beakPaint },
        { name: 'wing_near', bone: 'wing_near', ramp: [WING_LIGHT, GOLD, WING_DARK], paint: wingPaint(false) },
      ];

      const hover = new alpha.Motion('hover', 0.6, true);
      hover.bakeFps = 16;
      hover.airborne = true;
      hover.wind = [-900, 0];
      hover.key('root_y', { 0: -3, 0.3: 3 });
      hover.key('wing_near', { 0: -38, 0.3: 42 });
      hover.key('wing_far', { 0: -28, 0.3: 32 });
      hover.key('tail', { 0: -8, 0.3: 10 });
      hover.key('head', { 0: -3, 0.3: 4 });

      const flap = new alpha.Motion('flap', 0.24, true);
      flap.bakeFps = 24;
      flap.airborne = true;
      flap.wind = [-2400, -350];
      flap.key('root_y', { 0: 3, 0.12: -5, 0.24: 2 });
      flap.key('wing_near', { 0: -78, 0.11: 86, 0.24: -78 });
      flap.key('wing_far', { 0: -64, 0.11: 72, 0.24: -64 });
      flap.key('tail', { 0: -14, 0.12: 20, 0.24: -14 });
      flap.key('beak', { 0: -8, 0.11: 10, 0.24: -8 });

      const glide = new alpha.Motion('glide', 0.5, true);
      glide.bakeFps = 12;
      glide.airborne = true;
      glide.wind = [-1500, 0];
      glide.key('wing_near', { 0: -22, 0.25: -10 });
      glide.key('wing_far', { 0: -16, 0.25: -6 });
      glide.key('tail', { 0: 6, 0.25: -4 });

      const dive = new alpha.Motion('dive', 0.4, true);
      dive.bakeFps = 12;
      dive.airborne = true;
      dive.wind = [-1800, -900];
      dive.key('wing_near', { 0: -52, 0.2: -42 });
      dive.key('wing_far', { 0: -44, 0.2: -36 });
      dive.key('head', { 0: -10, 0.2: -6 });

      const crash = new alpha.Motion('crash', 0.4, false);
      crash.bakeFps = 15;
      crash.airborne = true;
      crash.key('wing_near', { 0: 45, 0.2: 85, 0.4: 65 });
      crash.key('head', { 0: 15, 0.25: 25, 0.4: 20 });
      crash.key('beak', { 0: 12, 0.25: 18, 0.4: 15 });

      const clips = new Map<string, alpha.Motion>([
        ['hover', hover],
        ['flap', flap],
        ['glide', glide],
        ['dive', dive],
        ['crash', crash],
      ]);

      const birdSpec: alpha.CharacterSpec = {
        canvasW: 56,
        canvasH: 44,
        groundRow: 38,
        minFill: 0.45,
        skeleton: S,
        parts,
        clips,
        grade: { ink: INK, shadow: SHADOW, emissiveLone: [EYE_WHITE, EYE_PUPIL] },
        restPose: (): alpha.Pose => ({ deg: {} }),
      };

      const world = new alpha.World({
        width: 900,
        height: 540,
        gravity: { x: 0, y: 720 },
        enableDefaultWindow: true,
      });

      world.addLaw(alpha.createAerodynamicPitchLaw(5.5, 0.35, 10));

      world.addRigidBody({
        id: 'ground',
        label: 'Ground Barrier',
        shape: 'box',
        position: { x: 450, y: 520 },
        width: 920,
        height: 44,
        isStatic: true,
        friction: 0.8,
        restitution: 0.2,
        color: '#15803D',
      });

      const bird = world.addRigidBody({
        id: 'player_bird',
        label: 'Aviator Bird',
        shape: 'circle',
        position: { x: 220, y: 240 },
        radius: 17,
        density: 1.0,
        gravityScale: 0,
        friction: 0.2,
        restitution: 0.15,
        color: '#FACC15',
        strokeColor: '#CA8A04',
        userData: { role: 'player_bird' },
      });

      const birdPuppet = world.attachPuppet(bird, birdSpec, {
        id: 'aviator_bird_puppet',
        name: 'Aviator Bird (Ink & Bones)',
        initialClip: 'hover',
        scale: 1.15,
        hideBodyShape: true,
        tiltClampDeg: [-35, 70],
      });
      birdPuppet.play('hover', { repeat: Infinity });
      birdPuppet.fixTilt(0, { unit: 'deg' });

      interface PipePair {
        id: string;
        top: alpha.RigidBody;
        bottom: alpha.RigidBody;
        sensor: alpha.RigidBody;
        x: number;
        gapY: number;
        passed: boolean;
      }

      let pipes: PipePair[] = [];
      let spawnTimer = 0;
      let highScore = 0;

      function spawnPipePair(x: number) {
        const id = Date.now() + '_' + Math.random().toString(36).slice(2, 6);
        const gapSize = 150;
        const gapY = 150 + Math.random() * 200;
        const pipeWidth = 62;

        const topHeight = Math.max(24, gapY - gapSize / 2);
        const bottomHeight = Math.max(24, 500 - (gapY + gapSize / 2));

        const topPipe = world.addRigidBody({
          id: 'pipe_top_' + id,
          shape: 'box',
          position: { x, y: topHeight / 2 },
          width: pipeWidth,
          height: topHeight,
          isStatic: true,
          color: '#22C55E',
          strokeColor: '#15803D',
          userData: { role: 'pipe' },
        });

        const bottomPipe = world.addRigidBody({
          id: 'pipe_bot_' + id,
          shape: 'box',
          position: { x, y: 500 - bottomHeight / 2 },
          width: pipeWidth,
          height: bottomHeight,
          isStatic: true,
          color: '#22C55E',
          strokeColor: '#15803D',
          userData: { role: 'pipe' },
        });

        const sensor = world.addRigidBody({
          id: 'sensor_' + id,
          shape: 'box',
          position: { x, y: gapY },
          width: 16,
          height: gapSize,
          isStatic: true,
          isSensor: true,
          color: 'transparent',
          userData: { role: 'score_sensor', pipeId: id },
        });

        pipes.push({ id, top: topPipe, bottom: bottomPipe, sensor, x, gapY, passed: false });
      }

      spawnPipePair(640);
      spawnPipePair(940);

      function triggerFlap(g: alpha.AlphaGame) {
        if (g.status === 'lost') {
          g.reset();
          return;
        }
        if (g.status === 'ready') {
          g.status = 'playing';
          bird.gravityScale = 1;
          birdPuppet.releaseTilt();
        }
        if (g.status !== 'playing') return;

        bird.wakeUp();
        bird.velocity.y = -305;

        birdPuppet.play('flap', { repeat: 2, speed: 1.25, fallbackClip: 'glide' });
        birdPuppet.fixTilt(-24, { unit: 'deg', duration: 0.16 });

        for (let i = 0; i < 4; i++) {
          world.particles.spawn({
            position: { x: bird.position.x - 14, y: bird.position.y + (Math.random() - 0.5) * 8 },
            velocity: { x: -70 - Math.random() * 40, y: (Math.random() - 0.5) * 60 },
            color: '#FEF08A',
            radius: 3.5,
            life: 0.35,
          });
        }
      }

      const game = new alpha.AlphaGame(world, {
        title: 'Flappy Aviator (Ink & Bones Rig)',
        subtitle: 'Tap Screen or Press Space to Flap',
        controlsHint: 'Space / Up / W / Tap Screen to Flap · R to Restart · Open Rig tab to script animations',
        initialStatus: 'ready',
        onKeyDown(ev) {
          if (ev.repeat) return;
          if (ev.key === 'r' || ev.key === 'R') {
            ev.game.reset();
            return;
          }
          if (
            ev.key === ' ' ||
            ev.code === 'Space' ||
            ev.key === 'ArrowUp' ||
            ev.key === 'w' ||
            ev.key === 'W'
          ) {
            triggerFlap(ev.game);
          }
        },
        onPointerDown(ev) {
          triggerFlap(ev.game);
        },
        onUpdate(dt, _input, g) {
          if (g.status === 'ready') {
            bird.position.y = 240 + Math.sin(world.time * 4.5) * 8;
            bird.velocity.set(0, 0);
            bird.updateGeometry();
            return;
          }

          if (g.status !== 'playing') return;

          if (bird.velocity.y > 230 && birdPuppet.activeClipName === 'glide') {
            birdPuppet.play('dive', { repeat: Infinity });
          }

          const scrollSpeed = 140;
          for (let i = pipes.length - 1; i >= 0; i--) {
            const p = pipes[i];
            p.x -= scrollSpeed * dt;
            p.top.position.x = p.x;
            p.bottom.position.x = p.x;
            p.sensor.position.x = p.x;
            p.top.updateGeometry();
            p.bottom.updateGeometry();
            p.sensor.updateGeometry();

            if (!p.passed && p.x < bird.position.x) {
              p.passed = true;
              g.score += 1;
              if (g.score > highScore) highScore = g.score;
            }

            if (p.x < -80) {
              world.removeRigidBody(p.top.id);
              world.removeRigidBody(p.bottom.id);
              world.removeRigidBody(p.sensor.id);
              pipes.splice(i, 1);
            }
          }

          spawnTimer += dt;
          if (spawnTimer >= 1.9) {
            spawnTimer = 0;
            spawnPipePair(940);
          }

          if (bird.position.y < 14) {
            bird.position.y = 14;
            bird.velocity.y = 20;
          }
          if (bird.position.y > 485) {
            g.status = 'lost';
            g.hudMessage = 'Crashed into the ground!';
            birdPuppet.play('crash', { repeat: 1 });
            birdPuppet.fixTilt(72, { unit: 'deg' });
          }
        },
        onRender(ctx, g) {
          ctx.save();

          ctx.textAlign = 'center';
          ctx.font = '800 44px "Outfit", sans-serif';
          ctx.fillStyle = 'rgba(0,0,0,0.45)';
          ctx.fillText(String(g.score), 452, 62);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(String(g.score), 450, 60);

          ctx.font = '600 13px "JetBrains Mono", monospace';
          ctx.fillStyle = '#94A3B8';
          ctx.fillText(`BEST: ${highScore}`, 450, 84);

          ctx.fillStyle = '#16A34A';
          ctx.strokeStyle = '#14532D';
          ctx.lineWidth = 2;
          for (const p of pipes) {
            const topLipY = p.gapY - 150 / 2 - 20;
            ctx.fillRect(p.x - 34, topLipY, 68, 20);
            ctx.strokeRect(p.x - 34, topLipY, 68, 20);

            const botLipY = p.gapY + 150 / 2;
            ctx.fillRect(p.x - 34, botLipY, 68, 20);
            ctx.strokeRect(p.x - 34, botLipY, 68, 20);
          }

          if (g.status === 'ready') {
            ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
            ctx.fillRect(265, 190, 370, 84);
            ctx.strokeStyle = '#38BDF8';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(265, 190, 370, 84);
            ctx.fillStyle = '#FACC15';
            ctx.font = '700 20px "Outfit", sans-serif';
            ctx.fillText('READY TO FLY', 450, 224);
            ctx.fillStyle = '#E2E8F0';
            ctx.font = '500 13px "JetBrains Mono", monospace';
            ctx.fillText('TAP SCREEN OR PRESS SPACE TO FLAP', 450, 252);
          } else if (g.status === 'lost') {
            ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
            ctx.fillRect(250, 160, 400, 210);
            ctx.strokeStyle = '#EF4444';
            ctx.lineWidth = 2;
            ctx.strokeRect(250, 160, 400, 210);

            ctx.fillStyle = '#F87171';
            ctx.font = '800 28px "Outfit", sans-serif';
            ctx.fillText('GAME OVER', 450, 205);

            ctx.fillStyle = '#E2E8F0';
            ctx.font = '700 18px "Outfit", sans-serif';
            ctx.fillText(`SCORE: ${g.score}   |   BEST: ${highScore}`, 450, 246);

            let medal = 'Participant';
            let medalColor = '#94A3B8';
            if (g.score >= 25) { medal = 'Gold Aviator'; medalColor = '#FACC15'; }
            else if (g.score >= 12) { medal = 'Silver Wing'; medalColor = '#E2E8F0'; }
            else if (g.score >= 5) { medal = 'Bronze Feather'; medalColor = '#D97706'; }

            ctx.fillStyle = medalColor;
            ctx.font = '600 15px "JetBrains Mono", monospace';
            ctx.fillText(`Medal: ${medal}`, 450, 282);

            ctx.fillStyle = '#38BDF8';
            ctx.font = '500 13px "JetBrains Mono", monospace';
            ctx.fillText('TAP SCREEN OR PRESS SPACE TO RETRY', 450, 335);
          }

          ctx.restore();
        },
        onReset(g) {
          for (const p of pipes) {
            world.removeRigidBody(p.top.id);
            world.removeRigidBody(p.bottom.id);
            world.removeRigidBody(p.sensor.id);
          }
          pipes = [];
          spawnTimer = 0;
          bird.position.set(220, 240);
          bird.velocity.set(0, 0);
          bird.angle = 0;
          bird.angularVelocity = 0;
          bird.gravityScale = 0;
          bird.updateGeometry();

          birdPuppet.play('hover', { repeat: Infinity });
          birdPuppet.fixTilt(0, { unit: 'deg' });

          spawnPipePair(640);
          spawnPipePair(940);

          g.score = 0;
          g.status = 'ready';
          g.hudMessage = '';
        },
      });

      world.onSensorEnter((evt) => {
        if (game.status !== 'playing') return;
        if (evt.visitorBody !== bird) return;
        const pipe = pipes.find((p) => p.sensor === evt.sensorBody);
        if (pipe && !pipe.passed) {
          pipe.passed = true;
          game.score += 1;
          if (game.score > highScore) highScore = game.score;
          world.particles.burst({
            position: { x: bird.position.x + 12, y: bird.position.y },
            count: 10,
            speed: 120,
            color: '#38BDF8',
            life: 0.4,
          });
        }
      });

      world.onCollision((evt) => {
        if (game.status !== 'playing') return;
        const isBird = evt.bodyA === bird || evt.bodyB === bird;
        if (!isBird) return;

        const other = evt.bodyA === bird ? evt.bodyB : evt.bodyA;
        if (!other || other.isSensor) return;

        game.status = 'lost';
        birdPuppet.play('crash', { repeat: 1 });
        birdPuppet.fixTilt(72, { unit: 'deg' });
        world.particles.burst({
          position: { x: bird.position.x, y: bird.position.y },
          count: 16,
          speed: 150,
          color: '#EF4444',
          life: 0.5,
        });
      });

      return { world, game };
    },
  },
  {
    id: 'box2d_assemblies_lab',
    name: 'Box2D Rover, Ragdoll & Spinner Lab',
    category: 'physics',
    summary:
      'Interactive Box2D-parity assemblies in pure Alpha TypeScript: driveable 2-wheel suspended rover, terrain segment chain, articulated ragdoll, motorized spinner, chain, and projectile gun.',
    code: `import {
  World,
  AlphaGame,
  Skeletons,
  createRagdoll,
  createSpinner,
  createGun,
  createChain,
  createWheeledVehicle,
  createTerrainChain,
} from 'alpha';

export function build() {
  const world = new World({
    width: 900,
    height: 540,
    gravity: { x: 0, y: 520 },
    velocityIterations: 12,
  });

  // Terrain using Box2D-style 'segment' edges
  createTerrainChain(world, [
    { x: 30, y: 460 },
    { x: 220, y: 485 },
    { x: 400, y: 435 },
    { x: 580, y: 480 },
    { x: 750, y: 420 },
    { x: 875, y: 455 },
  ], { thickness: 5, color: '#475569' });

  // Suspended 2-wheel Rover using 'wheel' joints
  const rover = createWheeledVehicle(world, {
    position: { x: 160, y: 360 },
    chassisWidth: 112,
    wheelRadius: 19,
    suspensionHertz: 5.5,
  });

  // Articulated 11-bone Ragdoll (negative groupIndex prevents self-collision)
  const ragdoll = createRagdoll(world, {
    skeleton: Skeletons.frontViewHuman11,
    position: { x: 520, y: 180 },
    scale: 82,
    color: '#F59E0B',
    strokeColor: '#FDE68A',
  });

  // Motorized rotating Spinner
  createSpinner(world, {
    position: { x: 350, y: 230 },
    length: 150,
    motorSpeed: 3.4,
  });

  // Hanging capsule chain
  createChain(world, {
    startPoint: { x: 690, y: 70 },
    linkCount: 6,
    linkLength: 26,
    linkRadius: 6,
    shape: 'capsule',
    pinStart: true,
    color: '#34D399',
  });

  // Timed projectile Gun (bullet continuous collision)
  const gun = createGun(world, {
    position: { x: 80, y: 130 },
    velocity: { x: 560, y: -120 },
    interval: 1.1,
    radius: 8,
  });

  const game = new AlphaGame(world, {
    title: 'Box2D Rover & Ragdoll Sandbox',
    subtitle: 'A/D or Left/Right: Drive Rover · Click or Space: Shockwave · G: Toggle Gun',
    controlsHint: 'A/D or Arrows: Drive · Click/Space: Explode · G: Toggle Gun',
    onKeyDown(ev) {
      if (ev.repeat) return;
      if (ev.key === ' ' || ev.code === 'Space') {
        world.explode({ x: 450, y: 360 }, 240, 1500, true);
      }
      if (ev.key === 'g' || ev.key === 'G') {
        gun.enabled = !gun.enabled;
      }
    },
    onPointerDown(ev) {
      world.explode(ev.position, 220, 1450, true);
    },
    onUpdate(_dt, input) {
      const left = input.isKeyDown('a') || input.isKeyDown('ArrowLeft');
      const right = input.isKeyDown('d') || input.isKeyDown('ArrowRight');
      rover.setDriveSpeed(right ? 12 : left ? -12 : 0);
      if (input.isKeyDown('w') || input.isKeyDown('ArrowUp')) {
        rover.chassis.applyForce({ x: 0, y: -2200 });
      }
    },
    onRender(ctx) {
      ctx.save();
      ctx.fillStyle = '#E2E8F0';
      ctx.font = '600 12px "JetBrains Mono", monospace';
      ctx.fillText(
        \`ROVER VX: \${Math.round(rover.chassis.velocity.x)} px/s · GUN: \${gun.enabled ? 'ON' : 'OFF'} · RAGDOLL BONES: \${ragdoll.bones.length}\`,
        18,
        42
      );
      ctx.restore();
    },
  });

  return { world, game };
}`,
    build() {
      const world = new alpha.World({
        width: 900,
        height: 540,
        gravity: { x: 0, y: 520 },
        velocityIterations: 12,
      });

      alpha.createTerrainChain(
        world,
        [
          { x: 30, y: 460 },
          { x: 220, y: 485 },
          { x: 400, y: 435 },
          { x: 580, y: 480 },
          { x: 750, y: 420 },
          { x: 875, y: 455 },
        ],
        { thickness: 5, color: '#475569' }
      );

      const rover = alpha.createWheeledVehicle(world, {
        position: { x: 160, y: 360 },
        chassisWidth: 112,
        wheelRadius: 19,
        suspensionHertz: 5.5,
      });

      const ragdoll = alpha.createRagdoll(world, {
        skeleton: alpha.Skeletons.frontViewHuman11,
        position: { x: 520, y: 180 },
        scale: 82,
        color: '#F59E0B',
        strokeColor: '#FDE68A',
      });

      alpha.createSpinner(world, {
        position: { x: 350, y: 230 },
        length: 150,
        motorSpeed: 3.4,
      });

      alpha.createChain(world, {
        startPoint: { x: 690, y: 70 },
        linkCount: 6,
        linkLength: 26,
        linkRadius: 6,
        shape: 'capsule',
        pinStart: true,
        color: '#34D399',
      });

      const gun = alpha.createGun(world, {
        position: { x: 80, y: 130 },
        velocity: { x: 560, y: -120 },
        interval: 1.1,
        radius: 8,
      });

      const game = new alpha.AlphaGame(world, {
        title: 'Box2D Rover & Ragdoll Sandbox',
        subtitle: 'A/D or Left/Right: Drive Rover · Click or Space: Shockwave · G: Toggle Gun',
        controlsHint: 'A/D or Arrows: Drive · Click/Space: Explode · G: Toggle Gun',
        onKeyDown(ev) {
          if (ev.repeat) return;
          if (ev.key === ' ' || ev.code === 'Space') {
            world.explode({ x: 450, y: 360 }, 240, 1500, true);
          }
          if (ev.key === 'g' || ev.key === 'G') {
            gun.enabled = !gun.enabled;
          }
        },
        onPointerDown(ev) {
          world.explode(ev.position, 220, 1450, true);
        },
        onUpdate(_dt, input) {
          const left = input.isKeyDown('a') || input.isKeyDown('ArrowLeft');
          const right = input.isKeyDown('d') || input.isKeyDown('ArrowRight');
          rover.setDriveSpeed(right ? 12 : left ? -12 : 0);
          if (input.isKeyDown('w') || input.isKeyDown('ArrowUp')) {
            rover.chassis.applyForce({ x: 0, y: -2200 });
          }
        },
        onRender(ctx) {
          ctx.save();
          ctx.fillStyle = '#E2E8F0';
          ctx.font = '600 12px "JetBrains Mono", monospace';
          ctx.fillText(
            `ROVER VX: ${Math.round(rover.chassis.velocity.x)} px/s · GUN: ${gun.enabled ? 'ON' : 'OFF'} · RAGDOLL BONES: ${ragdoll.bones.length}`,
            18,
            42
          );
          ctx.restore();
        },
      });

      return { world, game };
    },
  },
  {
    id: 'native_box2d_showcase',
    name: 'Native Box2D v3 Physics Engine',
    category: 'physics',
    summary:
      'Runs the complete native PhaserBox2D (Box2D v3) solver inside Alpha 2D with b2World_Step, b2World_Draw, b2World_Explode, Box2D.Ragdoll, and b2CreateRevoluteJoint.',
    code: `import {
  World,
  AlphaGame,
  Box2D,
  createBox2DWorld,
  stepBox2DWorld,
  renderBox2DWorld,
  explodeBox2DWorld,
} from 'alpha';

export function build() {
  const world = new World({ width: 900, height: 540, enableDefaultWindow: false });
  world.setLawEnabled('gravity', false);

  const b2World = createBox2DWorld({ gravity: { x: 0, y: -12 }, enableContinuous: true });

  // Ground box in meters (origin at canvas bottom-center)
  const groundDef = Box2D.b2DefaultBodyDef();
  groundDef.position = new Box2D.b2Vec2(0, -1.0);
  const groundId = Box2D.b2CreateBody(b2World, groundDef);
  const groundPoly = Box2D.b2MakeBox(14, 0.5);
  Box2D.b2CreatePolygonShape(groundId, Box2D.b2DefaultShapeDef(), groundPoly);

  // Dynamic stacked crates in Box2D meters
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col <= row; col++) {
      const bDef = Box2D.b2DefaultBodyDef();
      bDef.type = Box2D.b2BodyType.b2_dynamicBody;
      bDef.position = new Box2D.b2Vec2((col - row * 0.5) * 1.15 - 4.0, 0.5 + (3 - row) * 1.15);
      const bId = Box2D.b2CreateBody(b2World, bDef);
      const sDef = Box2D.b2DefaultShapeDef();
      sDef.density = 1.2;
      sDef.restitution = 0.2;
      Box2D.b2CreatePolygonShape(bId, sDef, Box2D.b2MakeBox(0.5, 0.5));
    }
  }

  // Native Box2D Ragdoll
  const b2Ragdoll = new Box2D.Ragdoll(
    Box2D.Skeletons.frontViewHuman11,
    1.8,
    4.5,
    b2World,
    1,
    0xf59e0b,
    2.2
  );

  // Native Box2D Motorized Revolute Spinner
  const hubDef = Box2D.b2DefaultBodyDef();
  hubDef.position = new Box2D.b2Vec2(4.2, 5.2);
  const hubId = Box2D.b2CreateBody(b2World, hubDef);
  const bladeDef = Box2D.b2DefaultBodyDef();
  bladeDef.type = Box2D.b2BodyType.b2_dynamicBody;
  bladeDef.position = new Box2D.b2Vec2(4.2, 5.2);
  const bladeId = Box2D.b2CreateBody(b2World, bladeDef);
  const bladeShape = Box2D.b2DefaultShapeDef();
  bladeShape.density = 1.6;
  Box2D.b2CreatePolygonShape(bladeId, bladeShape, Box2D.b2MakeBox(2.0, 0.16));
  const revDef = Box2D.b2DefaultRevoluteJointDef();
  revDef.bodyIdA = hubId;
  revDef.bodyIdB = bladeId;
  revDef.enableMotor = true;
  revDef.motorSpeed = 3.2;
  revDef.maxMotorTorque = 800;
  Box2D.b2CreateRevoluteJoint(b2World, revDef);

  // Step native Box2D v3 world after each Alpha step & render with b2World_Draw
  world.afterStep((dt) => {
    stepBox2DWorld(b2World, dt, 4);
  });

  world.onRender((ctx) => {
    renderBox2DWorld(ctx, b2World, { scale: 32, originX: 450, originY: 460 });
  });

  const game = new AlphaGame(world, {
    title: 'Native Box2D v3 Solver Inside Alpha',
    subtitle: 'Click Anywhere or Press Space to trigger b2World_Explode()',
    controlsHint: 'Click / Tap / Space: Box2D Radial Explosion',
    onKeyDown(ev) {
      if (!ev.repeat && (ev.key === ' ' || ev.code === 'Space')) {
        explodeBox2DWorld(b2World, { x: 0, y: 2.5 }, 7.0, 28);
      }
    },
    onPointerDown(ev) {
      const mx = (ev.position.x - 450) / 32;
      const my = (460 - ev.position.y) / 32;
      explodeBox2DWorld(b2World, { x: mx, y: my }, 6.5, 26);
    },
    onRender(ctx) {
      ctx.save();
      ctx.fillStyle = '#CBD5E1';
      ctx.font = '600 12px "JetBrains Mono", monospace';
      ctx.fillText(
        \`Native Box2D v3 · Ragdoll Bones: \${b2Ragdoll.m_bones.length} · Click or Space to Explode\`,
        20,
        34
      );
      ctx.restore();
    },
  });

  return { world, game };
}`,
    build() {
      const world = new alpha.World({ width: 900, height: 540, enableDefaultWindow: false });
      world.setLawEnabled('gravity', false);

      const B2 = alpha.Box2D;
      const b2World = alpha.createBox2DWorld({ gravity: { x: 0, y: -12 }, enableContinuous: true });

      const groundDef = B2.b2DefaultBodyDef();
      groundDef.position = new B2.b2Vec2(0, -1.0);
      const groundId = B2.b2CreateBody(b2World, groundDef);
      const groundPoly = B2.b2MakeBox(14, 0.5);
      B2.b2CreatePolygonShape(groundId, B2.b2DefaultShapeDef(), groundPoly);

      for (let row = 0; row < 4; row++) {
        for (let col = 0; col <= row; col++) {
          const bDef = B2.b2DefaultBodyDef();
          bDef.type = B2.b2BodyType.b2_dynamicBody;
          bDef.position = new B2.b2Vec2((col - row * 0.5) * 1.15 - 4.0, 0.5 + (3 - row) * 1.15);
          const bId = B2.b2CreateBody(b2World, bDef);
          const sDef = B2.b2DefaultShapeDef();
          sDef.density = 1.2;
          sDef.restitution = 0.2;
          B2.b2CreatePolygonShape(bId, sDef, B2.b2MakeBox(0.5, 0.5));
        }
      }

      const b2Ragdoll = new B2.Ragdoll(
        B2.Skeletons.frontViewHuman11,
        1.8,
        4.5,
        b2World,
        1,
        0xf59e0b,
        2.2
      );

      const hubDef = B2.b2DefaultBodyDef();
      hubDef.position = new B2.b2Vec2(4.2, 5.2);
      const hubId = B2.b2CreateBody(b2World, hubDef);
      const bladeDef = B2.b2DefaultBodyDef();
      bladeDef.type = B2.b2BodyType.b2_dynamicBody;
      bladeDef.position = new B2.b2Vec2(4.2, 5.2);
      const bladeId = B2.b2CreateBody(b2World, bladeDef);
      const bladeShape = B2.b2DefaultShapeDef();
      bladeShape.density = 1.6;
      B2.b2CreatePolygonShape(bladeId, bladeShape, B2.b2MakeBox(2.0, 0.16));
      const revDef = B2.b2DefaultRevoluteJointDef();
      revDef.bodyIdA = hubId;
      revDef.bodyIdB = bladeId;
      revDef.enableMotor = true;
      revDef.motorSpeed = 3.2;
      revDef.maxMotorTorque = 800;
      B2.b2CreateRevoluteJoint(b2World, revDef);

      world.afterStep((dt) => {
        alpha.stepBox2DWorld(b2World, dt, 4);
      });

      world.onRender((ctx) => {
        alpha.renderBox2DWorld(ctx, b2World, { scale: 32, originX: 450, originY: 460 });
      });

      const game = new alpha.AlphaGame(world, {
        title: 'Native Box2D v3 Solver Inside Alpha',
        subtitle: 'Click Anywhere or Press Space to trigger b2World_Explode()',
        controlsHint: 'Click / Tap / Space: Box2D Radial Explosion',
        onKeyDown(ev) {
          if (!ev.repeat && (ev.key === ' ' || ev.code === 'Space')) {
            alpha.explodeBox2DWorld(b2World, { x: 0, y: 2.5 }, 7.0, 28);
          }
        },
        onPointerDown(ev) {
          const mx = (ev.position.x - 450) / 32;
          const my = (460 - ev.position.y) / 32;
          alpha.explodeBox2DWorld(b2World, { x: mx, y: my }, 6.5, 26);
        },
        onRender(ctx) {
          ctx.save();
          ctx.fillStyle = '#CBD5E1';
          ctx.font = '600 12px "JetBrains Mono", monospace';
          ctx.fillText(
            `Native Box2D v3 · Ragdoll Bones: ${b2Ragdoll.m_bones.length} · Click or Space to Explode`,
            20,
            34
          );
          ctx.restore();
        },
      });

      return { world, game };
    },
  },
  {
    id: 'electromagnetism_wind_lab',
    name: 'Electromagnetism, Wind & Shockwaves',
    category: 'laws',
    summary:
      'Combines Coulomb electrostatic attraction/repulsion, magnetic Lorentz deflection (q * v x B), gusting turbulence wind, and interactive radial shockwaves.',
    code: `import {
  World,
  AlphaGame,
  createElectrostaticLaw,
  createMagneticLorentzLaw,
  createWindAndTurbulenceLaw,
} from 'alpha';

export function build() {
  const world = new World({
    width: 900,
    height: 540,
    gravity: { x: 0, y: 0 },
  });

  world.setLawEnabled('gravity', false);
  world.addLaw(createElectrostaticLaw(62000));
  world.addLaw(createMagneticLorentzLaw(1.35));
  world.addLaw(createWindAndTurbulenceLaw(24, -4, 48));

  // Fixed positive nucleus
  world.addRigidBody({
    label: 'Positive Core (+6)',
    shape: 'circle',
    position: { x: 450, y: 270 },
    radius: 26,
    isStatic: true,
    color: '#FB7185',
    userData: { charge: 6 },
  });

  // Orbiting negative & positive charged spheres
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const dist = 145 + (i % 2) * 45;
    const charge = i % 2 === 0 ? -2.8 : 1.6;
    world.addRigidBody({
      label: charge < 0 ? 'Electron Sphere' : 'Ion Sphere',
      shape: 'circle',
      position: { x: 450 + Math.cos(angle) * dist, y: 270 + Math.sin(angle) * dist },
      velocity: { x: -Math.sin(angle) * 140, y: Math.cos(angle) * 140 },
      radius: 13,
      mass: 1.5,
      restitution: 0.9,
      color: charge < 0 ? '#38BDF8' : '#F59E0B',
      userData: { charge },
    });
  }

  const game = new AlphaGame(world, {
    title: 'Electromagnetism & Shockwave Lab',
    subtitle: 'Click or Press Space to emit an electromagnetic pulse',
    controlsHint: 'Click / Tap / Space: Trigger Radial Explosion & Particle Pulse',
    onKeyDown(ev) {
      if (!ev.repeat && (ev.key === ' ' || ev.code === 'Space')) {
        world.explode({ x: 450, y: 270 }, 260, 1200, true);
      }
    },
    onPointerDown(ev) {
      world.explode(ev.position, 220, 1150, true);
    },
  });

  return { world, game };
}`,
    build() {
      const world = new alpha.World({
        width: 900,
        height: 540,
        gravity: { x: 0, y: 0 },
      });

      world.setLawEnabled('gravity', false);
      world.addLaw(alpha.createElectrostaticLaw(62000));
      world.addLaw(alpha.createMagneticLorentzLaw(1.35));
      world.addLaw(alpha.createWindAndTurbulenceLaw(24, -4, 48));

      world.addRigidBody({
        label: 'Positive Core (+6)',
        shape: 'circle',
        position: { x: 450, y: 270 },
        radius: 26,
        isStatic: true,
        color: '#FB7185',
        userData: { charge: 6 },
      });

      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        const dist = 145 + (i % 2) * 45;
        const charge = i % 2 === 0 ? -2.8 : 1.6;
        world.addRigidBody({
          label: charge < 0 ? 'Electron Sphere' : 'Ion Sphere',
          shape: 'circle',
          position: { x: 450 + Math.cos(angle) * dist, y: 270 + Math.sin(angle) * dist },
          velocity: { x: -Math.sin(angle) * 140, y: Math.cos(angle) * 140 },
          radius: 13,
          mass: 1.5,
          restitution: 0.9,
          color: charge < 0 ? '#38BDF8' : '#F59E0B',
          userData: { charge },
        });
      }

      const game = new alpha.AlphaGame(world, {
        title: 'Electromagnetism & Shockwave Lab',
        subtitle: 'Click or Press Space to emit an electromagnetic pulse',
        controlsHint: 'Click / Tap / Space: Trigger Radial Explosion & Particle Pulse',
        onKeyDown(ev) {
          if (!ev.repeat && (ev.key === ' ' || ev.code === 'Space')) {
            world.explode({ x: 450, y: 270 }, 260, 1200, true);
          }
        },
        onPointerDown(ev) {
          world.explode(ev.position, 220, 1150, true);
        },
      });

      return { world, game };
    },
  },
  {
    id: 'rig_animation_studio',
    name: 'Rig & Programmable Animation Studio',
    category: 'physics',
    summary:
      'Demonstrates syntax-based programmable animation & rigging: fixTilt(), animate().wave().repeat().yoyo(), keyframe joints, and an articulated @sero-ai/ink-and-bones rig.',
    code: `import {
  World,
  Skeletons,
  createRagdoll,
  createLaw,
  animate,
  fixTilt,
} from 'alpha';

export function build() {
  const world = new World({
    width: 900,
    height: 540,
    gravity: { x: 0, y: 420 },
    backgroundColor: '#101828',
    velocityIterations: 12,
  });

  // Floor
  world.addRigidBody({
    label: 'Stage Floor',
    shape: 'box',
    position: { x: 450, y: 505 },
    width: 860,
    height: 28,
    isStatic: true,
    color: '#334155',
  });

  // 1. Articulated Ragdoll pinned upright using fixTilt()
  const hero = createRagdoll(world, {
    skeleton: Skeletons.frontViewHuman11,
    position: { x: 300, y: 295 },
    scale: 120,
    color: '#F59E0B',
    strokeColor: '#FDE68A',
  });

  const hip = hero.getBone('hip');
  if (hip) {
    world.animateWholeBody(hip.body, {
      id: 'hero_hip_anchor',
      name: 'Hero Hip Anchor',
      targetKind: 'body_position',
      mode: 'target',
      basePosition: { x: 300, y: 305 },
      stiffness: 220,
      damping: 26,
      maxForce: 45000,
    });
    fixTilt(world, hip.body, 0, { unit: 'deg', stiffness: 240, damping: 24 });
  }
  hero.animatePose('wave');

  // 2. Two-segment Robotic Arm driven by fluent animate() + repeat + yoyo + deg
  const base = world.addRigidBody({
    label: 'Arm Base',
    shape: 'circle',
    position: { x: 640, y: 405 },
    radius: 16,
    isStatic: true,
    color: '#475569',
  });
  const upperArm = world.addRigidBody({
    label: 'Upper Arm',
    shape: 'capsule',
    position: { x: 640, y: 345 },
    length: 92,
    radius: 11,
    density: 1.0,
    color: '#38BDF8',
    strokeColor: '#BAE6FD',
  });
  const foreArm = world.addRigidBody({
    label: 'Forearm',
    shape: 'capsule',
    position: { x: 640, y: 255 },
    length: 80,
    radius: 9,
    density: 0.8,
    color: '#818CF8',
    strokeColor: '#E0E7FF',
  });
  const shoulder = world.addJoint({
    id: 'arm_shoulder',
    type: 'revolute',
    bodyA: base,
    bodyB: upperArm,
    localAnchorA: { x: 0, y: 0 },
    localAnchorB: { x: 0, y: 46 },
    enableLimit: true,
    lowerAngle: -1.6,
    upperAngle: 1.6,
    collideConnected: false,
    color: '#38BDF8',
  });
  const elbow = world.addJoint({
    id: 'arm_elbow',
    type: 'revolute',
    bodyA: upperArm,
    bodyB: foreArm,
    localAnchorA: { x: 0, y: -46 },
    localAnchorB: { x: 0, y: 40 },
    enableLimit: true,
    lowerAngle: -2.0,
    upperAngle: 2.0,
    collideConnected: false,
    color: '#818CF8',
  });

  animate(world, shoulder)
    .name('Shoulder Keyframes (Repeat 6)')
    .keyframes(
      [
        { time: 0.0, value: -52, easing: 'easeInOut' },
        { time: 1.3, value: 46, easing: 'easeInOut' },
        { time: 2.6, value: -52, easing: 'easeInOut' },
      ],
      2.6,
      'deg'
    )
    .repeat(6)
    .yoyo(true)
    .stiffness(210, 22)
    .start();

  animate(world, elbow)
    .name('Elbow Sine Sweep')
    .wave('sine', { base: -22, amplitude: 55, frequency: 1.1, unit: 'deg' })
    .repeat(Infinity)
    .stiffness(190, 20)
    .start();

  // 3. Whole-body animated floating orb
  const orb = world.addRigidBody({
    id: 'floating_orb',
    label: 'Floating Orb',
    shape: 'circle',
    position: { x: 470, y: 145 },
    radius: 20,
    density: 1.0,
    color: '#34D399',
    strokeColor: '#A7F3D0',
  });
  animate(world, orb)
    .name('Whole-Body Orbit')
    .move({ base: { x: 470, y: 145 }, amplitudeX: 65, amplitudeY: 28, frequency: 0.65 })
    .stiffness(110, 15)
    .start();

  world.addLaw(
    createLaw({
      id: 'pulse_accent',
      name: 'Kinetic Accent Law',
      enabled: true,
      priority: 60,
      postIntegrate(ctx) {
        if (ctx.rigidBodies.length > 0 && Math.sin(ctx.time * 4) > 0.95) {
          ctx.particles.spawn({
            position: orb.position,
            velocity: { x: (Math.random() - 0.5) * 35, y: -20 },
            color: '#6EE7B7',
            radius: 3,
            life: 0.45,
          });
        }
      },
    })
  );

  return world;
}`,
    build() {
      const world = new alpha.World({
        width: 900,
        height: 540,
        gravity: { x: 0, y: 420 },
        backgroundColor: '#101828',
        velocityIterations: 12,
      });

      world.addRigidBody({
        label: 'Stage Floor',
        shape: 'box',
        position: { x: 450, y: 505 },
        width: 860,
        height: 28,
        isStatic: true,
        color: '#334155',
      });

      const hero = alpha.createRagdoll(world, {
        skeleton: alpha.Skeletons.frontViewHuman11,
        position: { x: 300, y: 295 },
        scale: 120,
        color: '#F59E0B',
        strokeColor: '#FDE68A',
      });

      const hip = hero.getBone('hip');
      if (hip) {
        world.animateWholeBody(hip.body, {
          id: 'hero_hip_anchor',
          name: 'Hero Hip Anchor',
          targetKind: 'body_position',
          mode: 'target',
          basePosition: { x: 300, y: 305 },
          stiffness: 220,
          damping: 26,
          maxForce: 45000,
        });
        alpha.fixTilt(world, hip.body, 0, { unit: 'deg', stiffness: 240, damping: 24 });
      }
      hero.animatePose('wave');

      const base = world.addRigidBody({
        label: 'Arm Base',
        shape: 'circle',
        position: { x: 640, y: 405 },
        radius: 16,
        isStatic: true,
        color: '#475569',
      });
      const upperArm = world.addRigidBody({
        label: 'Upper Arm',
        shape: 'capsule',
        position: { x: 640, y: 345 },
        length: 92,
        radius: 11,
        density: 1.0,
        color: '#38BDF8',
        strokeColor: '#BAE6FD',
      });
      const foreArm = world.addRigidBody({
        label: 'Forearm',
        shape: 'capsule',
        position: { x: 640, y: 255 },
        length: 80,
        radius: 9,
        density: 0.8,
        color: '#818CF8',
        strokeColor: '#E0E7FF',
      });
      const shoulder = world.addJoint({
        id: 'arm_shoulder',
        type: 'revolute',
        bodyA: base,
        bodyB: upperArm,
        localAnchorA: { x: 0, y: 0 },
        localAnchorB: { x: 0, y: 46 },
        enableLimit: true,
        lowerAngle: -1.6,
        upperAngle: 1.6,
        collideConnected: false,
        color: '#38BDF8',
      });
      const elbow = world.addJoint({
        id: 'arm_elbow',
        type: 'revolute',
        bodyA: upperArm,
        bodyB: foreArm,
        localAnchorA: { x: 0, y: -46 },
        localAnchorB: { x: 0, y: 40 },
        enableLimit: true,
        lowerAngle: -2.0,
        upperAngle: 2.0,
        collideConnected: false,
        color: '#818CF8',
      });

      alpha
        .animate(world, shoulder)
        .name('Shoulder Keyframes (Repeat 6)')
        .keyframes(
          [
            { time: 0.0, value: -52, easing: 'easeInOut' },
            { time: 1.3, value: 46, easing: 'easeInOut' },
            { time: 2.6, value: -52, easing: 'easeInOut' },
          ],
          2.6,
          'deg'
        )
        .repeat(6)
        .yoyo(true)
        .stiffness(210, 22)
        .start();

      alpha
        .animate(world, elbow)
        .name('Elbow Sine Sweep')
        .wave('sine', { base: -22, amplitude: 55, frequency: 1.1, unit: 'deg' })
        .repeat(Infinity)
        .stiffness(190, 20)
        .start();

      const orb = world.addRigidBody({
        id: 'floating_orb',
        label: 'Floating Orb',
        shape: 'circle',
        position: { x: 470, y: 145 },
        radius: 20,
        density: 1.0,
        color: '#34D399',
        strokeColor: '#A7F3D0',
      });
      alpha
        .animate(world, orb)
        .name('Whole-Body Orbit')
        .move({ base: { x: 470, y: 145 }, amplitudeX: 65, amplitudeY: 28, frequency: 0.65 })
        .stiffness(110, 15)
        .start();

      world.addLaw(
        alpha.createLaw({
          id: 'pulse_accent',
          name: 'Kinetic Accent Law',
          enabled: true,
          priority: 60,
          postIntegrate(ctx) {
            if (ctx.rigidBodies.length > 0 && Math.sin(ctx.time * 4) > 0.95) {
              ctx.particles.spawn({
                position: orb.position,
                velocity: { x: (Math.random() - 0.5) * 35, y: -20 },
                color: '#6EE7B7',
                radius: 3,
                life: 0.45,
              });
            }
          },
        })
      );

      return { world };
    },
  },
  {
    id: 'asset_media_ragdoll_lab',
    name: 'Sprites, Audio & Ragdoll Lab',
    category: 'physics',
    summary:
      'Uses imported Asset Explorer images as world background, rigid-body sprites, and ragdoll parts, with conditional & collision-triggered audio.',
    code: `import { World, Skeletons, createRagdoll, createSpinner, playAudio } from 'alpha';

export function build() {
  const world = new World({
    width: 900,
    height: 540,
    gravity: { x: 0, y: 520 },
  });

  // 1. Set an Asset Explorer image as the world background
  world.setBackgroundImage('assets/sprites/night_sky.svg', {
    fit: 'cover',
    opacity: 0.92,
  });

  // 2. Ground platform
  world.addRigidBody({
    label: 'Floor',
    shape: 'box',
    position: { x: 450, y: 515 },
    width: 880,
    height: 36,
    isStatic: true,
    friction: 0.7,
    color: '#1E293B',
    strokeColor: '#475569',
  });

  // 3. Rigid bodies using imported sprites from the Asset Explorer
  const bird = world.addRigidBody({
    id: 'hero_bird',
    label: 'Hero Bird',
    shape: 'circle',
    position: { x: 200, y: 120 },
    velocity: { x: 180, y: -60 },
    radius: 26,
    restitution: 0.75,
    sprite: { src: 'assets/sprites/bird_hero.svg', scale: 1.25 },
  });

  const coin = world.addRigidBody({
    id: 'gold_coin',
    label: 'Gold Coin',
    shape: 'circle',
    position: { x: 640, y: 140 },
    radius: 22,
    restitution: 0.85,
    sprite: 'assets/sprites/gold_coin.svg',
  });

  const hazard = world.addRigidBody({
    id: 'spiky_ball',
    label: 'Spiky Hazard',
    shape: 'circle',
    position: { x: 740, y: 200 },
    velocity: { x: -240, y: -90 },
    radius: 24,
    restitution: 0.78,
    sprite: 'assets/sprites/spiky_enemy.svg',
  });

  // 4. Articulated ragdoll with custom sprites mapped to its parts
  const ragdoll = createRagdoll(world, {
    skeleton: Skeletons.frontViewHuman11,
    position: { x: 450, y: 190 },
    scale: 88,
    color: '#38BDF8',
    strokeColor: '#BAE6FD',
    sprites: {
      head: { src: 'assets/sprites/bird_hero.svg', width: 42, height: 42, scale: 1.15 },
      torso: { src: 'assets/sprites/gold_coin.svg', width: 42, height: 42, hideShape: false },
    },
  });
  ragdoll.animatePose('wave', { frequencyScale: 1.1, stiffness: 150 });

  // Fast rotating spinner to stress-test ragdoll stability
  createSpinner(world, {
    position: { x: 300, y: 365 },
    length: 145,
    thickness: 14,
    motorSpeed: 3.4,
    color: '#0EA5E9',
  });

  // 5. Conditional audio triggers (import your own WAV/MP3/OGG via the Assets tab!)
  world.playAudioOnCollision('assets/sounds/coin.wav', {
    bodyA: coin,
    minSpeed: 55,
    volume: 0.65,
    cooldownMs: 110,
  });

  world.playAudioOnCollision('assets/sounds/explosion.wav', {
    bodyA: hazard,
    minSpeed: 210,
    volume: 0.55,
    cooldownMs: 180,
  });

  bird.playAudioOnCollision(world, 'assets/sounds/jump.wav', {
    minSpeed: 90,
    volume: 0.45,
    cooldownMs: 120,
  });

  // Trigger audio whenever a custom predicate transitions false -> true
  world.playAudioOnCondition(
    () => bird.velocity.len() > 420,
    'assets/sounds/laser.wav',
    { volume: 0.4, cooldownMs: 400 }
  );

  // One-shot welcome chime (requires browser audio gesture if muted)
  playAudio('assets/sounds/coin.wav', { volume: 0.35, rate: 1.15 });

  return world;
}`,
    build: () => {
      const world = new alpha.World({
        width: 900,
        height: 540,
        gravity: { x: 0, y: 520 },
      });

      world.setBackgroundImage('assets/sprites/night_sky.svg', {
        fit: 'cover',
        opacity: 0.92,
      });

      world.addRigidBody({
        label: 'Floor',
        shape: 'box',
        position: { x: 450, y: 515 },
        width: 880,
        height: 36,
        isStatic: true,
        friction: 0.7,
        color: '#1E293B',
        strokeColor: '#475569',
      });

      const bird = world.addRigidBody({
        id: 'hero_bird',
        label: 'Hero Bird',
        shape: 'circle',
        position: { x: 200, y: 120 },
        velocity: { x: 180, y: -60 },
        radius: 26,
        restitution: 0.75,
        sprite: { src: 'assets/sprites/bird_hero.svg', scale: 1.25 },
      });

      const coin = world.addRigidBody({
        id: 'gold_coin',
        label: 'Gold Coin',
        shape: 'circle',
        position: { x: 640, y: 140 },
        radius: 22,
        restitution: 0.85,
        sprite: 'assets/sprites/gold_coin.svg',
      });

      const hazard = world.addRigidBody({
        id: 'spiky_ball',
        label: 'Spiky Hazard',
        shape: 'circle',
        position: { x: 740, y: 200 },
        velocity: { x: -240, y: -90 },
        radius: 24,
        restitution: 0.78,
        sprite: 'assets/sprites/spiky_enemy.svg',
      });

      const ragdoll = alpha.createRagdoll(world, {
        skeleton: alpha.Skeletons.frontViewHuman11,
        position: { x: 450, y: 190 },
        scale: 88,
        color: '#38BDF8',
        strokeColor: '#BAE6FD',
        sprites: {
          head: { src: 'assets/sprites/bird_hero.svg', width: 42, height: 42, scale: 1.15 },
          torso: { src: 'assets/sprites/gold_coin.svg', width: 42, height: 42, hideShape: false },
        },
      });
      ragdoll.animatePose('wave', { frequencyScale: 1.1, stiffness: 150 });

      alpha.createSpinner(world, {
        position: { x: 300, y: 365 },
        length: 145,
        thickness: 14,
        motorSpeed: 3.4,
        color: '#0EA5E9',
      });

      world.playAudioOnCollision('assets/sounds/coin.wav', {
        bodyA: coin,
        minSpeed: 55,
        volume: 0.65,
        cooldownMs: 110,
      });

      world.playAudioOnCollision('assets/sounds/explosion.wav', {
        bodyA: hazard,
        minSpeed: 210,
        volume: 0.55,
        cooldownMs: 180,
      });

      bird.playAudioOnCollision(world, 'assets/sounds/jump.wav', {
        minSpeed: 90,
        volume: 0.45,
        cooldownMs: 120,
      });

      world.playAudioOnCondition(
        () => bird.velocity.len() > 420,
        'assets/sounds/laser.wav',
        { volume: 0.4, cooldownMs: 400 }
      );

      return { world };
    },
  },
  {
    id: 'master_systems_lab',
    name: 'Destruction, SPH Fluid & Nature Lab',
    category: 'physics',
    summary:
      'Showcases deferred polygon fragmentation, breakable joints, SPH 2D fluid simulation with rigid-body buoyancy, rigidness (0-1) comparison, and UV-mapped sprite softbody/rigid modes.',
    code: `import { World, alphaConsole } from 'alpha';

export function build() {
  const world = new World({ width: 900, height: 540, gravity: { x: 0, y: 460 } });
  alphaConsole.info('Loaded Destruction, SPH Fluid & Nature Lab');

  // 1. SPH Fluid tank with buoyant floating block
  world.fluid.addContainer({ x: 30, y: 210, width: 320, height: 290, color: '#0EA5E9' });
  world.fluid.spawnBlock(80, 290, 9, 6, 15, '#38BDF8');
  world.createBody({
    type: 'dynamic',
    shape: 'box',
    label: 'Buoyant Raft',
    position: { x: 185, y: 255 },
    width: 72,
    height: 22,
    density: 0.45,
    rigidness: 0.9,
    color: '#F59E0B',
  });

  // 2. Destructible stone crates stacked above static anvil
  world.createBody({
    type: 'static',
    shape: 'box',
    label: 'Anvil Platform',
    position: { x: 560, y: 485 },
    width: 300,
    height: 24,
    color: '#475569',
  });
  for (let i = 0; i < 3; i++) {
    const crate = world.createBody({
      type: 'dynamic',
      shape: 'box',
      label: \`Destructible_\${i + 1}\`,
      position: { x: 520 + i * 56, y: 390 - i * 38 },
      width: 52,
      height: 52,
      rigidness: 0.95,
      color: '#F59E0B',
      strokeColor: '#FDE68A',
    });
    world.destruction.makeDestructible(crate, {
      maxHealth: 60,
      damageThreshold: 80,
      fragmentCount: 5,
      fragmentLife: 14,
      shatterImpulse: 105,
    });
  }

  // 3. Softbody textured sprite comparing low rigidness (squishy)
  world.createSprite({
    image: 'assets/sprites/bird_hero.svg',
    nature: 'softbody',
    position: { x: 740, y: 170 },
    width: 108,
    height: 108,
    rigidness: 0.3,
    meshCols: 4,
    meshRows: 4,
    pinnedIndices: [0, 3],
  });

  return { world };
}`,
    build: () => {
      const world = new alpha.World({ width: 900, height: 540, gravity: { x: 0, y: 460 } });
      alpha.alphaConsole.info('Loaded Destruction, SPH Fluid & Nature Lab');

      world.fluid.addContainer({ x: 30, y: 210, width: 320, height: 290, color: '#0EA5E9' });
      world.fluid.spawnBlock(80, 290, 9, 6, 15, '#38BDF8');
      world.createBody({
        type: 'dynamic',
        shape: 'box',
        label: 'Buoyant Raft',
        position: { x: 185, y: 255 },
        width: 72,
        height: 22,
        density: 0.45,
        rigidness: 0.9,
        color: '#F59E0B',
      });

      world.createBody({
        type: 'static',
        shape: 'box',
        label: 'Anvil Platform',
        position: { x: 560, y: 485 },
        width: 300,
        height: 24,
        color: '#475569',
      });
      for (let i = 0; i < 3; i++) {
        const crate = world.createBody({
          type: 'dynamic',
          shape: 'box',
          label: `Destructible_${i + 1}`,
          position: { x: 520 + i * 56, y: 390 - i * 38 },
          width: 52,
          height: 52,
          rigidness: 0.95,
          color: '#F59E0B',
          strokeColor: '#FDE68A',
        });
        world.destruction.makeDestructible(crate, {
          maxHealth: 60,
          damageThreshold: 80,
          fragmentCount: 5,
          fragmentLife: 14,
          shatterImpulse: 105,
        });
      }

      world.createSprite({
        image: 'assets/sprites/bird_hero.svg',
        nature: 'softbody',
        position: { x: 740, y: 170 },
        width: 108,
        height: 108,
        rigidness: 0.3,
        meshCols: 4,
        meshRows: 4,
        pinnedIndices: [0, 3],
      });

      return { world };
    },
  },
  {
    id: 'html5_react_ui_lab',
    name: 'HTML5 + React + Math UI Lab',
    category: 'physics',
    summary:
      'Combines live Alpha physics bodies, native JS Math, console logging, and interactive HTML5/React headings, buttons, and a <dialog> box inside the exact same output window.',
    code: `import { useState } from 'react';
import { World } from 'alpha';

export function build() {
  const world = new World({ width: 900, height: 540, gravity: { x: 0, y: 480 } });

  // Use native JS/TS built-ins (Math, Date, Map, JSON) & console
  const radius = Math.round(20 + Math.abs(Math.sin(Math.PI / 3)) * 18);
  console.log('Spawned with native Math', { radius, pi: Math.PI, now: new Date().toISOString() });

  world.createBody({
    type: 'static',
    shape: 'box',
    position: { x: 450, y: 500 },
    width: 820,
    height: 24,
    color: '#334155',
  });

  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const x = 450 + Math.cos(angle) * 140;
    const y = 240 + Math.sin(angle) * 60;
    const box = world.createBody({
      type: 'dynamic',
      shape: i % 2 === 0 ? 'box' : 'circle',
      position: { x, y },
      width: 48,
      height: 48,
      radius,
      rigidness: 0.85,
      color: i % 2 === 0 ? '#38BDF8' : '#F59E0B',
    });
    world.destruction.makeDestructible(box, { maxHealth: 75, fragmentCount: 5 });
  }

  function Overlay() {
    const [count, setCount] = useState(0);
    const [dialogOpen, setDialogOpen] = useState(false);

    const dropOrb = () => {
      const n = count + 1;
      setCount(n);
      const x = 220 + (Math.random() * 460);
      world.createBody({
        type: 'dynamic',
        shape: 'circle',
        position: { x, y: 100 },
        radius: 18 + Math.floor(Math.random() * 14),
        restitution: 0.72,
        color: n % 2 === 0 ? '#22D3EE' : '#FB7185',
      });
      console.info('Dropped orb #' + n, { totalBodies: world.rigidBodies.length });
    };

    return (
      <div style={{ padding: 16, fontFamily: 'system-ui, sans-serif', color: '#F8FAFC' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, textShadow: '0 2px 6px rgba(0,0,0,0.65)' }}>
            Alpha + React + HTML5 Stage
          </h2>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={dropOrb}
              style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid #38BDF8', background: '#0EA5E9', color: '#082F49', fontWeight: 700, cursor: 'pointer' }}
            >
              Drop Orb ({count})
            </button>
            <button
              type="button"
              onClick={() => setDialogOpen(true)}
              style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid #64748B', background: 'rgba(15,23,42,0.85)', color: '#E2E8F0', fontWeight: 600, cursor: 'pointer' }}
            >
              Open Dialog
            </button>
          </div>
        </div>

        <dialog
          open={dialogOpen}
          style={{
            marginTop: 48,
            maxWidth: 340,
            borderRadius: 10,
            border: '1px solid #38BDF8',
            background: 'rgba(15, 23, 42, 0.94)',
            color: '#F8FAFC',
            padding: 16,
            boxShadow: '0 18px 40px rgba(0,0,0,0.55)',
          }}
        >
          <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>Same Output Window Dialog</h3>
          <p style={{ margin: '0 0 12px', fontSize: 12, color: '#CBD5E1' }}>
            Standard HTML5 &lt;dialog&gt;, headings, buttons, and React state run live on top of the physics canvas.
          </p>
          <button
            type="button"
            onClick={() => setDialogOpen(false)}
            style={{ padding: '5px 12px', borderRadius: 6, border: 'none', background: '#38BDF8', color: '#0F172A', fontWeight: 700, cursor: 'pointer' }}
          >
            Close
          </button>
        </dialog>
      </div>
    );
  }

  return { world, ui: Overlay };
}`,
    build: () => {
      const world = new alpha.World({ width: 900, height: 540, gravity: { x: 0, y: 480 } });
      const radius = Math.round(20 + Math.abs(Math.sin(Math.PI / 3)) * 18);
      alpha.alphaConsole.info('Loaded HTML5 + React + Math UI Lab', {
        radius,
        pi: Number(Math.PI.toFixed(4)),
      });

      world.createBody({
        type: 'static',
        shape: 'box',
        position: { x: 450, y: 500 },
        width: 820,
        height: 24,
        color: '#334155',
      });

      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2;
        const x = 450 + Math.cos(angle) * 140;
        const y = 240 + Math.sin(angle) * 60;
        const box = world.createBody({
          type: 'dynamic',
          shape: i % 2 === 0 ? 'box' : 'circle',
          position: { x, y },
          width: 48,
          height: 48,
          radius,
          rigidness: 0.85,
          color: i % 2 === 0 ? '#38BDF8' : '#F59E0B',
        });
        world.destruction.makeDestructible(box, { maxHealth: 75, fragmentCount: 5 });
      }

      if (typeof document !== 'undefined') {
        let count = 0;
        const root = document.createElement('div');
        root.style.cssText = 'padding:16px;font-family:system-ui,sans-serif;color:#F8FAFC;';

        const bar = document.createElement('div');
        bar.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:12px;';

        const heading = document.createElement('h2');
        heading.textContent = 'Alpha + HTML5 + React Stage';
        heading.style.cssText = 'margin:0;font-size:18px;font-weight:700;text-shadow:0 2px 6px rgba(0,0,0,0.65);';

        const actions = document.createElement('div');
        actions.style.cssText = 'display:flex;gap:8px;';

        const dropBtn = document.createElement('button');
        dropBtn.type = 'button';
        dropBtn.textContent = 'Drop Orb (0)';
        dropBtn.style.cssText =
          'padding:6px 12px;border-radius:6px;border:1px solid #38BDF8;background:#0EA5E9;color:#082F49;font-weight:700;cursor:pointer;';

        const dialogBtn = document.createElement('button');
        dialogBtn.type = 'button';
        dialogBtn.textContent = 'Open Dialog';
        dialogBtn.style.cssText =
          'padding:6px 12px;border-radius:6px;border:1px solid #64748B;background:rgba(15,23,42,0.85);color:#E2E8F0;font-weight:600;cursor:pointer;';

        const dialog = document.createElement('dialog');
        dialog.style.cssText =
          'margin-top:48px;max-width:340px;border-radius:10px;border:1px solid #38BDF8;background:rgba(15,23,42,0.94);color:#F8FAFC;padding:16px;box-shadow:0 18px 40px rgba(0,0,0,0.55);';
        const dTitle = document.createElement('h3');
        dTitle.textContent = 'Same Output Window Dialog';
        dTitle.style.cssText = 'margin:0 0 6px;font-size:15px;';
        const dBody = document.createElement('p');
        dBody.textContent =
          'Standard HTML5 <dialog>, headings, buttons, and React TSX run live inside the same output window. Click Run to switch to the editable React TSX overlay.';
        dBody.style.cssText = 'margin:0 0 12px;font-size:12px;color:#CBD5E1;';
        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.textContent = 'Close';
        closeBtn.style.cssText =
          'padding:5px 12px;border-radius:6px;border:none;background:#38BDF8;color:#0F172A;font-weight:700;cursor:pointer;';

        dropBtn.addEventListener('click', () => {
          count += 1;
          dropBtn.textContent = `Drop Orb (${count})`;
          const x = 220 + Math.random() * 460;
          world.createBody({
            type: 'dynamic',
            shape: 'circle',
            position: { x, y: 100 },
            radius: 18 + Math.floor(Math.random() * 14),
            restitution: 0.72,
            color: count % 2 === 0 ? '#22D3EE' : '#FB7185',
          });
          alpha.alphaConsole.info(`Dropped orb #${count}`, { totalBodies: world.rigidBodies.length });
        });
        dialogBtn.addEventListener('click', () => {
          dialog.open = true;
        });
        closeBtn.addEventListener('click', () => {
          dialog.open = false;
        });

        dialog.append(dTitle, dBody, closeBtn);
        actions.append(dropBtn, dialogBtn);
        bar.append(heading, actions);
        root.append(bar, dialog);
        world.mountHTML(root);
      }

      return { world };
    },
  },
  {
    id: 'portrait_arcade_drop',
    name: 'Portrait Arcade Drop (mode: portrait)',
    category: 'physics',
    summary:
      "Demonstrates World({ mode: 'portrait' }) with default 540x900 vertical staging, peg bumpers, and an interactive capsule spinner.",
    code: `import { World, createSpinner } from 'alpha';

export function build() {
  const world = new World({
    mode: 'portrait',
    gravity: { x: 0, y: 520 },
    backgroundColor: '#0B111E',
  });

  // Funnel walls inside 540x900 portrait bounds
  world.createBody({
    type: 'static',
    shape: 'box',
    position: { x: 110, y: 310 },
    width: 190,
    height: 16,
    angle: 0.42,
    color: '#475569',
  });
  world.createBody({
    type: 'static',
    shape: 'box',
    position: { x: 430, y: 310 },
    width: 190,
    height: 16,
    angle: -0.42,
    color: '#475569',
  });

  // Center motorized bumper
  createSpinner(world, {
    position: { x: 270, y: 490 },
    length: 165,
    thickness: 14,
    motorSpeed: 3.2,
    color: '#F59E0B',
  });

  // Peg grid & falling spheres
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4; col++) {
      world.createBody({
        type: 'static',
        shape: 'circle',
        position: { x: 135 + col * 90 + (row % 2) * 32, y: 615 + row * 72 },
        radius: 11,
        restitution: 0.8,
        color: '#38BDF8',
      });
    }
  }

  for (let i = 0; i < 8; i++) {
    world.createBody({
      type: 'dynamic',
      shape: 'circle',
      position: { x: 150 + i * 34, y: 90 + (i % 3) * 38 },
      radius: 14,
      restitution: 0.72,
      rigidness: 0.9,
      color: i % 2 === 0 ? '#22D3EE' : '#FB7185',
    });
  }

  return { world };
}`,
    build: () => {
      const world = new alpha.World({
        mode: 'portrait',
        gravity: { x: 0, y: 520 },
        backgroundColor: '#0B111E',
      });

      world.createBody({
        type: 'static',
        shape: 'box',
        position: { x: 110, y: 310 },
        width: 190,
        height: 16,
        angle: 0.42,
        color: '#475569',
      });
      world.createBody({
        type: 'static',
        shape: 'box',
        position: { x: 430, y: 310 },
        width: 190,
        height: 16,
        angle: -0.42,
        color: '#475569',
      });

      alpha.createSpinner(world, {
        position: { x: 270, y: 490 },
        length: 165,
        thickness: 14,
        motorSpeed: 3.2,
        color: '#F59E0B',
      });

      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 4; col++) {
          world.createBody({
            type: 'static',
            shape: 'circle',
            position: { x: 135 + col * 90 + (row % 2) * 32, y: 615 + row * 72 },
            radius: 11,
            restitution: 0.8,
            color: '#38BDF8',
          });
        }
      }

      for (let i = 0; i < 8; i++) {
        world.createBody({
          type: 'dynamic',
          shape: 'circle',
          position: { x: 150 + i * 34, y: 90 + (i % 3) * 38 },
          radius: 14,
          restitution: 0.72,
          rigidness: 0.9,
          color: i % 2 === 0 ? '#22D3EE' : '#FB7185',
        });
      }

      return { world };
    },
  },
];
