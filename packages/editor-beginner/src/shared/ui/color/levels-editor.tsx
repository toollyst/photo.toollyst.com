'use client';

import { ResetButton, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { Switch } from '@photo/ui/components/switch';
import { NumberInput } from '@photo/ui-fields';
import { useId, useRef } from 'react';

import {
  autoLevels,
  gammaAt,
  type LevelKey,
  type Levels,
  levelEnds,
  midtonesAt,
  whiteOf,
  withinLevels,
} from '../../lib/levels';
import { useSeen } from '../../lib/use/use-seen';
import type { LayerValues } from '../../model/layer-values';
import { aloneWhileAlt, type End } from '../../model/stage/clipping';
import { useLevels } from '../../model/stage/counting';
import { type Handle, HandleNumbers, HandleTrack } from '../stage/handle-track';
import { ColorHistogram } from './histogram';

/** The values of Levels this shows, for a form beside it to leave out. */
export const LEVELS_SHOWN = [
  'auto',
  'black',
  'white',
  'gamma',
  'outputBlack',
  'outputWhite',
] as const;

const BLACK = 'fill-black';
const GRAY = 'fill-neutral-500';
const WHITE = 'fill-white';

/**
 * Levels, as in Photoshop: the black point, the midtones and the white
 * point under the histogram of what comes into them, and where black and
 * white go under a band of tones. A number is its handle's, and there is
 * no slider besides. Auto moves the handles to where the tones begin and
 * end, to go on from by hand; an agent's Automatic, which finds them anew
 * for every picture, shows as on and can be turned off.
 */
export function LevelsEditor({ of }: { of: LayerValues }) {
  const t = useT();
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const seen = useSeen(box);
  const counts = useLevels(of.photoId, of.into, { on: seen });
  const levels = of.values as Levels & { auto: boolean };
  const { auto } = levels;

  const put = (key: LevelKey, to: number) =>
    of.set({ [key]: withinLevels(levels, key, to) });
  const alone = (view: End) => (event: React.PointerEvent) =>
    aloneWhileAlt(event.nativeEvent, {
      photoId: of.photoId,
      view,
      after: of.after,
    });
  const steps = (key: LevelKey) => (by: number) =>
    put(key, levels[key] + by * (key === 'gamma' ? 0.01 : 1));

  const input: Handle[] = [
    {
      key: 'black',
      label: t('Black point'),
      at: levels.black / 255,
      value: levels.black,
      ends: levelEnds(levels, 'black'),
      fill: BLACK,
      first: true,
      onDrag: (at) => put('black', at * 255),
      onStep: steps('black'),
      onPress: alone('shadows'),
    },
    {
      key: 'gamma',
      label: t('Midtones'),
      // Automatic says nowhere where its two are: over the whole of it.
      at: midtonesAt(auto ? { ...levels, black: 0, white: 255 } : levels) / 255,
      value: levels.gamma,
      ends: levelEnds(levels, 'gamma'),
      fill: GRAY,
      onDrag: (at) =>
        of.set({
          gamma: gammaAt(
            auto ? { ...levels, black: 0, white: 255 } : levels,
            at * 255,
          ),
        }),
      // Up is lighter; to the right, where the handle goes, is darker.
      onStep: (by, across) => steps('gamma')(across ? -by : by),
    },
    {
      key: 'white',
      label: t('White point'),
      at: whiteOf(levels) / 255,
      value: whiteOf(levels),
      ends: levelEnds(levels, 'white'),
      fill: WHITE,
      first: true,
      onDrag: (at) => put('white', at * 255),
      onStep: steps('white'),
      onPress: alone('highlights'),
    },
  ];
  const output: Handle[] = (
    [
      ['outputBlack', t('Output black'), BLACK],
      ['outputWhite', t('Output white'), WHITE],
    ] as const
  ).map(([key, label, fill]) => ({
    key,
    label,
    at: levels[key] / 255,
    value: levels[key],
    ends: levelEnds(levels, key),
    fill,
    first: true,
    onDrag: (at) => put(key, at * 255),
    onStep: steps(key),
  }));
  // Found by Automatic, the two points aren't these.
  const shown = auto ? input.filter(({ key }) => key === 'gamma') : input;

  const numbers = (handles: readonly Handle[], reset: string) => {
    const keys = handles.map(({ key }) => key);
    return (
      <HandleNumbers
        reset={
          keys.some(of.changed) ? (
            <ResetButton label={reset} onClick={() => of.reset(keys)} />
          ) : null
        }
      >
        {handles.map(({ key, label, value, ends }) => (
          <NumberInput
            key={key}
            label={label}
            value={value}
            min={ends[0]}
            max={ends[1]}
            step={key === 'gamma' ? 0.01 : 1}
            onChange={(to) => put(key as LevelKey, to)}
            className="pointer-coarse:[&_input]:h-11"
          />
        ))}
      </HandleNumbers>
    );
  };

  return (
    <div data-levels className="grid grid-cols-1 gap-1.5">
      <div className="flex min-h-7 items-center gap-2">
        <span className="flex-1 text-xs font-medium whitespace-nowrap text-muted-foreground">
          {t('Input')}
        </span>
        <Button
          type="button"
          variant="outline"
          size="xs"
          className="aria-disabled:opacity-50 pointer-coarse:h-11"
          aria-label={t('Auto levels')}
          aria-disabled={!counts?.shown}
          onClick={() =>
            counts?.shown &&
            of.set({ auto: false, ...autoLevels(counts.luma, counts.shown) })
          }
        >
          {t('Auto')}
        </Button>
      </div>
      <div>
        <div
          ref={box}
          className="relative h-20 overflow-hidden rounded-lg border bg-muted/40"
        >
          {counts ? (
            <ColorHistogram
              channels={counts}
              shown={counts.shown}
              className="opacity-80"
            />
          ) : null}
        </div>
        <HandleTrack handles={shown} />
      </div>
      {numbers(shown, t('Reset input levels'))}
      <span className="mt-1.5 text-xs font-medium whitespace-nowrap text-muted-foreground">
        {t('Output')}
      </span>
      <div>
        <div
          aria-hidden="true"
          className="h-3 rounded-lg border bg-linear-to-r from-black to-white"
        />
        <HandleTrack handles={output} />
      </div>
      {numbers(output, t('Reset output levels'))}
      {auto ? (
        <div className="flex min-h-8 items-center gap-2 pointer-coarse:min-h-11">
          <label htmlFor={id} className="flex-1 text-xs whitespace-nowrap">
            {t('Automatic')}
          </label>
          <Switch
            id={id}
            checked
            onCheckedChange={() => of.set({ auto: false })}
          />
        </div>
      ) : null}
    </div>
  );
}
