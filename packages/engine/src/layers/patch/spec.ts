import { prop } from '../../schema';
import { defineLayer } from '../define';
import { PLANE_PROPS, SAMPLE_PROP, samplesBelow } from '../retouch';

/**
 * Photoshop's Patch tool and Content-Aware Move. The area is the layer's
 * mask, so anything that makes a mask (a frame, a lasso path, brush
 * strokes, the subject, a selection) can say it. Patch: the area gets the
 * picture from the offset, its color and light bent to meet the edge as the
 * healing brush does. Move: what is in the area goes to the offset, met to
 * its new surroundings, and where it was is filled from around. Extend: the
 * same, the original kept.
 */
export const patch = defineLayer({
  kind: 'patch',
  label: 'Patch',
  description:
    'Patches the masked area with the picture from elsewhere, or moves or copies what is in it, matched to where it lands.',
  role: 'pixel',
  retouch: true,
  seesThrough: samplesBelow,
  overlay: true,
  // Moving fills where the area was too: past the mask.
  ownMask: true,
  maskIsInput: true,
  props: {
    mode: prop.select({
      label: 'Do',
      default: 'patch',
      options: [
        { value: 'patch', label: 'Patch from elsewhere' },
        { value: 'move', label: 'Move it' },
        { value: 'extend', label: 'Copy it' },
      ],
    }),
    // Photoshop's patch is dragged anywhere: ten times the shorter side
    // reaches across a 10:1 panorama (RT-180; were ±200%).
    byX: prop.number({
      of: 'short',
      shift: { down: 'byY' },
      label: 'Offset across',
      hint: 'Patch: how far right the picture comes from. Move or copy: how far right it goes. Left below 0; a share of the shorter side.',
      default: 10,
      min: -1000,
      max: 1000,
      sliderMin: -200,
      sliderMax: 200,
      step: 0.1,
      unit: '%',
      slider: true,
    }),
    byY: prop.number({
      of: 'short',
      label: 'Offset down',
      hint: 'How far down, up below 0; a share of the shorter side.',
      default: 0,
      min: -1000,
      max: 1000,
      sliderMin: -200,
      sliderMax: 200,
      step: 0.1,
      unit: '%',
      slider: true,
    }),
    adapt: prop.select({
      label: 'Patch with',
      default: 'heal',
      options: [
        { value: 'heal', label: 'Match color and light' },
        { value: 'copy', label: 'Copy as it is' },
      ],
    }),
    sample: SAMPLE_PROP,
    ...PLANE_PROPS,
    seed: prop.number({
      label: 'Variation',
      hint: 'Another number gives another fill.',
      default: 1,
      min: 1,
      max: 99,
      step: 1,
      visible: (values) => values.mode === 'move',
    }),
  },
});
