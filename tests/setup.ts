// Run before every test file: most tests check the base numbers (0.1 gold a villager, 0.2 a soldier, the cost table), so Grand Ducat's
// economy multipliers (since v179: sim/modes.ts) are set to 1 here. modes.test.ts and determinism.test.ts put the real ones back.
import { GRAND } from '../src/sim/modes';
Object.assign(GRAND, { income: 1, wages: 1, build: 1 });
// The Grand Ducat claim (since v200: sim/grand.ts) is off too: many tests give every kingdom a big treasury, and the bots would claim it.
// grand.test.ts turns it on.
import { GD } from '../src/sim/grand';
GD.on=false;
