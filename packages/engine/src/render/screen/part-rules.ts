import { presenceSizes } from '../../adjust/presence';
import type { LayerData, Size } from '../../core/types';
import { blurReach, noiseReach, sharpenReach } from '../../filters/detail';
import { getLayerSpec, type LayerKind } from '../../layers';
import { crop, cropRect } from '../../layers/crop/spec';
import { layerSchema } from '../../layers/define';
import type { PixelBox } from '../../retouch/pixels';
import { normalizeProps } from '../../schema';
import type { StepJob } from '../protocol';

/*
 * Which layers may be drawn on a part of the photo, cut out of it at full
 * size, and come out as they do on the whole: what the screen shows at
 * 100 % and over while a value that only shows there is dragged
 * (`render/screen/part.ts`). A kind left out here can't be, so a new layer is
 * never drawn wrong for want of a word about it. Pure: the window asks the
 * same to say what keeps the picture soft.
 */

/** Why a layer can't be: its kind, its mask, or one of its values. */
export type NoPart = {
  stepId: string;
  /** The layer's kind; what holds it when neither below does. */
  kind: string;
  /** It has a mask, or lies on another layer. */
  because?: 'mask' | 'board';
  /** The label of the value that needs the whole picture. */
  value?: string;
};

type Props = Record<string, unknown>;

/**
 * How many pixels of what is under it a layer needs round the part, or the
 * name of the prop that keeps it from being drawn on one.
 */
type Reach = (props: Props, whole: Size) => number | { prop: string };

/** Further than this, the margins round the part cost more than the smaller copy. */
const FURTHEST = 192;

const none: Reach = () => 0;

const within = (reach: number, prop: string) =>
  reach > FURTHEST ? { prop } : Math.ceil(reach);

/** Each pixel from its own color alone. */
const BY_COLOR: Partial<Record<LayerKind, Reach>> = {
  adjust: none,
  curve: none,
  lut: none,
  mixer: none,
  'color-grading': none,
  calibration: none,
  'black-white': none,
  'point-color': none,
  hue: none,
  'hue-saturation': none,
  'brightness-contrast': none,
  exposure: none,
  'color-balance': none,
  'photo-filter': none,
  'channel-mixer': none,
  'selective-color': none,
  'gradient-map': none,
  duotone: none,
  posterize: none,
  threshold: none,
  levels: (props) => (props.auto ? { prop: 'auto' } : 0),
};

const RULES: Partial<Record<LayerKind, Reach>> = {
  ...BY_COLOR,
  // What the model drew of the whole picture, cut out: where it is the
  // first drawn on the part, so that picture is there.
  denoise: none,
  deblur: (props) => (props.shake === 'small' ? 0 : { prop: 'shake' }),
  // By where it lies in the whole, or by a small map of all of it.
  tone: none,
  vignette: none,
  grain: none,
  // From the pixels round it, as far as each reads.
  presence(props, whole) {
    if (props.dehaze) return { prop: 'dehaze' };
    const { clarity, coarse } = presenceSizes(whole.width, whole.height);
    return Math.max(
      props.clarity ? clarity : 0,
      props.texture ? blurReach(coarse) : 0,
    );
  },
  'noise-reduction'(props, whole) {
    if (props.jpeg) return { prop: 'jpeg' };
    return noiseReach(props as Parameters<typeof noiseReach>[0], whole);
  },
  sharpen(props) {
    // Undoing a lens or motion blur goes over the whole picture many times.
    if (props.remove !== 'gaussian') return { prop: 'remove' };
    const settings = props as unknown as Parameters<typeof sharpenReach>[0];
    return within(
      sharpenReach({ ...settings, reach: Number(props.radius) }),
      'radius',
    );
  },
  'high-pass': (props) =>
    within(blurReach(Math.max(0.3, Number(props.radius))), 'radius'),
  median: (props) => within(Number(props.radius) * 2 + 2, 'radius'),
};

/** Kinds that say only how the photo is saved: they draw nothing. */
const savesOnly = (kind: string) => getLayerSpec(kind)?.role === 'output';

/** What one layer needs round a part of the picture; or what keeps it from one. */
function reachOf(
  { kind, props }: LayerData,
  whole: Size,
): number | Omit<NoPart, 'stepId'> {
  if (savesOnly(kind)) return 0;
  const spec = getLayerSpec(kind);
  const rule = RULES[kind as LayerKind];
  if (!spec || !rule) return { kind };
  const values = normalizeProps(layerSchema(spec), props) as Props;
  if (values.mask !== undefined && values.mask !== 'none') {
    return { kind, because: 'mask' };
  }
  const reach = rule(values, whole);
  if (typeof reach === 'number') return reach;
  return { kind, value: spec.props[reach.prop]?.label };
}

