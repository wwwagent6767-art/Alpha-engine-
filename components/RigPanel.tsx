'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Terminal } from 'lucide-react';
import * as alphaRuntime from '@/lib/alpha';
import * as inkAndBonesRuntime from '@sero-ai/ink-and-bones';
import { World } from '@/lib/alpha';
import type { CompilerDiagnosticItem } from './CodePlayground';

interface RigPanelProps {
  world: World;
  showRigs: boolean;
  onToggleShowRigs: (val: boolean) => void;
  onWorldMutated: () => void;
}

function buildDefaultRigScript(world: World): string {
  const firstPuppet = world.puppets[0];
  if (firstPuppet) {
    const clips = Array.from(firstPuppet.spec.clips.keys());
    const flapClip = clips.includes('flap') ? 'flap' : clips[0] ?? 'idle';
    const fallback = clips.includes('glide') ? 'glide' : clips[0] ?? 'idle';
    return `import { World, fixTilt } from 'alpha';

export function run(world: World) {
  const puppet = world.getPuppet('${firstPuppet.id}');
  if (!puppet) return;

  // 1. Trigger clip with an explicit repeat count & fallback clip
  puppet.play('${flapClip}', {
    repeat: 3,
    speed: 1.2,
    fallbackClip: '${fallback}',
  });

  // 2. Fix tilt to -20 deg for 0.45s, then keep clamped to [-35, 70] deg
  fixTilt(world, puppet, -20, { unit: 'deg', duration: 0.45 });
  puppet.clampTilt(-35, 70, 'deg');
}`;
  }

  const firstJoint = world.joints[0];
  const firstBody = world.rigidBodies.find((b) => !b.isStatic);
  if (firstJoint) {
    return `import { World, animate, fixTilt } from 'alpha';

export function run(world: World) {
  const joint = world.joints.find((j) => j.id === '${firstJoint.id}');
  if (!joint) return;

  // Animate joint with degree units, finite repeat count, and yoyo
  animate(world, joint)
    .name('Programmed Joint Sweep')
    .wave('sine', { base: 0, amplitude: 48, frequency: 1.4, unit: 'deg' })
    .repeat(4)
    .yoyo(true)
    .stiffness(200, 22)
    .start();

  // Example: fixTilt(world, joint, -30, { unit: 'deg' });
}`;
  }

  if (firstBody) {
    return `import { World, animate, fixTilt } from 'alpha';

export function run(world: World) {
  const body = world.rigidBodies.find((b) => b.id === '${firstBody.id}');
  if (!body) return;

  // Lock body tilt to -15 degrees, or oscillate with repeat count
  fixTilt(world, body, -15, { unit: 'deg', stiffness: 240, damping: 24 });

  // animate(world, body)
  //   .wave('sine', { base: 0, amplitude: 30, frequency: 1.2, unit: 'deg' })
  //   .repeat(3)
  //   .start();
}`;
  }

  return `import { World, animate, fixTilt, fixAngle } from 'alpha';
import { Skeleton, Motion, Paint, hex } from 'ink-and-bones';

export function run(world: World) {
  // Author an Ink & Bones puppet or drive bodies/joints via code:
  // const puppet = world.attachPuppet(body, spec, { scale: 1.1 });
  // puppet.play('flap', { repeat: 2, fallbackClip: 'glide' });
  // fixTilt(world, body, -25, { unit: 'deg', duration: 0.4 });
  void animate;
  void fixTilt;
  void fixAngle;
  void Skeleton;
  void Motion;
  void Paint;
  void hex;
  void world;
}`;
}

