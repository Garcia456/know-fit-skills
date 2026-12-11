import { describe, expect, it } from 'vitest';
import { loadSeed, parseSeed } from './load.js';

describe('seed/load', () => {
  it('loads 64 exercises, 20 muscle regions, and 5 region fallbacks', () => {
    const seed = loadSeed();
    expect(seed.exercises).toHaveLength(64);
    expect(seed.muscle_regions).toHaveLength(20);
    expect(seed.region_fallbacks).toHaveLength(5);
    expect(seed.$counts.exercises).toBe(64);
    expect(seed.$counts.muscle_regions).toBe(20);
    expect(seed.$counts.region_fallbacks).toBe(5);
  });

  it('rejects seed with unknown muscle id', () => {
    const base = structuredClone(loadSeed());
    base.exercises[0]!.primary_muscles.push('nonexistent_muscle');
    expect(() => parseSeed(base)).toThrow(/unknown muscle id/);
  });

  it('rejects seed with duplicate muscle across roles in same exercise', () => {
    const base = structuredClone(loadSeed());
    const primary = base.exercises[0]!.primary_muscles[0]!;
    base.exercises[0]!.secondary_muscles.push(primary);
    expect(() => parseSeed(base)).toThrow(/duplicate muscle/);
  });
});
