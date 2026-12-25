import {
  type DevelopKey,
  leftOvers,
  type OwnValue,
  type PhotoDocument,
  RAW_TOOL,
  toolOfValue,
} from '@photo/doc';
import { msg, type Photo } from '@photo/editor';
import {
  defaultValues,
  fieldSpec,
  type PropSpec,
  sameData,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import type { ComponentType } from 'react';

import { PHOTO_LAYERS } from '../../../shared/lib/photo-layers';
import { AI_NOISE_STRENGTH } from '../../../shared/model/ai-noise';
import type { End } from '../../../shared/model/clipping';
import type { LayerValues } from '../../../shared/model/layer-values';
import { CURVE_SHOWN, CurveEditor } from '../../../shared/ui/curve-editor';
import {
  GRADING_SHOWN,
  GradingEditor,
} from '../../../shared/ui/grading-editor';
import { GRAY_SHOWN, GrayEditor } from '../../../shared/ui/gray-editor';
import { LEVELS_SHOWN, LevelsEditor } from '../../../shared/ui/levels-editor';
import { LUT_SHOWN, LutEditor } from '../../../shared/ui/lut-editor';
import { MIXER_SHOWN, MixerEditor } from '../../../shared/ui/mixer-editor';
import { POINT_SHOWN } from '../../../shared/ui/point-editor';
import { NoiseLead, OwnEdges, SharpnessLead } from '../ui/detail-parts';
import { PointColors } from '../ui/point-colors';

/*
 * What the develop panel has, in order: groups of the photo's own values,
 * each in one place. A new group, or a value in one, is a line here: the
 * lens goes between Noise and Calibration.
 */

/** One value of the panel. */
export type DevelopRow = {
  toolId: string;
  key: string;
  /** Its name, in English, where its layer's own says too little here. */
  name?: string;
  /** The shorter one shown in its group; the whole one is read. */
  short?: string;
  /** What it starts at here; its layer's default when left out. */
  start?: unknown;
  /** Its slider's band of color. */
  track?: string;
  /** What ⌥ held in a drag of it shows alone: the end of the tones it can push out, or the edges it keeps to. */
  loses?: End | 'edges';
  /** Only while its group's switch is on (`DevelopGroup.switched`). */
  switched?: true;
  /** What stands under it, about it alone. */
  Under?: ComponentType<{ photoId: string }>;
  /** More about it, folded under it. */
  more?: { id: string; label: string; rows: readonly DevelopRow[] };
};

export type DevelopGroup = {
  id: string;
  label: string;
  /** Open until folded by hand. */
  open: boolean;
  rows: readonly DevelopRow[];
  /**
   * What shows its values in place of a row each: one layer's, with the
   * histogram they are set by. They are still its rows, for what is
   * changed, put back and held.
   */
  Own?: ComponentType<{ of: LayerValues }>;
  /**
   * As many layers as were picked, each with the values of its rows, in
   * place of one: how many there are is what is changed, and put back they
   * go.
   */
  Many?: ComponentType<{ photo: Photo }>;
  /** What stands over its values. */
  Lead?: ComponentType<{ photoId: string }>;
  /** A layer of its own that is turned on and off by a switch over its values. */
  switched?: string;
  /** Put back, its layers go too: with nothing in them, they do nothing. */
  goes?: true;
  /** Of nothing on a photo whose profile leaves it no color. */
  needsColor?: true;
};

const {
  adjust,
  presence,
  calibration,
  gray,
  mixer,
  point,
  levels,
  curve,
  grading,
  lut,
  denoise,
  noise,
  sharpen,
  vignette,
  grain,
} = PHOTO_LAYERS;

/** The look under every value, on Light's own line, and how much of it. */
export const PROFILE: DevelopRow = { toolId: adjust, key: 'profile' };
export const PROFILE_AMOUNT: DevelopRow = {
  toolId: adjust,
  key: 'profileAmount',
  name: msg('Profile amount'),
};

const rowsIn = (toolId: string, keys: readonly string[]): DevelopRow[] =>
  keys.map((key) => ({ toolId, key }));

/** Each color moved on its own: in black and white, how light it becomes, in the same place. */
const MIXER: DevelopGroup = {
  id: 'mixer',
  label: msg('Color mixer'),
  open: false,
  rows: rowsIn(mixer, MIXER_SHOWN),
  Own: MixerEditor,
  needsColor: true,
};
const GRAY_MIXER: DevelopGroup = {
  ...MIXER,
  label: msg('Black & white mixer'),
  rows: rowsIn(gray, GRAY_SHOWN),
  Own: GrayEditor,
};

/** A value that a RAW has on its camera's data. */
const placed = (
  key: DevelopKey,
  raw: boolean,
  more: Partial<DevelopRow> = {},
): DevelopRow => ({ toolId: toolOfValue(key, raw), key, ...more });

const groupsFor = (raw: boolean, inGray: boolean): readonly DevelopGroup[] => [
  {
    id: 'light',
    label: msg('Light'),
    open: true,
    rows: [
      placed('exposure', raw, { loses: 'highlights' }),
      placed('contrast', raw),
      placed('highlights', raw, { loses: 'highlights' }),
      placed('shadows', raw, { loses: 'shadows' }),
      placed('whites', raw, { loses: 'highlights' }),
      placed('blacks', raw, { loses: 'shadows' }),
      { toolId: adjust, key: 'brightness' },
      ...(raw ? [{ toolId: RAW_TOOL, key: 'auto' }] : []),
    ],
  },
  {
    id: 'color',
    label: msg('Color'),
    open: true,
    rows: [
      placed('temperature', raw, { track: 'band-temperature' }),
      placed('tint', raw, { track: 'band-tint' }),
      placed('vibrance', raw, { track: 'band-color' }),
      placed('saturation', raw, { track: 'band-color' }),
    ],
  },
  {
    id: 'lut',
    label: msg('LUT'),
    open: false,
    rows: rowsIn(lut, LUT_SHOWN),
    Own: LutEditor,
    goes: true,
  },
  {
    id: 'effects',
    label: msg('Effects'),
    open: false,
    rows: [
      { toolId: presence, key: 'texture' },
      { toolId: presence, key: 'clarity' },
      { toolId: presence, key: 'dehaze' },
      // None until it is moved, though its layer starts with some.
      {
        toolId: vignette,
        key: 'amount',
        name: msg('Vignette'),
        start: 0,
        more: {
          id: 'vignette',
          label: msg('Vignette details'),
          rows: [
            {
              toolId: vignette,
              key: 'style',
              name: msg('Vignette style'),
              short: msg('Style'),
            },
            {
              toolId: vignette,
              key: 'size',
              name: msg('Vignette size'),
              short: msg('Size'),
            },
            {
              toolId: vignette,
              key: 'softness',
              name: msg('Vignette softness'),
              short: msg('Softness'),
            },
            {
              toolId: vignette,
              key: 'roundness',
              name: msg('Vignette roundness'),
              short: msg('Roundness'),
            },
            {
              toolId: vignette,
              key: 'highlights',
              name: msg('Vignette highlights'),
              short: msg('Highlights'),
            },
          ],
        },
      },
      {
        toolId: grain,
        key: 'amount',
        name: msg('Grain'),
        start: 0,
        more: {
          id: 'grain',
          label: msg('Grain details'),
          rows: [
            { toolId: grain, key: 'size', short: msg('Size') },
            {
              toolId: grain,
              key: 'roughness',
              name: msg('Grain roughness'),
              short: msg('Roughness'),
            },
            { toolId: grain, key: 'color' },
          ],
        },
      },
    ],
  },
  {
    id: 'levels',
    label: msg('Levels'),
    open: false,
    rows: LEVELS_SHOWN.map((key) => ({
      toolId: levels,
      key,
      // The points found are to be seen, so its layer's Automatic starts off.
      ...(key === 'auto' ? { start: false } : {}),
    })),
    Own: LevelsEditor,
  },
  {
    id: 'curve',
    label: msg('Curves'),
    open: false,
    rows: rowsIn(curve, CURVE_SHOWN),
    Own: CurveEditor,
  },
  inGray ? GRAY_MIXER : MIXER,
  {
    id: 'point-color',
    label: msg('Point color'),
    open: false,
    rows: rowsIn(point, POINT_SHOWN),
    Many: PointColors,
    needsColor: true,
  },
  {
    id: 'color-grading',
    label: msg('Color grading'),
    open: false,
    rows: rowsIn(grading, GRADING_SHOWN),
    Own: GradingEditor,
  },
  {
    id: 'sharpness',
    label: msg('Sharpness'),
    open: false,
    Lead: SharpnessLead,
    rows: [
      // None until it is moved, though its layer starts with some.
      {
        toolId: sharpen,
        key: 'amount',
        name: msg('Sharpening'),
        short: msg('Amount'),
        start: 0,
        more: {
          id: 'sharpness-details',
          label: msg('Sharpening details'),
          rows: [
            { toolId: sharpen, key: 'radius' },
            // Halos held back, as Lightroom starts it.
            { toolId: sharpen, key: 'detail', start: 25 },
            {
              toolId: sharpen,
              key: 'masking',
              loses: 'edges',
              Under: OwnEdges,
            },
            { toolId: sharpen, key: 'threshold' },
          ],
        },
      },
    ],
  },
  {
    id: 'noise',
    label: msg('Noise'),
    open: false,
    Lead: NoiseLead,
    switched: denoise,
    goes: true,
    rows: [
      {
        toolId: denoise,
        key: 'strength',
        name: msg('AI noise reduction strength'),
        short: msg('Strength'),
        start: AI_NOISE_STRENGTH,
        switched: true,
      },
      { toolId: noise, key: 'luminance' },
      // None either, so what one slider does is all that happens.
      {
        toolId: noise,
        key: 'color',
        start: 0,
        more: {
          id: 'noise-details',
          label: msg('Noise details'),
          rows: rowsIn(noise, [
            'luminanceDetail',
            'luminanceContrast',
            'colorDetail',
            'colorSmoothness',
            'jpeg',
          ]),
        },
      },
    ],
  },
  {
    id: 'calibration',
    label: msg('Calibration'),
    open: false,
    rows: rowsIn(calibration, [
      'shadowsTint',
      'redHue',
      'redSaturation',
      'greenHue',
      'greenSaturation',
      'blueHue',
      'blueSaturation',
    ]),
  },
];

const GROUPS = [false, true].map((raw) => ({
  color: groupsFor(raw, false),
  gray: groupsFor(raw, true),
}));

/** The panel's groups, for a photo opened from a RAW file or any other, in color or in black and white. */
export const developGroups = (raw: boolean, inGray = false) =>
  GROUPS[raw ? 1 : 0][inGray ? 'gray' : 'color'];

/** A group's values, those folded under one of them after it. */
const allOf = new WeakMap<DevelopGroup, readonly DevelopRow[]>();
export function rowsOf(group: DevelopGroup): readonly DevelopRow[] {
  let all = allOf.get(group);
  if (!all) {
    all = group.rows.flatMap((row) => [row, ...(row.more?.rows ?? [])]);
    allOf.set(group, all);
  }
  return all;
}

/** Every value of the panel, those of black and white too whether it is on or not. */
export const allRows = (raw: boolean): DevelopRow[] => [
  PROFILE,
  PROFILE_AMOUNT,
  ...developGroups(raw).flatMap(rowsOf),
  ...GRAY_MIXER.rows,
];

/** The layers the panel's values are on. */
export const developTools = (raw: boolean): string[] => [
  ...new Set([
    ...allRows(raw).map(({ toolId }) => toolId),
    ...(raw ? [adjust] : []),
  ]),
];

/** Worked out once a row: the panel asks for each of them at every move of a slider. */
function onceARow<T>(make: (row: DevelopRow) => T): (row: DevelopRow) => T {
  const known = new WeakMap<DevelopRow, { made: T }>();
  return (row) => {
    let found = known.get(row);
    if (!found) {
      found = { made: make(row) };
      known.set(row, found);
    }
    return found.made;
  };
}

export const startOf = onceARow(({ toolId, key, start }): unknown => {
  if (start !== undefined) return start;
  const tool = getTool(toolId);
  return tool && defaultValues(tool)[key];
});

/** What a new layer of `toolId` has besides the value that brings it, where the panel starts it otherwise. */
export const startsOf = (toolId: string): Record<string, unknown> =>
  Object.fromEntries(
    allRows(false).flatMap(({ toolId: of, key, start }) =>
      of === toolId && start !== undefined ? [[key, start]] : [],
    ),
  );

/** A value's control: its layer's, always a slider for a number, its words the panel's. */
export const specOf = onceARow(({ toolId, key, name }): PropSpec | null => {
  const tool = getTool(toolId);
  const spec = tool && fieldSpec(tool, key);
  if (!spec) return null;
  return {
    ...spec,
    ...(name ? { label: name } : {}),
    // The switch alone needs a word on what it does.
    hint: spec.type === 'boolean' ? spec.hint : undefined,
    ...(spec.type === 'number' ? { slider: true } : {}),
  } as PropSpec;
});

/** Whether a value stands in the panel now, beside the others of its layer (none yet: where they start): some do only with another (a profile's amount). */
export function isShown(
  row: DevelopRow,
  values: Readonly<Record<string, unknown>> | undefined,
): boolean {
  const spec = specOf(row);
  if (!spec?.visible) return !!spec;
  const tool = getTool(row.toolId);
  return (
    !!tool &&
    spec.visible(values ?? { ...defaultValues(tool), ...startsOf(row.toolId) })
  );
}

/** The values of rows put back to where the panel starts them, for doc's resets. */
export const startValues = (rows: readonly DevelopRow[]): OwnValue[] =>
  rows.map((row) => ({
    toolId: row.toolId,
    key: row.key,
    value: startOf(row),
  }));

/** The second places of a RAW's values that have something in them, by the row they stand under. */
export const secondsOf = (
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  raw: boolean,
): ReadonlyMap<string, OwnValue> =>
  new Map(raw ? leftOvers(photo).map((each) => [each.key, each]) : []);

export const isChanged = (row: DevelopRow, value: unknown): boolean =>
  !sameData(value, startOf(row));
