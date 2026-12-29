'use client';

import {
  type LayerMix,
  listedAs,
  mixLayers,
  mixOfLayer,
  setPassThrough,
} from '@photo/doc';
import { cn, type Photo, usePhotoStore, useT } from '@photo/editor';
import { CANVAS_BLEND_MODES } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import { CheckIcon } from 'lucide-react';
import { type KeyboardEvent, useId, useRef } from 'react';

import { ValueLine } from '../../../shared/ui/px-slider';

const NORMAL = 'source-over';
const THROUGH = 'pass-through';

/** A blend mode by its name. */
export const blendName = (blend: string) =>
  CANVAS_BLEND_MODES.find(({ value }) => value === blend)?.label ?? 'Normal';

/** What the layers selected share of how they are laid; null where they differ, nothing where they have none. */
function sharedMix(photo: Photo, ids: readonly string[]) {
  const all = ids.flatMap((id) => mixOfLayer(photo, id) ?? []);
  const [first] = all;
  if (!first) return null;
  const same = <Key extends keyof LayerMix>(key: Key): LayerMix[Key] | null =>
    all.every((mix) => mix[key] === first[key]) ? first[key] : null;
  return { opacity: same('opacity'), blend: same('blend'), first };
}

/** The arrow keys go from one of the modes to the next, setting it. */
function alongOptions(event: KeyboardEvent<HTMLElement>) {
  const by = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
  if (!by) return;
  const all = [
    ...event.currentTarget.querySelectorAll<HTMLElement>('[role=option]'),
  ];
  const next = all[all.indexOf(document.activeElement as HTMLElement) + by];
  event.preventDefault();
  event.stopPropagation();
  next?.focus();
  next?.click();
}

/**
 * How the layers selected are laid on what is under them, said on a button:
 * pressed, their opacity and blend mode are set right there, all alike.
 */
export function MixButton({
  photo,
  ids,
  className,
}: {
  photo: Photo;
  ids: string[];
  className?: string;
}) {
  const t = useT();
  const id = useId();
  const now = useRef<HTMLButtonElement>(null);
  const mix = sharedMix(photo, ids);
  const [one] = ids;
  // A layer of several things can let their blends through (Photoshop's Pass Through).
  const listed = ids.length === 1 && one ? listedAs(photo, one) : '';
  const group = photo.groups[listed];
  const passes = !!group?.board && !group.adjusts;
  const blend = group?.passThrough ? THROUGH : (mix?.blend ?? null);
  const set = (next: Partial<LayerMix>) =>
    usePhotoStore.getState().edit(photo.id, (now) => mixLayers(now, ids, next));
  const setBlend = (next: string) => {
    if (next === THROUGH || group?.passThrough) {
      usePhotoStore
        .getState()
        .edit(photo.id, (now) => setPassThrough(now, listed, next === THROUGH));
    }
    if (next !== THROUGH) set({ blend: next });
  };
  const said = !mix
    ? t('Normal')
    : [
        blend === null
          ? t('Several')
          : blend === THROUGH
            ? t('Pass through')
            : t(blendName(blend)),
        mix.opacity === null ? '' : `${mix.opacity}%`,
      ]
        .filter(Boolean)
        .join(' · ');
  const choices = [
    ...(passes ? [{ value: THROUGH, label: 'Pass through' }] : []),
    ...CANVAS_BLEND_MODES,
  ];
  return (
    <Popover>
      <PopoverTrigger
        disabled={!mix}
        render={
          <Button
            variant="ghost"
            data-layer-mix
            aria-label={t('Blend and opacity: {now}', { now: said })}
            className={cn(
              'h-7 min-w-0 flex-1 justify-start rounded-md px-2 text-xs font-normal whitespace-nowrap text-muted-foreground tabular-nums pointer-coarse:h-11',
              className,
            )}
          />
        }
      >
        {said}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={t('Blend and opacity')}
        // The one there is, so the arrow keys go on from it.
        initialFocus={now}
        className="flex max-h-(--available-height) w-72 flex-col gap-2 rounded-2xl p-3"
      >
        {mix ? (
          <>
            <ValueLine
              id={id}
              name={t('Opacity')}
              unit="%"
              value={mix.opacity ?? mix.first.opacity}
              least={0}
              most={100}
              toSlider={(at) => at / 100}
              fromSlider={(at) => Math.round(at * 100)}
              onChange={(opacity) => set({ opacity })}
            />
            <div
              role="listbox"
              aria-label={t('Blend mode')}
              tabIndex={-1}
              onKeyDown={alongOptions}
              className="-mx-1.5 min-h-0 flex-1 overflow-y-auto border-t pt-1.5 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent"
            >
              {choices.map(({ value, label }) => (
                <button
                  key={value}
                  ref={value === (blend ?? NORMAL) ? now : undefined}
                  type="button"
                  role="option"
                  data-blend={value}
                  aria-selected={value === (blend ?? NORMAL) && blend !== null}
                  onClick={() => setBlend(value)}
                  className="flex h-8 w-full items-center justify-between rounded-md px-2.5 text-left text-(length:--text-ui) whitespace-nowrap outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-selected:bg-accent pointer-coarse:h-11"
                >
                  {t(label)}
                  {value === blend ? <CheckIcon className="size-3.5" /> : null}
                </button>
              ))}
            </div>
          </>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
