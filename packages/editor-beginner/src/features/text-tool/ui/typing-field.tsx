'use client';

import {
  isModKey,
  keyCommand,
  redoHere,
  toolCommand,
  undoHere,
  useT,
} from '@photo/editor';
import { LINE_SEPARATOR, type TextLetters } from '@photo/engine';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
} from 'react';
import { createPortal } from 'react-dom';
import {
  lettersAt,
  stepFrom,
  typedOver,
  unitsAt,
} from '../../../shared/lib/typed-units';
import {
  growLetters,
  itemHere,
  moveItem,
  toggleStyle,
} from '../../../shared/model/tools/letters';
import {
  compose,
  pauseTyping,
  pickLetters,
  stopTyping,
  TYPING_FIELD,
  type Typing,
  type,
  typedText,
} from '../../../shared/model/tools/typing';
import { FIND_WORDS, openWords } from '../../../shared/model/words';

/** ⌘ with one of these sets the letters picked so, or no more. */
const TOGGLES: Readonly<Record<string, 'bold' | 'italic' | 'underline'>> = {
  b: 'bold',
  i: 'italic',
  u: 'underline',
};

/** Smaller than this (CSS px), a phone zooms the page to what is typed in. */
const LEAST_TYPE = 16;

/**
 * What the keyboard is on while a text is typed in: a field with the text in
 * it, never seen, where the caret is on the screen. So an input method
 * composes in it and stands its window by the letters, a dictionary, a
 * screen reader and a phone's keyboard know the text, and every key a field
 * answers works as it does everywhere.
 */
