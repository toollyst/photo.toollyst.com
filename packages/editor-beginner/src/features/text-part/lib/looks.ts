import type { TextLook } from '@photo/doc';
import { msg } from '@photo/editor';

export const LOOK_NAMES: Record<TextLook, string> = {
  plain: msg('Plain'),
  shadow: msg('Shadow'),
  box: msg('Box'),
  glow: msg('Glow'),
};

/** How each look's tile shows "Aa": the look itself, in the screen's colors. */
export const LOOK_CLASS: Record<TextLook, string> = {
  plain: '',
  shadow: '[text-shadow:0_2px_4px_var(--background)]',
  box: 'rounded-sm bg-background px-1',
  glow: '[text-shadow:0_0_8px_var(--warning)]',
};
