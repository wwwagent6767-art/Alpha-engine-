ALPHA — 2D TypeScript Physics & Game Engine

<p align="center">
  <strong>A modular, extensible 2D physics and game simulation engine built with TypeScript.</strong>
</p>Alpha is a TypeScript-based 2D physics and game development engine designed to provide developers with a flexible foundation for building physics-driven games, interactive simulations, mechanical systems, and complex 2D environments.

It combines rigid-body dynamics, soft-body simulation, particle systems, collision detection, constraint solving, physical laws, animation, input handling, and rendering tools within a modular architecture.

Alpha aims to make advanced physics and game mechanics accessible through reusable APIs while keeping the underlying simulation systems extensible and customizable.

---

Overview

Alpha is more than a basic collision and gravity library.

It provides multiple interconnected simulation systems that allow developers to experiment with physical interactions, mechanical structures, environmental forces, and game-oriented behaviors.

The engine is written primarily in TypeScript and JavaScript, with a modular source architecture that separates major physics and game systems.

Its design focuses on:

- Modular architecture.
- Extensible physics systems.
- Reusable simulation components.
- Multiple collision geometries.
- Custom physical laws.
- Rigid and deformable object simulation.
- Game-oriented systems.
- TypeScript-first development.

---

Core Physics Systems

1. Rigid Body Dynamics

Alpha includes a rigid-body simulation system for representing objects with physical properties and motion.

Features include:

- Position and velocity integration.
- Angular velocity and rotation.
- Mass and inertia-based behavior.
- Force and torque application.
- Gravity interaction.
- Restitution.
- Static and dynamic friction.
- Collision response.
- Positional penetration correction.

Rigid bodies can interact with other physical objects through the engine's collision and constraint systems.

2. Collision Detection

Alpha implements multiple collision detection algorithms for different geometric shapes.

Supported collision combinations include:

Collision Type| Support
Circle vs Circle| Implemented
Circle vs Polygon| Implemented
Capsule vs Circle| Implemented
Capsule vs Capsule| Implemented
Capsule vs Polygon| Implemented
Polygon vs Polygon| Implemented

The collision architecture includes:

- Broadphase collision detection using spatial hashing.
- Shape-specific narrowphase collision detection.
- Contact manifolds.
- Contact point generation.
- Collision response.
- Penetration correction.
- Collision lifecycle events.
- Sensor support.
- Raycasting utilities.

The engine uses a sequential impulse-based solver for contact and constraint resolution.

3. Soft Body Physics

Alpha includes a soft-body simulation system for deformable physical structures.

It provides a foundation for simulating objects that can change shape under physical forces rather than behaving as perfectly rigid objects.

Soft-body functionality can be used for experimental simulations, deformable structures, and physics-driven game mechanics.

4. Particle System

Alpha features a particle simulation system with capabilities including:

- Particle spawning.
- Particle bursts.
- Particle lifetime management.
- Particle-particle interactions.
- Spatial hashing.
- Pressure-like repulsion.
- Viscosity blending.
- Interaction with rigid bodies.

The default particle capacity is configurable through the particle system's implementation, with a default maximum of 1,500 particles.

5. Joints and Constraints

Alpha includes a collection of joint and constraint systems for connecting physical objects.

These systems provide the foundation for creating mechanical assemblies, linked structures, ropes, and articulated physical mechanisms.

6. Chains and Ropes

The engine includes chain and rope-related systems for creating connected physical structures.

These can be used for:

- Rope-based mechanics.
- Linked objects.
- Swinging structures.
- Mechanical connections.

---

### Publishing Systems (v1.1+)

