import { prop } from '../../schema';
import { defineLayer } from '../define';

export const panorama = defineLayer({
  kind: 'panorama',
  label: 'Panorama',
  description:
    'Stitches this photo and other overlapping shots into one wide picture: finds where they meet, lines them up, blends the seams and evens out their exposure.',
  role: 'geometry',
  heavy: true,
  props: {
    photos: prop.photos({
      label: 'Other shots',
      hint: 'This photo is the reference the others line up to. Pick the other open shots of the same scene.',
      default: [],
      max: Number.POSITIVE_INFINITY,
    }),
    layout: prop.select({
      label: 'Layout',
      default: 'auto',
      options: [
        { value: 'auto', label: 'Auto' },
        { value: 'perspective', label: 'Perspective' },
        { value: 'cylindrical', label: 'Cylindrical' },
        { value: 'reposition', label: 'Reposition' },
      ],
      hint: 'Perspective keeps straight lines straight, for a few shots. Cylindrical wraps a wide sweep so its ends don’t stretch. Reposition only moves the shots. Auto picks perspective unless the sweep is too wide for it.',
    }),
    blend: prop.boolean({
      label: 'Blend images together',
      hint: 'Blends across the seams and evens out the shots’ exposure. Off cuts sharp at the seams.',
      default: true,
    }),
    boundaryWarp: prop.number({
      label: 'Boundary warp',
      hint: 'Bends the panorama so its ragged edge fills the rectangle, keeping what cropping would cut off. 100 fills it all.',
      unit: '%',
      min: 0,
      max: 100,
      step: 1,
      default: 0,
    }),
    fillEdges: prop.boolean({
      label: 'Fill edges',
      hint: 'Fills the clear edges the shots leave from the picture itself, so nothing is cropped off.',
      default: false,
    }),
    crop: prop.boolean({
      label: 'Crop to fill',
      hint: 'Crops off the clear edges the shots leave.',
      default: false,
    }),
  },
});
