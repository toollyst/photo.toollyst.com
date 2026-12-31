import { defaultValues, type FormValues, type Size } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { Step } from '../document';
import { withinRange } from '../prop-range';
import { blendFromPsd, blendToPsd, type PsdPlaced, type PsdUnits } from './psd';

/*
 * Photoshop's smart filters as the same filters here: each a filter layer
 * on a board round the smart object (the placed layer), so they apply to
 * what it shows, after its transform, as Photoshop's do. A filter's
 * opacity, blend and switch are that layer's. Lengths are the file's
 * pixels: the blurs' as a share of its shorter side, the rest in pixels
 * (scaled with the picture by the worker). The list is taken in the
 * order it is stored, first applied first. A filter mask is not read:
 * the filters apply everywhere. Going out, filter layers are said back as
 * the same smart filters when reading them would give them again.
 */

/** One of Photoshop's smart filters, as ag-psd reads it. */
export type PsdSmartFilter = {
  type: string;
  enabled?: boolean;
  opacity?: number;
  blendMode?: string;
  filter?: Record<string, unknown>;
};

/** A filter layer for one of the file's smart filters. */
export type SmartFilterStep = {
  toolId: string;
  values: FormValues;
  enabled: boolean;
};

const pixels = (value: unknown) =>
  typeof value === 'number'
    ? value
    : typeof (value as PsdUnits | undefined)?.value === 'number'
      ? (value as PsdUnits).value
      : 0;

const number = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

/**
 * The layer one smart filter is here (its kind and values, how it mixes
 * left out); null for one this app doesn't have.
 */
function filterLayer(
  { type, filter = {} }: PsdSmartFilter,
  file: Size,
): { toolId: string; values: FormValues } | null {
  const short = Math.min(file.width, file.height);
  /** A length (the file's pixels) as a share of the shorter side, within the blur's `key`. */
  const share = (length: number, key = 'radius') =>
    withinRange('blur', key, Math.round((length / short) * 1_000_000) / 10_000);
  const blur = (values: FormValues) => ({ toolId: 'layer:blur', values });
  const median = (method: string, values: FormValues = {}) => ({
    toolId: 'layer:median',
    values: { method, ...values },
  });
  const stylize = (method: string, values: FormValues = {}) => ({
    toolId: 'layer:stylize',
    values: { method, ...values },
  });
  const radius = pixels(filter.radius);
  switch (type) {
    case 'gaussian blur':
      return blur({ method: 'gaussian', radius: share(radius) });
    case 'box blur':
      return blur({ method: 'box', radius: share(radius) });
    case 'motion blur':
      return blur({
        method: 'motion',
        angle: clamp(number(filter.angle, 0), -180, 180),
        distance: share(pixels(filter.distance), 'distance'),
      });
    case 'surface blur':
      return blur({
        method: 'surface',
        radius: share(radius),
        edges: clamp(number(filter.threshold, 15), 2, 255),
      });
    case 'smart blur': {
      const mode = filter.mode;
      return blur({
        method: 'smart',
        radius: share(radius),
        smartThreshold: clamp(number(filter.threshold, 25), 0.1, 100),
        smartQuality:
          filter.quality === 'low' || filter.quality === 'medium'
            ? filter.quality
            : 'high',
        smartMode:
          mode === 'edge only'
            ? 'edges'
            : mode === 'overlay edge'
              ? 'overlay'
              : 'normal',
      });
    }
    case 'average':
      return blur({ method: 'average' });
    case 'median':
      return median('median', {
        radius: withinRange('median', 'radius', radius),
      });
    case 'dust and scratches':
      return median('dust', {
        radius: withinRange('median', 'radius', radius),
        threshold: clamp(number(filter.threshold, 0), 0, 255),
      });
    case 'despeckle':
      return median('despeckle');
    case 'maximum':
    case 'minimum':
      return median(type, { radius: withinRange('median', 'radius', radius) });
    case 'high pass':
      return {
        toolId: 'layer:high-pass',
        values: { radius: withinRange('high-pass', 'radius', radius) },
      };
    case 'unsharp mask':
      return {
        toolId: 'layer:sharpen',
        values: {
          remove: 'gaussian',
          // The file's share (1 is 100%).
          amount: withinRange(
            'sharpen',
            'amount',
            Math.round(number(filter.amount, 0.5) * 1000) / 10,
          ),
          radius: withinRange('sharpen', 'radius', radius),
          threshold: withinRange(
            'sharpen',
            'threshold',
            number(filter.threshold, 0),
          ),
        },
      };
    case 'emboss':
      return stylize('emboss', {
        angle: clamp(number(filter.angle, 135), -180, 180),
        height: withinRange('stylize', 'height', number(filter.height, 3)),
        amount: clamp(number(filter.amount, 100), 1, 500),
      });
    case 'find edges':
      return stylize('edges');
    case 'solarize':
      return stylize('solarize');
    case 'de-interlace':
      return {
        toolId: 'layer:deinterlace',
        values: {
          field: filter.eliminate === 'even lines' ? 'even' : 'odd',
          fill:
            filter.newFieldsBy === 'duplication'
              ? 'duplication'
              : 'interpolation',
        },
      };
    case 'ntsc colors':
      return { toolId: 'layer:ntsc', values: {} };
    case 'invert':
      return { toolId: 'layer:filter', values: { look: 'invert' } };
    default:
      return null;
  }
}

