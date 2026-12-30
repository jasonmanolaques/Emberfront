/* A CPU profile (the DevTools protocol's, as node's inspector and Chrome write it) summed up: the functions the time went to, each by its
   own time (self) and with what it called (total), in ms a second of the profile. Used by browserbench.mjs and simbench.mjs; run alone,
   `node tools/perf/profile.mjs run.cpuprofile [top]` sums up a file. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function profSummary(p, k=22){
  const byId=new Map(p.nodes.map(n => [n.id,n])), parent=new Map();
  for (const n of p.nodes) for (const k of n.children ?? []) parent.set(k,n.id);
  const key=n => { const f=n.callFrame; return `${f.functionName || '(anonymous)'} ${f.url ? f.url.replace(/^.*\//,'') : ''}:${f.lineNumber+1}`; };
  const self=new Map(), total=new Map(); let all=0;
  for (let i=0;i<p.samples.length;i++){
    const dt=(p.timeDeltas[i] ?? 0)/1000; all+=dt;
    let n=byId.get(p.samples[i]); if (!n) continue;
    self.set(key(n),(self.get(key(n)) ?? 0)+dt);
    const seen=new Set();
    for (let id=n.id; id!==undefined; id=parent.get(id)){ const k=key(byId.get(id)); if (!seen.has(k)){ seen.add(k); total.set(k,(total.get(k) ?? 0)+dt); } }
  }
  const secs=all/1000, top=(m,k) => [...m].filter(([n]) => !/^\((root|program|idle)\)/.test(n)).sort((a,b) => b[1]-a[1]).slice(0,k);
  return `CPU profile of ${secs.toFixed(1)} s (ms a second):\n  self:  ${top(self,k).map(([n,v]) => `${n} ${(v/secs).toFixed(1)}`).join('\n         ')}`
    + `\n  total: ${top(total,k).map(([n,v]) => `${n} ${(v/secs).toFixed(1)}`).join('\n         ')}`
    + `\n  idle ${((self.get([...self.keys()].find(k => k.startsWith('(idle)')) ?? '') ?? 0)/secs).toFixed(0)} · program ${((self.get([...self.keys()].find(k => k.startsWith('(program)')) ?? '') ?? 0)/secs).toFixed(0)} · gc ${((self.get([...self.keys()].find(k => k.startsWith('(garbage')) ?? '') ?? 0)/secs).toFixed(0)}`;
}

if (process.argv[1]===fileURLToPath(import.meta.url) && process.argv[2])
  console.log(profSummary(JSON.parse(readFileSync(process.argv[2],'utf8')),Number(process.argv[3] ?? 30)));
