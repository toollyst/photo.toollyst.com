'use client';

import {
  type ColorProp,
  type Curve,
  clamp,
  FULL_RECT,
  type Line,
  type Lut,
  type NumberProp,
  type Placement,
  type PropSpec,
  type Rect,
  type SelectProp,
  type Stroke,
} from '@photo/engine';
import { RotateCcwIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/src/shared/lib/utils';
import { HelpTip } from '@/src/shared/ui/help-tip';
import { IconButton } from '@/src/shared/ui/icon-button';
import { Button } from '@/src/shared/ui/shadcn/button';
import {
  NativeSelect,
  NativeSelectOption,
} from '@/src/shared/ui/shadcn/native-select';
import { Slider } from '@/src/shared/ui/shadcn/slider';
import { Switch } from '@/src/shared/ui/shadcn/switch';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@/src/shared/ui/shadcn/toggle-group';

import { CurveControl } from './curve-control';
import { LutControl } from './lut-control';
import { PhotosControl } from './photos-control';
import { TextControl } from './text-control';

type ControlProps<S extends PropSpec, V> = {
  id: string;
  spec: S;
  value: V;
  onChange: (value: V) => void;
};

const inputClass =
  'h-8 w-full min-w-0 rounded-xl border border-transparent bg-input/50 px-2.5 font-mono text-xs tabular-nums outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30';

/** A number box that lets you type freely and settles on a valid value on blur. */
function NumberInput({
  id,
  value,
  min,
  max,
  step,
  unit,
  label,
  onChange,
  className,
}: {
  id?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  label?: string;
  onChange: (value: number) => void;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (text: string) => {
    const n = Number(text);
    if (text.trim() !== '' && Number.isFinite(n)) onChange(clamp(n, min, max));
    setDraft(null);
  };
  return (
    <span className={cn('relative flex items-center', className)}>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        aria-label={label}
        className={cn(inputClass, unit && 'pr-8')}
        value={draft ?? String(value)}
        min={min}
        max={max}
        step={step ?? 1}
        onChange={(event) => {
          const text = event.target.value;
          setDraft(text);
          const n = Number(text);
          if (text.trim() !== '' && n >= min && n <= max) onChange(n);
        }}
        onBlur={(event) => commit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit(event.currentTarget.value);
        }}
      />
      {unit ? (
        <span className="pointer-events-none absolute right-2.5 font-mono text-[11px] text-muted-foreground">
          {unit}
        </span>
      ) : null}
    </span>
  );
}

function NumberControl({
  id,
  spec,
  value,
  onChange,
}: ControlProps<NumberProp, number>) {
  const input = (
    <NumberInput
      id={id}
      value={value}
      min={spec.min}
      max={spec.max}
      step={spec.step}
      unit={spec.unit}
      onChange={onChange}
      className={spec.slider ? 'w-24 shrink-0' : undefined}
    />
  );
  if (!spec.slider) return input;
  return (
    <div className="flex items-center gap-3">
      <Slider
        aria-label={spec.label}
        // One value in an array: the slider draws a thumb per value.
        value={[value]}
        min={spec.min}
        max={spec.max}
        step={spec.step ?? 1}
        onValueChange={(next) => onChange(Array.isArray(next) ? next[0] : next)}
        className="flex-1"
      />
      {input}
    </div>
  );
}

const SEGMENT_LIMIT = 4;
const SEGMENT_TEXT_LIMIT = 30;

function SelectControl({
  id,
  spec,
  value,
  onChange,
}: ControlProps<SelectProp, string | number>) {
  const options = spec.options;
  const known = options.some((option) => option.value === value);
  const segmented =
    known &&
    options.length <= SEGMENT_LIMIT &&
    options.reduce((sum, option) => sum + option.label.length, 0) <=
      SEGMENT_TEXT_LIMIT;

  if (segmented) {
    return (
      <ToggleGroup
        id={id}
        aria-label={spec.label}
        variant="outline"
        size="sm"
        spacing={0}
        className="w-full"
        value={[String(value)]}
        onValueChange={(next) => {
          const picked = options.find((o) => String(o.value) === next[0]);
          if (picked) onChange(picked.value);
        }}
      >
        {options.map((option) => (
          <ToggleGroupItem
            key={String(option.value)}
            value={String(option.value)}
            className="h-auto min-h-8 flex-auto py-1 leading-tight whitespace-normal aria-pressed:bg-brand/10 aria-pressed:text-brand"
          >
            {option.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    );
  }

  return (
    <NativeSelect
      id={id}
      size="sm"
      className="w-full"
      value={String(value)}
      onChange={(event) => {
        const picked = options.find(
          (o) => String(o.value) === event.target.value,
        );
        if (picked) onChange(picked.value);
      }}
    >
      {known ? null : (
        <NativeSelectOption value={String(value)}>
          Custom ({String(value)})
        </NativeSelectOption>
      )}
      {options.map((option) => (
        <NativeSelectOption
          key={String(option.value)}
          value={String(option.value)}
        >
          {option.label}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

function ColorControl({
  id,
  spec,
  value,
  onChange,
}: ControlProps<ColorProp, string>) {
  const transparent = value === 'transparent';
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-2">
      <span
        className={cn(
          'relative size-8 shrink-0 overflow-hidden rounded-xl border',
          transparent && 'bg-checkerboard',
        )}
      >
        <input
          id={id}
          type="color"
          aria-label={spec.label}
          value={transparent ? '#ffffff' : value}
          onChange={(event) => onChange(event.target.value)}
          className={cn(
            'absolute -inset-2 size-12 cursor-pointer border-0 bg-transparent p-0',
            transparent && 'opacity-0',
          )}
        />
      </span>
      <input
        aria-label={`${spec.label} hex`}
        className={cn(inputClass, 'uppercase placeholder:normal-case')}
        placeholder={transparent ? 'None' : undefined}
        value={draft ?? (transparent ? '' : value)}
        onChange={(event) => {
          const text = event.target.value.trim();
          setDraft(text);
          const hex = text.startsWith('#') ? text : `#${text}`;
          if (/^#[0-9a-f]{6}$/i.test(hex)) onChange(hex.toLowerCase());
        }}
        onBlur={() => setDraft(null)}
      />
      {spec.alpha ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-pressed={transparent}
          className="shrink-0 aria-pressed:bg-brand/10 aria-pressed:text-brand"
          onClick={() => onChange(transparent ? '#ffffff' : 'transparent')}
        >
          None
        </Button>
      ) : null}
    </div>
  );
}

const RECT_KEYS = [
  ['x', 'X', 'Left'],
  ['y', 'Y', 'Top'],
  ['width', 'W', 'Width'],
  ['height', 'H', 'Height'],
] as const;

function RectControl({
  id,
  spec,
  value,
  onChange,
}: ControlProps<PropSpec, Rect>) {
  const full =
    value.x === 0 && value.y === 0 && value.width === 1 && value.height === 1;
  return (
    <div className="flex items-start gap-1.5">
      <div className="grid flex-1 grid-cols-2 gap-1.5">
        {RECT_KEYS.map(([key, letter, name]) => (
          <span key={key} className="flex min-w-0 items-center gap-1.5">
            <span
              aria-hidden="true"
              className="w-3 shrink-0 font-mono text-[11px] text-muted-foreground"
            >
              {letter}
            </span>
            <NumberInput
              id={key === 'x' ? id : undefined}
              label={`${spec.label} ${name.toLowerCase()}`}
              value={Math.round(value[key] * 1000) / 10}
              min={0}
              max={100}
              step={0.1}
              unit="%"
              onChange={(n) => onChange({ ...value, [key]: n / 100 })}
              className="min-w-0 flex-1"
            />
          </span>
        ))}
      </div>
      <IconButton
        label={`Reset ${spec.label.toLowerCase()}`}
        icon={<RotateCcwIcon />}
        disabled={full}
        className="shrink-0"
        onClick={() => onChange(FULL_RECT)}
      />
    </div>
  );
}

const PLACEMENT_KEYS = [
  ['x', 'X', 'Left', -100, 100, '%'],
  ['y', 'Y', 'Top', -100, 100, '%'],
  ['width', 'W', 'Width', 1, 400, '%'],
  ['height', 'H', 'Height', 1, 400, '%'],
  ['rotation', '∠', 'Rotation', -180, 180, '°'],
] as const;

/** Where an overlay sits, in % of the photo, and how far it is turned. */
function TransformControl({
  id,
  spec,
  value,
  onChange,
}: ControlProps<PropSpec, Placement>) {
  const initial = spec.default as Placement;
  const moved = PLACEMENT_KEYS.some(([key]) => value[key] !== initial[key]);
  return (
    <div className="flex items-start gap-1.5">
      <div className="grid flex-1 grid-cols-2 gap-1.5">
        {PLACEMENT_KEYS.map(([key, letter, name, min, max, unit]) => {
          const percent = unit === '%';
          return (
            <span key={key} className="flex min-w-0 items-center gap-1.5">
              <span
                aria-hidden="true"
                className="w-3 shrink-0 font-mono text-[11px] text-muted-foreground"
              >
                {letter}
              </span>
              <NumberInput
                id={key === 'x' ? id : undefined}
                label={`${spec.label} ${name.toLowerCase()}`}
                value={
                  percent
                    ? Math.round(value[key] * 1000) / 10
                    : Math.round(value[key] * 10) / 10
                }
                min={min}
                max={max}
                step={percent ? 0.1 : 1}
                unit={unit}
                onChange={(n) =>
                  onChange({ ...value, [key]: percent ? n / 100 : n })
                }
                className="min-w-0 flex-1"
              />
            </span>
          );
        })}
      </div>
      <IconButton
        label={`Reset ${spec.label.toLowerCase()}`}
        icon={<RotateCcwIcon />}
        disabled={!moved}
        className="shrink-0"
        onClick={() => onChange(initial)}
      />
    </div>
  );
}

const LINE_KEYS = [
  ['x1', 'X1', 'Start left'],
  ['y1', 'Y1', 'Start top'],
  ['x2', 'X2', 'End left'],
  ['y2', 'Y2', 'End top'],
] as const;

/** Two points, in % of the photo. They're dragged on the canvas too. */
function LineControl({
  id,
  spec,
  value,
  onChange,
}: ControlProps<PropSpec, Line>) {
  const initial = spec.default as Line;
  const moved = LINE_KEYS.some(([key]) => value[key] !== initial[key]);
  return (
    <div className="flex items-start gap-1.5">
      <div className="grid flex-1 grid-cols-2 gap-1.5">
        {LINE_KEYS.map(([key, letter, name]) => (
          <span key={key} className="flex min-w-0 items-center gap-1.5">
            <span
              aria-hidden="true"
              className="w-4 shrink-0 font-mono text-[11px] text-muted-foreground"
            >
              {letter}
            </span>
            <NumberInput
              id={key === 'x1' ? id : undefined}
              label={`${spec.label} ${name.toLowerCase()}`}
              value={Math.round(value[key] * 1000) / 10}
              min={-100}
              max={200}
              step={0.1}
              unit="%"
              onChange={(n) => onChange({ ...value, [key]: n / 100 })}
              className="min-w-0 flex-1"
            />
          </span>
        ))}
      </div>
      <IconButton
        label={`Reset ${spec.label.toLowerCase()}`}
        icon={<RotateCcwIcon />}
        disabled={!moved}
        className="shrink-0"
        onClick={() => onChange(initial)}
      />
    </div>
  );
}

/** Strokes are painted on the canvas; here you see how many and can clear them. */
function StrokesControl({
  id,
  spec,
  value,
  onChange,
}: ControlProps<PropSpec, Stroke[]>) {
  const count = value.length;
  return (
    <div className="flex min-w-0 items-center gap-2">
      <output
        id={id}
        className="min-w-0 text-xs whitespace-nowrap text-muted-foreground tabular-nums"
      >
        {count === 0
          ? 'Nothing painted yet'
          : `${count} ${count === 1 ? 'stroke' : 'strokes'}`}
      </output>
      <Button
        variant="outline"
        size="sm"
        className="ml-auto shrink-0"
        disabled={!count}
        aria-label={`Clear ${spec.label.toLowerCase()}`}
        onClick={() => onChange([])}
      >
        <Trash2Icon />
        Clear
      </Button>
    </div>
  );
}

type PropControlProps = {
  id: string;
  spec: PropSpec;
  value: unknown;
  onChange: (value: unknown) => void;
  /** Shown after the label, e.g. a lab badge. */
  badge?: React.ReactNode;
  /** Shown under the control, e.g. what a slider's ends mean. */
  footer?: React.ReactNode;
};

/** The control for any engine prop, chosen by its spec. */
export function PropControl({
  id,
  spec,
  value,
  onChange,
  badge,
  footer,
}: PropControlProps) {
  const label = (
    <span className="flex min-h-5 items-center gap-1.5">
      <label
        htmlFor={id}
        className="min-w-0 text-xs font-medium [overflow-wrap:anywhere]"
      >
        {spec.label}
      </label>
      {spec.hint ? (
        <HelpTip label={`About ${spec.label.toLowerCase()}`}>
          <p>{spec.hint}</p>
        </HelpTip>
      ) : null}
      {badge}
    </span>
  );

  if (spec.type === 'boolean') {
    return (
      <div className="flex items-center justify-between gap-3">
        {label}
        <Switch
          id={id}
          size="sm"
          checked={value === true}
          onCheckedChange={(checked) => onChange(checked)}
        />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-1.5">
      {label}
      {spec.type === 'number' ? (
        <NumberControl
          id={id}
          spec={spec}
          value={Number(value)}
          onChange={onChange}
        />
      ) : spec.type === 'select' ? (
        <SelectControl
          id={id}
          spec={spec}
          value={value as string | number}
          onChange={onChange}
        />
      ) : spec.type === 'color' ? (
        <ColorControl
          id={id}
          spec={spec}
          value={String(value)}
          onChange={onChange}
        />
      ) : spec.type === 'photos' ? (
        <PhotosControl
          id={id}
          spec={spec}
          value={Array.isArray(value) ? (value as string[]) : []}
          onChange={onChange}
        />
      ) : spec.type === 'text' ? (
        <TextControl
          id={id}
          spec={spec}
          value={String(value)}
          onChange={onChange}
        />
      ) : spec.type === 'transform' ? (
        <TransformControl
          id={id}
          spec={spec}
          value={value as Placement}
          onChange={onChange}
        />
      ) : spec.type === 'line' ? (
        <LineControl
          id={id}
          spec={spec}
          value={value as Line}
          onChange={onChange}
        />
      ) : spec.type === 'curve' ? (
        <CurveControl
          id={id}
          spec={spec}
          value={value as Curve}
          onChange={onChange}
        />
      ) : spec.type === 'lut' ? (
        <LutControl
          id={id}
          spec={spec}
          value={value as Lut}
          onChange={onChange}
        />
      ) : spec.type === 'strokes' ? (
        <StrokesControl
          id={id}
          spec={spec}
          value={Array.isArray(value) ? (value as Stroke[]) : []}
          onChange={onChange}
        />
      ) : (
        <RectControl
          id={id}
          spec={spec}
          value={value as Rect}
          onChange={onChange}
        />
      )}
      {footer}
    </div>
  );
}
