import { prop } from '../../schema';
import { defineLayer } from '../define';

/** The most artboards a design holds: as many as Illustrator allows. */
export const MAX_ARTBOARDS = 1000;

export const artboards = defineLayer({
  kind: 'artboards',
  label: 'Artboards',
  description:
    'Pages of a design on one canvas, as in Illustrator: named rectangles that save as an image each, a PDF page each or an SVG file each. The pixels pass through.',
  role: 'output',
  props: {
    boards: prop.artboards({
      label: 'Artboards',
      hint: 'Each page’s name, place and size, in pixels of the canvas.',
      default: [],
      max: MAX_ARTBOARDS,
    }),
  },
});
