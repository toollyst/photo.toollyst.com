import { prop } from '../../schema';
import { defineLayer } from '../define';

/**
 * Pixels kept as they are, in a box: what merging, rasterizing or stamping
 * layers made. The pixels live apart from the steps (an asset, by id), so a
 * step stays small; the box moves, scales and turns them like an image.
 */
export const bitmap = defineLayer({
  kind: 'bitmap',
  label: 'Pixels',
  description:
    'Pixels kept as they are, made by merging or rasterizing layers. Move, resize or turn them like an image.',
  role: 'pixel',
  picture: true,
  overlay: true,
  handles: { type: 'transform', prop: 'placement' },
  props: {
    asset: prop.asset({ label: 'Pixels', default: '' }),
    placement: prop.transform({
      label: 'Placement',
      hint: 'Drag it on the photo. The corners resize it, the round handle turns it.',
      default: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
    }),
    // Set where a photo's pixels are kept (`doc`'s `withBakedLight`).
    hdr: prop.boolean({
      label: 'Holds light past white',
      hint: 'Made from a photo with light brighter than white.',
      default: false,
      visible: () => false,
    }),
  },
});
