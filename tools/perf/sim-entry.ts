// The simulation alone, for plain node (tools/perf/simbench.mjs bundles this as the game's build bundles the page: no test transform).
export { W } from '../../src/sim/state';
export { newWorld, tick, tickSteps } from '../../src/sim/sim';
export { beginPick } from '../../src/sim/pick';
export { advance, stateHash } from '../../src/sim/match';
export { GD_WAR } from '../../src/sim/grand';
export { A_BATTLE } from '../../src/sim/war';
export { coarseStats } from '../../src/sim/roads';
