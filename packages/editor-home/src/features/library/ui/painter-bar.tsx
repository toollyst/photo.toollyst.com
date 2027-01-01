'use client';

import { COLOR_LABELS, isHand } from '@photo/doc';
import { msg, useCollectionsStore, useT } from '@photo/editor';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import { HelpTip, IconButton, inputClass } from '@photo/ui-fields';
import { PaintbrushIcon, XIcon } from 'lucide-react';

import { LABELS, STAR_WORDS } from '../../../shared/lib/words';
import {
  type Paint,
  setPaint,
  showPainter,
  usePainter,
} from '../model/painter';

const KINDS: readonly { kind: Paint['kind']; name: string; start: Paint }[] = [
  {
    kind: 'keywords',
    name: msg('Keywords'),
    start: { kind: 'keywords', text: '' },
  },
  { kind: 'rating', name: msg('Stars'), start: { kind: 'rating', rating: 5 } },
  { kind: 'flag', name: msg('Flag'), start: { kind: 'flag', flag: 'pick' } },
  { kind: 'label', name: msg('Label'), start: { kind: 'label', label: 'red' } },
  {
    kind: 'collection',
    name: msg('Collection'),
    start: { kind: 'collection', id: '' },
  },
];

/** What each of them is chosen of, its value as the list has it. */
function useChoices(paint: Paint) {
  const t = useT();
  const collections = useCollectionsStore((s) => s.collections) ?? [];
  switch (paint.kind) {
    case 'rating':
      return {
        value: String(paint.rating),
        all: STAR_WORDS.slice(1).map((word, i) => [String(i + 1), t(word)]),
        take: (value: string) =>
          setPaint({ kind: 'rating', rating: Number(value) }),
      };
    case 'flag':
      return {
        value: paint.flag,
        all: [
          ['pick', t('Pick')],
          ['reject', t('Reject')],
        ],
        take: (value: string) =>
          setPaint({
            kind: 'flag',
            flag: value === 'reject' ? 'reject' : 'pick',
          }),
      };
    case 'label':
      return {
        value: paint.label,
        all: COLOR_LABELS.map((each) => [each, t(LABELS[each].word)]),
        take: (value: string) => {
          const label = COLOR_LABELS.find((each) => each === value);
          if (label) setPaint({ kind: 'label', label });
        },
      };
    case 'collection':
      return {
        value: paint.id,
        all: [
          ['', t('Choose one')],
          ...collections.filter(isHand).map(({ id, name }) => [id, name]),
        ],
        take: (id: string) => setPaint({ kind: 'collection', id }),
      };
    default:
      return null;
  }
}

/** The painter, in the bar's place while it is on: what it puts on the photos pressed or dragged over. */
export function PainterBar() {
  const t = useT();
  const paint = usePainter((s) => s.paint);
  const choices = useChoices(paint);
  return (
    <>
      <PaintbrushIcon
        aria-hidden
        className="size-4 shrink-0 text-muted-foreground"
      />
      <NativeSelect
        aria-label={t('What to paint')}
        value={paint.kind}
        onChange={(event) => {
          const next = KINDS.find(({ kind }) => kind === event.target.value);
          if (next) setPaint(next.start);
        }}
        className="h-8 text-(length:--text-ui) pointer-coarse:h-11"
      >
        {KINDS.map(({ kind, name }) => (
          <NativeSelectOption key={kind} value={kind}>
            {t(name)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {choices ? (
        <NativeSelect
          aria-label={t('What it puts on')}
          value={choices.value}
          onChange={(event) => choices.take(event.target.value)}
          className="h-8 min-w-0 max-w-60 text-(length:--text-ui) pointer-coarse:h-11"
        >
          {choices.all.map(([value, name]) => (
            <NativeSelectOption key={value} value={value}>
              {name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      ) : (
        <input
          aria-label={t('What it puts on')}
          placeholder={t('Keywords, with commas')}
          value={paint.kind === 'keywords' ? paint.text : ''}
          onChange={(event) =>
            setPaint({ kind: 'keywords', text: event.target.value })
          }
          className={`${inputClass} h-8 w-60 min-w-0 font-studio text-(length:--text-ui) pointer-coarse:h-11`}
        />
      )}
      <HelpTip label={t('How to paint')}>
        {t('Press or drag over photos. With ⌥ it comes off.')}
      </HelpTip>
      <span className="flex-1" />
      <IconButton
        label={t('Put the painter away')}
        icon={<XIcon />}
        onClick={() => showPainter(false)}
        className="pointer-coarse:size-11"
      />
    </>
  );
}