- **Developer Console (`alphaConsole`)**: `log`, `info`, `debug`, `warn`, `error`, circular-safe object/array inspection, timestamps, stack traces, repeat collapsing, search/level/source filtering, clear, and **unlimited entries by default** (optional finite cap). Integrated into the playground drawer and standalone exported runtime (`window.alphaConsole`). Native `console.*` calls in user scripts mirror automatically to `alphaConsole`.
- **Destructible World (`world.destruction`)**: Damage-based destruction, deterministic Sutherland-Hodgman convex polygon fragmentation, momentum transfer, breakable joints (impulse/stretch/torque), configurable thresholds, **unlimited fragments & event history by default** (optional finite cap), fragment lifetimes, and strictly deferred world mutations flushed after substeps.
- **SPH 2D Fluid Simulator (`world.fluid`)**: Separate from the decorative `ParticleSystem`. Reuses `SpatialHashGrid` for neighbor queries with Poly6 density, Spiky pressure gradient, Laplacian viscosity, approximate surface tension cohesion, gravity, fluid emitters, containers, bidirectional rigid-body interaction, buoyancy, and debug visualization. **Unlimited particles by default** (optional finite cap via `setMaxParticles(n)`).
- **Rigidness (`0–1`) & `world.createBody()`**: Unified `rigidness` property (`0` = flexible/compliant, `1` = rigid/stiff) wired to contact compliance, softbody stiffness/damping/PBD iterations, and joint rigidness independently of mass, density, and tear strength.
- **Nature — Image to Physics (`world.createSprite()`)**: Converts images into `'rigid'` (with alpha-contour convex hull helper `extractColliderFromImageData`), `'softbody'` (editable UV-mapped triangle mesh with affine canvas rendering), or `'ragdoll'` (articulated multi-bone skeleton with honest guidance warning when a single flat image has no `boneSprites` map).
- **Native JS/TS Built-ins, HTML5 & React TSX (Same Output Window)**: Full ES2023 + DOM built-ins (`Math`, `Date`, `JSON`, `Map`, `Set`, `Promise`, `console`, etc.), React 19 TSX/JSX compilation, and `world.mountHTML()` / returned `{ world, ui }` overlays layered directly inside the same output window as the physics canvas (and inside `#alpha-ui-overlay` in exported standalone builds).
- Physics-driven interaction systems.

7. Assemblies and Ragdolls

Alpha provides higher-level physical construction systems, including assemblies and ragdoll-oriented functionality.

These systems help developers create more complex physical structures using reusable components.

---

Physical Laws and Environmental Forces

One of Alpha's major design goals is to support more than conventional gravity-based simulations.

The engine includes implementations of multiple physical force systems.

Available Physical Laws

- Gravity.
- Orbital gravity.
- Drag and friction.
- Speed limiting.
- Pressure and buoyancy.
- Force fields.
- Lift.
- Magnus effect.
- Aerodynamic pitch.
- Wind and turbulence.
- Electrostatic forces.
- Magnetic Lorentz forces.
- Centrifugal forces.
- Harmonic anchors.

These systems provide a foundation for creating varied physical environments and experimental simulations.

Multiple physical laws can be integrated into a simulation, subject to their implementation and interaction behavior.

---

Game Development Systems

Alpha also includes game-oriented systems beyond its core physics functionality.

Game Management

The game module provides functionality for managing game states and game-related events.

Its features include:

- Game state management.
- Event handling.
- Score management.
- Lives management.
- Game-oriented logic integration.

Animation

Alpha includes an animation system intended to support animated objects and game-related motion.

Input Handling

The engine includes keyboard, pointer, and touch interaction support.

Ink & Bones Integration

Alpha includes integration with the Ink & Bones system for additional animation and rig-related functionality.

Rendering

Alpha provides a 2D rendering system through its renderer architecture.

It also includes debugging-oriented functionality to assist with inspecting simulation behavior.

Media and Window Systems

Additional modules provide media-related utilities and window-oriented functionality for the game environment.

---

Architecture

Alpha follows a modular TypeScript architecture.

Its major source modules include:

Module| Responsibility
"world.ts"| Physics world and simulation pipeline
"rigidBody.ts"| Rigid-body behavior
"softBody.ts"| Deformable body simulation
"particles.ts"| Particle simulation
"collision.ts"| Collision detection and related utilities
"joints.ts"| Joint and constraint systems
"chains.ts"| Chain and rope systems
"assemblies.ts"| Higher-level physical assemblies
"laws.ts"| Environmental forces and physical laws
"game.ts"| Game-oriented functionality
"animation.ts"| Animation systems
"renderer.ts"| 2D rendering
"media.ts"| Media-related functionality
"window.ts"| Window-related functionality
"box2d.ts"| Box2D-related integration

