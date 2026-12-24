'use client';

import React, { useState } from 'react';
import { Trash2, Plus, Flame } from 'lucide-react';
import { WindowWallMode, World, parseSizePercent } from '@/lib/alpha';

interface ObjectsPanelProps {
  world: World;
  onWorldMutated: () => void;
}

function toHex(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  if (/^#[0-9a-fA-F]{6}$/.test(value)) return value;
  if (/^#[0-9a-fA-F]{3}$/.test(value)) {
    return `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`;
  }
  return fallback;
}

const QUICK_COLORS = ['#0B111E', '#1E293B', '#38BDF8', '#F59E0B', '#34D399', '#FB7185', '#818CF8'];

export default function ObjectsPanel({ world, onWorldMutated }: ObjectsPanelProps) {
  const [, setTick] = useState(0);
  const bump = () => {
    setTick((t) => t + 1);
    onWorldMutated();
  };

  const handleAddWindow = () => {
    const idx = world.windows.length + 1;
    world.addWindow({
      title: `Chamber ${idx}`,
      x: 40 + ((idx * 35) % 300),
      y: 40 + ((idx * 25) % 180),
      width: 320,
      height: 240,
      wallMode: 'solid',
      wallRestitution: 0.65,
      borderColor: 'rgba(52, 211, 153, 0.5)',
    });
    bump();
  };

  const handleAddFluid = () => {
    world.addFluidRegion({
      label: `Fluid Zone ${world.fluidRegions.length + 1}`,
      x: 80,
      y: 320,
      width: 740,
      height: 200,
      density: 1.35,
      viscosity: 2.0,
      flowVelocity: { x: 10, y: 0 },
    });
    bump();
  };

  return (
    <div className="space-y-5 text-xs">
      {/* World & Batch Color Palette */}
      <div className="p-2.5 rounded-md border border-slate-800 bg-slate-900/40 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-slate-200">World Background</span>
          <div className="flex items-center gap-1">
            {QUICK_COLORS.slice(0, 5).map((hex) => (
              <button
                key={hex}
                type="button"
                title={hex}
                onClick={() => {
                  world.setBackgroundColor(hex);
                  bump();
                }}
                style={{ backgroundColor: hex }}
                className={`w-4 h-4 rounded-sm border ${
                  world.backgroundColor.toLowerCase() === hex.toLowerCase()
                    ? 'border-sky-400'
                    : 'border-slate-600'
                }`}
              />
            ))}
            <input
              type="color"
              value={toHex(world.backgroundColor, '#0B111E')}
              onChange={(e) => {
                world.setBackgroundColor(e.target.value);
                bump();
              }}
              className="w-6 h-5 rounded cursor-pointer bg-transparent border border-slate-700"
              title="World background color"
            />
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-slate-400">All Objects Color</span>
          <div className="flex items-center gap-1">
            {QUICK_COLORS.slice(2).map((hex) => (
              <button
                key={hex}
                type="button"
                title={hex}
                onClick={() => {
                  world.setAllObjectsColor(hex);
                  bump();
                }}
                style={{ backgroundColor: hex }}
                className="w-4 h-4 rounded-sm border border-slate-600 hover:scale-110 transition-transform"
              />
            ))}
            <input
              type="color"
              defaultValue="#38BDF8"
              onChange={(e) => {
                world.setAllObjectsColor(e.target.value);
                bump();
              }}
              className="w-6 h-5 rounded cursor-pointer bg-transparent border border-slate-700"
              title="Recolor all objects"
            />
          </div>
        </div>
      </div>

      {/* Windows Section */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-semibold text-slate-100">
            Physics Windows ({world.windows.length})
          </h3>
          <button
            type="button"
            onClick={handleAddWindow}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Window</span>
          </button>
        </div>

        <div className="space-y-2">
          {world.windows.map((win) => (
            <div
              key={win.id}
              className="p-2.5 rounded-md border border-slate-800 bg-slate-900/40 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-slate-200 truncate">{win.title}</span>
                <div className="flex items-center gap-1.5">
                  <select
                    value={win.wallMode}
                    onChange={(e) => {
                      world.setWindowProperties(win.id, {
                        wallMode: e.target.value as WindowWallMode,
                      });
                      bump();
                    }}
                    className="bg-slate-900 border border-slate-700 rounded px-2 py-0.5 text-[11px] text-slate-200"
                  >
                    <option value="solid">solid</option>
                    <option value="wrap">wrap</option>
                    <option value="open">open</option>
                  </select>
                  {world.windows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        world.removeWindow(win.id);
                        bump();
                      }}
                      className="p-1 text-slate-400 hover:text-rose-400 transition-colors"
                      title="Remove window"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="font-mono tabular-nums text-[11px] text-slate-400 truncate">
                  ({Math.round(win.x)}, {Math.round(win.y)}) · {Math.round(win.width)}×
                  {Math.round(win.height)} · {win.size ?? '100%'} · e={win.wallRestitution.toFixed(2)}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <label className="inline-flex items-center gap-1 text-[10px] text-slate-400" title="Window background color">
                    BG
                    <input
                      type="color"
                      value={toHex(win.background, '#0F172A')}
                      onChange={(e) => {
                        world.setWindowProperties(win.id, { background: e.target.value });
                        bump();
                      }}
                      className="w-5 h-4 rounded cursor-pointer bg-transparent border border-slate-700"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      world.setWindowProperties(win.id, { background: 'transparent' });
                      bump();
                    }}
                    className="px-1 py-0.5 text-[10px] rounded border border-slate-700 text-slate-400 hover:text-white"
                    title="Clear window fill"
                  >
                    Clear
                  </button>
                  <label className="inline-flex items-center gap-1 text-[10px] text-slate-400" title="Window border color">
                    Edge
                    <input
                      type="color"
                      value={toHex(win.borderColor, '#38BDF8')}
                      onChange={(e) => {
                        world.setWindowProperties(win.id, { borderColor: e.target.value });
                        bump();
                      }}
                      className="w-5 h-4 rounded cursor-pointer bg-transparent border border-slate-700"
                    />
                  </label>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-slate-800/70">
                <label className="flex flex-col gap-0.5 text-[10px] text-slate-400">
                  <span>Physics Width</span>
                  <input
                    type="number"
                    min={80}
                    max={8000}
                    step={20}
                    value={Math.round(win.width)}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        world.setWindowProperties(win.id, { width: val });
                        bump();
                      }
                    }}
                    className="w-full rounded bg-slate-950 border border-slate-700 px-1.5 py-0.5 font-mono text-[11px] text-slate-200"
                  />
                </label>
                <label className="flex flex-col gap-0.5 text-[10px] text-slate-400">
                  <span>Physics Height</span>
                  <input
                    type="number"
                    min={80}
                    max={8000}
                    step={20}
                    value={Math.round(win.height)}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        world.setWindowProperties(win.id, { height: val });
                        bump();
                      }
                    }}
                    className="w-full rounded bg-slate-950 border border-slate-700 px-1.5 py-0.5 font-mono text-[11px] text-slate-200"
                  />
                </label>
                <label className="flex flex-col gap-0.5 text-[10px] text-sky-300">
                  <span>Output Size ({win.size ?? '100%'})</span>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    step={5}
                    value={typeof win.sizePercent === 'number' ? win.sizePercent : parseSizePercent(win.size, 100)}
                    onChange={(e) => {
                      world.setWindowProperties(win.id, { size: `${e.target.value}%` });
                      bump();
                    }}
                    className="w-full accent-sky-400 cursor-pointer my-1"
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Joints Section */}
      <div className="pt-2 border-t border-slate-800/80">
        <h3 className="text-sm font-semibold text-slate-100 mb-2">
          Joints &amp; Constraints ({world.joints.length})
        </h3>
        {world.joints.length === 0 ? (
          <p className="text-slate-400">
            No active joints. Spawn a Chain, Ragdoll, or Spinner above the canvas.
          </p>
        ) : (
          <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-md bg-slate-900/40 max-h-48 overflow-y-auto">
            {world.joints.map((j) => (
              <div key={j.id} className="p-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium text-slate-200 truncate capitalize">
                    {j.type} Joint · {j.bodyA.label} ↔ {j.bodyB?.label ?? 'World'}
                  </div>
                  <div className="font-mono tabular-nums text-[11px] text-slate-400">
                    {j.enableSpring ? `Hz=${j.hertz.toFixed(1)} ζ=${j.dampingRatio.toFixed(2)}` : `len=${j.length.toFixed(0)}`}
                    {j.enableMotor ? ` · ω=${j.motorSpeed.toFixed(1)}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {(j.type === 'revolute' || j.type === 'wheel' || j.type === 'prismatic') && (
                    <button
                      type="button"
                      onClick={() => {
                        j.setMotorEnabled(!j.enableMotor);
                        bump();
                      }}
                      className={`px-2 py-1 rounded border text-[11px] ${
                        j.enableMotor
                          ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                          : 'border-slate-700 bg-slate-800 text-slate-400'
                      }`}
                    >
                      {j.enableMotor ? 'Motor On' : 'Motor Off'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      world.removeJoint(j.id);
                      bump();
                    }}
                    className="p-1 text-slate-400 hover:text-rose-400 transition-colors"
                    title="Delete joint"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Soft Bodies */}
      <div className="pt-2 border-t border-slate-800/80">
        <h3 className="text-sm font-semibold text-slate-100 mb-2">
          Soft Bodies ({world.softBodies.length})
        </h3>
        {world.softBodies.length === 0 ? (
          <p className="text-slate-400">
            No soft bodies active. Select Soft Blob or Soft Grid above the canvas to spawn one.
          </p>
        ) : (
          <div className="space-y-2">
            {world.softBodies.map((sb) => (
              <div
                key={sb.id}
                className="p-2.5 rounded-md border border-slate-800 bg-slate-900/40 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-200 truncate">
                    {sb.label} ({sb.mode})
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      type="color"
                      value={toHex(sb.color, '#38BDF8')}
                      onChange={(e) => {
                        world.setSoftBodyProperties(sb.id, { color: e.target.value });
                        bump();
                      }}
                      className="w-5 h-4 rounded cursor-pointer bg-transparent border border-slate-700"
                      title="Soft body fill color"
                    />
                    <input
                      type="color"
                      value={toHex(sb.strokeColor, '#BAE6FD')}
                      onChange={(e) => {
                        world.setSoftBodyProperties(sb.id, { strokeColor: e.target.value });
                        bump();
                      }}
                      className="w-5 h-4 rounded cursor-pointer bg-transparent border border-slate-700"
                      title="Soft body stroke color"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        world.removeSoftBody(sb.id);
                        bump();
                      }}
                      className="p-1 text-slate-400 hover:text-rose-400 transition-colors"
                      title="Delete soft body"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {sb.mode === 'blob' && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-400">Target Gas Pressure</span>
                      <span className="font-mono tabular-nums text-amber-300">
                        {Math.round(sb.pressure)} Pa (live {Math.round(sb.internalPressure)} Pa)
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={600}
                      step={10}
                      value={sb.pressure}
                      onChange={(e) => {
                        world.setSoftBodyProperties(sb.id, {
                          pressure: parseFloat(e.target.value),
                        });
                        bump();
                      }}
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-400">Spring Stiffness</span>
                    <span className="font-mono tabular-nums text-slate-200">
                      {Math.round(sb.stiffness)} N/m
                    </span>
                  </div>
                  <input
                    type="range"
                    min={60}
                    max={1200}
                    step={20}
                    value={sb.stiffness}
                    onChange={(e) => {
                      world.setSoftBodyProperties(sb.id, {
                        stiffness: parseFloat(e.target.value),
                      });
                      bump();
                    }}
                    className="w-full accent-sky-500 cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-400">Rigidness (0→1)</span>
                    <span className="font-mono tabular-nums text-cyan-300">
                      {(sb.rigidness ?? 0.5).toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={sb.rigidness ?? 0.5}
                    onChange={(e) => {
                      sb.setRigidness(parseFloat(e.target.value));
                      bump();
                    }}
                    className="w-full accent-cyan-500 cursor-pointer"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Rigid Bodies */}
      <div className="pt-2 border-t border-slate-800/80">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-semibold text-slate-100">
            Rigid Bodies ({world.rigidBodies.length})
          </h3>
          <button
            type="button"
            onClick={() => {
              world.explode({ x: 450, y: 270 }, 260, 1450, true);
              bump();
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 transition-colors"
          >
            <Flame className="w-3.5 h-3.5" />
            <span>Explode Center</span>
          </button>
        </div>
        {world.rigidBodies.length === 0 ? (
          <p className="text-slate-400">No rigid bodies in the world.</p>
        ) : (
          <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-md bg-slate-900/40 max-h-60 overflow-y-auto">
            {world.rigidBodies.map((rb) => (
              <div key={rb.id} className="p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-200 truncate">{rb.label}</div>
                    <div className="font-mono tabular-nums text-[11px] text-slate-400">
                      {rb.isStatic ? 'Static' : `m=${rb.mass.toFixed(1)}kg`} · e=
                      {rb.restitution.toFixed(2)} · μ={rb.friction.toFixed(2)} · r=
                      {(rb.rigidness ?? 1).toFixed(2)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                  <input
                    type="color"
                    value={toHex(rb.color, '#38BDF8')}
                    onChange={(e) => {
                      world.setObjectColor(rb.id, e.target.value);
                      bump();
                    }}
                    className="w-5 h-4 rounded cursor-pointer bg-transparent border border-slate-700"
                    title="Object color"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      world.toggleRigidBodyStatic(rb.id);
                      bump();
                    }}
                    className="px-2 py-1 rounded border border-slate-700 bg-slate-800 text-[11px] text-slate-300 hover:text-white"
                  >
                    {rb.isStatic ? 'Unpin' : 'Pin'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      world.removeRigidBody(rb.id);
                      bump();
                    }}
                    className="p-1 text-slate-400 hover:text-rose-400 transition-colors"
                    title="Delete rigid body"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  </div>
                </div>
                {!rb.isStatic && (
                  <label className="flex items-center gap-2 text-[10px] text-slate-400">
                    <span>Rigidness</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={rb.rigidness ?? 1}
                      onChange={(e) => {
                        rb.setRigidness(parseFloat(e.target.value));
                        bump();
                      }}
                      className="flex-1 accent-cyan-500 cursor-pointer"
                    />
                  </label>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Fluid Regions & Force Fields */}
      <div className="pt-2 border-t border-slate-800/80">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-semibold text-slate-100">
            Fluids &amp; Fields ({world.fluidRegions.length + world.forceFields.length})
          </h3>
          <button
            type="button"
            onClick={handleAddFluid}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Fluid Tank</span>
          </button>
        </div>

        <div className="space-y-1.5">
          {world.fluidRegions.map((f) => (
            <div
              key={f.id}
              className="p-2 rounded border border-slate-800 bg-slate-900/40 flex items-center justify-between"
            >
              <span className="text-slate-300">
                {f.label ?? 'Fluid'} · ρ={f.density.toFixed(2)}
              </span>
              <button
                type="button"
                onClick={() => {
                  world.removeFluidRegion(f.id);
                  bump();
                }}
                className="p-1 text-slate-400 hover:text-rose-400"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          {world.forceFields.map((ff) => (
            <div
              key={ff.id}
              className="p-2 rounded border border-slate-800 bg-slate-900/40 flex items-center justify-between"
            >
              <span className="text-slate-300">
                {ff.label ?? ff.type} · strength={ff.strength}
              </span>
              <button
                type="button"
                onClick={() => {
                  world.removeForceField(ff.id);
                  bump();
                }}
                className="p-1 text-slate-400 hover:text-rose-400"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
