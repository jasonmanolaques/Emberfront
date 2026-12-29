/* ---------- simulation events ----------
   The simulation announces what happened; rendering and UI subscribe. With no listeners
   (a server, a test) the simulation runs exactly the same, just without visuals. */
/** Who fell, for drawing his body as he looked (a soldier's elite, bow and armour). */
export interface Fallen { elite: number; militia: boolean; arch: boolean; tier: number; pad: boolean; }
export interface SimEvents {
  tileChanged(t: number, o: number): void;      // tile t now belongs to nation o (0 = unclaimed)
  plotChanged(q: number): void;                 // building plot q changed type or owner
  roadBuilt(t: number): void;
  plotIgnited(q: number): void;                 // building on plot q caught fire
  buildingPlaced(q: number, id: number, isNew: boolean): void;   // isNew: it seeded a new village
  capitalFell(id: number, by: number): void;
  eliminated(id: number, by: number): void;
  roleChanged(x: number, y: number, kind: number): void;   // someone left the capital as a villager or soldier
  towerShot(x0: number, y0: number, x1: number, y1: number, killed: boolean, victim: number): void;   // a watchtower or castle hit someone
  arrowShot(x0: number, y0: number, x1: number, y1: number, killed: boolean, victim: number, by?: number): void;   // an archer's arrow hit someone (by: who shot, for its look)
  produced(q: number, id: number, good: number, amount: number): void;   // a plantation, quarry or copper mine delivered
  warBegan(a: number, d: number): void;                        // a sent an army against d (more armies to a war)
  crisis(a: number, d: number): void;                          // a declared war on d: a crisis, not yet the fighting
  escalated(a: number, d: number): void;                       // a gave the word on its crisis with d: it is war
  siege(a: number, d: number, on: boolean): void;              // a's armies have encircled d's capital (on), or the siege is over
  deescalated(a: number, d: number): void;                     // a called its crisis with d off: everyone goes home
  defending(o: number, enemy: number, soldiers: number): void; // o sent soldiers to hold its border with enemy
  reserves(o: number, enemy: number, militia: number, call: boolean): void;   // o called its militia up to its front with enemy (call), or sent them home
  armyHome(a: number, d: number, why: string): void;           // a's army turned for home: 'cut', 'peace', 'calm' (a crisis called off) or 'won'
  armyGone(a: number, d: number, why: string): void;           // the last of it is home or dead ('lost': all fell)
  peaceOffered(from: number, to: number): void;
  peaceRefused(from: number, to: number): void;
  bidsMet(a: number, b: number, r: number, gold: number): void;   // (two kingdoms' gold for one contested region met, and cancelled `gold` of each: since v122)
  peaceMade(a: number, b: number): void;
  allied(a: number, b: number): void;
  allyRefused(a: number, b: number, why: string): void;
  allianceBroken(a: number, b: number): void;                  // a declared war on its ally b
  annexed(loser: number, winner: number): void;                // the loser's castle was broken
  hit(x: number, y: number, killed: boolean, victim: number, attacker: number): void;   // a blow landed in a fight (ids)
  swing(attacker: number, victim: number): void;               // someone struck at someone, hit or miss
  bldHit(q: number): void;                                     // a soldier struck the building on plot q
  died(x: number, y: number, o: number, id: number, kind: number, tier: number, starved: boolean, h?: Fallen): void;   // someone fell (kind 0 villager, 1 soldier, 2 beggar; soldiers' tier, 0 militia), or a beggar died of want (starved)
  occupied(t: number): void;                                   // tile t was occupied or freed
  counterReady(o: number, enemy: number): void;                // o's army has won its land back and is ready to counter-attack
  story(id: string, o: number, x: number, y: number, other: number): void;   // a story event in kingdom o at (x,y), sim/story.ts
  researched(o: number, topic: number, tier: number): void;    // kingdom o reached `tier` in a research topic
  upgraded(q: number, o: number, tier: number): void;          // a builder raised the house on plot q to `tier`
  builderHired(q: number, o: number, replaced: boolean): void; // a villager took up the tools at the builders guild or blacksmith on plot q
  forged(q: number, o: number, tier: number): void;            // a blacksmith left armour of `tier` at the barracks plot q
  armored(id: number, x: number, y: number, tier: number): void;   // soldier id put on armour of `tier`
  order(kind: string, a: number, d: number, rank: number, leader: number, x: number, y: number): void;   // an army's leader (leader -1 and rank 0: an army without one) gives an order ('march' setting out, 'ready' in place at the border, 'guard' in place holding its own border, 'assault', 'hold') or falls ('fell' on an attack, 'slain' on a raid or intercept)
  invasionSails(a: number, d: number, ships: number): void;    // a's ships sail with armies for d's coast
  shipBuilt(o: number, q: number): void;                       // a ship was finished at the naval base on plot q
  colonyBound(o: number, t: number): void;                     // o sent a ship to colonize land at tile t
  colonyFounded(o: number, t: number): void;                   // a colony's ship came ashore at tile t
  deserted(o: number, x: number, y: number, tier: number, gold: number): void;
  regionChanged(r: number, o: number, prev: number): void;
  regionPicked(o: number, r: number, was: number): void;        // at the start, kingdom o claimed region r (giving up `was`, 0 if none)     // region r is now controlled by o (prev before), or its occupation changed
  regionTaken(r: number, by: number, from: number): void;      // an army brought region r's flag down (by occupies it), or raised it again (by its owner)
  armyOrdered(o: number, id: number, order: string, r: number): void;   // army id of o was sent: 'attack', 'defend' or 'retreat' to region r
  armyLost(o: number, id: number, r: number): void;            // army id of o has nobody left standing in the field
  battle(a: number, b: number, x: number, y: number): void;    // armies of a and b met in battle at (x,y)
  warWon(a: number, d: number): void;                          // a stormed d's castle: d falls to it
  treatyProposed(from: number, to: number, kind: number): void;   // a treaty (T_* in sim/pacts.ts) proposed to the player
  treatyRefused(from: number, to: number, kind: number, why: string): void;
  treatyMade(a: number, b: number, kind: number): void;
  treatyEnded(a: number, b: number, kind: number): void;       // a cancelled its treaty with b
  traded(a: number, b: number, toA: number[], toB: number[]): void;   // a trade agreement's exchange
  called(to: number, from: number, a: number, d: number, defend: boolean): void;   // `to` is called to arms by its ally `from`, in the quarrel of a with d
  callAnswered(to: number, from: number, accept: boolean): void;
  joined(o: number, side: number, a: number, d: number): void; // o joined the quarrel of a with d on side's side
  joinedWar(o: number, enemy: number): void;                   // ...and the war is on: its own with the enemy
  independence(p: number, l: number): void;                   // protectorate p rises against its overlord l: an independence war's crisis
  independenceEnded(p: number, l: number, free: boolean): void; // ...over: p is free, or a protectorate again
  embassyMoved(o: number, p: number): void;                    // o lost its embassy for p, and another of its embassies serves p now
  tiesLapsed(o: number, p: number): void;                      // o lost its embassy for p with none free: its treaties with p are over
  boatSails(o: number, r: number): void;                       // o's settlers set out by boat for region r
  boatLanded(o: number, r: number, ok: boolean): void;         // ...and land (or turn back: no free shore left)
  tiesCut(a: number, b: number): void;                         // a cut its diplomatic ties with b
  traitor(o: number, from: number, cut: boolean): void;        // o declined to defend its ally `from` (or, cut, acted against it within a minute of cutting their ties): a faction traitor
  independent(p: number, l: number): void;                     // protectorate p is free of its leader l (who let it down)
  approvalAsked(l: number, p: number, d: number): void;        // protectorate p asks its leader l to approve its claims on d
  approvalAnswered(l: number, p: number, d: number, yes: boolean): void;
  grandClaimed(o: number): void;                               // o claims the Grand Ducat (sim/grand.ts, since v200): 4 minutes for a rival to rise
  grandLapsed(o: number): void;                                // ...its claimant fell: nothing claimed
  grandRival(r: number, d: number): void;                      // r rises as the Grand Rival against d's claim: the world takes sides
  grandSide(o: number, side: number, auto: boolean): void;     // o takes side (1 the Grand Ducat's, 2 the Grand Rival's); auto: put there when the time was up
  grandWar(d: number, r: number): void;                        // the world war begins
  grandWon(w: number, how: string, loser: number): void;       // w is the Grand Ducat: its claim stood ('time'), the other leader fell ('fall') or yielded ('yield')
  grandPeace(w: number): void;                                 // ...and the world war's last war has ended
  kingdomRecoloured(o: number): void;                          // o's colour (Nation.hex) changed: a side's member in the world war takes a shade of its leader's (since v201)
  battleRoll(o: number, id: number, roll: number): void;       // the line of army id of o rolled its die (1 to 6)   // an unpaid soldier of tier `tier` went back to work; his armour scrapped for `gold`
}

