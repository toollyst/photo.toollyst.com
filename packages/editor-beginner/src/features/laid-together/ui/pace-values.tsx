'use client';

import type { LiveBlend, Pace } from '@photo/doc';
import { msg, type Photo, useT } from '@photo/editor';
import {
  LinkIcon,
  MoveHorizontalIcon,
  PaletteIcon,
  ShapesIcon,
} from 'lucide-react';
import { useId } from 'react';

import { BarChip } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { type WayOf, Ways } from '../../../shared/ui/ways';
import { type PaceOf, putPace, takePace, usePace } from '../model/pace';

const PARTS: readonly WayOf<PaceOf>[] = [
  { way: 'all', name: msg('All alike'), icon: LinkIcon, says: '' },
  { way: 'place', name: msg('Places'), icon: MoveHorizontalIcon, says: '' },
  { way: 'shape', name: msg('Size and shape'), icon: ShapesIcon, says: '' },
  { way: 'color', name: msg('Their colors'), icon: PaletteIcon, says: '' },
];

const GOES: readonly { id: string; name: string; pace: Pace }[] = [
  { id: 'even', name: msg('Evenly'), pace: { start: 0, end: 0 } },
  { id: 'first', name: msg('By the first'), pace: { start: 100, end: -50 } },
  { id: 'second', name: msg('By the second'), pace: { start: -50, end: 100 } },
  { id: 'both', name: msg('By both'), pace: { start: 100, end: 100 } },
  {
    id: 'middle',
    name: msg('To the middle'),
    pace: { start: -100, end: -100 },
  },
];

const ENDS = [
  { end: 'start', name: msg('At the first') },
  { end: 'end', name: msg('At the second') },
] as const;

/** Where the steps of a blend gather: at once, or each end by a number, all alike or one part alone. */
export function PaceValues({
  photo,
  blend,
}: {
  photo: Photo;
  blend: LiveBlend;
}) {
  const t = useT();
  const id = useId();
  const { of, pace } = usePace(blend);
  const put = (to: Pace, live = false) =>
    putPace(photo.id, blend.id, of, to, live);
  return (
    <>
      <h4 className="m-0 flex h-7 items-end text-(length:--text-ui) font-normal whitespace-nowrap">
        {t('Where they gather')}
      </h4>
      <div
        role="toolbar"
        aria-label={t('What gathers')}
        className="flex flex-wrap gap-1"
      >
        <Ways ways={PARTS} now={of} onPick={takePace} />
      </div>
      <div
        role="toolbar"
        aria-label={t('Where they gather')}
        className="flex flex-wrap gap-1"
      >
        {GOES.map(({ id: way, name, pace: to }) => (
          <BarChip
            key={way}
            data-gather={way}
            pressed={to.start === pace.start && to.end === pace.end}
            onClick={() => put(to)}
          >
            {t(name)}
          </BarChip>
        ))}
      </div>
      {ENDS.map(({ end, name }) => (
        <ValueLine
          key={end}
          id={`${id}-${end}`}
          name={t(name)}
          value={pace[end]}
          least={-100}
          most={100}
          both
          toSlider={(n) => n / 100}
          fromSlider={(at) => Math.round(at * 100)}
          onChange={(n) => put({ ...pace, [end]: n }, true)}
        />
      ))}
    </>
  );
}
