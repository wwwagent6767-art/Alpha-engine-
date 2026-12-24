'use client';

import React, { useMemo, useState } from 'react';
import { Flame, Droplets, Image as ImageIcon, Plus, Trash2, AlertTriangle } from 'lucide-react';
import {
  NatureMode,
  World,
  alphaConsole,
  generateEditableSoftMesh,
} from '@/lib/alpha';

interface SystemsPanelProps {
  world: World;
  onWorldMutated: () => void;
}

const DEFAULT_SPRITE_PRESETS = [
  { label: 'Hero Bird', src: 'assets/sprites/bird_hero.svg' },
  { label: 'Gold Coin', src: 'assets/sprites/gold_coin.svg' },
  { label: 'Spiky Enemy', src: 'assets/sprites/spiky_enemy.svg' },
];

function patchDestruction(world: World, updates: Partial<World['destruction']>): void {
  Object.assign(world.destruction, updates);
}

function patchFluid(world: World, updates: Partial<World['fluid']>): void {
  Object.assign(world.fluid, updates);
}

export default function SystemsPanel({ world, onWorldMutated }: SystemsPanelProps) {
  const [, setTick] = useState(0);
  const bump = () => {
    setTick((t) => t + 1);
    onWorldMutated();
  };

  // Nature Image-to-Physics local form state
  const [natureMode, setNatureMode] = useState<NatureMode>('softbody');
  const [spriteSrc, setSpriteSrc] = useState<string>('assets/sprites/bird_hero.svg');
  const [natureRigidness, setNatureRigidness] = useState<number>(0.45);
  const [meshCols, setMeshCols] = useState<number>(4);
  const [meshRows, setMeshRows] = useState<number>(4);
  const [skeletonPreset, setSkeletonPreset] = useState<
    'frontViewHuman11' | 'sideViewHuman11' | 'sideViewElephant'
  >('frontViewHuman11');
  const [pinnedNodes, setPinnedNodes] = useState<number[]>([0, 3]);
  const [nodeOffsets, setNodeOffsets] = useState<Record<number, { x: number; y: number }>>({});
  const [lastNatureWarning, setLastNatureWarning] = useState<string | null>(null);

  const previewMesh = useMemo(() => {
    return generateEditableSoftMesh(meshCols, meshRows, 140, 140, { x: 90, y: 90 }, pinnedNodes);
  }, [meshCols, meshRows, pinnedNodes]);

  const dStats = world.destruction.getStats();
  const fStats = world.fluid.getStats();

  const togglePin = (idx: number) => {
    setPinnedNodes((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
    );
  };

  const handleSpawnDestructibleCrate = () => {
    const body = world.createBody({
      type: 'dynamic',
      shape: 'box',
      label: 'Destructible Crate',
      position: { x: 260 + Math.random() * 340, y: 120 },
      width: 68,
      height: 68,
      density: 1.2,
      restitution: 0.15,
      rigidness: 0.92,
      color: '#F59E0B',
      strokeColor: '#FDE68A',
    });
    world.destruction.makeDestructible(body, {
      maxHealth: 80,
      damageThreshold: 90,
      damageScale: 0.35,
      fragmentCount: 5,
      fragmentLife: 12,
      shatterImpulse: 110,
    });
    alphaConsole.info('Spawned destructible crate', { id: body.id, maxHealth: 80 });
    bump();
  };

  const handleShatterAll = () => {
    const entries = world.destruction.getDestructibleEntries();
    for (const e of entries) {
      world.destruction.shatterBody(e.body);
    }
    world.destruction.flushDeferred(world);
    bump();
  };

  const handleSpawnFluidSplash = () => {
    if (world.fluid.containers.length === 0) {
      world.fluid.addContainer({
        x: 60,
        y: 260,
        width: 340,
        height: 240,
        color: '#0EA5E9',
      });
    }
    world.fluid.spawnBlock(140, 290, 9, 6, 15, '#38BDF8');
    alphaConsole.info('Spawned SPH fluid block', { totalParticles: world.fluid.particles.length });
    bump();
  };

  const handleAddFluidEmitter = () => {
    world.fluid.addEmitter({
      x: 220,
      y: 120,
      direction: { x: 0.12, y: 1 },
      speed: 220,
      rate: 28,
      spread: 0.2,
      color: '#38BDF8',
    });
    bump();
  };

  const handleSpawnNatureEntity = () => {
    const handle = world.createSprite({
      image: spriteSrc,
      nature: natureMode,
      position: { x: 450, y: 180 },
      width: 110,
      height: 110,
      rigidness: natureRigidness,
      meshCols,
      meshRows,
      pinnedIndices: natureMode === 'softbody' ? pinnedNodes : undefined,
      skeletonPreset,
      ragdollScale: 84,
      label: `Nature_${natureMode}`,
    });

    if (handle.softBody) {
      for (const [idxStr, off] of Object.entries(nodeOffsets)) {
        const idx = Number(idxStr);
        const node = handle.softBody.nodes[idx];
        if (node) {
          handle.updateMeshNode(idx, {
            x: node.position.x + off.x,
            y: node.position.y + off.y,
          });
        }
      }
    }

    if (handle.warnings.length > 0) {
      setLastNatureWarning(handle.warnings[0]);
    } else {
      setLastNatureWarning(null);
    }

    alphaConsole.info(`Created nature sprite entity (${natureMode})`, {
      src: spriteSrc,
      rigidness: natureRigidness,
      warnings: handle.warnings,
    });
    bump();
  };

  return (
    <div className="space-y-5 text-xs">
      {/* 1. Destructible World Subsystem */}
      <section className="p-3 rounded-md border border-slate-800 bg-slate-900/45 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-semibold text-slate-100">
            <Flame className="w-3.5 h-3.5 text-amber-400" />
            <span>Destructible World</span>
          </div>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={world.destruction.enabled}
              onChange={(e) => {
                patchDestruction(world, { enabled: e.target.checked });
                bump();
              }}
              className="accent-amber-500"
            />
            Enabled
          </label>
        </div>

        <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-[10px] text-slate-300 bg-slate-950/60 p-2 rounded border border-slate-800/80">
          <div>
            <div className="text-slate-500">Tracked</div>
            <div className="text-slate-100">{dStats.trackedBodies}</div>
          </div>
          <div>
            <div className="text-slate-500">Shards</div>
            <div className="text-amber-300">
              {dStats.activeFragments}/{Number.isFinite(dStats.maxFragments) ? dStats.maxFragments : '∞'}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Fractures</div>
            <div className="text-slate-100">{dStats.totalFractures}</div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400">Max Active Fragments</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    patchDestruction(world, {
                      maxFragments: Number.isFinite(world.destruction.maxFragments)
                        ? Number.POSITIVE_INFINITY
                        : 200,
                    });
                    bump();
                  }}
                  className={`px-1.5 py-0.5 rounded border text-[10px] ${
                    !Number.isFinite(world.destruction.maxFragments)
                      ? 'bg-amber-500/20 text-amber-200 border-amber-500/40'
                      : 'bg-slate-900 text-slate-400 border-slate-700'
                  }`}
                >
                  ∞ Unlimited
                </button>
                <span className="font-mono text-slate-200">
                  {Number.isFinite(world.destruction.maxFragments) ? world.destruction.maxFragments : '∞'}
                </span>
              </div>
            </div>
            {Number.isFinite(world.destruction.maxFragments) && (
              <input
                type="number"
                min={1}
                step={25}
                value={world.destruction.maxFragments}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  patchDestruction(world, {
                    maxFragments: v <= 0 ? Number.POSITIVE_INFINITY : Math.floor(v),
                  });
                  bump();
                }}
                className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-[11px] font-mono text-slate-200"
              />
            )}
          </div>

          <label className="block space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-400">Default Impact Threshold</span>
              <span className="font-mono text-slate-200">
                {Math.round(world.destruction.defaultDamageThreshold)}
              </span>
            </div>
            <input
              type="range"
              min={20}
              max={400}
              step={10}
              value={world.destruction.defaultDamageThreshold}
              onChange={(e) => {
                patchDestruction(world, { defaultDamageThreshold: Number(e.target.value) });
                bump();
              }}
              className="w-full accent-amber-500"
            />
          </label>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleSpawnDestructibleCrate}
            className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-medium"
          >
            <Plus className="w-3.5 h-3.5" />
            Spawn Crate
          </button>
          <button
            type="button"
            onClick={handleShatterAll}
            className="flex-1 px-2.5 py-1.5 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-200 font-medium"
          >
            Shatter All
          </button>
        </div>
      </section>

      {/* 2. SPH Fluid Simulation Subsystem */}
      <section className="p-3 rounded-md border border-slate-800 bg-slate-900/45 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-semibold text-slate-100">
            <Droplets className="w-3.5 h-3.5 text-sky-400" />
            <span>SPH Fluid Simulator</span>
          </div>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={world.fluid.enabled}
              onChange={(e) => {
                patchFluid(world, { enabled: e.target.checked });
                bump();
              }}
              className="accent-sky-500"
            />
            Enabled
          </label>
        </div>

        <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-[10px] text-slate-300 bg-slate-950/60 p-2 rounded border border-slate-800/80">
          <div>
            <div className="text-slate-500">Particles</div>
            <div className="text-sky-300">
              {fStats.particleCount}/{Number.isFinite(fStats.maxParticles) ? fStats.maxParticles : '∞'}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Avg ρ</div>
            <div className="text-slate-100">{fStats.averageDensity.toFixed(2)}</div>
          </div>
          <div>
            <div className="text-slate-500">Emitters</div>
            <div className="text-slate-100">{fStats.emitterCount}</div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400">Particle Limit</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    world.fluid.setMaxParticles(
                      Number.isFinite(world.fluid.maxParticles) ? Number.POSITIVE_INFINITY : 600
                    );
                    bump();
                  }}
                  className={`px-1.5 py-0.5 rounded border text-[10px] ${
                    !Number.isFinite(world.fluid.maxParticles)
                      ? 'bg-sky-500/20 text-sky-200 border-sky-500/40'
                      : 'bg-slate-900 text-slate-400 border-slate-700'
                  }`}
                >
                  ∞ Unlimited
                </button>
                <span className="font-mono text-slate-200">
                  {Number.isFinite(world.fluid.maxParticles) ? world.fluid.maxParticles : '∞'}
                </span>
              </div>
            </div>
            {Number.isFinite(world.fluid.maxParticles) && (
              <input
                type="number"
                min={1}
                step={50}
                value={world.fluid.maxParticles}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  world.fluid.setMaxParticles(v <= 0 ? Number.POSITIVE_INFINITY : Math.floor(v));
                  bump();
                }}
                className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-[11px] font-mono text-slate-200"
              />
            )}
          </div>

          <label className="block space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-400">Pressure Stiffness (k)</span>
              <span className="font-mono text-slate-200">{Math.round(world.fluid.gasConstant)}</span>
            </div>
            <input
              type="range"
              min={200}
              max={4000}
              step={100}
              value={world.fluid.gasConstant}
              onChange={(e) => {
                patchFluid(world, { gasConstant: Number(e.target.value) });
                bump();
              }}
              className="w-full accent-sky-500"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-400">Viscosity (μ)</span>
              <span className="font-mono text-slate-200">{Math.round(world.fluid.viscosity)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={600}
              step={15}
              value={world.fluid.viscosity}
              onChange={(e) => {
                patchFluid(world, { viscosity: Number(e.target.value) });
                bump();
              }}
              className="w-full accent-sky-500"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-400">Surface Tension</span>
              <span className="font-mono text-slate-200">
                {world.fluid.surfaceTension.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={world.fluid.surfaceTension}
              onChange={(e) => {
                patchFluid(world, { surfaceTension: Number(e.target.value) });
                bump();
              }}
              className="w-full accent-sky-500"
            />
          </label>
        </div>

        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={handleSpawnFluidSplash}
            className="flex-1 px-2 py-1.5 rounded bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-200 font-medium"
          >
            Spawn Block
          </button>
          <button
            type="button"
            onClick={handleAddFluidEmitter}
            className="flex-1 px-2 py-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-medium"
          >
            + Emitter
          </button>
          <button
            type="button"
            onClick={() => {
              world.fluid.clear();
              bump();
            }}
            className="p-1.5 rounded bg-slate-800 hover:bg-rose-950/60 border border-slate-700 text-slate-300 hover:text-rose-300"
            title="Clear all fluid particles, emitters & containers"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      {/* 3. Nature Property — Image to Physics */}
      <section className="p-3 rounded-md border border-slate-800 bg-slate-900/45 space-y-3">
        <div className="flex items-center gap-1.5 font-semibold text-slate-100">
          <ImageIcon className="w-3.5 h-3.5 text-cyan-400" />
          <span>Nature: Image to Physics</span>
        </div>

        <div className="grid grid-cols-3 gap-1 bg-slate-950/70 p-1 rounded border border-slate-800">
          {(['rigid', 'softbody', 'ragdoll'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setNatureMode(m)}
              className={`py-1 rounded text-[11px] font-medium capitalize transition-colors ${
                natureMode === m
                  ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] text-slate-400 block">Sprite Image Source</label>
          <select
            value={spriteSrc}
            onChange={(e) => setSpriteSrc(e.target.value)}
            className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-[11px] text-slate-200"
          >
            {DEFAULT_SPRITE_PRESETS.map((p) => (
              <option key={p.src} value={p.src}>
                {p.label} ({p.src})
              </option>
            ))}
          </select>
        </div>

        <label className="block space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-slate-400">Rigidness (0 flexible → 1 stiff)</span>
            <span className="font-mono text-cyan-300">{natureRigidness.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={natureRigidness}
            onChange={(e) => setNatureRigidness(Number(e.target.value))}
            className="w-full accent-cyan-500"
          />
        </label>

        {natureMode === 'softbody' && (
          <div className="space-y-2 border-t border-slate-800 pt-2">
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[10px] text-slate-400">
                Mesh Cols ({meshCols})
                <input
                  type="range"
                  min={2}
                  max={6}
                  step={1}
                  value={meshCols}
                  onChange={(e) => {
                    setMeshCols(Number(e.target.value));
                    setPinnedNodes([]);
                    setNodeOffsets({});
                  }}
                  className="w-full accent-cyan-500"
                />
              </label>
              <label className="text-[10px] text-slate-400">
                Mesh Rows ({meshRows})
                <input
                  type="range"
                  min={2}
                  max={6}
                  step={1}
                  value={meshRows}
                  onChange={(e) => {
                    setMeshRows(Number(e.target.value));
                    setPinnedNodes([]);
                    setNodeOffsets({});
                  }}
                  className="w-full accent-cyan-500"
                />
              </label>
            </div>
            <div className="text-[10px] text-slate-400">
              Click mesh vertices below to pin/unpin corners before spawning:
            </div>
            <svg
              viewBox="0 0 180 180"
              className="w-full h-36 bg-slate-950 rounded border border-slate-800"
            >
              {previewMesh.triangles.map(([a, b, c], i) => {
                const na = previewMesh.nodes[a];
                const nb = previewMesh.nodes[b];
                const nc = previewMesh.nodes[c];
                if (!na || !nb || !nc) return null;
                return (
                  <polygon
                    key={i}
                    points={`${na.x},${na.y} ${nb.x},${nb.y} ${nc.x},${nc.y}`}
                    fill="rgba(56,189,248,0.12)"
                    stroke="rgba(56,189,248,0.45)"
                    strokeWidth="1"
                  />
                );
              })}
              {previewMesh.nodes.map((node) => {
                const isPinned = pinnedNodes.includes(node.index);
                return (
                  <circle
                    key={node.index}
                    cx={node.x}
                    cy={node.y}
                    r={isPinned ? 6 : 4.5}
                    fill={isPinned ? '#F43F5E' : '#38BDF8'}
                    stroke="#0F172A"
                    strokeWidth="1.5"
                    className="cursor-pointer"
                    onClick={() => togglePin(node.index)}
                  />
                );
              })}
            </svg>
          </div>
        )}

        {natureMode === 'ragdoll' && (
          <div className="space-y-2 border-t border-slate-800 pt-2">
            <label className="text-[11px] text-slate-400 block">Skeleton Rig Preset</label>
            <select
              value={skeletonPreset}
              onChange={(e) =>
                setSkeletonPreset(
                  e.target.value as 'frontViewHuman11' | 'sideViewHuman11' | 'sideViewElephant'
                )
              }
              className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-[11px] text-slate-200"
            >
              <option value="frontViewHuman11">Front View Human (11 bones)</option>
              <option value="sideViewHuman11">Side View Human (11 bones)</option>
              <option value="sideViewElephant">Side View Elephant (11 bones)</option>
            </select>
            <p className="text-[10px] text-amber-300/90 flex items-start gap-1.5 leading-relaxed">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>
                Flat single images apply to the torso bone automatically; assign per-bone{' '}
                <code>boneSprites</code> in code for full limb alignment.
              </span>
            </p>
          </div>
        )}

        {lastNatureWarning && (
          <div className="p-2 rounded bg-amber-950/35 border border-amber-500/30 text-[10px] text-amber-200">
            {lastNatureWarning}
          </div>
        )}

        <button
          type="button"
          onClick={handleSpawnNatureEntity}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          Spawn {natureMode} Sprite
        </button>
      </section>
    </div>
  );
}
