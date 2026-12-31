'use client';

import { cn, type Photo, useFinding, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { SearchIcon, TextSearchIcon } from 'lucide-react';
import { useId, useRef } from 'react';

import { BarChip, BarTile } from '../../../shared/ui/glass';
import { ThingCard } from '../../../shared/ui/thing-card';
import {
  askNamed,
  type Named,
  toggleNamed,
  useNamed,
  useWords,
} from '../model/named';

/** Opens the words to find things by, and puts the keyboard in them; pressed again, closes them. */
export function WordsTile() {
  const t = useT();
  const open = useWords((s) => s.open);
  return (
    <BarTile
      data-words
      label={t('Find by name')}
      pressed={open}
      onClick={() => useWords.setState({ open: !open })}
      icon={<TextSearchIcon className="size-4" />}
      className="ml-auto w-7.5 shrink-0 pointer-coarse:size-11"
    />
  );
}

/**
 * Selects things by what they are called: the words, and once they are
 * found, a number for each, to take one out or put it back.
 */
export function NamedFinder({ photoId }: { photoId: string }) {
  const t = useT();
  const id = useId();
  const words = useWords((s) => s.words);
  const find = useRef<HTMLButtonElement>(null);
  const named = useNamed(photoId);
  const busy = useFinding(
    ({ now }) => now?.photoId === photoId && now.thing === 'named',
  );
  return (
    <div data-named className="grid grid-cols-1 gap-1.5">
      <form
        className="flex items-center gap-1"
        onSubmit={(event) => {
          event.preventDefault();
          askNamed(photoId, words);
          // The keys are the photo's again (Undo, Delete), one back from the
          // words; a phone's keyboard goes down.
          find.current?.focus();
        }}
      >
        <label htmlFor={id} className="sr-only">
          {t('What to select, in words')}
        </label>
        <input
          id={id}
          // Opened by a press, to be typed in.
          // biome-ignore lint/a11y/noAutofocus: it opens for the words
          autoFocus={!words}
          type="text"
          enterKeyHint="search"
          autoComplete="off"
          maxLength={200}
          placeholder={t('In words: red umbrella')}
          value={words}
          onChange={(event) => useWords.setState({ words: event.target.value })}
          className="h-[34px] w-full min-w-0 rounded-lg border bg-transparent px-2 text-(length:--text-ui) outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 pointer-coarse:h-11 pointer-coarse:text-base"
        />
        <Button
          ref={find}
          type="submit"
          variant="outline"
          size="icon"
          aria-label={t('Find it')}
          title={t('Find it')}
          aria-busy={busy}
          aria-disabled={!words.trim()}
          className="size-[34px] shrink-0 rounded-lg aria-disabled:opacity-50 pointer-coarse:size-11"
        >
          <SearchIcon />
        </Button>
      </form>
      <ThingCard photoId={photoId} things={['named']} />
      {named && named.boxes.length > 1 ? (
        <NamedThings
          named={named}
          onToggle={(at) => toggleNamed(photoId, named, at)}
        />
      ) : null}
    </div>
  );
}

/** A number for each of the things found, from left to right: pressed, it is left out or put back. */
export function NamedThings({
  named: { words, boxes },
  onToggle,
}: {
  named: Named;
  onToggle: (at: number) => void;
}) {
  const t = useT();
  return (
    <fieldset
      aria-label={t('Things found: {words}', { words })}
      className="m-0 flex min-w-0 flex-wrap gap-1 border-0 p-0"
    >
      {boxes.map(({ off }, i) => (
        <BarChip
          // biome-ignore lint/suspicious/noArrayIndexKey: its number is what it is
          key={i}
          pressed={!off}
          aria-label={t('Thing {number}', { number: i + 1 })}
          onClick={() => onToggle(i)}
          className="h-8 min-w-8 justify-center border px-1.5 text-xs tabular-nums aria-pressed:border-brand/40 aria-pressed:bg-brand/10 aria-pressed:text-brand pointer-coarse:min-w-11"
        >
          {i + 1}
        </BarChip>
      ))}
    </fieldset>
  );
}

/** Each of them on the photo, its number in its middle, to be pressed there. */
export function NamedOver({ photo }: { photo: Photo }) {
  const t = useT();
  const named = useNamed(photo.id);
  if (!named || named.boxes.length < 2) return null;
  return (
    <div
      data-named-over
      className="pointer-events-none absolute inset-0 select-none"
    >
      {named.boxes.map(({ off, ...box }, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: its number is what it is
          key={i}
          // Those selected have the line round them: only what is left out,
          // or pointed at, needs its box.
          className={cn(
            'absolute rounded-sm outline-1 outline-transparent has-hover:outline-white has-focus-visible:outline-white',
            off && 'outline-dashed outline-white/80',
          )}
          style={{
            left: `${box.x * 100}%`,
            top: `${box.y * 100}%`,
            width: `${box.width * 100}%`,
            height: `${box.height * 100}%`,
          }}
        >
          <button
            type="button"
            aria-pressed={!off}
            aria-label={t('Thing {number}', { number: i + 1 })}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => toggleNamed(photo.id, named, i)}
            className="pointer-events-auto absolute top-1/2 left-1/2 grid size-6 -translate-1/2 cursor-pointer place-items-center rounded-full border-2 border-white bg-black/60 text-2xs text-white tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-brand aria-pressed:text-brand-foreground pointer-coarse:size-11"
          >
            {i + 1}
          </button>
        </span>
      ))}
    </div>
  );
}
