'use client';

import { Label } from '@photo/ui/components/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@photo/ui/components/select';
import { Slider } from '@photo/ui/components/slider';
import { Switch } from '@photo/ui/components/switch';
import { NumberInput } from '@photo/ui-fields';
import { type ReactNode, useId } from 'react';

import { useT } from '../i18n';
import { fromZero } from '../lib/from-zero';
import { cn } from '../lib/utils';

/* Lines of a dialog's settings (`SplitDialog`): what each is on the left, what sets it on the right. */

/** A line of the settings: what it is, and what sets it. */
export function Row({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-8 items-center gap-3 pointer-coarse:min-h-11">
      <Label
        htmlFor={htmlFor}
        className="flex-1 text-(length:--text-ui) font-normal whitespace-nowrap"
      >
        {label}
      </Label>
      {children}
    </div>
  );
}

/** One of a few, by its name. */
export function ChoiceRow<Value extends string>({
  label,
  value,
  options,
  isWide = false,
  onChange,
}: {
  label: string;
  value: Value;
  options: readonly { value: Value; label: string }[];
  /** All of the line for what is picked, where its section says what it is. */
  isWide?: boolean;
  onChange: (value: Value) => void;
}) {
  const t = useT();
  const id = useId();
  const nameOf = (each: unknown) =>
    t(options.find((option) => option.value === each)?.label ?? '');
  const select = (
    <Select
      value={value}
      onValueChange={(next) => {
        if (next) onChange(next as Value);
      }}
    >
      <SelectTrigger
        id={id}
        size="sm"
        aria-label={isWide ? label : undefined}
        className={cn('pointer-coarse:h-11!', isWide ? 'w-full' : 'w-36')}
      >
        <SelectValue>{nameOf}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {t(option.label)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
  return isWide ? (
    select
  ) : (
    <Row label={label} htmlFor={id}>
      {select}
    </Row>
  );
}

export function SwitchRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <Row label={label} htmlFor={id}>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </Row>
  );
}

export function NumberRow({
  label,
  ...rest
}: { label: string } & Omit<
  Parameters<typeof NumberInput>[0],
  'label' | 'className' | 'id'
>) {
  const id = useId();
  return (
    <Row label={label} htmlFor={id}>
      <NumberInput {...rest} id={id} label={label} className="w-24" />
    </Row>
  );
}

/** A share of all of it, by a slider and its number. */
export function SliderRow({
  label,
  value,
  min = 1,
  max = 100,
  step,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  onChange: (value: number) => void;
}) {
  return (
    <div className="flex min-h-8 items-center gap-3 pointer-coarse:min-h-11">
      <Label className="w-22 shrink-0 text-(length:--text-ui) font-normal whitespace-nowrap">
        {label}
      </Label>
      <Slider
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={[value]}
        {...fromZero(value, min ?? 0, max ?? 100)}
        onValueChange={(next) => onChange(Number([next].flat()[0]))}
      />
      <NumberInput
        label={label}
        value={value}
        min={min}
        max={max}
        step={step}
        unit={unit}
        onChange={onChange}
        className="w-16 shrink-0"
      />
    </div>
  );
}
