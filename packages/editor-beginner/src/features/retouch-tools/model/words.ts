import type { RetouchOn } from '@photo/doc';
import { msg, type Translate } from '@photo/editor';

/** Why a stroke that copies paints nothing, and what to do. */
export const NO_SOURCE = [
  msg('Say where to copy from first'),
  msg('Hold ⌥ and click there, or press “Set source” and then the place.'),
] as const;

/** A stroke outside what is selected. */
export const OUTSIDE = [
  msg('Nothing is painted'),
  msg(
    'That is outside what is selected. Turn off “Only inside the selection” to paint there.',
  ),
] as const;

/** The eraser was put down with no model to fill what was painted. */
export const NO_MODEL = [
  msg('Nothing was erased'),
  msg(
    'The model that fills the gap isn’t on this device yet. Take Erase to get it.',
  ),
] as const;

/** More of the photo than the rest of it can fill. */
export const TOO_WIDE = [
  msg('That is more than half of the photo'),
  msg('What is erased is filled from the rest of it. Erase less at once.'),
] as const;

/** As much is moved: too little is left to fill where it was from. */
export const TOO_LARGE = [
  msg('That is more than half of the photo'),
  msg('Where it was is filled from the rest of it. Move less, or copy it.'),
] as const;

/** Why nothing can be painted where a tool is aimed. */
export const HELD_WORDS: Readonly<
  Record<NonNullable<RetouchOn['held']>, string>
> = {
  locked: msg('The layer it would go on is locked.'),
  hidden: msg('The layer it would go on is hidden.'),
  bent: msg('A picture that is bent can’t be painted on yet.'),
};

/** What a tool works on, the longest way to say it first. */
export function aimLines({ on, name }: RetouchOn, t: Translate): string[] {
  switch (on) {
    case 'photo':
      return [t('Photo · under its adjustments'), t('Photo')];
    case 'layer':
      return [
        t('Only on “{name}”', { name: name ?? '' }),
        t('Only that picture'),
      ];
    case 'over':
      return [t('Over “{name}”', { name: name ?? '' }), t('Over that layer')];
    default:
      return [t('Over all that shows')];
  }
}
