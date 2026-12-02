import { describe, expect, it } from 'vitest';
// @ts-expect-error node script without .d.ts
import { checkVersionConsistency } from '../../../scripts/sync-version.mjs';
import { compareSemver } from '../updateChecker';

describe('app version consistency', () => {
  it('keeps package.json, package-lock, Tauri, Cargo, and Android Gradle in sync', () => {
    const { mismatches } = checkVersionConsistency();
    expect(mismatches).toEqual([]);
  });

  it('compares semantic versions accurately for update checks', () => {
    expect(compareSemver('1.1.8', '1.1.7')).toBe(1);
    expect(compareSemver('v1.2.0', '1.1.9')).toBe(1);
    expect(compareSemver('1.1.7', '1.1.7')).toBe(0);
    expect(compareSemver('1.1.6', '1.1.7')).toBe(-1);
    expect(compareSemver('1.1.8', '1.1.8-beta.1')).toBe(1);
  });
});
