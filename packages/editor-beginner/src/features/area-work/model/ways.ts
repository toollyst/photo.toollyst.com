import type { FillBy } from '@photo/doc';
import { fillFromAround, msg, type Photo, pressFeature } from '@photo/editor';
import type { FormValues } from '@photo/engine';

import { type FillWay, fillWay } from '../../../shared/lib/fill-ways';
import { aimedAt } from '../../../shared/model/tools/area-work';
import { nextShot } from '../lib/next-shot';
import {
  AROUND,
  type AroundFill,
  AroundValues,
  type ColorFill,
  ColorValues,
  ModelValues,
  type PatternPick,
  PatternValues,
  ReflectionValues,
  type ShotFill,
  ShotValues,
} from '../ui/fill-values';
import { startOf } from '../ui/layer-values';

/*
 * The ways a selection is filled. A color and a pattern go on a new layer on
 * top; from around and by the model, into the picture it is on.
 */

/** Fills from around it, by what `fill` says, `margin` past its edge. */
const around =
  (fill: FillBy) =>
  async (photo: Photo, { margin }: AroundFill) =>
    fillFromAround(photo.id, await aimedAt(photo), { fill, margin });

/** Fills by what the other shots show there. */
const byShots = async (photo: Photo, { margin, photos }: ShotFill) =>
  fillFromAround(photo.id, await aimedAt(photo), {
    fill: 'photo',
    margin,
    photos,
  });

const colorOf = (kept: unknown): string | null =>
  typeof kept === 'string' && /^#[0-9a-f]{6}$/i.test(kept) ? kept : null;

const mixOf = ({ blend, opacity }: FormValues) => ({
  blend: blend as string,
  opacity: opacity as number,
});

export const EDITOR_FILL_WAYS: readonly FillWay[] = [
  fillWay<ColorFill>({
    id: 'color',
    name: msg('Color'),
    start: (_, kept) => ({
      ...startOf('fill', ['blend', 'opacity']),
      color: colorOf(kept) ?? '#ffffff',
    }),
    keep: ({ color }) => color,
    Values: ColorValues,
    fill: (photo, value) =>
      pressFeature(photo.id, 'fill-area', {
        color: value.color,
        ...mixOf(value),
      }),
  }),
  fillWay<PatternPick>({
    id: 'pattern',
    name: msg('Pattern'),
    start: () =>
      startOf('pattern', [
        'pattern',
        'color',
        'background',
        'size',
        'blend',
        'opacity',
      ]),
    Values: PatternValues,
    fill: (photo, { art, blend, opacity, ...pattern }) =>
      pressFeature(photo.id, 'fill-area', {
        ...(art
          ? { art: { layer: art, size: Number(pattern.size) } }
          : { pattern }),
        ...mixOf({ blend, opacity }),
      }),
  }),
  fillWay<AroundFill>({
    id: 'around',
    name: msg('From around'),
    start: () => AROUND,
    Values: AroundValues,
    fill: around('texture'),
  }),
  fillWay<AroundFill>({
    id: 'smooth',
    name: msg('Smooth'),
    start: () => AROUND,
    Values: AroundValues,
    fill: around('smooth'),
  }),
  fillWay<AroundFill>({
    id: 'model',
    name: msg('Remove model'),
    start: () => AROUND,
    Values: ModelValues,
    fill: around('model'),
  }),
  fillWay<ShotFill>({
    id: 'photo',
    name: msg('Another photo'),
    start: (photo) => ({ ...AROUND, photos: nextShot(photo.id) }),
    Values: ShotValues,
    fill: byShots,
  }),
  fillWay<AroundFill>({
    id: 'reflection',
    name: msg('Less reflection'),
    // Just what is selected: what is past it has none.
    start: () => ({ margin: 0 }),
    Values: ReflectionValues,
    fill: around('reflection'),
  }),
];
