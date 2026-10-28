// How often a break is said of lines at random on texture with no
// direction, and of parts with no line on texture with one: see
// lines-at-random.ts.

import { describeRates, streaks, textures } from './lines-at-random';

describeRates('lines on texture', textures(), streaks());