export default function RigPanel({
  world,
  showRigs,
  onToggleShowRigs,
  onWorldMutated,
}: RigPanelProps) {
  const [editedScript, setEditedScript] = useState<{ world: World; text: string } | null>(null);
  const [isExecuting, setIsExecuting] = useState(false);
  const [feedback, setFeedback] = useState<{
    world: World;
    diagnostics: CompilerDiagnosticItem[];
    runtimeError: string | null;
    statusNote: string | null;
  } | null>(null);
  const [, setTick] = useState(0);

  const script =
    editedScript && editedScript.world === world
      ? editedScript.text
      : buildDefaultRigScript(world);
  const diagnostics = feedback && feedback.world === world ? feedback.diagnostics : [];
  const runtimeError = feedback && feedback.world === world ? feedback.runtimeError : null;
  const statusNote = feedback && feedback.world === world ? feedback.statusNote : null;

  // Refresh live telemetry readouts cleanly at ~6Hz while panel is open
  useEffect(() => {
    const id = window.setInterval(() => {
      setTick((t) => t + 1);
    }, 160);
    return () => window.clearInterval(id);
  }, []);

  const entityIds = {
    puppets: world.puppets.map((p) => p.id),
    joints: world.joints.slice(0, 8).map((j) => j.id),
    bodies: world.rigidBodies
      .filter((b) => !(b.isSensor && b.color === 'transparent'))
      .slice(0, 8)
      .map((b) => b.id),
  };

  const executeRigScript = useCallback(async () => {
    if (isExecuting) return;
    setIsExecuting(true);
    setFeedback({ world, diagnostics: [], runtimeError: null, statusNote: null });
    const t0 = performance.now();

    try {
      const res = await fetch('/api/compile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: script }),
      });

      let data: {
        ok: boolean;
        diagnostics?: CompilerDiagnosticItem[];
        js?: string | null;
      };
      try {
        data = (await res.json()) as typeof data;
      } catch {
        data = {
          ok: false,
          diagnostics: [
            {
              line: 1,
              column: 1,
              code: res.status || 0,
              message: `Rig compiler returned status ${res.status}.`,
              category: 'error',
            },
          ],
        };
      }

      if (!res.ok || !data.ok || !data.js) {
        setFeedback({
          world,
          diagnostics:
            data.diagnostics && data.diagnostics.length > 0
              ? data.diagnostics
              : [
                  {
                    line: 1,
                    column: 1,
                    code: res.status || 0,
                    message: `Compilation failed (HTTP ${res.status}).`,
                    category: 'error',
                  },
                ],
          runtimeError: null,
          statusNote: null,
        });
        return;
      }

      const exportsObj: Record<string, unknown> = {};
      const moduleObj = { exports: exportsObj };
      const sandboxRequire = (modId: string) => {
        if (modId === 'alpha' || modId === '@/lib/alpha') {
          return alphaRuntime;
        }
        if (modId === 'ink-and-bones' || modId === '@sero-ai/ink-and-bones') {
          return inkAndBonesRuntime;
        }
        throw new Error(`Unsupported import "${modId}".`);
      };

      const fn = new Function('require', 'exports', 'module', data.js);
      fn(sandboxRequire, exportsObj, moduleObj);

      const modExports = (moduleObj.exports as Record<string, unknown>) || exportsObj;
      if (typeof modExports.run === 'function') {
        (modExports.run as (w: World) => void)(world);
      } else if (typeof modExports.default === 'function') {
        (modExports.default as (w: World) => void)(world);
      } else {
        throw new Error('Export a run(world: World) function to apply rig or animation commands.');
      }

      const elapsed = (performance.now() - t0).toFixed(1);
      setFeedback({
        world,
        diagnostics: [],
        runtimeError: null,
        statusNote: `Executed against live world in ${elapsed} ms`,
      });
      onWorldMutated();
      setTick((t) => t + 1);
    } catch (err) {
      setFeedback({
        world,
        diagnostics: [],
        runtimeError: err instanceof Error ? err.message : 'Rig script execution failed.',
        statusNote: null,
      });
    } finally {
      setIsExecuting(false);
    }
  }, [isExecuting, onWorldMutated, script, world]);

  return (
    <div className="flex flex-col gap-3.5 text-xs h-full min-h-0">
      {/* Header & Rig Overlay Toggle */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Terminal className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <h3 className="text-sm font-semibold text-slate-100 truncate">
            Programmable Rig Console
          </h3>
        </div>
        <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-slate-300 shrink-0">
          <input
            type="checkbox"
            checked={showRigs}
            onChange={(e) => {
              onToggleShowRigs(e.target.checked);
              onWorldMutated();
            }}
            className="accent-sky-500 rounded"
          />
          <span className="text-[11px]">Show Bones</span>
        </label>
      </div>

      {/* TypeScript Syntax Rig Script Editor */}
      <div className="flex flex-col rounded-md border border-slate-800 bg-slate-950/90 overflow-hidden">
        <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-slate-800 bg-slate-900/70">
          <span className="font-mono text-[10px] text-slate-400">
            rig-script.ts · Ctrl+Enter to execute
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              executeRigScript();
            }}
            disabled={isExecuting}
            className="px-2.5 py-1 rounded bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 font-semibold text-[11px] transition-colors"
          >
            {isExecuting ? 'Running…' : 'Run Script'}
          </button>
        </div>

        <textarea
          value={script}
          onChange={(e) => setEditedScript({ world, text: e.target.value })}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              executeRigScript();
            }
          }}
          spellCheck={false}
          aria-label="Programmable Rig TypeScript Editor"
          className="w-full h-56 p-2.5 bg-transparent font-mono text-[11px] leading-relaxed text-slate-200 resize-y focus:outline-none whitespace-pre overflow-x-auto"
        />
      </div>

      {/* Compiler / Execution Feedback */}
      {(diagnostics.length > 0 || runtimeError || statusNote) && (
        <div className="rounded-md border border-slate-800 bg-slate-900/60 p-2 font-mono text-[11px]">
          {statusNote && <div className="text-emerald-400">{statusNote}</div>}
          {runtimeError && <div className="text-rose-400">{runtimeError}</div>}
          {diagnostics.map((d, i) => (
            <div key={`${d.line}-${d.code}-${i}`} className="text-rose-400">
              L{d.line}:{d.column} TS{d.code} — {d.message}
            </div>
          ))}
        </div>
      )}

      {/* Read-Only Live Ink & Bones Puppet Telemetry */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-medium text-slate-300">
          Ink &amp; Bones Puppets ({world.puppets.length})
        </div>
        {world.puppets.length === 0 ? (
          <div className="p-2 rounded border border-slate-800/80 bg-slate-900/30 text-[11px] text-slate-500 font-mono">
            No puppets attached. Use world.attachPuppet(body, spec) in code.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-md bg-slate-900/40">
            {world.puppets.map((p) => {
              const info = p.getClipInfo();
              const repeatLabel = Number.isFinite(info.repeatTarget)
                ? `${info.completedRepeats}/${info.repeatTarget}`
                : `${info.completedRepeats}/∞`;
              return (
                <div key={p.id} className="p-2 font-mono text-[10px] space-y-0.5">
                  <div className="flex items-center justify-between text-slate-200">
                    <span className="font-semibold truncate">{info.name}</span>
                    <span className="text-sky-300">
                      clip:{info.activeClip} · f {info.frameIndex + 1}/{info.totalFrames}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-400">
                    <span>
                      id={info.id} · bones={info.boneCount} · rep={repeatLabel}
                    </span>
                    <span className={info.tiltFixed ? 'text-amber-300' : 'text-slate-300'}>
                      tilt={info.tiltDeg.toFixed(1)}° {info.tiltFixed ? '[FIXED]' : ''}
                    </span>
                  </div>
                  <div className="text-slate-500 truncate">
                    clips: [{info.availableClips.join(', ')}]
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Read-Only Active Physics Animation Tracks */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-medium text-slate-300">
          Active Code Tracks ({world.animator.tracks.length})
        </div>
        {world.animator.tracks.length === 0 ? (
          <div className="p-2 rounded border border-slate-800/80 bg-slate-900/30 text-[11px] text-slate-500 font-mono">
            No active tracks. Call animate(world, target) or fixTilt(world, target, deg).
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-md bg-slate-900/40 max-h-36 overflow-y-auto">
            {world.animator.tracks.map((tr) => {
              const repStr = Number.isFinite(tr.repeat)
                ? `${Math.min(tr.completedRepeats, tr.repeat)}/${tr.repeat}`
                : '∞';
              const valDeg =
                tr.targetKind === 'joint_angle' || tr.targetKind === 'body_angle'
                  ? `${((tr.currentValue * 180) / Math.PI).toFixed(1)}°`
                  : tr.currentValue.toFixed(1);
              return (
                <div
                  key={tr.id}
                  className="px-2 py-1.5 flex items-center justify-between gap-2 font-mono text-[10px]"
                >
                  <div className="min-w-0">
                    <div className="text-slate-200 truncate">{tr.name}</div>
                    <div className="text-slate-500 truncate">
                      {tr.targetKind} · {tr.mode} · rep={repStr}
                      {tr.yoyo ? ' · yoyo' : ''}
                      {tr.finished ? ' · done' : ''}
                    </div>
                  </div>
                  <span className="text-sky-300 tabular-nums shrink-0">{valDeg}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Target IDs Cheat Sheet */}
      <div className="p-2 rounded border border-slate-800/80 bg-slate-950/60 font-mono text-[10px] text-slate-400 space-y-0.5">
        <div className="text-slate-300 font-medium">Available Target IDs</div>
        {entityIds.puppets.length > 0 && (
          <div className="truncate">puppets: {entityIds.puppets.join(', ')}</div>
        )}
        {entityIds.joints.length > 0 && (
          <div className="truncate">joints: {entityIds.joints.join(', ')}</div>
        )}
        {entityIds.bodies.length > 0 && (
          <div className="truncate">bodies: {entityIds.bodies.join(', ')}</div>
        )}
      </div>
    </div>
  );
}
