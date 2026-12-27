import type { RetouchOn } from '@photo/doc';
import { msg, type Translate } from '@photo/editor';

/** Why nothing can be painted where a tool is aimed. */
export const HELD_WORDS: Readonly<
  Record<NonNullable<RetouchOn['held']>, string>
> = {
  locked: msg('The layer it would go on is locked.'),
  hidden: msg('The layer it would go on is hidden.'),
  bent: msg('A picture that is bent can’t be painted on yet.'),
};

/** A stroke outside what is selected. */
export const OUTSIDE = [
  msg('Nothing is painted'),
  msg(
    'That is outside what is selected. Turn off “Only inside the selection” to paint there.',
  ),
] as const;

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
