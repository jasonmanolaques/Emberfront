/* ---------- the queue of public lobbies (since v170, after OpenFront's) ----------
   Kept apart from the sockets (server.ts) so the tests can drive it with a clock of their own. Each game mode of QUEUE (src/net/protocol.ts)
   runs on its own: it always has QUEUE_AHEAD lobbies coming up, each starting `every` ms after the one before it, on the mode's maps in
   turn (each round of them shuffled, never the same map twice running). Across the modes no two lobbies start within QUEUE_GAP of each
   other: a lobby that would is put back until it doesn't, so the soonest one is always clear and the queue's order never ties.
   - A player is in one lobby at most; joining another takes them out of the first.
   - A lobby that fills starts at once, and its mode schedules one more at the end of its line.
   - When a lobby's time is up it starts with the players it has, if they are at least the mode's `min` (and, for 2v2, an even number:
     the last to join goes on to the next lobby); otherwise its players go on to the mode's next lobby, still queued. An empty one just
     goes. Either way the mode schedules one more. */
import { QUEUE, QUEUE_MODES, QUEUE_AHEAD, QUEUE_GAP, type QueueMode } from '../src/net/protocol.ts';

export interface QLobby<P> { id: string; mode: QueueMode; map: string; endsAt: number; players: P[]; }
/** What a tick or a join did: the lobbies that start now (each with its players), and the players moved on to another lobby. */
export interface QEvents<P> { start: QLobby<P>[]; moved: P[]; dropped: P[]; }

export class Queue<P> {
  lobbies: QLobby<P>[] = [];
  private turn: Record<QueueMode, string[]> = { grand: [], skirmish: [], duel: [] };
  private last: Record<QueueMode, string> = { grand: '', skirmish: '', duel: '' };
  private seq = 0;
  /** now: the clock (ms); scale: every time shortened by it (tests, LOBBY_MS); rand: the shuffle's randomness. */
  private now: () => number; private scale: number; private rand: () => number;
  constructor(now: () => number, scale = 1, rand: () => number = Math.random){
    this.now=now; this.scale=scale; this.rand=rand;
    for (const m of QUEUE_MODES) this.fill(m);
  }
  /** The lobbies of the modes asked for (all by default), soonest first. */
  list(modes: readonly QueueMode[] = QUEUE_MODES){ return this.lobbies.filter(l => modes.includes(l.mode)).sort((a,b) => a.endsAt-b.endsAt); }
  /** The lobby a player is in, if any. */
  of(p: P){ return this.lobbies.find(l => l.players.includes(p)) ?? null; }

  /** The mode's next map: its maps in a shuffled round, a new round when one is used up (not starting with the map just played). */
  private nextMap(m: QueueMode){
    const maps=QUEUE[m].maps;
    if (!this.turn[m].length){
      const r=maps.slice();
      for (let i=r.length-1;i>0;i--){ const j=Math.floor(this.rand()*(i+1)); [r[i],r[j]]=[r[j],r[i]]; }
      if (r.length>1 && r[0]===this.last[m]) [r[0],r[1]]=[r[1],r[0]];
      this.turn[m]=r;
    }
    const map=this.turn[m].shift()!; this.last[m]=map; return map;
  }
  /** When a new lobby of mode m starts: `every` after its last one (or from now), put back while another mode's lobby is within the gap. */
  private slot(m: QueueMode){
    const mine=this.lobbies.filter(l => l.mode===m), gap=QUEUE_GAP*this.scale;
    let t=(mine.length ? Math.max(...mine.map(l => l.endsAt)) : this.now())+QUEUE[m].every*this.scale;
    for (let tries=0;tries<100;tries++){
      const near=this.lobbies.find(l => l.mode!==m && Math.abs(l.endsAt-t)<gap);
      if (!near) break;
      t=near.endsAt+gap;
    }
    return t;
  }
  /** Mode m's line made up to QUEUE_AHEAD lobbies. */
  private fill(m: QueueMode){
    while (this.lobbies.filter(l => l.mode===m).length<QUEUE_AHEAD)
      this.lobbies.push({ id: `${m[0]}${(++this.seq).toString(36)}${this.now().toString(36).slice(-4)}`, mode: m, map: this.nextMap(m), endsAt: this.slot(m), players: [] });
  }
  /** The mode's next lobby after `l` with room, if any. */
  private after(l: QLobby<P>){ return this.list([l.mode]).find(o => o!==l && o.endsAt>=l.endsAt && o.players.length<QUEUE[l.mode].players) ?? null; }
  private remove(l: QLobby<P>){ this.lobbies=this.lobbies.filter(o => o!==l); }

  /** Player p into lobby `id` (out of any other). Returns an error to show them, or the events (a full lobby starts at once). */
  join(p: P, id: string): string | QEvents<P> {
    const l=this.lobbies.find(o => o.id===id);
    if (!l) return 'That match has started: choose another';
    const ev: QEvents<P>={ start: [], moved: [], dropped: [] };
    if (l.players.includes(p)) return ev;
    if (l.players.length>=QUEUE[l.mode].players) return 'That match is full: choose another';
    this.leave(p);
    l.players.push(p);
    if (l.players.length>=QUEUE[l.mode].players){ this.remove(l); ev.start.push(l); this.fill(l.mode); }
    return ev;
  }
  leave(p: P){ for (const l of this.lobbies) l.players=l.players.filter(q => q!==p); }

  /** The clock: lobbies whose time is up start, or pass their players on (see the top). */
  tick(): QEvents<P> {
    const ev: QEvents<P>={ start: [], moved: [], dropped: [] }, now=this.now();
    for (const l of this.list().filter(o => o.endsAt<=now)){
      if (!this.lobbies.includes(l)) continue;   // (already started this tick, filled by players passed on to it)
      const spec=QUEUE[l.mode];
      this.remove(l);
      let go=l.players.length>=spec.min ? l.players.slice() : [];
      if (spec.even && go.length%2) go=go.slice(0,-1);
      const rest=l.players.filter(q => !go.includes(q));
      if (go.length){ l.players=go; ev.start.push(l); }
      this.fill(l.mode);
      for (const q of rest){
        const n=this.after(l); if (!n){ ev.dropped.push(q); continue; }
        n.players.push(q); ev.moved.push(q);
        if (n.players.length>=spec.players){ this.remove(n); ev.start.push(n); this.fill(n.mode); }   // (filled by those passed on: it starts too)
      }
    }
    return ev;
  }
}
