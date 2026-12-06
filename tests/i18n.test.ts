// The game in Russian (since v151): the translator (core/i18n.ts) and its dictionary (i18n/ru*.ts).
import { describe, it, expect, afterAll } from 'vitest';
import { tr, trName, useLang, ruForm } from '../src/core/i18n';
import { RU_NAMES, RU_TEXT } from '../src/i18n/ru';
import { REALMS } from '../src/core/countries';
import { ELITES } from '../src/sim/elite';
import { STYLE_LIST } from '../src/core/cultures';
import { FONT_LIST, DEFAULT_FONT } from '../src/core/fonts';
import { STRUCTURES, HOSPITAL_STRUCTURE } from '../src/sim/buildings';
import { newWorld } from '../src/sim/sim';
import { RG } from '../src/sim/regions';

afterAll(() => useLang('en'));

describe('the game in Russian (v151)', () => {
  it('leaves English as it is', () => {
    useLang('en');
    expect(tr('Declare war')).toBe('Declare war');
    expect(trName('France')).toBe('France');
  });
  it('translates exact texts, templates with names in them, and plurals', () => {
    useLang('ru');
    expect(tr('Declare war')).toBe('Объявить войну');
    expect(tr('Peru declares war on Chile')).toBe('Перу объявляет войну: Чили');
    expect(tr('1 soldier')).toBe('1 солдат'); expect(tr('3 soldiers')).toBe('3 солдата'); expect(tr('12 soldiers')).toBe('12 солдат');
    expect(tr('21 regions')).toBe('21 регион');
    expect(tr('Jokkmokk · +1 stone · Garrison 10/10 · ⚔ 0 · 0.2%')).toBe('Йокмокк · +1 камень · Гарнизон 10/10 · ⚔ 0 · 0.2%');
    expect(tr('  Close ')).toBe('  Закрыть ');
    expect(tr('Valoria')).toBe('Valoria');   // (a name a player gave: as typed)
    expect(tr('60s')).toBe('60 с'); expect(tr('+5.5/s')).toBe('+5.5/с');
    expect(trName('Peloponnese')).toBe('Пелопоннес');
    expect(ruForm(1,'a','b','c')).toBe('a'); expect(ruForm(4,'a','b','c')).toBe('b'); expect(ruForm(11,'a','b','c')).toBe('c'); expect(ruForm(22,'a','b','c')).toBe('b');
  });
  it('has a Russian name for every country, unit, style, lettering and building, and every region of the Europe map', () => {
    const want=[...REALMS.map(k => k.name), ...ELITES.slice(1).map(e => e.name), ...STYLE_LIST.map(s => s.name), DEFAULT_FONT.name, ...FONT_LIST.map(f => f.name),
      ...STRUCTURES.map(b => b.name), HOSPITAL_STRUCTURE.name];
    newWorld(5,'europe-s');
    for (let r=1;r<RG.n;r++) if (RG.names[r]) want.push(RG.names[r]);
    const all={ ...RU_NAMES, ...RU_TEXT };
    expect(want.filter(n => !(n in all))).toEqual([]);
  });
  it('never puts a piece in that its English does not have', () => {
    for (const [en,ru] of Object.entries(RU_TEXT)){
      const holes=en.split('{}').length-1;
      for (const m of ru.matchAll(/\{(\d+)/g)) expect(+m[1],`${en} → ${ru}`).toBeLessThan(holes);
    }
  });
});
