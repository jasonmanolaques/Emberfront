// The public queue (since v170): each mode runs its own line of lobbies on its own timer, the maps take turns, a full lobby starts at once,
// and lobbies that run out of time start with who they have or pass them on.
import { describe, it, expect } from 'vitest';
import { Queue } from '../server/queue.ts';
import { QUEUE, QUEUE_MODES, QUEUE_AHEAD, QUEUE_GAP, type QueueMode } from '../src/net/protocol';

/** A queue on a clock the test moves; a seeded shuffle so every run is the same. */
function make(seed = 1){
  let t=1_000_000, s=seed;
  const rand=() => { s=(s*16807)%2147483647; return s/2147483647; };
  const q=new Queue<string>(() => t, 1, rand);
  return { q, at: (ms: number) => { t=ms; }, now: () => t };
}
const first = (q: Queue<string>, m: QueueMode) => q.list([m])[0];
const ok = <T,>(r: string | T): T => { if (typeof r==='string') throw new Error(r); return r; };

describe('queue (v170)', () => {
  it('keeps QUEUE_AHEAD lobbies per mode, each mode on its own timer, no two starting within the gap', () => {
    const { q }=make();
    for (const m of QUEUE_MODES){
      const l=q.list([m]);
      expect(l.length).toBe(QUEUE_AHEAD);
      for (let i=1;i<l.length;i++) expect(l[i].endsAt-l[i-1].endsAt).toBeGreaterThanOrEqual(QUEUE[m].every);
    }
    const all=q.list();
    for (let i=1;i<all.length;i++) expect(all[i].endsAt-all[i-1].endsAt).toBeGreaterThanOrEqual(QUEUE_GAP);
  });

  it('never ties start times or breaks the gap as the clock runs on for a long while', () => {
    const { q, at, now }=make(7);
    for (let i=0;i<400;i++){
      at(now()+1000); q.tick();
      const all=q.list();
      for (let k=1;k<all.length;k++) expect(all[k].endsAt-all[k-1].endsAt).toBeGreaterThanOrEqual(QUEUE_GAP);
      for (const m of QUEUE_MODES) expect(q.list([m]).length).toBe(QUEUE_AHEAD);
    }
  });

  it('rotates every map of a mode in rounds, never the same map twice running', () => {
    const { q, at }=make(3);
    const seen: Record<string,string[]>={};
    for (let i=0;i<60;i++){
      const l=q.list()[0];
      (seen[l.mode] ??= []).push(l.map);
      at(l.endsAt); q.tick();
    }
    for (const m of ['skirmish','duel'] as const){
      const maps=seen[m], n=QUEUE[m].maps.length;
      expect(maps.length).toBeGreaterThan(n*2);
      for (let i=1;i<maps.length;i++) expect(maps[i]).not.toBe(maps[i-1]);
      for (let r=0;r+n<=maps.length;r+=n) expect([...maps.slice(r,r+n)].sort()).toEqual([...QUEUE[m].maps].sort());
    }
  });

  it('starts a full lobby at once, before its time, and schedules another', () => {
    const { q }=make();
    const d=first(q,'duel');
    expect(ok(q.join('a',d.id)).start).toEqual([]);
    const ev=ok(q.join('b',d.id));
    expect(ev.start.map(l => l.id)).toEqual([d.id]);
    expect(ev.start[0].players).toEqual(['a','b']);
    expect(q.list().some(l => l.id===d.id)).toBe(false);
    expect(q.list(['duel']).length).toBe(QUEUE_AHEAD);
    expect(q.of('a')).toBeNull();
  });

  it('keeps a player in one lobby at a time, and lets them leave', () => {
    const { q }=make();
    const g=first(q,'grand'), s=first(q,'skirmish');
    ok(q.join('a',g.id)); ok(q.join('a',s.id));
    expect(q.of('a')?.id).toBe(s.id);
    expect(g.players).toEqual([]);
    q.leave('a');
    expect(q.of('a')).toBeNull();
    expect(typeof q.join('a','nope')).toBe('string');
  });

  it('at time up: starts with the players it has, bots filling the rest (every mode, since v193)', () => {
    const { q, at }=make();
    const g=first(q,'grand');
    ok(q.join('a',g.id)); at(g.endsAt);
    expect(q.tick().start.map(l => l.id)).toContain(g.id);   // (Grand starts with one: bots fill the rest)

    const d=first(q,'duel');
    ok(q.join('x',d.id)); at(d.endsAt);
    const ev=q.tick();   // (a lone player's 1v1 begins, against a bot: before v193 he was passed on and on, his match never beginning)
    expect(ev.start.find(l => l.id===d.id)?.players).toEqual(['x']);
    expect(ev.moved).toEqual([]);
    expect(q.of('x')).toBeNull();
  });

  it('a 2v2 short of people starts with all who joined: three players and a bot', () => {
    const { q, at }=make();
    const s=first(q,'skirmish');
    for (const p of ['a','b','c']) ok(q.join(p,s.id));
    q.setTeam('a',3);
    at(s.endsAt);
    const ev=q.tick();
    const st=ev.start.find(l => l.id===s.id)!;
    expect(st.players).toEqual(['a','b','c']);
    expect(q.balance(st,QUEUE.skirmish.kingdoms)).toEqual([3,3,1,1]);   // (two a team: the bot joins c's)
  });

  it('a player alone in a 2v2: his team and the bots, two against two', () => {
    const { q }=make();
    const s=first(q,'skirmish');
    ok(q.join('a',s.id)); q.setTeam('a',6);
    expect(q.balance(s,4)).toEqual([6,6,1,1]);
  });

  it('a mode with a higher minimum still passes its players on (the queue keeps the rule)', () => {
    const { q, at }=make();
    const d=first(q,'duel'), next=q.list(['duel'])[1];
    const spec=QUEUE.duel, was=spec.min; spec.min=2;
    try {
      ok(q.join('x',d.id)); at(d.endsAt);
      const ev=q.tick();
      expect(ev.start.some(l => l.id===d.id)).toBe(false);
      expect(ev.moved).toEqual(['x']);
      expect(q.of('x')?.id).toBe(next.id);
    } finally { spec.min=was; }
  });

  it('an empty lobby just goes, and the line is made up again', () => {
    const { q, at }=make();
    const d=first(q,'duel'); at(d.endsAt);
    const ev=q.tick();
    expect(ev.start.length+ev.moved.length+ev.dropped.length).toBe(0);
    expect(q.list(['duel']).length).toBe(QUEUE_AHEAD);
    expect(q.list().some(l => l.id===d.id)).toBe(false);
  });

  it('2v2: a team is chosen in the lobby (half the lobby at most), and the match starts with two even teams', () => {
    const { q }=make();
    const s=first(q,'skirmish');
    for (const p of ['a','b','c']) ok(q.join(p,s.id));
    expect(q.setTeam('a',1)).toBeNull(); expect(q.setTeam('b',1)).toBeNull();
    expect(q.setTeam('c',1)).toMatch(/full/);
    expect(q.setTeam('c',11)).toMatch(/No such/);
    expect(q.setTeam('c',4)).toBeNull();
    expect(q.teamOf('c')).toBe(4);
    const d=first(q,'duel'); ok(q.join('z',d.id)); expect(q.setTeam('z',2)).toMatch(/2v2/);
    const ev=ok(q.join('d',s.id));
    expect(ev.start[0].id).toBe(s.id);
    expect(q.balance(ev.start[0])).toEqual([1,1,4,4]);
  });

  it('balances any choice into two teams of two: the two chosen most kept, the rest filling in', () => {
    const { q }=make();
    const s=first(q,'skirmish');
    for (const p of ['a','b','c']) ok(q.join(p,s.id));
    q.setTeam('a',5); q.setTeam('b',6); q.setTeam('c',7);
    const ev=ok(q.join('d',s.id));   // (full: it starts)
    expect(q.balance(ev.start[0])).toEqual([5,6,5,6]);
    const s2=q.list(['skirmish'])[1];
    for (const p of ['e','f']) ok(q.join(p,s2.id));
    expect(q.balance(s2)).toEqual([1,2]);   // (none chosen: the first colours, one each)
  });
});

