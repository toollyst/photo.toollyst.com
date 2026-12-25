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
import { PointColors } from '../ui/point-colors';

/*
 * What the develop panel has, in order: groups of the photo's own values,
 * each in one place. A new group, or a value in one, is a line here: detail
 * and noise, then the lens go between Color grading and Calibration; the
 * grain after the vignette.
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
  /** The end of the tones it can push out: shown alone while ⌥ is held in a drag of it. */
  loses?: End;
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
  /** Put back, its layer goes too: with nothing in it, it does nothing. */
  goes?: true;
  /** Of nothing on a photo whose profile leaves it no color. */
  needsColor?: true;
  /** More of its last value, folded under it. */
  more?: { id: string; label: string; rows: readonly DevelopRow[] };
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
  vignette,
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
      { toolId: vignette, key: 'amount', name: msg('Vignette'), start: 0 },
    ],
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

/** A group's values, those folded under its last with them. */
export const rowsOf = ({ rows, more }: DevelopGroup): readonly DevelopRow[] =>
  more ? [...rows, ...more.rows] : rows;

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
