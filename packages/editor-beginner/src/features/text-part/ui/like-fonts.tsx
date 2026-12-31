'use client';

import type { Step } from '@photo/doc';
import { cn, fontName, type Photo, toolOf, useT } from '@photo/editor';
import { ensureFont, type FontMatch, fontFamilyOf } from '@photo/engine';
import { useEffect, useState } from 'react';

import { pressTool } from '../../../shared/lib/photo-layers';
import { useFrame } from '../../../shared/lib/use/use-frame';
import {
  PHOTO_TEXT,
  putLikeFont,
  useMadeTexts,
} from '../../../shared/model/tools/photo-text';
import { wordsOf } from '../../../shared/model/tools/typing';
import { BarChip } from '../../../shared/ui/glass';

/** So many Latin letters show how a font looks, and half as many of others, which are twice as wide. */
const LETTERS = 16;

const shortOf = (words: string) => {
  let room = LETTERS;
  let short = '';
  for (const letter of words.split('\n')[0]) {
    room -= letter > '\u1100' ? 2 : 1;
    if (room < 0) break;
    short += letter;
  }
  return short;
};

const keyOf = ({ font, weight, italic }: FontMatch) =>
  `${font} ${weight} ${italic}`;

/** One font like the photo's, its letters in it once it is here. */
function LikeFont({
  font,
  words,
  on,
  onPress,
}: {
  font: FontMatch;
  words: string;
  on: boolean;
  onPress: () => void;
}) {
  const [here, setHere] = useState(false);
  useEffect(() => {
    let live = true;
    ensureFont(font.font, font.weight, words, font.italic).then(
      () => live && setHere(true),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [font, words]);
  return (
    <button
      type="button"
      data-like-font={font.font}
      aria-pressed={on}
      onClick={onPress}
      className="grid min-w-0 grid-cols-1 gap-0.5 rounded-lg px-2 py-1.5 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-accent"
    >
      <span
        aria-hidden="true"
        className={cn(
          'min-h-6 text-lg leading-6 text-foreground [overflow-wrap:anywhere]',
          !here && 'opacity-0',
        )}
        style={{
          fontFamily: fontFamilyOf(font.font),
          fontWeight: font.weight,
          fontStyle: font.italic ? 'italic' : undefined,
        }}
      >
        {words}
      </span>
      <span className="text-2xs text-muted-foreground [overflow-wrap:anywhere]">
        {fontName(font.font)}
      </span>
    </button>
  );
}

/** Of a text made of a line of the photo: the other fonts like that line, and the way back to the rest of the photo's text. */
export function LikeFonts({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const frame = useFrame(photo.id);
  const made = useMadeTexts((s) => s[step.id]);
  if (!made) return null;
  const { values } = step;
  const words = shortOf(wordsOf(step));
  const Icon = toolOf(PHOTO_TEXT)?.icon;
  return (
    <div data-like-fonts className="grid grid-cols-1 gap-1.5">
      <p className="m-0 text-xs text-muted-foreground">
        {t('Fonts like the photo’s')}
      </p>
      <div className="-mx-1 grid max-h-52 scrollbar-thin grid-cols-1 overflow-y-auto px-1 py-0.5 scrollbar-thumb-border scrollbar-track-transparent">
        {made.apart.fonts.map((font) => (
          <LikeFont
            key={keyOf(font)}
            font={font}
            words={words}
            on={
              values.font === font.font &&
              Number(values.weight) === font.weight &&
              (values.italic === true) === font.italic
            }
            onPress={() => void putLikeFont(photo.id, step.id, font, frame)}
          />
        ))}
      </div>
      <BarChip
        data-lines-more
        onClick={() => pressTool(photo.id, PHOTO_TEXT)}
        className="justify-self-start"
      >
        {Icon ? <Icon /> : null}
        {t('More text in the photo')}
      </BarChip>
    </div>
  );
}
