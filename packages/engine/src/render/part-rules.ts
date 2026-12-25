import { presenceSizes } from '../adjust/presence';
import type { LayerData, Size } from '../core/types';
import { blurReach, noiseReach, sharpenReach } from '../filters/detail';
import { getLayerSpec, type LayerKind } from '../layers';
import { layerSchema } from '../layers/define';
import { normalizeProps } from '../schema';
import type { StepJob } from './protocol';

/*
 * Which layers may be drawn on a part of the photo, cut out of it at full
 * size, and come out as they do on the whole: what the screen shows at
 * 100 % and over while a value that only shows there is dragged
 * (`render/part.ts`). A kind left out here can't be, so a new layer is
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

const RULES: Partial<Record<LayerKind, Reach>> = {
  // Each pixel from its own color alone.
  adjust: none,
  curve: none,
  lut: none,
  mixer: none,
  'color-grading': none,
  calibration: none,
  'black-white': none,
  'point-color': none,
  hue: none,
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
  // What the model drew of the whole picture, cut out: where it is the
  // first drawn on the part, so that picture is there.
  denoise: none,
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
 * How many pixels round the part each of the photo's jobs needs, those on
 * from `from`; or the first that can't be drawn on a part, and why. Hidden
 * ones draw nothing. `whole`: the picture's size there, which none of
 * them changes.
 */
export function partReaches(
  jobs: readonly StepJob[],
  from: number,
  whole: Size,
): { reaches: number[] } | { blocked: NoPart } {
  const reaches: number[] = [];
  for (const [position, job] of jobs.slice(from).entries()) {
    let reach = 0;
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
        const needed =
          layer.kind === 'denoise' && position > 0
            ? { kind: layer.kind }
            : reachOf(layer, whole);
        if (typeof needed !== 'number') {
          return { blocked: { stepId: job.id, ...needed } };
        }
        reach += needed;
      }
    }
    reaches.push(reach);
  }
  return { reaches };
}

/**
 * Kinds that show only in the photo's own pixels: while one of their
 * values is dragged at 100 % and over, the screen shows those, not the
 * smaller copy.
 */
const SHOWN_IN_PIXELS: ReadonlySet<string> = new Set([
  'denoise',
  'noise-reduction',
  'sharpen',
  'grain',
]);

export const showsInPixels = (job: StepJob | undefined): boolean =>
  !!job?.layers.some(({ kind }) => SHOWN_IN_PIXELS.has(kind));