The public API is exposed through the main Alpha entry point:

import {
  World,
  RigidBody,
  SoftBody,
  ParticleSystem,
  Joint,
  AlphaGame,
  CanvasRenderer2D
} from "./lib/alpha";

The exact APIs and constructor signatures should be checked against the current source implementation.

---

Simulation Pipeline

The physics world coordinates the major simulation stages.

The current architecture includes operations broadly organized around:

1. Applying physical laws and forces.
2. Processing joint and soft-body forces.
3. Integrating velocities.
4. Detecting collisions.
5. Generating collision events.
6. Solving contacts and constraints.
7. Integrating positions.
8. Correcting penetration.
9. Processing soft-body and particle-related post-integration operations.

The engine uses semi-implicit Euler integration and supports simulation substeps.

Bullet bodies receive additional substep handling, although this should not be considered equivalent to a complete swept continuous collision detection implementation.

---

Design Philosophy

Alpha is designed around the idea that a physics engine should provide reusable building blocks rather than limiting developers to a small collection of predefined game mechanics.

Its architecture brings together:

- Low-level physical simulation.
- Higher-level mechanical systems.
- Environmental force models.
- Game-oriented abstractions.
- Rendering and interaction functionality.

The goal is to let developers build everything from simple physics experiments to more complex interactive 2D game environments.

---

Current Development Status

Alpha is an actively developing physics and game engine.

Although it already contains a broad range of simulation systems, it should not yet be considered a fully production-validated replacement for mature physics engines.

The following areas require additional validation and improvement:

- More comprehensive continuous collision detection.
- Fixed-timestep and accumulated-time handling.
- Contact capacity behavior in dense simulations.
- Large-scale collision stress testing.
- Sequential impulse solver stability.
- Soft-body and particle system stress testing.
- Numerical robustness under extreme inputs.
- Long-running simulation stability.
- Cross-platform determinism validation.
- Comprehensive automated physics regression tests.
- Performance benchmarking across different scene complexities.

The current contact/manifold processing includes a capacity limit of 512, which requires further validation in dense scenes.

The current simulation timestep handling also requires additional work to ensure that excess elapsed time is managed appropriately during large frame delays.

These limitations are acknowledged development areas, not claims that every affected scenario is currently broken.

---

Testing and Reliability

Alpha's production-readiness work focuses on establishing measurable correctness rather than relying solely on successful compilation.

Future validation includes:

- Collision algorithm regression tests.
- Rigid-body stability tests.
- High-speed collision tests.
- Dense contact scenarios.
- Joint and constraint stress tests.
- Particle and soft-body benchmarks.
- Long-running simulation tests.
- Numerical edge-case testing.
- Frame-rate independence testing.

Performance and stability claims should be based on reproducible benchmarks and automated test results.

---

Technology

- Primary language: TypeScript
- Runtime ecosystem: JavaScript
- Physics architecture: Modular custom simulation systems
- Collision architecture: Broadphase spatial hashing and shape-specific narrowphase
- Contact solver: Sequential impulse-based solver
- Integration: Semi-implicit Euler with simulation substeps
- Rendering: 2D rendering architecture

---

Future Direction

Alpha is being developed with the long-term goal of becoming a flexible environment for physics-driven game creation.

Potential development directions include:

- Improved continuous collision detection.
- Advanced solver improvements.
- Better simulation determinism.
- Expanded physical simulation systems.
- Improved debugging and profiling.
- Standalone game export.
- Web game deployment.
- Android packaging.
- Desktop packaging.
- More extensive automated testing.
- Performance and memory optimizations.

These are development goals and should not be interpreted as already completed features.

---

Philosophy

Build the physics. Understand the mechanics. Create beyond the ordinary.

Alpha aims to provide developers with the tools to explore physical behavior, construct complex interactions, and build creative 2D experiences using a modular TypeScript foundation.

---

Alpha — 2D TypeScript Physics & Game Engine.
