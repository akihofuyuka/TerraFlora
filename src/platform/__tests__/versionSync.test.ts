import { describe, expect, it } from 'vitest';
// @ts-expect-error node script without .d.ts
import { checkVersionConsistency } from '../../../scripts/sync-version.mjs';

describe('app version consistency', () => {
  it('keeps package.json, package-lock, Tauri, Cargo, and Android Gradle in sync', () => {
    const { mismatches } = checkVersionConsistency();
    expect(mismatches).toEqual([]);
  });
});
