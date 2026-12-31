'use client';

import type { Step, TextCase } from '@photo/doc';
import {
  changeTextCase,
  heldTool,
  msg,
  type Photo,
  punctuateText,
  toolCommand,
  useKeyLabels,
  useT,
} from '@photo/editor';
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
} from '../../../shared/model/tools/typing';
import { FIND_WORDS, openWords } from '../../../shared/model/words';
import { Tile } from './tile';

export const CASES: readonly { to: TextCase; name: string }[] = [
  { to: 'upper', name: msg('CAPITAL LETTERS') },
  { to: 'lower', name: msg('small letters') },
  { to: 'title', name: msg('Each Word Capital') },
  { to: 'sentence', name: msg('First of a sentence') },
];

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