export function TypingField({
  typing,
  text,
  letters,
  vertical,
  caret,
}: {
  typing: Typing;
  text: string;
  letters: TextLetters | null;
  vertical: boolean;
  /** Where the caret is on the screen, top and bottom. */
  caret: () => { x: number; y: number; height: number } | null;
}) {
  const t = useT();
  const field = useRef<HTMLTextAreaElement>(null);
  /** An input method is at work in it: its text and caret are its own until it is done. */
  const composing = useRef<{ from: number; letters: number } | null>(null);
  const { start, end, back, before, goal, stepId } = typing;

  useLayoutEffect(() => {
    const own = field.current;
    if (!own || composing.current) return;
    if (own.value !== text) own.value = text;
    const [a, b] = [unitsAt(text, start), unitsAt(text, end)];
    const way = own.selectionDirection === 'backward';
    if (own.selectionStart === a && own.selectionEnd === b && way === back) {
      return;
    }
    own.setSelectionRange(a, b, back ? 'backward' : 'forward');
  }, [text, start, end, back]);

  // On the screen where the caret is: what stands by a field stands by it.
  // While letters are composed it stays where they began.
  useLayoutEffect(() => {
    const own = field.current;
    const at = caret();
    if (!own || !at || (composing.current && own.style.left)) return;
    const within = (value: number, most: number) =>
      Math.max(0, Math.min(most, value));
    const height = Math.max(LEAST_TYPE, Math.min(80, at.height));
    own.style.left = `${within(at.x, window.innerWidth - 2)}px`;
    own.style.top = `${within(at.y, window.innerHeight - height)}px`;
    own.style.height = `${height}px`;
    own.style.fontSize = `${height}px`;
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: another text is typed in
  useLayoutEffect(() => {
    field.current?.focus({ preventScroll: true });
  }, [stepId]);

  const onSelection = useEffectEvent(() => {
    const own = field.current;
    if (!own || composing.current || document.activeElement !== own) return;
    if (own.value !== text) return;
    const [a, b] = [own.selectionStart, own.selectionEnd].map((units) =>
      lettersAt(text, units),
    );
    if (a === start && b === end) return;
    pickLetters({
      start: a,
      end: b,
      back: own.selectionDirection === 'backward' && a !== b,
    });
  });
  useEffect(() => {
    const heard = () => onSelection();
    document.addEventListener('selectionchange', heard);
    return () => document.removeEventListener('selectionchange', heard);
  }, []);

  // Enter in an item with nothing in it, and ⌫ where one starts, take it a
  // level out, in the end out of the list: on a phone's keyboard too.
  const onBeforeInput = useEffectEvent((event: InputEvent) => {
    if (start !== end || composing.current) return;
    const item = itemHere(typing);
    if (!item || start !== item.start) return;
    const breaks =
      event.inputType === 'insertLineBreak' ||
      event.inputType === 'insertParagraph';
    if (
      (breaks && item.start === item.end) ||
      event.inputType === 'deleteContentBackward'
    ) {
      event.preventDefault();
      moveItem(typing, -1);
    }
  });
  useEffect(() => {
    const own = field.current;
    const heard = (event: InputEvent) => onBeforeInput(event);
    own?.addEventListener('beforeinput', heard);
    return () => own?.removeEventListener('beforeinput', heard);
  }, []);

  /** The caret goes there, what is picked reaching to it with ⇧. */
  const goTo = (
    index: number,
    reach: boolean,
    more: { before?: boolean; goal?: number | null } = {},
  ) => {
    const anchor = back ? end : start;
    const from = reach ? anchor : index;
    pickLetters({
      start: Math.min(from, index),
      end: Math.max(from, index),
      back: index < from,
      ...more,
    });
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    const { key, shiftKey: reach, altKey } = event;
    // The input method's own: its arrows pick a word, its Enter takes it.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    const mod = isModKey(event.nativeEvent);
    // Nothing of the editor's answers what is typed; what it does with ⌘ it may.
    if (!mod) event.stopPropagation();
    const command = keyCommand(event.nativeEvent);
    if (command === 'photo.undo' || command === 'photo.redo') {
      event.preventDefault();
      event.stopPropagation();
      if (command === 'photo.undo') undoHere(typing.photoId);
      else redoHere(typing.photoId);
      return;
    }
    if (command === toolCommand(FIND_WORDS)) {
      event.preventDefault();
      event.stopPropagation();
      openWords(typing.photoId, 'find');
      return;
    }
    if (key === 'Escape' || (key === 'Enter' && mod)) {
      event.preventDefault();
      event.stopPropagation();
      stopTyping();
      return;
    }
    if (mod && !altKey && !reach && key.toLowerCase() in TOGGLES) {
      event.preventDefault();
      event.stopPropagation();
      toggleStyle(typing, TOGGLES[key.toLowerCase()]);
      return;
    }
    if (mod && reach && (key === '>' || key === '<')) {
      event.preventDefault();
      event.stopPropagation();
      growLetters(typing, key === '>' ? 1 : -1);
      return;
    }
    if (key === 'Enter' && reach) {
      // On a new line of the same paragraph.
      event.preventDefault();
      type({ start, end }, LINE_SEPARATOR, start + 1);
      return;
    }
    if (key === 'Tab' && !mod && !altKey) {
      // A tab is a letter here, as in a layout program; where an item of a
      // list starts it takes it further in.
      event.preventDefault();
      const item = itemHere(typing);
      if (item && (reach || (start === end && start === item.start))) {
        moveItem(typing, reach ? -1 : 1);
      } else if (!reach) {
        type({ start, end }, '\t', start + 1);
      }
      return;
    }
    if (!letters) return;
    const index = back ? start : end;
    const rowed = (by: number) => {
      const to = letters.across(index, by, before, goal ?? undefined);
      goTo(to.index, reach, { before: to.before, goal: to.goal });
    };
    const edge = (last: boolean) => {
      const row = letters.rows[letters.rowOf(index, before)];
      if (!row) return;
      const broken =
        last && ['\n', LINE_SEPARATOR].includes(Array.from(text)[row.to - 1]);
      const to = last ? row.to - (broken ? 1 : 0) : row.from;
      goTo(to, reach, { before: last && !broken });
    };
    const plain = !mod && !altKey && !event.ctrlKey;
    const arrow = key.startsWith('Arrow') ? key.slice(5) : null;
    const [forth, on] = vertical ? ['Down', 'Left'] : ['Right', 'Down'];
    const [backward, up] = vertical ? ['Up', 'Right'] : ['Left', 'Up'];
    if (plain && (arrow === on || arrow === up)) rowed(arrow === on ? 1 : -1);
    else if (key === 'Home' || key === 'End') {
      if (mod) return;
      edge(key === 'End');
    } else if (
      event.metaKey &&
      !altKey &&
      (arrow === backward || arrow === forth)
    ) {
      // To the side of it the arrow says, whichever way the line is read.
      const row = letters.rowOf(index, before);
      edge((arrow === forth) !== letters.fromRight(row));
    } else if (vertical && plain && (arrow === forth || arrow === backward)) {
      const by = arrow === forth ? 1 : -1;
      if (!reach && start !== end) goTo(by > 0 ? end : start, false);
      else goTo(stepFrom(text, index, by), reach);
    } else return;
    event.preventDefault();
  };

  return createPortal(
    <textarea
      ref={field}
      {...{ [TYPING_FIELD]: '' }}
      aria-label={t('Text on the photo')}
      aria-description={t('Escape ends typing.')}
      defaultValue={text}
      wrap="off"
      rows={1}
      // Each paragraph the way its letters run: the arrows go where they say.
      dir="auto"
      autoCapitalize="sentences"
      autoComplete="off"
      spellCheck={false}
      className="pointer-events-none fixed z-50 w-px resize-none overflow-hidden border-0 bg-transparent p-0 leading-none text-transparent caret-transparent opacity-0 outline-none"
      onInput={({ currentTarget }) => {
        const { value, selectionStart } = currentTarget;
        // As it is now, two letters at once may come before this is drawn.
        const was = typedText();
        const made = typedOver(was, value, selectionStart);
        type(
          {
            start: lettersAt(was, made.start),
            end: lettersAt(was, made.end),
          },
          made.text,
          lettersAt(value, selectionStart),
        );
        const { current } = composing;
        if (current) {
          const { from, letters } = current;
          compose({ start: from, end: from + letters });
        }
      }}
      onCompositionStart={() => {
        composing.current = { from: start, letters: 0 };
      }}
      onCompositionUpdate={({ data }) => {
        const { current } = composing;
        if (current) current.letters = Array.from(data).length;
      }}
      onCompositionEnd={() => {
        composing.current = null;
        compose(null);
      }}
      onKeyDown={onKeyDown}
      onPaste={(event) => {
        // A picture pasted goes on the photo, as ever; words go here.
        if (event.clipboardData.files.length) return;
        event.stopPropagation();
        event.preventDefault();
        // As a whole: through the field itself a book takes seconds.
        const words = event.clipboardData
          .getData('text/plain')
          .replace(/\r\n?/g, '\n');
        if (!words) return;
        pauseTyping();
        type({ start, end }, words, start + Array.from(words).length);
      }}
    />,
    document.body,
  );
}
