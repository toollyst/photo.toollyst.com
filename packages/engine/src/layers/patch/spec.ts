import { prop } from '../../schema';
import { defineLayer } from '../define';
import { PLANE_PROPS, SAMPLE_PROP, samplesBelow } from '../retouch';

/** Something is put where it lands, moved or copied. */
const lands = (values: Record<string, unknown>) => values.mode !== 'patch';
/** Something is brought from elsewhere in the picture, not from another. */
const within = (values: Record<string, unknown>) => !values.asset;
/** Something is taken from where it was. */
const leaves = (values: Record<string, unknown>) => values.mode === 'move';

/**
 * Photoshop's Patch tool and Content-Aware Move. The area is the layer's
 * mask, so anything that makes a mask (a frame, a lasso path, brush
 * strokes, the subject, a selection) can say it. Patch: the area gets the
 * picture from the offset, its color and light bent to meet the edge as the
 * healing brush does. Move: what is in the area goes to the offset, met to
 * its new surroundings, larger or turned as it is set, and where it was is
 * filled as Remove fills, whatever is put where. Extend: the same, the
 * original kept. A patch may also be pixels of another picture, made ready
 * for this place (`asset`, where it lies: `lies`): the open eyes of a face.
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
      visible: within,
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
      visible: within,
    }),
    scaleX: prop.number({
      label: 'Width',
      hint: 'How large it lands, of what it was. Below 0 it is mirrored left to right.',
      default: 100,
      min: -1000,
      max: 1000,
      sliderMin: 10,
      sliderMax: 400,
      step: 1,
      unit: '%',
      slider: true,
      visible: lands,
    }),
    scaleY: prop.number({
      label: 'Height',
      hint: 'Below 0 it is mirrored top to bottom.',
      default: 100,
      min: -1000,
      max: 1000,
      sliderMin: 10,
      sliderMax: 400,
      step: 1,
      unit: '%',
      slider: true,
      visible: lands,
    }),
    turn: prop.number({
      copies: { across: 'scaleX', down: 'scaleY' },
      label: 'Turned',
      hint: 'Clockwise, about its middle.',
      default: 0,
      min: -180,
      max: 180,
      step: 1,
      unit: '°',
      slider: true,
      visible: lands,
    }),
    adapt: prop.select({
      label: 'Patch with',
      default: 'heal',
      options: [
        { value: 'heal', label: 'Match color and light' },
        { value: 'copy', label: 'Copy as it is' },
      ],
    }),
    match: prop.number({
      label: 'Match light',
      hint: 'How far its color and light go to those round where it lands.',
      default: 100,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: (values) => values.adapt === 'heal',
    }),
    fill: prop.select({
      label: 'Fill where it was',
      options: [
        { value: 'texture', label: 'Texture around it' },
        { value: 'model', label: 'Remove model' },
      ],
      // Those moved before the model keep theirs.
      default: 'texture',
      visible: leaves,
    }),
    detail: prop.number({
      label: 'Texture from around',
      hint: 'How much of the photo’s own stone, leaves or grain round it goes over what the model drew, which is soft up close. 0 is the drawing alone.',
      // Those filled before keep theirs.
      default: 0,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: (values) => leaves(values) && values.fill === 'model',
    }),
    spare: prop.number({
      of: 'short',
      label: 'Margin where it was',
      hint: 'How much more round where it was is filled: its last edge and shadow.',
      default: 0,
      min: 0,
      max: 100,
      sliderMax: 5,
      step: 0.1,
      unit: '%',
      slider: true,
      visible: leaves,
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
      visible: (values) => leaves(values) && values.fill !== 'model',
    }),
    asset: prop.asset({
      label: 'Pixels put there',
      default: '',
      visible: () => false,
      told: true,
    }),
    lies: prop.transform({
      label: 'Where they lie',
      default: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
      visible: () => false,
      told: true,
    }),
    // Where a crop cut off what is moved: all of its area, on a sheet of its
    // own (a `moved` shape: where that lies now), and of which mask that is.
    whole: prop.area({
      label: 'All of what is moved',
      default: null,
      visible: () => false,
      told: true,
    }),
    wholeOf: prop.text({
      label: 'What that was made of',
      default: '',
      visible: () => false,
      told: true,
    }),
  },
});
