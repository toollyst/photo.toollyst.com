'use client';

import { layerEffects } from '@photo/doc';
import { cn, type Photo, useT } from '@photo/editor';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import { EyeIcon, EyeOffIcon } from 'lucide-react';

import { effectForm } from '../lib/effects';
import { doEffects } from '../model/effects';
import { EffectPicture } from './effect-row';

/** Says on a layer's row that it has effects; pressed, each by its name, to hide and show. */
export function EffectsMark({
  photo,
  id,
  name,
  className,
}: {
  photo: Photo;
  /** The layer, by its id in the list. */
  id: string;
  /** What the row calls it. */
  name: string;
  className?: string;
}) {
  const t = useT();
  const effects = layerEffects(photo, id);
  if (!effects?.list.length) return null;
  const { list, hidden } = effects;
  const line = (
    key: string,
    said: string,
    off: boolean,
    onPress: () => void,
    picture?: string,
  ) => (
    <li key={key}>
      <button
        type="button"
        aria-pressed={!off}
        onClick={onPress}
        className={cn(
          'flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-(length:--text-ui) whitespace-nowrap outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11',
          off && 'text-muted-foreground',
        )}
      >
        {picture ? <EffectPicture d={picture} /> : null}
        <span className="flex-1">{said}</span>
        {off ? (
          <EyeOffIcon className="size-3.5" />
        ) : (
          <EyeIcon className="size-3.5" />
        )}
      </button>
    </li>
  );
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            data-effects-mark
            aria-label={t('Effects of {name}', { name })}
            title={t('Layer effects')}
            className={cn(
              'grid size-7 shrink-0 place-items-center rounded-md font-studio text-2xs font-semibold italic outline-none hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11',
              hidden && 'line-through opacity-60',
              className,
            )}
          />
        }
      >
        fx
      </PopoverTrigger>
      <PopoverContent
        side="left"
        align="start"
        aria-label={t('Effects of {name}', { name })}
        className="w-60 rounded-2xl p-1.5"
      >
        <ul className="grid grid-cols-1">
          {line('all', t('All effects'), hidden, () =>
            doEffects(photo.id, [id], { do: 'hide-all', hidden: !hidden }),
          )}
          {list.map(({ effect, at, hidden: off }) =>
            line(
              `${effect}${at}`,
              t(effectForm(effect).name),
              off,
              () =>
                doEffects(photo.id, [id], {
                  do: 'hide',
                  effect,
                  at,
                  hidden: !off,
                }),
              effectForm(effect).d,
            ),
          )}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
