'use client';

import type { Step } from '@photo/doc';
import {
  dropFontMix,
  FontPicker,
  keepFontMix,
  msg,
  useFontMixes,
  useT,
} from '@photo/editor';
import {
  type FontMix,
  fontMixText,
  MIX_KINDS,
  type MixKind,
  type MixPart,
  parseFontMix,
} from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import { Input } from '@photo/ui/components/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@photo/ui/components/select';
import { ChevronDownIcon } from 'lucide-react';
import { useState } from 'react';

import {
  putFont,
  putStyle,
  shownStyle,
} from '../../../shared/model/tools/letters';
import type { Typing } from '../../../shared/model/tools/typing';
import { BarChip } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { canMatch, matched } from '../model/mix';

const KINDS: Record<MixKind, { name: string; sample: string }> = {
  latin: { name: msg('Latin letters'), sample: 'Aa Bb Cc' },
  digits: { name: msg('Numbers'), sample: '0123456789' },
  marks: { name: msg('Punctuation'), sample: '.,!?()&%' },
  wide: { name: msg('Full-width marks'), sample: '、。「」（）' },
  hanja: { name: msg('Chinese characters'), sample: '永和九年' },
  kana: { name: msg('Kana'), sample: 'あいうアイウ' },
};

const WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900];
const OWN = 'own';

/** What a line of a part sets, and how far its slider goes from the middle. */
const MEASURES = [
  {
    key: 'size',
    name: msg('Size'),
    plain: 100,
    span: 50,
    least: 1,
    most: 1000,
  },
  {
    key: 'rise',
    name: msg('Raise'),
    plain: 0,
    span: 30,
    least: -500,
    most: 500,
  },
  {
    key: 'width',
    name: msg('Width'),
    plain: 100,
    span: 50,
    least: 1,
    most: 1000,
  },
] as const;

/**
 * Other fonts for a text's Latin, numbers, marks and more beside its own
 * (Illustrator's Composite Fonts): each kind's font, size and height, and
 * the whole kept by a name among the fonts.
 */
export function MixedFonts({
  photoId,
  step,
  typing,
}: {
  photoId: string;
  step: Step;
  typing: Typing | null;
}) {
  const t = useT();
  const shown = shownStyle(step, typing, 'mix');
  const font = String(shownStyle(step, typing, 'font').value);
  const weight = Number(shownStyle(step, typing, 'weight').value);
  const mix = parseFontMix(shown.value);
  const kinds = Object.keys(mix) as MixKind[];
  const [open, setOpen] = useState(kinds.length > 0);
  const [at, setAt] = useState<MixKind>(kinds[0] ?? 'latin');
  const [name, setName] = useState('');
  const named = useFontMixes((s) => s.mixes);
  const text = fontMixText(mix);
  const own = named.find(
    (each) => each.font === font && each.mix === text && text,
  );
  const part = mix[at];

  const put = (next: FontMix, dragged = false) => {
    const made = fontMixText(next);
    // None left on letters of a text that has one is said, not left out.
    const value = made || (typing ? '' : null);
    if (dragged) putStyle(photoId, step.id, { mix: value }, true);
    else void putFont(photoId, step.id, { mix: value }, false, false);
  };
  const set = (change: Partial<MixPart>, dragged = false) => {
    if (part) put({ ...mix, [at]: { ...part, ...change } }, dragged);
  };
  const match = async (made: MixPart) =>
    put({ ...mix, [at]: await matched({ font, weight }, at, made) });

  return (
    <section
      aria-label={t('Mixed fonts')}
      data-mixed-fonts
      className="grid grid-cols-1 gap-2"
    >
      <Button
        variant="ghost"
        size="sm"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="justify-between px-1 font-normal text-muted-foreground pointer-coarse:h-11"
      >
        <span className="whitespace-nowrap">
          {shown.mixed
            ? t('Several mixes')
            : kinds.length
              ? t('Mixed: {kinds}', {
                  kinds: kinds.map((kind) => t(KINDS[kind].name)).join(', '),
                })
              : t('Other fonts for Latin, numbers…')}
        </span>
        <ChevronDownIcon
          aria-hidden
          className={open ? 'size-4 rotate-180' : 'size-4'}
        />
      </Button>
      {open ? (
        <>
          <div
            role="toolbar"
            aria-label={t('Letters to mix in')}
            className="flex flex-wrap gap-1"
          >
            {MIX_KINDS.map((kind) => (
              <BarChip
                key={kind}
                pressed={at === kind}
                onClick={() => setAt(kind)}
              >
                {t(KINDS[kind].name)}
                {mix[kind] ? ' •' : ''}
              </BarChip>
            ))}
          </div>
          <FontPicker
            label={t('{kind} in', { kind: t(KINDS[at].name) })}
            value={part?.font ?? font}
            mixed={shown.mixed}
            sample={KINDS[at].sample}
            onChange={(value) => void match({ ...part, font: value })}
          />
          {part ? (
            <>
              <Select
                value={part.weight ? String(part.weight) : OWN}
                onValueChange={(value) =>
                  set({ weight: value === OWN ? undefined : Number(value) })
                }
              >
                <SelectTrigger
                  size="sm"
                  aria-label={t('Weight of these')}
                  className="w-full pointer-coarse:h-11!"
                >
                  <SelectValue>
                    {(value: string) =>
                      value === OWN ? t('As heavy as the text') : value
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={OWN}>
                    {t('As heavy as the text')}
                  </SelectItem>
                  {WEIGHTS.map((each) => (
                    <SelectItem key={each} value={String(each)}>
                      {each}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="grid grid-cols-1">
                {MEASURES.map(({ key, name, plain, span, least, most }) => (
                  <ValueLine
                    key={key}
                    id={`mix-${key}`}
                    name={t(name)}
                    value={part[key] ?? plain}
                    unit="%"
                    both
                    least={least}
                    most={most}
                    toSlider={(value) => (value - plain) / span}
                    fromSlider={(place) =>
                      Math.round((plain + place * span) * 2) / 2
                    }
                    onChange={(value) => set({ [key]: value }, true)}
                  />
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                {canMatch(at) ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void match(part)}
                    className="pointer-coarse:h-11"
                  >
                    {t('Match the size')}
                  </Button>
                ) : null}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    const { [at]: _, ...rest } = mix;
                    put(rest);
                  }}
                  className="pointer-coarse:h-11"
                >
                  {t('As the text’s font')}
                </Button>
              </div>
            </>
          ) : null}
          {text && !shown.mixed ? (
            own ? (
              <div className="flex min-w-0 items-center gap-2 text-xs">
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  {t('Among the fonts as {name}', { name: own.name })}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => dropFontMix(own.name)}
                  className="pointer-coarse:h-11"
                >
                  {t('Take it off the list')}
                </Button>
              </div>
            ) : (
              <form
                className="flex min-w-0 items-center gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  keepFontMix({ name, font, weight, mix: text });
                  setName('');
                }}
              >
                <Input
                  aria-label={t('Name of the mixed font')}
                  placeholder={t('Name it to use again')}
                  value={name}
                  onChange={({ target }) => setName(target.value)}
                  className="h-8 min-w-0 flex-1 pointer-coarse:h-11"
                />
                <Button
                  type="submit"
                  variant="secondary"
                  size="sm"
                  disabled={!name.trim()}
                  className="pointer-coarse:h-11"
                >
                  {t('Keep it')}
                </Button>
              </form>
            )
          ) : null}
        </>
      ) : null}
    </section>
  );
}
