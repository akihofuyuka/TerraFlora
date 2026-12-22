import { describe, it, expect } from 'vitest';
import { buildFilledCommand, getMissingRequiredParams, parseCommandSyntax } from '../tshockSyntax';

describe('tshockSyntax parser and command builder', () => {
  it('parses required, optional, choice, hybrid, and flag parameters dynamically', () => {
    const give = parseCommandSyntax('/give <item type/id> <player> [item amount] [prefix id/name]');
    expect(give.canFill).toBe(true);
    expect(give.basePrefix).toBe('/give');
    expect(give.params.map((p) => [p.labelZh, p.required])).toEqual([
      ['物品名或 ID', true],
      ['玩家名', true],
      ['数量', false],
      ['词缀 ID 或名称', false],
    ]);

    const resize = parseCommandSyntax('/region resize <region> <u|d|l|r> <amount>');
    expect(resize.params[1].kind).toBe('choice');
    expect(resize.params[1].options?.map((o) => o.value)).toEqual(['u', 'd', 'l', 'r']);

    const butcher = parseCommandSyntax('/butcher [npc name/id] [-f]');
    expect(butcher.params[1].kind).toBe('flag');

    const time = parseCommandSyntax('/time [day|noon|night|midnight|hh:mm]');
    expect(time.params[0].kind).toBe('hybrid');
    expect(time.params[0].options?.some((o) => o.value === 'day')).toBe(true);
  });

  it('builds executable command with auto-quoting for spaces and omits empty optionals', () => {
    const give = parseCommandSyntax('/give <item type/id> <player> [item amount] [prefix id/name]');
    expect(buildFilledCommand(give, { 0: '757', 1: 'Player One' })).toBe('/give 757 "Player One"');
    expect(buildFilledCommand(give, { 0: '757', 1: 'Alice', 2: '1', 3: '81' })).toBe('/give 757 Alice 1 81');
    expect(buildFilledCommand(give, { 0: '757' })).toBe('/give 757 <player>');

    // permissions... should NOT be wrapped in quotes when multiple permissions are space-separated
    const addperm = parseCommandSyntax('/group addperm <group name|*> <permissions...>');
    expect(buildFilledCommand(addperm, { 0: 'vip', 1: 'tshock.tp.self tshock.warp' })).toBe(
      '/group addperm vip tshock.tp.self tshock.warp'
    );

    // Escapes backslashes and quotes matching TShock Commands.ParseParameters
    expect(buildFilledCommand(give, { 0: '757', 1: 'Bob "Pro" \\1' })).toBe('/give 757 "Bob \\"Pro\\" \\\\1"');
    // Preserves already-quoted user input without breaking grouping
    expect(buildFilledCommand(give, { 0: '757', 1: '"Player One"' })).toBe('/give 757 "Player One"');
    expect(getMissingRequiredParams(give, { 0: '757' }).map((p) => p.name)).toEqual(['player']);
    expect(getMissingRequiredParams(give, { 0: '757', 1: 'Alice' })).toEqual([]);
  });

  it('gracefully handles future unknown parameters without script changes', () => {
    const future = parseCommandSyntax('/newcmd <custom_arg> [extra_opt]');
    expect(future.canFill).toBe(true);
    expect(future.params[0].labelZh).toBe('custom_arg');
    expect(buildFilledCommand(future, { 0: 'hello' })).toBe('/newcmd hello');
  });
});
