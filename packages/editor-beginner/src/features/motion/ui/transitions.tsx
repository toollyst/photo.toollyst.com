'use client';

import {
  addTransition,
  chained,
  setTimeline,
  type Transition,
} from '@photo/doc';
import { ColorControl, msg, type Photo, useT } from '@photo/editor';
import { VIEW_TRACK } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import { NumberInput } from '@photo/ui-fields';
import { BlendIcon } from 'lucide-react';
import { useState } from 'react';

import { useAsked } from '../lib/use-asked';
import { editMotion } from '../model/motion';

const KINDS: Record<Transition, string> = {
  fade: msg('Fade'),
  'fade-black': msg('Through black'),
  'fade-white': msg('Through white'),
  'fade-color': msg('Through a color'),
  'cross-fade': msg('Into the clip beside it'),
};

/** What an edit at the end of a clip would be; null where it can't be. */
function change(
  photo: Photo,
  id: string,
  kind: Transition,
  at: 'start' | 'end',
  seconds: number,
  color: string,
) {
  if (id !== VIEW_TRACK) {
    return addTransition(photo, id, { kind, at, seconds, color });
  }
  // The whole picture fades with the timeline's own color.
  const over =
    kind === 'fade-white'
      ? '#ffffff'
      : kind === 'fade-color'
        ? color
        : '#000000';
  return chained(photo, [
    (now) => addTransition(now, id, { kind: 'fade', at, seconds }),
    (now) => setTimeline(now, { fadeColor: over }),
  ]);
}

/** How a clip starts and ends: out of nothing or a color, or into the clip beside it. */
export function Transitions({
  photo,
  ids,
}: {
  photo: Photo;
  ids: readonly string[];
}) {
  const t = useT();
  const [isOpen, setIsOpen] = useAsked('transition');
  const [seconds, setSeconds] = useState(0.5);
  const [color, setColor] = useState('#1d4ed8');
  const [first] = ids;
  const isView = first === VIEW_TRACK;
  const kinds = (Object.keys(KINDS) as Transition[]).filter(
    (kind) => !isView || (kind !== 'fade' && kind !== 'cross-fade'),
  );
  const part = (at: 'start' | 'end', name: string) => (
    <fieldset className="m-0 grid min-w-0 gap-0.5 border-0 p-0">
      <legend className="px-2 pb-1 text-2xs text-muted-foreground">
        {name}
      </legend>
      {kinds.map((kind) => (
        <button
          key={kind}
          type="button"
          disabled={
            !ids.some((id) => change(photo, id, kind, at, seconds, color))
          }
          onClick={() =>
            editMotion(photo.id, (now) =>
              chained(
                now,
                ids.map(
                  (id) => (each) =>
                    change(each as Photo, id, kind, at, seconds, color),
                ),
              ),
            )
          }
          className="h-8 rounded-lg px-2 text-left text-xs whitespace-nowrap outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40 pointer-coarse:h-11"
        >
          {t(KINDS[kind])}
        </button>
      ))}
    </fieldset>
  );
  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            disabled={!ids.length}
            className="shrink-0 gap-1.5 text-xs pointer-coarse:h-11"
          />
        }
      >
        <BlendIcon aria-hidden />
        {t('Transition')}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side="top"
        aria-label={t('Transition')}
        className="grid w-84 grid-cols-2 gap-2 p-2"
      >
        {part('start', t('At its start'))}
        {part('end', t('At its end'))}
        <div className="col-span-2 flex items-center justify-between gap-3 px-2 text-xs whitespace-nowrap text-muted-foreground">
          {t('Takes')}
          <NumberInput
            label={t('Seconds it takes')}
            unit="s"
            min={0.1}
            max={10}
            step={0.1}
            value={seconds}
            onChange={setSeconds}
            className="w-20"
          />
        </div>
        <div className="col-span-2 px-2 text-xs">
          <ColorControl
            id="motion-through"
            spec={{ label: msg('Color it goes through') }}
            value={color}
            onChange={setColor}
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}
