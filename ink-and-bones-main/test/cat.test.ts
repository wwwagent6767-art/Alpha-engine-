import { describe, expect, it } from 'vitest';
import { auditClip, bakeAllClips, bakeClip, changed } from '../src/index';
import { DEFAULT_DIALS, buildCharacter } from '../example/cat';

const spec = buildCharacter();
const baked = bakeAllClips(spec);

describe('Mackerel under the audit gates', () => {
  it.each([...baked.keys()].map((name) => [name] as const))('%s is clean', (name) => {
    const report = auditClip(spec, baked.get(name)!);
    const failures = report.checks
      .filter((check) => !check.ok)
      .map((check) => `${check.id}: ${check.text}`);
    expect(failures, failures.join('; ')).toEqual([]);
  });

  it('walks on four independently animated legs', () => {
    const walk = spec.clips.get('walk')!;
    for (const leg of ['hind_upper_near', 'fore_upper_near', 'hind_upper_far', 'fore_upper_far']) {
      const angles = [0, 0.2, 0.4, 0.6, 0.8].map((u) =>
        walk.poseAt(walk.cycle * u, spec.skeleton).deg[leg],
      );
      expect(new Set(angles.map((angle) => angle.toFixed(4))).size, leg).toBeGreaterThan(2);
    }
  });

  it('makes the tail breeze visibly change the tail', () => {
    const calm = bakeClip(buildCharacter(undefined, { ...DEFAULT_DIALS, tailWind: 0 }), 'idle');
    const breezy = bakeClip(buildCharacter(undefined, { ...DEFAULT_DIALS, tailWind: -4000 }), 'idle');
    expect(changed(calm.frames[0], breezy.frames[0])).toBeGreaterThan(40);
  });

  it.each([
    ['walk', 'walk_west'],
    ['run', 'run_west'],
  ] as const)('mirrors %s exactly', (eastName, westName) => {
    const east = baked.get(eastName)!.frames;
    const west = baked.get(westName)!.frames;
    expect(west.length).toBe(east.length);
    for (let frame = 0; frame < east.length; frame++) {
      expect(west[frame].toRGBA8()).toEqual(east[frame].flippedX().toRGBA8());
    }
  });

  it('runs with flight and jumps as a one-shot action', () => {
    expect(spec.clips.get('run')!.airborne).toBe(true);
    const jump = spec.clips.get('jump')!;
    expect(jump.airborne).toBe(true);
    expect(jump.loop).toBe(false);
    expect(jump.poseAt(jump.cycle, spec.skeleton).root?.[0]).toBeGreaterThan(45);
  });
});
