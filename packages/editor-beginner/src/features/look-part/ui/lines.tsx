'use client';

import { cn, useT } from '@photo/editor';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import { useId } from 'react';

import { useSteady } from '../../../shared/lib/use/use-steady';
import { ValueLine } from '../../../shared/ui/px-slider';
import { said, type Unit } from '../model/unit';

/** A length, said in the photo's pixels (or of a text's letters, in %); its slider goes `from`–`to`, and more can be typed. */
export function LengthLine({
  name,
  value,
  unit,
  from,
  to,
  onChange,
}: {
  name: string;
  /** All three in the % it is kept in. */
  value: number;
  from: number;
  to: number;
  unit: Unit;
  onChange: (value: number) => void;
}) {
  const t = useT();
  const id = useId();
  const both = from < 0;
  const [least, most] = [from / unit.one, to / unit.one];
  return (
    <ValueLine
      id={id}
      name={t(name)}
      unit={unit.name}
      value={said(value, unit)}
      least={both ? -1e6 : 0}
      most={1e6}
      both={both}
      // Narrow ones have as much of the slider as wide ones.
      toSlider={(at) =>
        both ? at / most : Math.sqrt(Math.max(0, (at - least) / (most - least)))
      }
      fromSlider={(at) => {
        const next = both ? at * most : least + at * at * (most - least);
        return Math.abs(next) < 10
          ? Math.round(next * 10) / 10
          : Math.round(next);
      }}
      onChange={(next) => onChange(next * unit.one)}
    />
  );
}

/** Any other number, between its ends. */
export function NumberLine({
  name,
  value,
  unit,
  from,
  to,
  least = from,
  most = to,
  onChange,
}: {
  name: string;
  value: number;
  unit?: string;
  /** What the slider goes through, and what can be typed. */
  from: number;
  to: number;
  least?: number;
  most?: number;
  onChange: (value: number) => void;
}) {
  const t = useT();
  const id = useId();
  const both = from < 0;
  return (
    <ValueLine
      id={id}
      name={t(name)}
      unit={unit}
      value={Math.round(value * 10) / 10}
      least={least}
      most={most}
      both={both}
      toSlider={(at) => (both ? at / to : (at - from) / (to - from))}
      fromSlider={(at) => Math.round(both ? at * to : from + at * (to - from))}
      onChange={onChange}
    />
  );
}

type ChoiceProps = {
  name: string;
  value: string;
  options: readonly (readonly [string, string])[];
  onChange: (value: string) => void;
};

/** One of a few by name. */
export function ChoiceLine({ name, value, options, onChange }: ChoiceProps) {
  const change = useSteady(onChange);
  return (
    <ChoiceRow name={name} value={value} options={options} onChange={change} />
  );
}

function ChoiceRow({ name, value, options, onChange }: ChoiceProps) {
  const t = useT();
  const id = useId();
  return (
    <div className="flex min-h-9 items-center justify-between gap-2 pointer-coarse:min-h-11">
      <label htmlFor={id} className="text-(length:--text-ui) whitespace-nowrap">
        {t(name)}
      </label>
      <NativeSelect
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cn('w-auto min-w-0 pointer-coarse:[&>select]:h-11')}
      >
        {options.map(([each, label]) => (
          <NativeSelectOption key={each} value={each}>
            {t(label)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}
