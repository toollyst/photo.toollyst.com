import type { FormValues, Size } from '@photo/engine';

import { blendFromPsd, type PsdUnits } from './psd';

/*
 * Photoshop's smart filters as the same filters here: each a filter layer
 * on a board round the smart object (the placed layer), so they apply to
 * what it shows, after its transform, as Photoshop's do. A filter's
 * opacity, blend and switch are that layer's. Lengths are the file's
 * pixels: the blurs' as a share of its shorter side, the rest in pixels
 * (scaled with the picture by the worker). The list is taken in the
 * order it is stored, first applied first. A filter mask is not read:
 * the filters apply everywhere.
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
  /** A blur's length (the file's pixels) as its share of the shorter side. */
  const share = (length: number) =>
    clamp(Math.round((length / short) * 1000) / 10, 0.1, 10);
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
        distance: clamp(
          Math.round((pixels(filter.distance) / short) * 1000) / 10,
          0,
          30,
        ),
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
      return median('median', { radius: clamp(radius, 1, 40) });
    case 'dust and scratches':
      return median('dust', {
        radius: clamp(radius, 1, 40),
        threshold: clamp(number(filter.threshold, 0), 0, 255),
      });
    case 'despeckle':
      return median('despeckle');
    case 'maximum':
    case 'minimum':
      return median(type, { radius: clamp(radius, 1, 40) });
    case 'high pass':
      return {
        toolId: 'layer:high-pass',
        values: { radius: clamp(radius, 0.3, 100) },
      };
    case 'unsharp mask':
      return {
        toolId: 'layer:sharpen',
        values: {
          remove: 'gaussian',
          // The file's share (1 is 100%).
          amount: clamp(
            Math.round(number(filter.amount, 0.5) * 1000) / 10,
            0,
            300,
          ),
          radius: clamp(radius, 0.1, 20),
          threshold: clamp(number(filter.threshold, 0), 0, 60),
        },
      };
    case 'emboss':
      return stylize('emboss', {
        angle: clamp(number(filter.angle, 135), -180, 180),
        height: clamp(number(filter.height, 3), 1, 10),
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
