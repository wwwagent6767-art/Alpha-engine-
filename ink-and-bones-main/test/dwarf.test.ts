/** Forgebeard is an example, but it must still meet the character contract. */
import { describe, expect, it } from 'vitest';
import { auditClip, bakeAllClips } from '../src/index';
import { buildCharacter } from '../example/dwarf';

const spec = buildCharacter();
const baked = bakeAllClips(spec);

describe('Forgebeard under the audit gates', () => {
  it.each([...baked.keys()].map((name) => [name] as const))('%s is clean', (name) => {
    const report = auditClip(spec, baked.get(name)!);
    const failures = report.checks
      .filter((check) => !check.ok)
      .map((check) => `${check.id}: ${check.text}`);
    expect(failures, failures.join('; ')).toEqual([]);
  });

  it('mirrors the march exactly', () => {
    const east = baked.get('march')!.frames;
    const west = baked.get('march_west')!.frames;
    expect(west.length).toBe(east.length);
    for (let frame = 0; frame < east.length; frame++) {
      expect(west[frame].toRGBA8()).toEqual(east[frame].flippedX().toRGBA8());
    }
  });

  it('keeps the axe cleave as a one-shot action', () => {
    expect(spec.clips.get('cleave')!.loop).toBe(false);
  });
});