/**
 * A smart object's filters as filter layers, first applied first; null
 * when one of them is not here (the smart object then comes in as its
 * pixels). The filters switched off as a whole come in hidden.
 */
export function smartFiltersFromPsd(
  filters: { enabled?: boolean; list?: unknown[] } | undefined,
  file: Size,
): SmartFilterStep[] | null {
  const steps: SmartFilterStep[] = [];
  for (const each of (filters?.list ?? []) as PsdSmartFilter[]) {
    const made = filterLayer(each, file);
    const blend = blendFromPsd(each.blendMode);
    if (!made || !blend) return null;
    const opacity = Math.round(number(each.opacity, 1) * 100);
    steps.push({
      toolId: made.toolId,
      values: {
        ...made.values,
        ...(opacity < 100 ? { opacity } : {}),
        ...(blend !== 'source-over' ? { blend } : {}),
      },
      enabled: filters?.enabled !== false && each.enabled !== false,
    });
  }
  return steps;
}

/** A length in the file's pixels. */
const units = (value: number): PsdUnits => ({ units: 'Pixels', value });

/** Photoshop's names for its filters, for the file's list. */
const NAMES: Record<string, string> = {
  'gaussian blur': 'Gaussian Blur',
  'box blur': 'Box Blur',
  'motion blur': 'Motion Blur',
  'surface blur': 'Surface Blur',
  'smart blur': 'Smart Blur',
  average: 'Average',
  median: 'Median',
  'dust and scratches': 'Dust & Scratches',
  despeckle: 'Despeckle',
  maximum: 'Maximum',
  minimum: 'Minimum',
  'high pass': 'High Pass',
  'unsharp mask': 'Unsharp Mask',
  emboss: 'Emboss',
  'find edges': 'Find Edges',
  solarize: 'Solarize',
  'de-interlace': 'De-Interlace',
  'ntsc colors': 'NTSC Colors',
  invert: 'Invert',
};

