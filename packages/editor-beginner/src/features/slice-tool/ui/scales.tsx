'use client';

import { SCREEN_SCALE_SETS, type SliceScale } from '@photo/doc';
import { msg, useT } from '@photo/editor';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@photo/ui/components/select';
import { IconButton } from '@photo/ui-fields';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';

import { BarChip } from '../../../shared/ui/glass';
import { NameField } from '../../../shared/ui/name-field';
import { NamedLine } from '../../../shared/ui/named-line';
import { SettledNumber } from '../../../shared/ui/settled-number';

type Format = SliceScale['format'];

const FORMATS: readonly { value: Format; label: string }[] = [
  { value: 'png', label: 'PNG' },
  { value: 'jpeg', label: 'JPEG' },
  { value: 'webp', label: 'WebP' },
  { value: 'avif', label: 'AVIF' },
  { value: 'tiff', label: 'TIFF' },
  { value: 'svg', label: 'SVG' },
];

type Set = 'one' | keyof typeof SCREEN_SCALE_SETS | 'own';

const SETS: Readonly<Record<Exclude<Set, 'own'>, readonly SliceScale[]>> = {
  one: [{ scale: 1, suffix: '', format: 'png' }],
  ...SCREEN_SCALE_SETS,
};

const NAMES: readonly { value: Set; label: string }[] = [
  { value: 'one', label: msg('As it is, 1×') },
  { value: 'web', label: '1× 2×' },
  { value: 'ios', label: 'iOS 1× 2× 3×' },
  { value: 'android', label: 'Android' },
  { value: 'own', label: msg('Own scales') },
];

/** The set these sizes are, whatever their format. */
const setOf = (scales: readonly SliceScale[]): Set =>
  (Object.keys(SETS) as (keyof typeof SETS)[]).find(
    (key) =>
      SETS[key].length === scales.length &&
      SETS[key].every(
        ({ scale, suffix }, i) =>
          scales[i].scale === scale && scales[i].suffix === suffix,
      ),
  ) ?? 'own';

/** With the next size up, named for it. */
const oneMore = (scales: readonly SliceScale[]): SliceScale[] => {
  const scale = Math.floor(Math.max(...scales.map((each) => each.scale))) + 1;
  const { format } = scales[scales.length - 1];
  return [...scales, { scale, suffix: `@${scale}x`, format }];
};

function Choice<V extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  /** Null: they differ. */
  value: V | null;
  options: readonly { value: V; label: string }[];
  onChange: (value: V) => void;
}) {
  const t = useT();
  const items = options.map(({ value: of, label: name }) => ({
    value: of as string,
    label: t(name),
  }));
  return (
    <Select
      items={items}
      value={value as string | null}
      onValueChange={(next) => next && onChange(next as V)}
    >
      <SelectTrigger
        aria-label={label}
        className="h-8! min-w-0 pointer-coarse:h-11!"
      >
        <SelectValue placeholder={t('Several')} />
      </SelectTrigger>
      <SelectContent>
        {items.map((each) => (
          <SelectItem key={each.value} value={each.value}>
            {each.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** How large, how named and in what format files are saved: a set of sizes, or one's own. */
export function Scales({
  scales,
  onChange,
}: {
  scales: readonly SliceScale[];
  onChange: (scales: readonly SliceScale[]) => void;
}) {
  const t = useT();
  /** Asked for though they are a set still. */
  const [isOwn, setIsOwn] = useState(false);
  const set = isOwn ? 'own' : setOf(scales);
  const [{ format }] = scales;
  const isOne = scales.every((each) => each.format === format);
  const change = (at: number, next: Partial<SliceScale>) =>
    onChange(scales.map((each, i) => (i === at ? { ...each, ...next } : each)));
  return (
    <div className="grid grid-cols-1 gap-1.5">
      <NamedLine name={t('Sizes')}>
        <Choice
          label={t('Sizes')}
          value={set}
          options={NAMES}
          onChange={(next) => {
            setIsOwn(next === 'own');
            if (next !== 'own') {
              onChange(SETS[next].map((each) => ({ ...each, format })));
            }
          }}
        />
      </NamedLine>
      <NamedLine name={t('Format')}>
        <Choice
          label={t('Format')}
          value={isOne ? format : null}
          options={FORMATS}
          onChange={(next) =>
            onChange(scales.map((each) => ({ ...each, format: next })))
          }
        />
      </NamedLine>
      {set === 'own' ? (
        <div className="grid grid-cols-1 gap-1" data-own-scales={scales.length}>
          {scales.map((each, i) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: sizes are kept in order
              key={i}
              className="grid grid-cols-[4.5rem_minmax(0,1fr)_5.5rem_auto] items-center gap-1"
            >
              <SettledNumber
                label={t('Scale')}
                mark="×"
                value={each.scale}
                min={0.01}
                max={1000}
                onChange={(scale) => change(i, { scale })}
              />
              <NameField
                label={t('Ends its name')}
                value={each.suffix}
                empty
                onChange={(suffix) => change(i, { suffix })}
              />
              <Choice
                label={t('Format')}
                value={each.format}
                options={FORMATS}
                onChange={(next) => change(i, { format: next })}
              />
              <IconButton
                label={t('Remove')}
                disabled={scales.length < 2}
                onClick={() => onChange(scales.filter((_, at) => at !== i))}
                icon={<Trash2Icon className="size-3.5" />}
                className="size-7 pointer-coarse:size-11"
              />
            </div>
          ))}
          <BarChip
            onClick={() => onChange(oneMore(scales))}
            className="justify-self-start"
          >
            <PlusIcon className="size-4" />
            {t('Add a size')}
          </BarChip>
        </div>
      ) : null}
    </div>
  );
}
