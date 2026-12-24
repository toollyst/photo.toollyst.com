import type { TextLook } from '@photo/doc';
import { msg } from '@photo/editor';
import { ensureFont } from '@photo/engine';
import { useEffect, useState } from 'react';

/** The six fonts to pick from, each shown with a word in it. */
export const FONTS = [
  { font: 'g:Bricolage Grotesque', weight: 700, name: msg('Bricolage') },
  { font: 'g:DM Serif Display', weight: 400, name: msg('Serif') },
  { font: 'g:Geist', weight: 400, name: msg('Clean') },
  { font: 'g:Oswald', weight: 400, name: msg('Tall') },
  { font: 'g:Caveat', weight: 700, name: msg('Hand') },
  { font: 'g:Geist Mono', weight: 400, name: msg('Mono') },
] as const;

export const SAMPLE = 'Rooftop';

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

/** Loads the fonts while `on`, so each is shown in its own face. */
export function useFontFaces(on: boolean) {
  const [, setReady] = useState(0);
  useEffect(() => {
    if (!on) return;
    let live = true;
    for (const { font, weight } of FONTS) {
      void ensureFont(font, weight, SAMPLE).then(() => {
        if (live) setReady((n) => n + 1);
      });
    }
    return () => {
      live = false;
    };
  }, [on]);
}
