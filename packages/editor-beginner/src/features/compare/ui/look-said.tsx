'use client';

import { type Photo, type Translate, useDelayed, useT } from '@photo/editor';
import { stepName } from '@photo/engine-tools';
import { Spinner } from '@photo/ui/components/spinner';

import { type NoBefore, useBefore } from '../../../shared/model/before';
import {
  type Looked,
  useHeldLook,
  useLooked,
} from '../../../shared/model/looks';
import { momentWords } from '../../../shared/model/moments';
import type { Soft } from '../../../shared/model/soft-because';

/** Why a moment of the photo isn't seen on it as it is now. */
export function noBeforeWords(why: NoBefore, t: Translate): string {
  switch (why) {
    case 'moved':
      return t(
        'Can’t be shown: the photo was bent since, so what is on it has no place there now.',
      );
    case 'judged':
      return t(
        'Can’t be shown: what fits the photo by looking at it would fit that one another way.',
      );
    case 'unkept':
      return t('Can’t be shown: what a model drew of it isn’t kept.');
    default:
      return t('Can’t be shown: this device couldn’t draw it.');
  }
}

const whyWords = (why: NonNullable<Looked['why']>, t: Translate): string =>
  typeof why === 'object'
    ? t('Can’t be shown: {layer} over it would have to be worked out again.', {
        layer: t(stepName(why.model) ?? 'Layer'),
      })
    : noBeforeWords(why, t);

const softWords = ({ layer, value, masked }: Soft, t: Translate): string =>
  value
    ? t('A little soft: {layer} is on with {value}.', {
        layer: t(layer),
        value: t(value),
      })
    : masked
      ? t('A little soft: {layer} has a mask.', { layer: t(layer) })
      : t('A little soft: {layer} is over it.', { layer: t(layer) });

/**
 * What is seen of the photo while something is held down, over it and off
 * it: what is left out or how it was, that it is still being drawn, or why
 * it can't be shown.
 */
export function LookSaid({ photo }: { photo: Photo }) {
  const t = useT();
  const held = useHeldLook(photo.id);
  const looked = useLooked(photo.id);
  const ofBefore = !!held && !held.look;
  const before = useBefore(photo, ofBefore, photo.source);
  const shown = !!held?.shown;
  const mine = looked && looked.look.key === held?.look?.key ? looked : null;
  const there = ofBefore ? !!before?.there || !!before?.why : !!mine;
  const late = useDelayed(shown && !there);
  if (!held || !shown) return null;
  const why = ofBefore
    ? before?.why && noBeforeWords(before.why, t)
    : mine?.why && whyWords(mine.why, t);
  const more = why || (mine?.soft && softWords(mine.soft, t));
  return (
    <div
      role="status"
      data-look-said
      className="pointer-events-none flex max-w-[min(32rem,90vw)] items-center gap-2 rounded-xl bg-glass px-3 py-1.5 text-xs text-foreground shadow-lg ring-1 ring-border backdrop-blur-xl"
    >
      {late ? (
        <Spinner
          aria-label={t('Working it out…')}
          className="size-3.5 shrink-0 motion-reduce:animate-none"
        />
      ) : null}
      <p className="m-0 min-w-0 text-center text-balance [overflow-wrap:anywhere]">
        {ofBefore && before
          ? t('Before: {name}', {
              name: momentWords(photo, before.moment, t),
            })
          : t('Without {name}', { name: held.name })}
        {more ? (
          <span className="block text-muted-foreground">{more}</span>
        ) : null}
      </p>
    </div>
  );
}
