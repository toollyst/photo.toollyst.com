'use client';

import type { Step } from '@photo/doc';
import { msg, type Photo, useT } from '@photo/editor';
import { LATIN_GAP, LINE_BREAKS, WIDE_MARKS } from '@photo/engine';

import {
  putParagraph,
  shownParagraph,
} from '../../../shared/model/tools/letters';
import type { Typing } from '../../../shared/model/tools/typing';
import { BarChip } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { eastAsianIn } from '../model/east-asian';

const BREAK_NAMES = {
  words: msg('Between words'),
  letters: msg('Any letter'),
} as const;
const MARK_NAMES = {
  full: msg('Full width'),
  trim: msg('Half where they meet'),
  half: msg('All half'),
} as const;

/** As far as its slider goes, %; more is typed. */
const GAP = 25;

/** A few ways to choose from, under their name. */
function Ways<T extends string>({
  name,
  ways,
  names,
  now,
  onPick,
}: {
  name: string;
  ways: readonly T[];
  names: Readonly<Record<T, string>>;
  /** Null when the paragraphs differ. */
  now: T | null;
  onPick: (way: T) => void;
}) {
  const t = useT();
  return (
    <div className="grid grid-cols-1 gap-1">
      <span className="text-xs whitespace-nowrap text-muted-foreground">
        {name}
      </span>
      <div role="toolbar" aria-label={name} className="flex flex-wrap gap-1">
        {ways.map((way) => (
          <BarChip key={way} pressed={now === way} onClick={() => onPick(way)}>
            {t(names[way])}
          </BarChip>
        ))}
      </div>
    </div>
  );
}

/**
 * How a text in Korean, Japanese or Chinese is set: where its lines break,
 * the room beside Latin letters, the width of its marks. Each only when the
 * text has what it changes.
 */
export function EastAsian({
  photo,
  step,
  typing,
}: {
  photo: Photo;
  step: Step;
  typing: Typing | null;
}) {
  const t = useT();
  const has = eastAsianIn(step);
  if (!has.length) return null;
  const breaks = shownParagraph(step, typing, 'breaks');
  const marks = shownParagraph(step, typing, 'wideMarks');
  return (
    <section
      aria-label={t('Korean text')}
      data-text-east-asian
      className="grid grid-cols-1 gap-2"
    >
      {has.includes('breaks') ? (
        <Ways
          name={t('Korean line breaks')}
          ways={LINE_BREAKS}
          names={BREAK_NAMES}
          now={breaks.mixed ? null : breaks.value}
          onPick={(way) => putParagraph(photo.id, step.id, 'breaks', way)}
        />
      ) : null}
      {has.includes('latinGap') ? (
        <ValueLine
          id="text-latin-gap"
          name={t('Between Korean and Latin')}
          value={shownParagraph(step, typing, 'latinGap').value}
          unit="%"
          both
          least={LATIN_GAP[0]}
          most={LATIN_GAP[1]}
          toSlider={(value) => value / GAP}
          fromSlider={(place) => Math.round(place * GAP)}
          onChange={(gap) =>
            putParagraph(photo.id, step.id, 'latinGap', gap, true)
          }
        />
      ) : null}
      {has.includes('wideMarks') ? (
        <Ways
          name={t('Full-width marks')}
          ways={WIDE_MARKS}
          names={MARK_NAMES}
          now={marks.mixed ? null : marks.value}
          onPick={(way) => putParagraph(photo.id, step.id, 'wideMarks', way)}
        />
      ) : null}
    </section>
  );
}
