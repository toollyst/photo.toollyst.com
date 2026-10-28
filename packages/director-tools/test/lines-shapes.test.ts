// How often a break is said of lines at random that stop, and through
// parts of more than one piece: see lines-at-random.ts.

import { describeRates, shapes } from './lines-at-random';

describeRates('lines that stop, parts in pieces', shapes());
