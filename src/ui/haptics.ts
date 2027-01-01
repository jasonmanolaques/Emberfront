/* ---------- a phone's vibration (since v209) ----------
   A short buzz when something happens to the player's own kingdom: a light tick for a building placed, a firmer one for good news (a
   region taken, a war won), a double pulse for bad news (war declared on it, a region lost, its capital besieged). Only on a phone, only
   where the browser can (Android's; Safari has no vibration and this does nothing there), and the player can turn it off in the phone's
   menu (kept in this browser). Never more often than every 400 ms, so a burst of news is one buzz. */
import { isPhone } from './dom';

const KEY = 'ducat.buzz';
let on = (() => { try { return localStorage.getItem(KEY)!=='0'; } catch { return true; } })();
let last = 0;

export const buzzOn = () => on;
export function setBuzz(v: boolean){
  on=v;
  try { localStorage.setItem(KEY,v ? '1' : '0'); } catch { /* (private browsing: for this visit only) */ }
}
const PATTERN = { tap: 8, good: 18, bad: [28,60,28] } as const;
export function buzz(kind: keyof typeof PATTERN){
  if (!on || !isPhone() || typeof navigator==='undefined' || typeof navigator.vibrate!=='function') return;
  const now=performance.now(); if (now-last<400) return;
  last=now;
  try { navigator.vibrate(PATTERN[kind] as number | number[]); } catch { /* (a browser that refuses: no buzz) */ }
}
