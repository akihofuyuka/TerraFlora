import { describe, expect, it } from 'vitest';
import { getNpcSpriteStyle, NPC_ATLAS_SLOTS } from '../sprite';

describe('getNpcSpriteStyle', () => {
  it('computes grid cell coordinates for negative NetID slime slot (696)', () => {
    const style = getNpcSpriteStyle(-3, 696);
    const scale = 26 / 40;
    // slot 696 => col 24, row 21 => x = 24*44 + 2 = 1058, y = 21*44 + 2 = 926
    expect(style.display).toBeUndefined();
    expect(style.backgroundImage).toContain('atlas/npcs.png');
    expect(style.backgroundPosition).toBe(`${-1058 * scale}px ${-926 * scale}px`);
    expect(style.width).toBe('26px');
    expect(style.height).toBe('26px');
  });

  it('defaults positive NPC ids to npcId - 1 and hides missing/out-of-bounds slots', () => {
    const first = getNpcSpriteStyle(1, undefined, 40);
    expect(first.backgroundPosition).toBe('-2px -2px');

    expect(getNpcSpriteStyle(-3)).toEqual({ display: 'none' });
    expect(getNpcSpriteStyle(1, -1)).toEqual({ display: 'none' });
    expect(getNpcSpriteStyle(NPC_ATLAS_SLOTS + 1)).toEqual({ display: 'none' });
    expect(getNpcSpriteStyle(1, NPC_ATLAS_SLOTS)).toEqual({ display: 'none' });
  });
});
