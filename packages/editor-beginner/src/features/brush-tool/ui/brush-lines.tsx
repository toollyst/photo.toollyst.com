'use client';

import { useT } from '@photo/editor';
import type { Brush } from '@photo/engine';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@photo/ui/components/select';
import { Switch } from '@photo/ui/components/switch';
import { useId } from 'react';

import { ValueLine } from '../../../shared/ui/px-slider';
import { changeBrush } from '../model/brush';
import { type BrushLine, NO_TEXTURE, ROUND } from '../model/values';

type LineOf<K extends BrushLine['kind']> = Extract<BrushLine, { kind: K }>;

function NumberLine({ line, brush }: { line: LineOf<'number'>; brush: Brush }) {
  const t = useT();
  const id = useId();
  const { key, least, most, slides = most, usual, turned, unit } = line;
  const turn = (value: number) => (turned ? most - value : value);
  const both = least < 0;
  const span = both ? Math.max(-least, slides) : slides;
  return (
    <ValueLine
      id={id}
      name={t(line.name, undefined, 'brush')}
      value={turn(brush[key] ?? usual)}
      unit={unit}
      least={least}
      most={most}
      both={both}
      toSlider={(value) => value / span}
      fromSlider={(at) =>
        Math.min(slides, Math.max(least, Math.round(at * span)))
      }
      onChange={(value) => changeBrush({ [key]: turn(value) })}
    />
  );
}

function FlagLine({ line, brush }: { line: LineOf<'flag'>; brush: Brush }) {
  const t = useT();
  const id = useId();
  return (
    <div className="flex min-h-9 items-center justify-between gap-2 pointer-coarse:min-h-11">
      <label htmlFor={id} className="text-(length:--text-ui) whitespace-nowrap">
        {t(line.name, undefined, 'brush')}
      </label>
      <Switch
        id={id}
        checked={!!brush[line.key]}
        onCheckedChange={(on) =>
          changeBrush({ [line.key]: on ? true : undefined })
        }
      />
    </div>
  );
}

/** What a choice is of a picture that came with the brush. */
const isPicture = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith('asset:');

function ChoiceLine({
  line,
  brush,
  picked,
}: {
  line: LineOf<'choice'>;
  brush: Brush;
  picked: Brush;
}) {
  const t = useT();
  const name = t(line.name, undefined, 'brush');
  const now = brush[line.key] ?? line.usual;
  const picture = [now, picked[line.key]].find(isPicture);
  const options = [
    ...(picture ? [{ value: picture, name: 'Its own picture' }] : []),
    ...line.options,
  ].map((option) => ({
    value: option.value,
    name: t(option.name, undefined, 'brush'),
  }));
  return (
    <div className="flex min-h-9 items-center justify-between gap-2 pointer-coarse:min-h-11">
      <span className="text-(length:--text-ui) whitespace-nowrap">{name}</span>
      <Select
        items={options.map((option) => ({
          value: option.value,
          label: option.name,
        }))}
        value={String(now)}
        onValueChange={(value) =>
          changeBrush({
            [line.key]:
              value === ROUND || value === NO_TEXTURE ? undefined : value,
          })
        }
      >
        <SelectTrigger
          aria-label={name}
          className="h-8! w-40 min-w-0 shrink pointer-coarse:h-11!"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** One thing of a brush. `picked`: as it was taken, for a picture it came with. */
export function BrushValue({
  line,
  brush,
  picked,
}: {
  line: BrushLine;
  brush: Brush;
  picked: Brush;
}) {
  if (line.when && !line.when(brush)) return null;
  if (line.kind === 'number') return <NumberLine line={line} brush={brush} />;
  if (line.kind === 'flag') return <FlagLine line={line} brush={brush} />;
  return <ChoiceLine line={line} brush={brush} picked={picked} />;
}
