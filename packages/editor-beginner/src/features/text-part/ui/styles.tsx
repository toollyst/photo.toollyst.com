'use client';

import {
  applyTextStyle,
  defineTextStyle,
  type PhotoDocument,
  removeTextStyle,
  type Step,
  type TextStyleKind,
  textStyleFrom,
  textStyleHere,
} from '@photo/doc';
import {
  layerFrame,
  msg,
  type Photo,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { ensureFont } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import {
  CheckIcon,
  ChevronsUpDownIcon,
  PlusIcon,
  SwatchBookIcon,
} from 'lucide-react';
import { useState } from 'react';
import { keepOwnInLibrary } from '../../../shared/model/library';
import { layerPx, pickedOf } from '../../../shared/model/tools/letters';
import {
  focusTyping,
  type Typing,
  typingNow,
  wordsOf,
} from '../../../shared/model/tools/typing';
import { NameField } from '../../../shared/ui/name-field';

/** What a style sets, by name; the rest is said together. */
const NAMES: Readonly<Record<string, string>> = {
  font: msg('Font'),
  weight: msg('Weight'),
  size: msg('Size'),
  color: msg('Color'),
  italic: msg('Italic'),
  underline: msg('Underline'),
  strikethrough: msg('Strikethrough'),
  uppercase: msg('All caps'),
  letterSpacing: msg('Letter spacing'),
  align: msg('Align'),
};
const KINDS: readonly { kind: TextStyleKind; name: string }[] = [
  { kind: 'paragraph', name: msg('For whole texts') },
  { kind: 'character', name: msg('For some letters') },
];

/** How big a text's letters are, % of the photo's shorter side, whatever fills what. */
const sizesOf = (photo: Photo) => {
  const { width, height } = layerFrame(photo);
  return (step: Step) =>
    (100 * (layerPx(photo, step) ?? 0)) / Math.min(width, height);
};

/** The photo's named styles: the one these letters follow, what was changed of it by hand, and more of them. */
export function Styles({
  photo,
  step,
  typing,
}: {
  photo: Photo;
  step: Step;
  typing: Typing | null;
}) {
  const t = useT();
  const [naming, setNaming] = useState<string | null>(null);
  const picked = pickedOf(step, typing);
  const range = picked && picked.end > picked.start ? picked : null;
  const sizes = sizesOf(photo);
  const frame = layerFrame(photo);
  const here = (kind: TextStyleKind) =>
    textStyleHere(photo, step.id, kind, range, sizes);
  const [whole, some] = [here('paragraph'), here('character')];
  // The letters' own says more of them than the one of the text they are in.
  const kind: TextStyleKind =
    some.style || (range && some.mixed) ? 'character' : 'paragraph';
  const { style, mixed, differs, changed } =
    kind === 'character' ? some : whole;
  const styles = {
    character: photo.library?.characterStyles ?? [],
    paragraph: photo.library?.paragraphStyles ?? [],
  };
  const store = usePhotoStore.getState();
  const words = wordsOf(step);
  const done = () => {
    if (typingNow()) focusTyping();
  };

  /** On the letters picked, or the paragraphs they are in; all of the text when none is. */
  const at = () => {
    const count = (until: number) =>
      Array.from(words)
        .slice(0, until)
        .filter((letter) => letter === '\n').length;
    if (!range) return {};
    const first = count(range.start);
    return {
      ranges: [range],
      paragraphs: Array.from(
        { length: count(range.end - 1) - first + 1 },
        (_, i) => first + i,
      ),
    };
  };
  const put = async (of: TextStyleKind, id: string, clear = false) => {
    const set = styles[of].find((each) => each.id === id)?.style as
      | { font?: string; weight?: number; italic?: boolean }
      | undefined;
    const own = step.values;
    await ensureFont(
      set?.font ?? String(own.font ?? 'sans'),
      set?.weight ?? Number(own.weight ?? 700),
      words,
      set?.italic ?? own.italic === true,
    );
    store.edit(photo.id, (now) =>
      applyTextStyle(now, step.id, of, id, at(), clear, { sizes, frame }),
    );
    done();
  };
  const from = (of: TextStyleKind) => {
    const settings = textStyleFrom(photo, step.id, of, range, sizes);
    // Letters set as the text round them are a style by how they look.
    return Object.keys(settings).length
      ? settings
      : textStyleFrom(photo, step.id, of, null, sizes);
  };
  const make = () => {
    const of: TextStyleKind = range ? 'character' : 'paragraph';
    const names = new Set(
      [...styles.character, ...styles.paragraph].map(({ name }) => name),
    );
    let number = 1;
    while (names.has(t('Style {number}', { number }))) number += 1;
    const id = store.edit(photo.id, (now: PhotoDocument) => {
      const made = defineTextStyle(now, of, {
        name: t('Style {number}', { number }),
        style: from(of),
      });
      if (!made) return null;
      const put = applyTextStyle(
        { ...now, library: made.library ?? now.library },
        step.id,
        of,
        made.result,
        at(),
        false,
        { sizes, frame },
      );
      return { ...made, steps: put?.steps ?? made.steps };
    });
    if (typeof id === 'string') setNaming(id);
  };
  const said = [...new Set(differs.map((key) => NAMES[key] ?? null))];

  return (
    <section
      aria-label={t('Style of the text')}
      data-text-style={style?.id ?? ''}
      className="grid grid-cols-1 gap-1.5"
    >
      {style && naming === style.id ? (
        <NameField
          label={t('Name of the style')}
          value={style.name}
          onChange={(name) =>
            store.edit(photo.id, (now) =>
              defineTextStyle(now, kind, {
                id: style.id,
                name,
                style: style.style,
              }),
            )
          }
          onDone={() => {
            setNaming(null);
            done();
          }}
        />
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="outline"
                size="sm"
                aria-label={t('Style: {name}', {
                  name: style
                    ? t(style.name)
                    : mixed
                      ? t('Several')
                      : t('None'),
                })}
                className="w-full justify-start gap-2 pointer-coarse:h-11"
              />
            }
          >
            <SwatchBookIcon className="size-4 text-muted-foreground" />
            <span className="min-w-0 text-left [overflow-wrap:anywhere] whitespace-normal">
              {style ? t(style.name) : mixed ? t('Several') : t('No style')}
            </span>
            <ChevronsUpDownIcon className="ml-auto size-4 text-muted-foreground" />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="max-h-(--available-height) min-w-(--anchor-width)">
            {KINDS.map(({ kind: of, name }) =>
              styles[of].length ? (
                <DropdownMenuGroup key={of}>
                  <DropdownMenuLabel>{t(name)}</DropdownMenuLabel>
                  {styles[of].map((each) => (
                    <DropdownMenuItem
                      key={each.id}
                      onClick={() => void put(of, each.id)}
                      className="[overflow-wrap:anywhere] pointer-coarse:min-h-11"
                    >
                      {t(each.name)}
                      {each.id === style?.id ? (
                        <CheckIcon className="ml-auto size-4" />
                      ) : null}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              ) : null,
            )}
            {styles.character.length + styles.paragraph.length ? (
              <DropdownMenuSeparator />
            ) : null}
            <DropdownMenuItem
              onClick={make}
              className="whitespace-nowrap pointer-coarse:h-11"
            >
              <PlusIcon />
              {t('New style from this')}
            </DropdownMenuItem>
            {style ? (
              <>
                <DropdownMenuItem
                  onClick={() => setNaming(style.id)}
                  className="whitespace-nowrap pointer-coarse:h-11"
                >
                  {t('Rename the style')}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() =>
                    void keepOwnInLibrary(
                      photo.id,
                      kind === 'character'
                        ? 'characterStyles'
                        : 'paragraphStyles',
                      style.id,
                    )
                  }
                  className="whitespace-nowrap pointer-coarse:h-11"
                >
                  {t('Keep in the library')}
                </DropdownMenuItem>
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() =>
                    store.edit(photo.id, (now) =>
                      removeTextStyle(now, kind, style.id),
                    )
                  }
                  className="whitespace-nowrap pointer-coarse:h-11"
                >
                  {t('Delete the style')}
                </DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {style && differs.length ? (
        <div
          role="status"
          data-style-differs={differs.join(' ')}
          className="grid grid-cols-1 gap-1.5 rounded-lg bg-muted p-2.5"
        >
          <p className="m-0 text-xs [overflow-wrap:anywhere]">
            {t('Changed here: {settings}', {
              settings: said
                .map((name) => (name ? t(name) : t('other settings')))
                .join(', '),
            })}
          </p>
          <div className="flex flex-wrap gap-1.5">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                store.edit(photo.id, (now) => {
                  const settings = textStyleFrom(
                    now,
                    step.id,
                    kind,
                    range,
                    sizes,
                    changed,
                  );
                  const made = defineTextStyle(
                    now,
                    kind,
                    {
                      id: style.id,
                      style:
                        kind === 'character'
                          ? { ...style.style, ...settings }
                          : settings,
                    },
                    { sizes, frame },
                  );
                  if (!made) return null;
                  // What was set on all of the text is the style's from now on.
                  const put = applyTextStyle(
                    { ...now, steps: made.steps, library: made.library },
                    step.id,
                    kind,
                    style.id,
                    at(),
                    true,
                    { sizes, frame },
                  );
                  return { ...made, steps: put?.steps ?? made.steps };
                });
                done();
              }}
              className="pointer-coarse:h-11"
            >
              {t('Change the style')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void put(kind, style.id, true)}
              className="pointer-coarse:h-11"
            >
              {t('Back to the style')}
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
