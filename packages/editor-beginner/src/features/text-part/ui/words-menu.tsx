'use client';

import {
  DIGITS,
  type Digits,
  hasDigits,
  SAMPLE_WORDS,
  type SampleWords,
  type Step,
  type TextCase,
} from '@photo/doc';
import {
  changeTextCase,
  changeTextDigits,
  heldTool,
  msg,
  type Photo,
  punctuateText,
  toolCommand,
  useKeyLabels,
  useT,
} from '@photo/editor';
import { isComplex } from '@photo/engine';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { CaseSensitiveIcon } from 'lucide-react';

import { pickedOf } from '../../../shared/model/tools/letters';
import {
  focusTyping,
  type Typing,
  typingNow,
  wordsOf,
} from '../../../shared/model/tools/typing';
import { FIND_WORDS, openWords } from '../../../shared/model/words';
import { putSample } from '../model/put-letter';
import { Tile } from './tile';

export const CASES: readonly { to: TextCase; name: string }[] = [
  { to: 'upper', name: msg('CAPITAL LETTERS') },
  { to: 'lower', name: msg('small letters') },
  { to: 'title', name: msg('Each Word Capital') },
  { to: 'sentence', name: msg('First of a sentence') },
];

const DIGITS_SAID: Readonly<Record<Digits, string>> = {
  latin: '123',
  arabic: '١٢٣',
  persian: '۱۲۳',
  devanagari: '१२३',
};
const SAMPLES: Readonly<Record<SampleWords, string>> = {
  latin: msg('Fill with Latin words'),
  korean: msg('Fill with Korean words'),
};

/** What is done to the words themselves: their case, their punctuation, and looking through all of the photo's. */
export function WordsMenu({
  photo,
  step,
  typing,
}: {
  photo: Photo;
  step: Step;
  typing: Typing | null;
}) {
  const t = useT();
  const label = useKeyLabels();
  const range = pickedOf(step, typing) ?? undefined;
  const words = wordsOf(step);
  const item = 'whitespace-nowrap pointer-coarse:h-11';
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Tile
            label={t('Change the words')}
            icon={<CaseSensitiveIcon />}
            className="ml-auto"
          />
        }
      />
      <DropdownMenuContent
        align="end"
        className="w-auto"
        onKeyDown={(event) => event.stopPropagation()}
        // Back to the text it was typed in, or on to the field that opened.
        finalFocus={() => {
          if (typingNow()) focusTyping();
          return !typingNow() && heldTool(photo.id) !== FIND_WORDS;
        }}
      >
        {CASES.map(({ to, name }) => (
          <DropdownMenuItem
            key={to}
            onClick={() => changeTextCase(photo.id, to, [step.id], range)}
            className={item}
          >
            {t(name)}
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem
          onClick={() => punctuateText(photo.id, {}, [step.id], range)}
          className={item}
        >
          {t('Smart punctuation')}
        </DropdownMenuItem>
        {hasDigits(words) && isComplex(words)
          ? DIGITS.map((to) => (
              <DropdownMenuItem
                key={to}
                onClick={() => changeTextDigits(photo.id, to, [step.id], range)}
                className={item}
              >
                {t('Digits as {digits}', { digits: DIGITS_SAID[to] })}
              </DropdownMenuItem>
            ))
          : null}
        <DropdownMenuSeparator />
        {SAMPLE_WORDS.map((said) => (
          <DropdownMenuItem
            key={said}
            onClick={() => putSample(photo.id, step, said)}
            className={item}
          >
            {t(SAMPLES[said])}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => openWords(photo.id, 'find')}
          className={item}
        >
          {t('Find and replace')}
          <DropdownMenuShortcut>
            {label(toolCommand(FIND_WORDS))}
          </DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => openWords(photo.id, 'spelling')}
          className={item}
        >
          {t('Check spelling')}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => openWords(photo.id, 'fonts')}
          className={item}
        >
          {t('Change a font everywhere')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
