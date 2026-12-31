'use client';

import type { Step } from '@photo/doc';
import { msg, type Photo, useT } from '@photo/editor';
import { TAB_ALIGNS, type TabAlign } from '@photo/engine';
import { Input } from '@photo/ui/components/input';
import { NumberInput } from '@photo/ui-fields';
import { PlusIcon, Trash2Icon } from 'lucide-react';

import {
  putStops,
  stopsOf,
  useTabs,
  withStop,
} from '../../../shared/model/tabs';
import type { Typing } from '../../../shared/model/tools/typing';

import { TabMark } from '../../../shared/ui/tab-mark';
import { Tile } from './tile';

const NAMES: Readonly<Record<TabAlign, string>> = {
  left: msg('Letters start at the stop'),
  center: msg('Letters stand around the stop'),
  right: msg('Letters end at the stop'),
  decimal: msg('Decimal points line up on the stop'),
};
/** The tab stops of the paragraphs a hand is in: the one picked on the ruler, its kind and what fills the room before it. */
export function Tabs({
  photo,
  step,
  typing,
}: {
  photo: Photo;
  step: Step;
  typing: Typing;
}) {
  const t = useT();
  const { picked, align } = useTabs();
  const stops = stopsOf(step, typing);
  const stop = stops.find((each) => each.at === picked) ?? null;
  const change = (how: Parameters<typeof withStop>[2]) =>
    stop &&
    putStops(photo, step, typing, withStop(stops, stop.at, how), 'tabs:value');
  return (
    <section aria-label={t('Tab stops')} className="grid grid-cols-1 gap-2">
      <div className="flex items-center gap-0.5">
        {TAB_ALIGNS.map((each) => (
          <Tile
            key={each}
            label={t(NAMES[each])}
            pressed={(stop?.align ?? align) === each}
            icon={<TabMark align={each} className="size-4.5" />}
            onClick={() => {
              useTabs.setState({ align: each });
              change({ align: each });
            }}
          />
        ))}
        <Tile
          label={t('Add a tab stop')}
          icon={<PlusIcon />}
          className="ml-auto"
          onClick={() => {
            const at = (stops.at(-1)?.at ?? 0) + 300;
            putStops(photo, step, typing, [...stops, { at, align }]);
            useTabs.setState({ picked: at });
          }}
        />
        <Tile
          label={t('Remove the tab stop')}
          icon={<Trash2Icon />}
          disabled={!stop}
          onClick={() => {
            change(null);
            useTabs.setState({ picked: null });
          }}
        />
      </div>
      {stop ? (
        <div className="grid grid-cols-2 gap-2">
          <NumberInput
            id="tab-at"
            label={t('Where the stop is, % of the size')}
            value={Math.round(stop.at)}
            min={0}
            max={10_000}
            step={5}
            onChange={(at) => {
              change({ at });
              useTabs.setState({ picked: at });
            }}
          />
          <Input
            aria-label={t('What fills the room before it')}
            placeholder={t('Fill: . – _')}
            value={stop.leader ?? ''}
            maxLength={4}
            onChange={({ target }) =>
              change({
                // As it is written down, a space or a semicolon ends it.
                leader: target.value.replace(/[\s;]/g, '') || undefined,
              })
            }
          />
        </div>
      ) : (
        <p className="m-0 text-xs text-muted-foreground">
          {stops.length
            ? t('Press a stop on the ruler to change it.')
            : t('Press the ruler over the text to put a stop there.')}
        </p>
      )}
    </section>
  );
}
