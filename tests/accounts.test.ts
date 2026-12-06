// Accounts (since v146/v147): the fantasy flags and styles only logged-in players may use, levels, and the XP a match gives.
import { describe, it, expect } from 'vitest';
import { FANTASY_FLAGS, FANTASY_STYLES, xpForLevel, levelOf, matchXp } from '../src/net/protocol';
import { REALMS } from '../src/core/countries';
import { STYLE_LIST } from '../src/core/cultures';
import { FONT_LIST, DEFAULT_FONT, fontById } from '../src/core/fonts';

describe('accounts (v147)', () => {
  it('locks exactly the fantasy flags and styles the game marks fantasy', () => {
    expect([...FANTASY_FLAGS].sort()).toEqual(REALMS.filter(k => k.kind==='fantasy').map(k => k.code).sort());
    expect([...FANTASY_STYLES].sort()).toEqual(STYLE_LIST.filter(s => s.kind==='fantasy').map(s => s.id).sort());
  });
  it('levels up on a widening curve', () => {
    expect([xpForLevel(1),xpForLevel(2),xpForLevel(5),xpForLevel(10)]).toEqual([0,100,1000,4500]);
    expect(levelOf(0)).toBe(1); expect(levelOf(99)).toBe(1); expect(levelOf(100)).toBe(2); expect(levelOf(4499)).toBe(9); expect(levelOf(4500)).toBe(10);
  });
  it('gives XP for time, land and a win, and none for a match left at once', () => {
    expect(matchXp(1.9,1,true)).toBe(0);
    expect(matchXp(20,0.1,false)).toBe(140);
    expect(matchXp(4,0,true)).toBe(20);              // (no win bonus inside 5 minutes)
    expect(matchXp(60,1,true)).toBe(1000);
    expect(matchXp(500,5,false)).toBe(850);          // (time counts up to 90 minutes, land up to all of it)
    expect(matchXp(10,NaN,false)).toBe(50);
  });
});

describe('letterings of kingdom names (v150)', () => {
  it('are 15, each its own face, with ids the server keeps as they are', () => {
    expect(FONT_LIST.length).toBe(15);
    expect(new Set(FONT_LIST.map(f => f.id)).size).toBe(15);
    expect(new Set(FONT_LIST.map(f => f.family)).size).toBe(15);
    expect(FONT_LIST.some(f => f.family===DEFAULT_FONT.family)).toBe(false);
    for (const f of FONT_LIST) expect(f.id).toBe(f.id.replace(/[^a-z]/g,'').slice(0,16));   // (server.ts and accounts.ts clean them so)
    expect(fontById('')).toBe(DEFAULT_FONT); expect(fontById('nonsense')).toBe(DEFAULT_FONT); expect(fontById('imperial').family).toBe('Cinzel');
  });
});
