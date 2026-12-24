import type { Size } from '../../core/types';
import { prop } from '../../schema';
import { defineLayer } from '../define';

/*
 * Lightroom's Basic panel on a camera RAW, from the camera's own data: the
 * picture developed again from its linear 16-bit pixels (an asset made from
 * the RAW file), so highlights the 8-bit picture lost come back and white
 * balance moves the light the sensor saw. First of the canvas steps: it
 * gives the picture everything after starts from.
 */

const amount = (label: string, hint: string) =>
  prop.number({ label, hint, default: 0, min: -100, max: 100 });

export const raw = defineLayer({
  kind: 'raw',
  label: 'Camera RAW',
  description:
    'Develops the photo again from its camera RAW data: exposure, highlights and white balance with the light the sensor saw, before any other setting.',
  role: 'geometry',
  props: {
    linear: prop.asset({ label: 'Camera data', default: '' }),
    auto: prop.boolean({
      label: 'Auto exposure',
      hint: 'Brings the brightest ordinary light near white first.',
      default: true,
    }),
    exposure: prop.number({
      label: 'Exposure',
      hint: 'In stops, from the camera’s data: down brings back what was too bright.',
      default: 0,
      min: -5,
      max: 5,
      step: 0.05,
    }),
    highlights: amount(
      'Highlights',
      'Down rolls bright light off from lower, keeping its detail; up lets it run brighter.',
    ),
    temperature: amount(
      'Temperature',
      'Cooler (blue) or warmer (yellow) than the camera’s white balance.',
    ),
    tint: amount('Tint', 'Green or magenta.'),
    // Filled in as the photo's jobs are made (doc's `jobOf`), never kept.
    pastWhite: prop.boolean({
      label: 'Keep light past white',
      hint: 'On while the photo is merged with other exposures by a merge that keeps the light.',
      default: false,
      visible: () => false,
    }),
  },
  // Developed again at the size of the picture it is given.
  size: (input): Size => ({ width: input.width, height: input.height }),
});