const noop = () => {};
export const on: SimEvents = {
  grandClaimed: noop, grandLapsed: noop, grandRival: noop, grandSide: noop, grandWar: noop, grandWon: noop, grandPeace: noop, kingdomRecoloured: noop,
  treatyProposed: noop, treatyRefused: noop, treatyMade: noop, treatyEnded: noop, traded: noop, called: noop, callAnswered: noop, joined: noop, joinedWar: noop, traitor: noop, tiesCut: noop, boatSails: noop, boatLanded: noop, independence: noop, independenceEnded: noop, embassyMoved: noop, tiesLapsed: noop, independent: noop, approvalAsked: noop, approvalAnswered: noop,
  regionChanged: noop, regionPicked: noop, battleRoll: noop, regionTaken: noop, armyOrdered: noop, armyLost: noop, battle: noop, warWon: noop,
  tileChanged: noop, plotChanged: noop, roadBuilt: noop, plotIgnited: noop,
  buildingPlaced: noop, capitalFell: noop, eliminated: noop, roleChanged: noop,
  towerShot: noop, arrowShot: noop, produced: noop,
  warBegan: noop, crisis: noop, escalated: noop, siege: noop, deescalated: noop, defending: noop, reserves: noop, armyHome: noop, armyGone: noop, peaceOffered: noop, peaceRefused: noop, bidsMet: noop, peaceMade: noop,
  allied: noop, allyRefused: noop, allianceBroken: noop, annexed: noop, hit: noop, bldHit: noop,
  died: noop, occupied: noop, counterReady: noop, swing: noop, story: noop, researched: noop, upgraded: noop, builderHired: noop, invasionSails: noop, shipBuilt: noop, colonyBound: noop, colonyFounded: noop, forged: noop, armored: noop, deserted: noop, order: noop,
};
export function listen(l: Partial<SimEvents>){ Object.assign(on, l); }