/**
 * Whether what a layer does to a place on a `whole` picture is told by the
 * colors there and round it, so a part of the photo that a crop cut off can
 * be shown as the layer would leave it.
 */
export const readsNear = (layer: LayerData, whole: Size): boolean =>
  typeof reachOf(layer, whole) === 'number';

/**
 * Whether what a layer makes of a pixel is told by its color alone, wherever
 * it is and whatever is round it: then a color table can say it. What keeps
 * it from that otherwise: where it is masked, or what it is.
 */
export function byColor({ kind, props }: LayerData): true | 'mask' | 'kind' {
  const spec = getLayerSpec(kind);
  const rule = BY_COLOR[kind as LayerKind];
  if (!spec || !rule) return 'kind';
  const values = normalizeProps(layerSchema(spec), props) as Props;
  if (rule(values, { width: 1, height: 1 }) !== 0) return 'kind';
  return (values.mask ?? 'none') === 'none' ? true : 'mask';
}

/** One of the photo's jobs on a part of it. */
export type PartStep = {
  /** How many pixels round the part it needs. */
  reach: number;
  /** The size of the picture it is given, all of it. */
  on: Size;
  /** Where on that picture the one it leaves is, its pixels as they are: a crop, which draws nothing. */
  crop?: { x: number; y: number };
};

/**
 * What each of the photo's jobs from `from` on needs to be drawn on a
 * part, and the size of the picture they leave; or the first that can't be
 * drawn on one, and why. Hidden ones draw nothing. `whole`: the size of
 * the picture under them.
 */
export function partReaches(
  jobs: readonly StepJob[],
  from: number,
  whole: Size,
): { steps: PartStep[]; whole: Size } | { blocked: NoPart } {
  const steps: PartStep[] = [];
  let on = whole;
  for (const [position, job] of jobs.slice(from).entries()) {
    const step: PartStep = { reach: 0, on };
    if (job.enabled) {
      if (job.board) {
        return {
          blocked: {
            stepId: job.id,
            kind: job.layers[0]?.kind ?? '',
            because: 'board',
          },
        };
      }
      for (const layer of job.layers) {
        if (layer.kind === 'crop') {
          const { x, y, width, height } = cropRect(
            on,
            normalizeProps(layerSchema(crop), layer.props) as Parameters<
              typeof cropRect
            >[1],
          );
          step.crop = { x, y };
          on = { width, height };
          continue;
        }
        const needed =
          (layer.kind === 'denoise' || layer.kind === 'deblur') && position > 0
            ? { kind: layer.kind }
            : reachOf(layer, on);
        if (typeof needed !== 'number') {
          return { blocked: { stepId: job.id, ...needed } };
        }
        step.reach += needed;
      }
    }
    steps.push(step);
  }
  return { steps, whole: on };
}

/** `box` with `by` pixels more on each side, as far as the picture goes. */
export function grown(box: PixelBox, by: number, whole: Size): PixelBox {
  const x = Math.max(0, box.x - by);
  const y = Math.max(0, box.y - by);
  return {
    x,
    y,
    width: Math.min(whole.width, box.x + box.width + by) - x,
    height: Math.min(whole.height, box.y + box.height + by) - y,
  };
}

/** `box` of the picture a step leaves, on the one it is given. */
export const boxOn = (box: PixelBox, { crop }: PartStep): PixelBox =>
  crop ? { ...box, x: box.x + crop.x, y: box.y + crop.y } : box;

/**
 * What of its picture each step is drawn on, for `box` of the one the last
 * leaves: that part, with all that the steps from it on read round it. The
 * last of them is `box`.
 */
export function boxesUnder(
  box: PixelBox,
  steps: readonly PartStep[],
): PixelBox[] {
  const boxes = [box];
  for (const step of [...steps].reverse()) {
    boxes.unshift(grown(boxOn(boxes[0], step), step.reach, step.on));
  }
  return boxes;
}

/**
 * Kinds that show only in the photo's own pixels: while one of their
 * values is dragged at 100 % and over, the screen shows those, not the
 * smaller copy.
 */
const SHOWN_IN_PIXELS: ReadonlySet<string> = new Set([
  'denoise',
  'deblur',
  'noise-reduction',
  'sharpen',
  'grain',
]);

export const showsInPixels = (job: StepJob | undefined): boolean =>
  !!job?.layers.some(({ kind }) => SHOWN_IN_PIXELS.has(kind));
