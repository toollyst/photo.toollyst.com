import { prop } from '../schema';

/*
 * The live effects a layer's outline takes (`core/path/vector-effects.ts`),
 * defined once for shapes, paths and text; apart from `live-effects.ts`,
 * which reads text's warp names, so text's spec can take it too.
 */
export const effectsProp = () =>
  prop.effects({
    label: 'Effects',
    hint: 'Live effects on the outline, in order: offset, roughen, zig zag, pucker and bloat, twist, tweak, free distort, round corners, scribble, convert to shape, transform with copies. Lengths are % of the photo’s shorter side.',
    default: [],
  });
