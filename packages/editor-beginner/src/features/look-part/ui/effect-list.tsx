'use client';

import type { EffectsChange } from '@photo/doc';
import { msg, useT } from '@photo/editor';
import {
  EFFECT_FIELDS,
  VECTOR_EFFECT_TYPES,
  type VectorEffect,
} from '@photo/engine';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { CopyIcon, DicesIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';

import { BarChip } from '../../../shared/ui/glass';
import { OrderList } from '../../../shared/ui/order-list';
import { RowHead } from '../../../shared/ui/row-head';
import { BY_CHANCE, EFFECTS, type Shown } from '../lib/effects';
import type { Unit } from '../model/unit';
import { ChoiceLine, LengthLine, NumberLine } from './lines';

const Picture = ({ d }: { d: string }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 20 20"
    className="size-5 shrink-0 fill-none stroke-current stroke-[1.5] [stroke-linecap:round] [stroke-linejoin:round]"
  >
    <path d={d} />
  </svg>
);

/** One value of an effect, by what it is. */
function EffectValue({
  effect,
  field,
  shown,
  unit,
  onChange,
}: {
  effect: VectorEffect;
  field: string;
  shown: Shown;
  unit: Unit;
  onChange: (value: unknown) => void;
}) {
  const t = useT();
  const value = (effect as Record<string, unknown>)[field];
  const spec = EFFECT_FIELDS[effect.type][field];
  if (shown.kind === 'switch') {
    return (
      <BarChip
        pressed={value === true}
        onClick={() => onChange(value !== true)}
        className="justify-self-start"
      >
        {t(shown.name)}
      </BarChip>
    );
  }
  if (shown.kind === 'choice') {
    return (
      <ChoiceLine
        name={shown.name}
        value={String(value)}
        options={shown.options}
        onChange={onChange}
      />
    );
  }
  if (shown.kind === 'length') {
    return (
      <LengthLine
        name={shown.name}
        value={Number(value)}
        unit={unit}
        from={shown.from}
        to={shown.to}
        onChange={onChange}
      />
    );
  }
  const { min, max } =
    spec.kind === 'number' ? spec : { min: shown.from, max: shown.to };
  return (
    <NumberLine
      name={shown.name}
      value={Number(value)}
      unit={shown.unit}
      from={shown.from}
      to={shown.to}
      least={min}
      most={Math.min(max, 9999)}
      onChange={onChange}
    />
  );
}

/**
 * The live effects of an outline, or of one fill or line of it, the first
 * done at the top: one more from the menu, each opened for its values.
 */
export function EffectList({
  effects,
  unit,
  onChange,
}: {
  effects: readonly VectorEffect[];
  unit: Unit;
  /** Does it; where the effect it touched is now, or null when nothing changed. */
  onChange: (change: EffectsChange) => number | null;
}) {
  const t = useT();
  const [open, setOpen] = useState<number | null>(null);
  /** Opens what was put there. */
  const put = (change: EffectsChange) => {
    const at = onChange(change);
    if (at !== null) setOpen(at);
  };
  const row = (effect: VectorEffect, index: number) => {
    const { name, d, values } = EFFECTS[effect.type];
    const opened = open === index;
    const set = (entry: Partial<VectorEffect>) =>
      onChange({ action: 'change', index, entry });
    return {
      name: t(name),
      row: (
        <div data-effect={effect.type}>
          <RowHead
            mark={<Picture d={d} />}
            name={t(name)}
            open={opened}
            hidden={effect.hidden === true}
            onOpen={() => setOpen(opened ? null : index)}
            onHide={() => set({ hidden: !effect.hidden })}
          />
          {opened ? (
            <div className="grid grid-cols-1 gap-1 pr-2 pb-2">
              {Object.entries(values).map(([field, shown]) => (
                <EffectValue
                  key={field}
                  effect={effect}
                  field={field}
                  shown={shown}
                  unit={unit}
                  onChange={(value) => set({ [field]: value })}
                />
              ))}
              <div className="flex flex-wrap gap-1">
                {BY_CHANCE.has(effect.type) ? (
                  <BarChip
                    onClick={() =>
                      set({ seed: Math.floor(Math.random() * 10_000) })
                    }
                  >
                    <DicesIcon className="size-4" />
                    {t('Another try')}
                  </BarChip>
                ) : null}
                <BarChip onClick={() => put({ action: 'duplicate', index })}>
                  <CopyIcon className="size-4" />
                  {t('Duplicate')}
                </BarChip>
                <BarChip
                  onClick={() => {
                    setOpen(null);
                    onChange({ action: 'remove', index });
                  }}
                >
                  <Trash2Icon className="size-4" />
                  {t('Remove')}
                </BarChip>
              </div>
            </div>
          ) : null}
        </div>
      ),
    };
  };
  return (
    <div className="grid grid-cols-1 gap-1.5">
      {effects.length ? (
        <OrderList
          label={t('Effects')}
          rows={effects.map(row)}
          onMove={(from, to) => {
            const at = onChange({ action: 'move', from, to });
            if (at !== null && open !== null)
              setOpen(open === from ? at : null);
          }}
        />
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<BarChip className="justify-self-start" />}
        >
          <PlusIcon className="size-4" />
          {t('Add effect')}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-max">
          {VECTOR_EFFECT_TYPES.map((type) => (
            <DropdownMenuItem
              key={type}
              data-add-effect={type}
              // The last done is the last in the list.
              onClick={() =>
                put({ action: 'add', entry: { type }, at: effects.length })
              }
              className="pointer-coarse:min-h-11"
            >
              <Picture d={EFFECTS[type].d} />
              {t(EFFECTS[type].name)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export const EFFECTS_TITLE = msg('Effects');