/** The smart filter a filter layer is, before checking it reads back; null for none. */
function fileFilter(
  { toolId, values }: Step,
  short: number,
): { type: string; filter?: Record<string, unknown> } | null {
  const value = (key: string) => values[key];
  /** A blur's share of the shorter side in the file's pixels. */
  const length = (key: string) => (Number(value(key)) / 100) * short;
  switch (toolId) {
    case 'layer:blur':
      switch (value('method')) {
        case 'gaussian':
        case 'box':
          return {
            type: `${value('method')} blur`,
            filter: { radius: units(length('radius')) },
          };
        case 'motion':
          return {
            type: 'motion blur',
            filter: {
              angle: value('angle'),
              distance: units(length('distance')),
            },
          };
        case 'surface':
          return {
            type: 'surface blur',
            filter: {
              radius: units(length('radius')),
              threshold: value('edges'),
            },
          };
        case 'smart': {
          const mode = value('smartMode');
          return {
            type: 'smart blur',
            filter: {
              radius: length('radius'),
              threshold: value('smartThreshold'),
              quality: value('smartQuality'),
              mode:
                mode === 'edges'
                  ? 'edge only'
                  : mode === 'overlay'
                    ? 'overlay edge'
                    : 'normal',
            },
          };
        }
        case 'average':
          return { type: 'average' };
        default:
          return null;
      }
    case 'layer:median':
      switch (value('method')) {
        case 'median':
        case 'maximum':
        case 'minimum':
          return {
            type: String(value('method')),
            filter: { radius: units(Number(value('radius'))) },
          };
        case 'dust':
          return {
            type: 'dust and scratches',
            filter: { radius: value('radius'), threshold: value('threshold') },
          };
        case 'despeckle':
          return { type: 'despeckle' };
        default:
          return null;
      }
    case 'layer:high-pass':
      return {
        type: 'high pass',
        filter: { radius: units(Number(value('radius'))) },
      };
    case 'layer:sharpen':
      return {
        type: 'unsharp mask',
        filter: {
          amount: Number(value('amount')) / 100,
          radius: units(Number(value('radius'))),
          threshold: value('threshold'),
        },
      };
    case 'layer:stylize':
      switch (value('method')) {
        case 'emboss':
          return {
            type: 'emboss',
            filter: {
              angle: value('angle'),
              height: value('height'),
              amount: value('amount'),
            },
          };
        case 'edges':
          return { type: 'find edges' };
        case 'solarize':
          return { type: 'solarize' };
        default:
          return null;
      }
    case 'layer:deinterlace':
      return {
        type: 'de-interlace',
        filter: {
          eliminate: value('field') === 'even' ? 'even lines' : 'odd lines',
          newFieldsBy:
            value('fill') === 'duplication' ? 'duplication' : 'interpolation',
        },
      };
    case 'layer:ntsc':
      return { type: 'ntsc colors' };
    case 'layer:filter':
      return value('look') === 'invert' ? { type: 'invert' } : null;
    default:
      return null;
  }
}

/** Whether two values are the same, numbers to a hair. */
const same = (a: unknown, b: unknown) =>
  typeof a === 'number' && typeof b === 'number'
    ? Math.abs(a - b) < 1e-6
    : JSON.stringify(a) === JSON.stringify(b);

/**
 * Filter layers (first applied first) as a smart object's filters, for a
 * picture of size `file`; null when one of them is not a smart filter
 * that reads back as it is (another kind, a value Photoshop's filter
 * doesn't have, a mask). A hidden one is a filter switched off.
 */
export function smartFiltersToPsd(
  steps: Step[],
  file: Size,
): NonNullable<PsdPlaced['filter']> | null {
  const short = Math.min(file.width, file.height);
  const list: unknown[] = [];
  for (const step of steps) {
    const tool = getTool(step.toolId);
    const made = fileFilter(step, short);
    if (!tool || !made) return null;
    const read = filterLayer(made, file);
    if (read?.toolId !== step.toolId) return null;
    const defaults = defaultValues(tool);
    const ours = { ...defaults, ...step.values };
    const back: FormValues = { ...defaults, ...read.values };
    const { opacity = 100, blend = 'source-over' } = ours;
    // A blend the file has no name for would come back as Normal.
    if (blendFromPsd(blendToPsd(blend)) !== blend) return null;
    for (const key of new Set([...Object.keys(ours), ...Object.keys(back)])) {
      if (key !== 'opacity' && key !== 'blend' && !same(ours[key], back[key])) {
        return null;
      }
    }
    list.push({
      ...made,
      name: NAMES[made.type] ?? made.type,
      opacity: Number(opacity) / 100,
      blendMode: blendToPsd(blend),
      enabled: step.enabled !== false,
      hasOptions: !!made.filter,
      foregroundColor: { r: 0, g: 0, b: 0 },
      backgroundColor: { r: 255, g: 255, b: 255 },
    });
  }
  return {
    enabled: true,
    validAtPosition: true,
    maskEnabled: false,
    maskLinked: true,
    maskExtendWithWhite: true,
    list,
  };
}
