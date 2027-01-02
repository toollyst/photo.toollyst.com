import { prop } from '../schema';

const masked = (values: Record<string, unknown>) =>
  values.mask !== undefined && values.mask !== 'none';
const maskIs =
  (...kinds: string[]) =>
  (values: Record<string, unknown>) =>
    kinds.includes(String(values.mask));

/** Masks that need the subject model: the layer becomes heavy with them. */
export const MODEL_MASKS: readonly string[] = ['subject', 'background'];

/**
 * Masks drawn from the picture under the layer (the model's, and a live
 * area's ranges), so the layer drawn alone is not what it adds.
 */
export const PICTURE_MASKS: readonly string[] = [...MODEL_MASKS, 'area'];

/**
 * Where a pixel layer shows. Every pixel layer has these, like opacity and
 * blend mode, except ones that bring their own area (`scope`, e.g. blur).
 * Sizes are in 0–1 units or % of the image, so a preview matches the result.
 */
export const MASK_PROPS = {
  mask: prop.select({
    label: 'Mask',
    hint: 'Shows this layer only on part of the photo.',
    default: 'none',
    options: [
      { value: 'none', label: 'None' },
      { value: 'rect', label: 'Rectangle' },
      { value: 'ellipse', label: 'Ellipse' },
      { value: 'linear', label: 'Linear gradient' },
      { value: 'subject', label: 'Subject' },
      { value: 'background', label: 'Background' },
      { value: 'brush', label: 'Brush' },
      { value: 'layer', label: 'Clipping' },
      { value: 'path', label: 'Vector' },
      { value: 'pixels', label: 'Pixel' },
      { value: 'area', label: 'Area' },
    ],
  }),
  maskArea: prop.rect({
    label: 'Mask frame',
    hint: 'Drag the frame on the photo.',
    default: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
    // A selection's may be past the picture, and what it hides with it.
    free: 'anywhere',
    visible: maskIs('rect', 'ellipse'),
  }),
  maskLine: prop.line({
    label: 'Gradient',
    hint: 'Full effect at the first point, fading to none at the second. Drag the points on the photo.',
    default: { x1: 0.5, y1: 0, x2: 0.5, y2: 0.5 },
    visible: maskIs('linear'),
  }),
  maskStrokes: prop.strokes({
    label: 'Brush strokes',
    hint: 'Paint on the photo where this layer shows. Erase takes strokes back.',
    default: [],
    visible: maskIs('brush'),
  }),
  /*
   * A clipping mask: the layer shows only where another layer (a step, or a
   * layer's group id) draws, by what that one draws as it is shown (its
   * alpha, its opacity and its own mask), even when it is hidden. Set by
   * `clipTo`, never typed into a form.
   */
  maskLayer: prop.text({
    label: 'Clipped by',
    hint: 'The stepId or layer id of the layer whose shape this one shows through.',
    default: '',
    maxLength: 64,
    visible: () => false,
  }),
  /**
   * An opacity mask (Illustrator's): the clipping layer's brightness, not
   * only its shape, says how much shows: white all, black none.
   */
  maskLuminance: prop.boolean({
    label: 'Mask by brightness',
    hint: 'Shows this layer where the clipping layer is light, as an opacity mask: white shows it, black hides it.',
    default: false,
    visible: maskIs('layer'),
  }),
  /** A vector mask: an outline in 0–1 units of the whole picture, filled nonzero. */
  maskPath: prop.path({
    label: 'Mask path',
    whole: true,
    // A selection's may be past the picture, and what it hides with it.
    free: 'anywhere',
    hint: 'Where this layer shows, in 0–1 units of the whole picture (not of a box).',
    default: [
      {
        closed: true,
        points: [
          { x: 0.25, y: 0.25 },
          { x: 0.75, y: 0.25 },
          { x: 0.75, y: 0.75 },
          { x: 0.25, y: 0.75 },
        ],
      },
    ],
    visible: maskIs('path'),
  }),
  /** A pixel mask: kept pixels (an asset) over the whole picture, shown where opaque. */
  maskImage: prop.asset({
    label: 'Mask pixels',
    default: '',
    visible: maskIs('pixels'),
  }),
  /**
   * The box round all its pixels show, told when they were drawn, so where
   * the layer shows is known without reading them; all of the picture for
   * a mask made before it was told.
   */
  maskBounds: prop.rect({
    label: 'Mask pixels’ bounds',
    default: { x: 0, y: 0, width: 1, height: 1 },
    free: 'anywhere',
    visible: () => false,
    told: true,
  }),
  /**
   * Lightroom's masks: an area of shapes, gradients, brush strokes, color
   * and tone ranges and the subject, each added, taken away or intersected,
   * drawn anew from the picture under the layer whenever that changes.
   */
  maskSelection: prop.area({
    label: 'Mask area',
    hint: 'Shapes, gradients, brush strokes, color and tone ranges and the subject, added, taken away or intersected; worked out again from the picture under the layer.',
    default: null,
    visible: maskIs('area'),
  }),
  maskFeather: prop.number({
    label: 'Mask soft edge',
    of: 'short',
    default: 5,
    // Photoshop's mask Feather goes to 1000 px (RT-180; was 50%).
    min: 0,
    max: 100,
    sliderMax: 50,
    step: 0.5,
    unit: '%',
    slider: true,
    visible: maskIs(
      'rect',
      'ellipse',
      'subject',
      'background',
      'brush',
      'layer',
      'path',
      'pixels',
      'area',
    ),
  }),
  maskInvert: prop.boolean({
    label: 'Invert mask',
    default: false,
    visible: masked,
  }),
  /** Photoshop's Density: what the mask hides shows by the rest of it. */
  maskDensity: prop.number({
    label: 'Mask density',
    hint: 'At 0 % what it hides shows.',
    default: 100,
    min: 0,
    max: 100,
    unit: '%',
    slider: true,
    visible: masked,
  }),
  /**
   * The mask switched off, kept as it is to be switched on again (Photoshop's
   * ⇧-click on its picture): the layer shows everywhere meanwhile. A layer
   * is drawn without the mask then (`doc`'s `jobOf`); nothing that draws
   * one reads this.
   */
  maskOff: prop.boolean({
    label: 'Mask switched off',
    default: false,
    visible: () => false,
    told: true,
  }),
  /**
   * Photoshop's link between a layer and its mask taken off: the mask stays
   * where it is when its layer is moved, sized or turned. What changes the
   * photo under them (a crop, a turn) takes both along all the same.
   */
  maskStays: prop.boolean({
    label: 'Mask stays as its layer moves',
    default: false,
    visible: () => false,
    told: true,
  }),
  /**
   * Photoshop's Decontaminate Colors: along the mask's soft edge, the
   * layer's colors taken from those fully inside, so a cut-out's hair
   * keeps no halo of the background it was cut from.
   */
  maskDecontaminate: prop.number({
    label: 'Decontaminate colors',
    hint: 'Along the mask’s soft edge, takes the colors from those fully inside: no halo of the old background.',
    default: 0,
    min: 0,
    max: 100,
    unit: '%',
    slider: true,
    visible: masked,
  }),
};

/** What a mask says only once it is so. */
const UNSAID: ReadonlySet<string> = new Set(['maskOff', 'maskStays']);

/**
 * A layer's mask as what was made of it is named by (a fill kept by its
 * holes). What a mask has had since then says nothing while it isn't used,
 * so what was kept before is found still.
 */
export const maskSaid = (
  props: Readonly<Record<string, unknown>>,
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(props).filter(
      ([key, value]) => key in MASK_PROPS && (!UNSAID.has(key) || value),
    ),
  );
