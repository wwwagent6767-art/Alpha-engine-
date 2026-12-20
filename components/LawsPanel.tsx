'use client';

import React, { useState } from 'react';
import { Law, WindowWallMode, World } from '@/lib/alpha';

interface LawsPanelProps {
  world: World;
  onWorldMutated: () => void;
}

export default function LawsPanel({ world, onWorldMutated }: LawsPanelProps) {
  const [, setTick] = useState(0);
  const bump = () => {
    setTick((t) => t + 1);
    onWorldMutated();
  };

  const gravityLaw = world.getLaw('gravity');
  const orbitalLaw = world.getLaw('orbital_gravity');
  const frictionLaw = world.getLaw('friction_drag');
  const pressureLaw = world.getLaw('pressure_buoyancy');
  const speedLaw = world.getLaw('speed_limit');
  const liftLaw = world.getLaw('aerodynamic_lift');
  const magnusLaw = world.getLaw('magnus_effect');
  const pitchLaw = world.getLaw('aerodynamic_pitch');
  const windLaw = world.getLaw('wind_turbulence');
  const electrostaticLaw = world.getLaw('electrostatic');
  const lorentzLaw = world.getLaw('magnetic_lorentz');
  const centrifugalLaw = world.getLaw('centrifugal_coriolis');
  const harmonicLaw = world.getLaw('harmonic_anchor');
  const rigAnimLaw = world.getLaw('rig_animation');
  const primaryWin = world.windows[0];

  const toggleLaw = (law: Law) => {
    world.setLawEnabled(law.id, !law.enabled);
    bump();
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Registered Laws Switchboard */}
      <div>
        <h3 className="text-sm font-semibold text-slate-100 mb-2">Active Physics Laws</h3>
        <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-md bg-slate-900/40">
          {world.laws.map((law) => (
            <div key={law.id} className="flex items-start justify-between gap-3 p-3">
              <div className="min-w-0">
                <div className="font-medium text-slate-200">{law.name}</div>
                {law.description && (
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                    {law.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => toggleLaw(law)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  law.enabled
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                }`}
              >
                {law.enabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Gravity & Orbital Controls */}
      <div className="space-y-3 pt-2 border-t border-slate-800/80">
        <h3 className="text-sm font-semibold text-slate-100">Gravitational Laws</h3>

        {gravityLaw?.params && (
          <>
            <SliderField
              label="Gravity X"
              value={Number(gravityLaw.params.gx)}
              min={-800}
              max={800}
              step={10}
              unit="px/s²"
              onChange={(v) => {
                world.setLawParam('gravity', 'gx', v);
                bump();
              }}
            />
            <SliderField
              label="Gravity Y"
              value={Number(gravityLaw.params.gy)}
              min={-800}
              max={1200}
              step={10}
              unit="px/s²"
              onChange={(v) => {
                world.setLawParam('gravity', 'gy', v);
                bump();
              }}
            />
          </>
        )}

        {orbitalLaw?.params && (
          <SliderField
            label="Orbital Constant G"
            value={Number(orbitalLaw.params.G)}
            min={2000}
            max={60000}
            step={500}
            unit="N·px²/kg²"
            onChange={(v) => {
              world.setLawParam('orbital_gravity', 'G', v);
              bump();
            }}
          />
        )}
      </div>

      {/* Friction, Speed, Pressure */}
      <div className="space-y-3 pt-2 border-t border-slate-800/80">
        <h3 className="text-sm font-semibold text-slate-100">
          Friction, Pressure &amp; Speed Limits
        </h3>

        {frictionLaw?.params && (
          <>
            <SliderField
              label="Air Drag"
              value={Number(frictionLaw.params.airDrag)}
              min={0}
              max={0.4}
              step={0.005}
              unit="1/s"
              onChange={(v) => {
                world.setLawParam('friction_drag', 'airDrag', v);
                bump();
              }}
            />
            <SliderField
              label="Friction Scale"
              value={Number(frictionLaw.params.frictionMultiplier)}
              min={0}
              max={2.5}
              step={0.05}
              unit="×"
              onChange={(v) => {
                world.setLawParam('friction_drag', 'frictionMultiplier', v);
                bump();
              }}
            />
          </>
        )}

        {pressureLaw?.params && (
          <SliderField
            label="Ambient Gas Pressure"
            value={Number(pressureLaw.params.ambientPressureScale)}
            min={0}
            max={3.0}
            step={0.05}
            unit="atm"
            onChange={(v) => {
              world.setLawParam('pressure_buoyancy', 'ambientPressureScale', v);
              bump();
            }}
          />
        )}

        {speedLaw?.params && (
          <>
            <SliderField
              label="Max Linear Speed"
              value={Number(speedLaw.params.maxLinearSpeed)}
              min={100}
              max={3000}
              step={50}
              unit="px/s"
              onChange={(v) => {
                world.setLawParam('speed_limit', 'maxLinearSpeed', v);
                bump();
              }}
            />
            <SliderField
              label="Max Angular Speed"
              value={Number(speedLaw.params.maxAngularSpeed)}
              min={1}
              max={50}
              step={1}
              unit="rad/s"
              onChange={(v) => {
                world.setLawParam('speed_limit', 'maxAngularSpeed', v);
                bump();
              }}
            />
          </>
        )}

        {(liftLaw?.params || magnusLaw?.params || pitchLaw?.params) && (
          <div className="space-y-3 pt-2 border-t border-slate-800/80">
            <h4 className="font-semibold text-slate-200 uppercase tracking-wider text-[10px]">
              Aerodynamics &amp; Flight Laws
            </h4>

            {liftLaw?.params && (
              <SliderField
                label="Lift Coefficient (C_L)"
                value={Number(liftLaw.params.liftCoefficient)}
                min={0}
                max={3.0}
                step={0.05}
                unit="×"
                onChange={(v) => {
                  world.setLawParam('aerodynamic_lift', 'liftCoefficient', v);
                  bump();
                }}
              />
            )}

            {magnusLaw?.params && (
              <SliderField
                label="Magnus Spin Scale"
                value={Number(magnusLaw.params.magnusScale)}
                min={0}
                max={0.02}
                step={0.0005}
                unit="S"
                onChange={(v) => {
                  world.setLawParam('magnus_effect', 'magnusScale', v);
                  bump();
                }}
              />
            )}

            {pitchLaw?.params && (
              <SliderField
                label="Aerodynamic Pitch Torque"
                value={Number(pitchLaw.params.alignmentRate)}
                min={0}
                max={15}
                step={0.5}
                unit="rate"
                onChange={(v) => {
                  world.setLawParam('aerodynamic_pitch', 'alignmentRate', v);
                  bump();
                }}
              />
            )}
          </div>
        )}

        {(windLaw?.params || electrostaticLaw?.params || lorentzLaw?.params || centrifugalLaw?.params || harmonicLaw?.params) && (
          <div className="space-y-3 pt-2 border-t border-slate-800/80">
            <h4 className="font-semibold text-slate-200 uppercase tracking-wider text-[10px]">
              Fields, Electromagnetism &amp; Frames
            </h4>

            {windLaw?.params && (
              <>
                <SliderField
                  label="Wind X"
                  value={Number(windLaw.params.windX)}
                  min={-300}
                  max={300}
                  step={5}
                  unit="px/s²"
                  onChange={(v) => {
                    world.setLawParam('wind_turbulence', 'windX', v);
                    bump();
                  }}
                />
                <SliderField
                  label="Turbulence Gusts"
                  value={Number(windLaw.params.gustAmplitude)}
                  min={0}
                  max={250}
                  step={5}
                  unit="amp"
                  onChange={(v) => {
                    world.setLawParam('wind_turbulence', 'gustAmplitude', v);
                    bump();
                  }}
                />
              </>
            )}

            {electrostaticLaw?.params && (
              <SliderField
                label="Coulomb Constant k_e"
                value={Number(electrostaticLaw.params.coulombConstant)}
                min={0}
                max={200000}
                step={5000}
                unit="k"
                onChange={(v) => {
                  world.setLawParam('electrostatic', 'coulombConstant', v);
                  bump();
                }}
              />
            )}

            {lorentzLaw?.params && (
              <SliderField
                label="Magnetic Field B_z"
                value={Number(lorentzLaw.params.magneticFieldB)}
                min={-10}
                max={10}
                step={0.25}
                unit="T"
                onChange={(v) => {
                  world.setLawParam('magnetic_lorentz', 'magneticFieldB', v);
                  bump();
                }}
              />
            )}

            {centrifugalLaw?.params && (
              <SliderField
                label="Frame Angular Velocity ω"
                value={Number(centrifugalLaw.params.angularVelocity)}
                min={-5}
                max={5}
                step={0.1}
                unit="rad/s"
                onChange={(v) => {
                  world.setLawParam('centrifugal_coriolis', 'angularVelocity', v);
                  bump();
                }}
              />
            )}

            {harmonicLaw?.params && (
              <SliderField
                label="Hooke Anchor Stiffness"
                value={Number(harmonicLaw.params.stiffness)}
                min={0}
                max={300}
                step={5}
                unit="N/m"
                onChange={(v) => {
                  world.setLawParam('harmonic_anchor', 'stiffness', v);
                  bump();
                }}
              />
            )}
          </div>
        )}

        {rigAnimLaw?.params && (
          <div className="space-y-3 pt-2 border-t border-slate-800/80">
            <h4 className="font-semibold text-slate-200 uppercase tracking-wider text-[10px]">
              Rig &amp; Body Animation Law
            </h4>
            <SliderField
              label="Animation Playback Speed"
              value={Number(rigAnimLaw.params.speed)}
              min={0.1}
              max={3.0}
              step={0.05}
              unit="×"
              onChange={(v) => {
                world.setAnimationSpeed(v);
                bump();
              }}
            />
          </div>
        )}
      </div>

      {/* Window Wall & Solver Precision */}
      <div className="space-y-3 pt-2 border-t border-slate-800/80">
        <h3 className="text-sm font-semibold text-slate-100">Window &amp; Solver Laws</h3>

        {primaryWin && (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-300">Primary Window Boundary</span>
              <div className="flex items-center gap-1 p-0.5 bg-slate-900 border border-slate-800 rounded-md">
                {(['solid', 'wrap', 'open'] as WindowWallMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      world.setWindowProperties(primaryWin.id, { wallMode: mode });
                      bump();
                    }}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium capitalize transition-colors ${
                      primaryWin.wallMode === mode
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <SliderField
              label="Wall Restitution"
              value={primaryWin.wallRestitution}
              min={0}
              max={1}
              step={0.05}
              unit="e"
              onChange={(v) => {
                world.setWindowProperties(primaryWin.id, { wallRestitution: v });
                bump();
              }}
            />
          </>
        )}

        <SliderField
          label="Solver Velocity Iterations"
          value={world.velocityIterations}
          min={2}
          max={24}
          step={1}
          unit="iter"
          onChange={(v) => {
            world.setSolverIterations(v);
            bump();
          }}
        />
      </div>
    </div>
  );
}

function SliderField({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (val: number) => void;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-300">{label}</span>
        <span className="font-mono tabular-nums text-sky-300">
          {Number.isInteger(step) ? Math.round(value) : value.toFixed(2)} {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full accent-sky-500 cursor-pointer"
      />
    </div>
  );
}
