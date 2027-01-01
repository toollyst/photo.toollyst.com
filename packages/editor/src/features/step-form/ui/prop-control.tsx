'use client';

import {
  type AnimationFrame,
  type Artboard,
  type ColorStop,
  type Curve,
  type FieldPin,
  gradientStops,
  type Line,
  type Lut,
  MIN_PLACEMENT,
  type NumberProp,
  type PathData,
  type Placement,
  type PropSpec,
  type Rect,
  type RunStyle,
  resolveEntry,
  type SelectProp,
  type StoredEntry,
  type Stroke,
  type TableColor,
  type TextRun,
  type TimelineTrack,
  type VectorEffect,
  type VectorEffectType,
  VIEW_TRACK,
  type WarpMesh,
  type WidthPoint,
} from '@photo/engine';
import { shownNumber } from '@photo/engine-tools';
import { Button } from '@photo/ui/components/button';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import { Switch } from '@photo/ui/components/switch';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@photo/ui/components/toggle-group';
import { HelpTip, NumberInput, ValueSlider } from '@photo/ui-fields';
import { Trash2Icon } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { msg, useT } from '../../../shared/i18n';
import { fromZero } from '../../../shared/lib/from-zero';
import { HELD_CLASS } from '../../../shared/lib/hooks/use-hold';
import { cn } from '../../../shared/lib/utils';
import { useHeldName, type Without } from '../model/look-without';
import { ColorControl } from './color-control';
import { ColorsControl } from './colors-control';
import { CurveControl } from './curve-control';
import { FontPicker } from './font-picker';
import { LutControl } from './lut-control';
import { PhotosControl } from './photos-control';
import { SearchSelect } from './search-select';
import { StopsControl } from './stops-control';
import { TextControl } from './text-control';

type ControlProps<S extends PropSpec, V> = {
  id: string;
  spec: S;
  value: V;
  onChange: (value: V) => void;
};

function NumberControl({
  id,
  spec,
  value,
  onChange,
  label,
  className,
}: ControlProps<NumberProp, number> & { label?: string; className?: string }) {
  return (
    <NumberInput
      id={id}
      label={label}
      value={shownNumber(value)}
      min={spec.min}
      max={spec.max}
      step={spec.step}
      unit={spec.unit}
      onChange={onChange}
      className={className}
    />
  );
}

/**
 * A number's slider, the full width of the form under its name and value.
 * `track`: a band of color that says which way it goes (`band-*`), in place
 * of how far it is from its end.
 */
function NumberSlider({
  spec,
  value,
  onChange,
  track,
}: Omit<ControlProps<NumberProp, number>, 'id'> & { track?: string }) {
  const t = useT();
  const min = spec.sliderMin ?? spec.min;
  const max = spec.sliderMax ?? spec.max;
  const fill = track ? {} : fromZero(value, min, max);
  return (
    <ValueSlider
      aria-label={t(spec.label)}
      // One value in an array: the slider draws a thumb per value. A typed
      // value past the slider's ends keeps it at the end.
      value={[Math.max(min, Math.min(value, max))]}
      min={min}
      max={max}
      style={fill.style}
      step={spec.step ?? 1}
      onValueChange={(next) => onChange(Array.isArray(next) ? next[0] : next)}
      // Beside its number in the narrowest form, else the form's width.
      className={cn(
        'col-span-2 min-w-0 flex-1',
        fill.className,
        track &&
          '**:data-[slot=slider-range]:bg-transparent **:data-[slot=slider-track]:bg-(image:--band)',
        track,
      )}
    />
  );
}

const SEGMENT_LIMIT = 4;
const SEGMENT_TEXT_LIMIT = 30;
/** Past this many letters, the segments go under their name, not beside it. */
const SEGMENT_BESIDE_LIMIT = 18;

/** A text's sample past this many letters too: whole only in a form's width. */
const SAMPLE_BESIDE_LIMIT = 18;

const letters = (options: SelectProp['options']) =>
  options.reduce((sum, option) => sum + option.label.length, 0);

/** Whether a select shows as segments: a few short options, one picked. */
const isSegmented = (spec: SelectProp, value: unknown) =>
  spec.options.some((option) => option.value === value) &&
  spec.options.length <= SEGMENT_LIMIT &&
  letters(spec.options) <= SEGMENT_TEXT_LIMIT;

function SelectControl({
  id,
  spec,
  value,
  onChange,
  label,
}: ControlProps<SelectProp, string | number> & { label?: string }) {
  const t = useT();
  const options = spec.options;
  const known = options.some((option) => option.value === value);
  const segmented = isSegmented(spec, value);

  if (segmented) {
    return (
      <ToggleGroup
        id={id}
        aria-label={t(spec.label)}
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
            // Small enough for the longest segments (`SEGMENT_TEXT_LIMIT`) on
            // one line in the narrowest form, a bar's.
            className="h-auto min-h-8 flex-auto py-1 text-xs leading-tight whitespace-normal group-data-[spacing=0]/toggle-group:px-2 aria-pressed:bg-brand/10 aria-pressed:text-brand"
          >
            {t(option.label)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    );
  }

  return (
    <NativeSelect
      id={id}
      aria-label={label}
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
          {t('Custom ({value})', { value: String(value) })}
        </NativeSelectOption>
      )}
      {options.map((option) => (
        <NativeSelectOption
          key={String(option.value)}
          value={String(option.value)}
        >
          {t(option.label)}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

const RECT_KEYS = [
  ['x', 'X', msg('{name} left')],
  ['y', 'Y', msg('{name} top')],
  ['width', 'W', msg('{name} width')],
  ['height', 'H', msg('{name} height')],
] as const;

function RectControl({
  id,
  spec,
  value,
  onChange,
}: ControlProps<PropSpec, Rect>) {
  const t = useT();
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {RECT_KEYS.map(([key, letter, name]) => (
        <span key={key} className="flex min-w-0 items-center gap-1.5">
          <span
            aria-hidden="true"
            className="w-3 shrink-0 font-mono text-2xs text-muted-foreground"
          >
            {letter}
          </span>
          <NumberInput
            id={key === 'x' ? id : undefined}
            label={t(name, { name: t(spec.label) })}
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
  );
}

// A box any size and anywhere, as Photoshop keeps a layer past the canvas
// (RT-139; were ±100% and 1–400%), turned to 0.01° as its field shows.
const ANY = Number.POSITIVE_INFINITY;
const PLACEMENT_KEYS = [
  ['x', 'X', msg('{name} left'), -ANY, ANY, '%'],
  ['y', 'Y', msg('{name} top'), -ANY, ANY, '%'],
  ['width', 'W', msg('{name} width'), MIN_PLACEMENT * 100, ANY, '%'],
  ['height', 'H', msg('{name} height'), MIN_PLACEMENT * 100, ANY, '%'],
  ['rotation', '∠', msg('{name} rotation'), -180, 180, '°'],
] as const;

/** Where an overlay sits, in % of the photo, and how far it is turned. */
function TransformControl({
  id,
  spec,
  value,
  onChange,
}: ControlProps<PropSpec, Placement>) {
  const t = useT();
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {PLACEMENT_KEYS.map(([key, letter, name, min, max, unit]) => {
        const percent = unit === '%';
        return (
          <span key={key} className="flex min-w-0 items-center gap-1.5">
            <span
              aria-hidden="true"
              className="w-3 shrink-0 font-mono text-2xs text-muted-foreground"
            >
              {letter}
            </span>
            <NumberInput
              id={key === 'x' ? id : undefined}
              label={t(name, { name: t(spec.label) })}
              value={
                percent
                  ? Math.round(value[key] * 1000) / 10
                  : Math.round(value[key] * 100) / 100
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
  );
}

const LINE_KEYS = [
  ['x1', 'X1', msg('{name} start left')],
  ['y1', 'Y1', msg('{name} start top')],
  ['x2', 'X2', msg('{name} end left')],
  ['y2', 'Y2', msg('{name} end top')],
] as const;

/** Two points, in % of the photo. They're dragged on the canvas too. */
function LineControl({
  id,
  spec,
  value,
  onChange,
}: ControlProps<PropSpec, Line>) {
  const t = useT();
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {LINE_KEYS.map(([key, letter, name]) => (
        <span key={key} className="flex min-w-0 items-center gap-1.5">
          <span
            aria-hidden="true"
            className="w-4 shrink-0 font-mono text-2xs text-muted-foreground"
          >
            {letter}
          </span>
          <NumberInput
            id={key === 'x1' ? id : undefined}
            label={t(name, { name: t(spec.label) })}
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
  );
}

/** Strokes are painted on the canvas; here you see how many and can clear them. */
function StrokesControl({
  id,
  spec,
  value,
  onChange,
}: ControlProps<PropSpec, Stroke[]>) {
  const t = useT();
  const count = value.length;
  return (
    <div className="flex min-w-0 items-center gap-2">
      <output
        id={id}
        className="min-w-0 text-xs whitespace-nowrap text-muted-foreground tabular-nums"
      >
        {count === 0
          ? t('Nothing painted yet')
          : count === 1
            ? t('1 stroke')
            : t('{count} strokes', { count })}
      </output>
      <Button
        variant="outline"
        size="sm"
        className="ml-auto shrink-0"
        disabled={!count}
        aria-label={t('Clear {name}', { name: t(spec.label).toLowerCase() })}
        onClick={() => onChange([])}
      >
        <Trash2Icon />
        {t('Clear')}
      </Button>
    </div>
  );
}

/** A path is drawn with the pen and edited on the canvas; here its size in points. */
function PathControl({ id, value }: { id: string; value: PathData }) {
  const t = useT();
  const points = value.reduce((sum, subpath) => sum + subpath.points.length, 0);
  const parts = value.length;
  return (
    <output
      id={id}
      className="text-xs text-muted-foreground tabular-nums [overflow-wrap:anywhere]"
    >
      {parts > 1
        ? points === 1
          ? t('1 point in {parts} parts · edit them on the canvas', { parts })
          : t('{count} points in {parts} parts · edit them on the canvas', {
              count: points,
              parts,
            })
        : points === 1
          ? t('1 point · edit them on the canvas')
          : t('{count} points · edit them on the canvas', { count: points })}
    </output>
  );
}

/** Kept pixels are made by merging or rasterizing, not typed: where to change them. */
function AssetControl({ id }: { id: string }) {
  const t = useT();
  return (
    <output id={id} className="text-xs text-muted-foreground">
      <p className="[overflow-wrap:anywhere]">
        {t('Move, resize or turn them on the canvas.')}
      </p>
    </output>
  );
}

/** A design's pages: each one's name and size (the agent changes them). */
function ArtboardsControl({ id, value }: { id: string; value: Artboard[] }) {
  return (
    <ul id={id} className="grid grid-cols-1 gap-1 text-xs">
      {value.map((board, index) => (
        <li
          // biome-ignore lint/suspicious/noArrayIndexKey: pages are kept in order
          key={index}
          className="flex min-w-0 items-baseline justify-between gap-2"
        >
          <span className="min-w-0 [overflow-wrap:anywhere]">{board.name}</span>
          <span className="shrink-0 whitespace-nowrap text-muted-foreground tabular-nums">
            {board.width} × {board.height} px
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * An object's more fills and outlines, top first, as Illustrator's
 * Appearance panel lists them: each one's paint, what it is, its width
 * and how it shows. Read only until a screen is designed for them.
 */
function AppearanceControl({
  id,
  value,
}: {
  id: string;
  value: StoredEntry[];
}) {
  const t = useT();
  const entries = value.flatMap((stored) => resolveEntry(stored) ?? []);
  if (!entries.length) {
    return (
      <output id={id} className="text-xs text-muted-foreground">
        {t('None')}
      </output>
    );
  }
  return (
    <ul id={id} className="grid grid-cols-1 gap-1 text-xs">
      {entries.map((entry, index) => {
        const stops = gradientStops(entry.color, entry.stops, entry.end)
          .map((stop) => `${stop.color} ${stop.at * 100}%`)
          .join(', ');
        const paint =
          entry.paint === 'color'
            ? entry.color
            : entry.paint === 'radial'
              ? `radial-gradient(${stops})`
              : `linear-gradient(${entry.angle + 90}deg, ${stops})`;
        const notes = [
          entry.type === 'stroke' ? `${entry.width}%` : null,
          entry.opacity < 100 ? `${entry.opacity}%` : null,
          entry.behind ? t('Behind') : null,
          entry.hidden ? t('Hidden') : null,
        ].filter(Boolean);
        return (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: entries are kept in order
            key={index}
            className="flex items-center justify-between gap-2 whitespace-nowrap"
          >
            <span className="flex items-center gap-1.5">
              <span
                aria-hidden
                className="size-3 shrink-0 rounded-sm border border-border"
                style={{ background: paint }}
              />
              {t(entry.type === 'fill' ? 'Fill' : 'Outline')}
            </span>
            <span className="text-muted-foreground tabular-nums">
              {notes.join(' · ')}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Width points, as the Width tool sets them: each place and its width. */
/** An animation's frames: each its delay and how many layers it changes. */
function FramesControl({ id, value }: { id: string; value: AnimationFrame[] }) {
  const t = useT();
  if (!value.length) {
    return (
      <output id={id} className="text-xs text-muted-foreground">
        {t('None')}
      </output>
    );
  }
  return (
    <ul id={id} className="grid grid-cols-1 gap-1 text-xs tabular-nums">
      {value.map((frame, index) => (
        <li
          // biome-ignore lint/suspicious/noArrayIndexKey: frames are kept in order
          key={index}
          className="flex items-baseline justify-between gap-2 whitespace-nowrap"
        >
          <span>{index + 1}</span>
          <span className="text-muted-foreground">{frame.delay} ms</span>
        </li>
      ))}
    </ul>
  );
}

/** A video timeline's tracks: each layer's clip, in seconds (set by the agent for now). */
function TracksControl({ id, value }: { id: string; value: TimelineTrack[] }) {
  const t = useT();
  if (!value.length) {
    return (
      <output id={id} className="text-xs text-muted-foreground">
        {t('None')}
      </output>
    );
  }
  return (
    <ul id={id} className="grid grid-cols-1 gap-1 text-xs tabular-nums">
      {value.map((track) => (
        <li
          key={track.id}
          className="flex items-baseline justify-between gap-2 whitespace-nowrap"
        >
          <span>{track.id === VIEW_TRACK ? t('View') : t('Layer')}</span>
          <span className="text-muted-foreground">
            {track.start ?? 0}–{track.end ?? '…'} s
          </span>
        </li>
      ))}
    </ul>
  );
}

/** What each setting of a text's styled range is called, in the order listed. */
const RUN_LABELS: [keyof RunStyle, string][] = [
  ['font', msg('Font')],
  ['weight', msg('Weight')],
  ['scale', msg('Size')],
  ['color', msg('Color')],
  ['letterSpacing', msg('Letter spacing')],
  ['baselineShift', msg('Baseline shift')],
  ['horizontalScale', msg('Horizontal scale')],
  ['verticalScale', msg('Vertical scale')],
  ['uppercase', msg('All caps')],
  ['smallCaps', msg('Small caps')],
  ['underline', msg('Underline')],
  ['strikethrough', msg('Strikethrough')],
  ['italic', msg('Faux italic')],
  ['script', msg('Superscript or subscript')],
  ['rotation', msg('Character rotation')],
  ['nudge', msg('Touch Type move')],
  ['ligatures', msg('Ligatures')],
  ['figures', msg('Figures')],
  ['alternates', msg('Alternates')],
  ['alternate', msg('Alternate glyph')],
  ['noBreak', msg('No break')],
  ['align', msg('Align')],
  ['indentLeft', msg('Indents')],
  ['indentRight', msg('Indents')],
  ['indentFirst', msg('Indents')],
  ['spaceBefore', msg('Space before')],
  ['spaceAfter', msg('Space after')],
  ['composer', msg('Composer')],
  ['hangPunctuation', msg('Roman hanging punctuation')],
  ['breaks', msg('Korean line breaks')],
  ['wideMarks', msg('Full-width marks')],
  ['latinGap', msg('Between Korean and Latin')],
  ...(
    [
      'hyphenate',
      'hyphenMinWord',
      'hyphenAfterFirst',
      'hyphenBeforeLast',
      'hyphenLimit',
      'hyphenZone',
      'hyphenCapitalized',
    ] as const
  ).map((key): [keyof RunStyle, string] => [key, msg('Hyphenate')]),
  ...(
    [
      'wordSpacingMin',
      'wordSpacingDesired',
      'wordSpacingMax',
      'letterSpacingMin',
      'letterSpacingDesired',
      'letterSpacingMax',
      'glyphScalingMin',
      'glyphScalingDesired',
      'glyphScalingMax',
    ] as const
  ).map((key): [keyof RunStyle, string] => [key, msg('Justification')]),
];

/** A text's styled ranges: which letters, and what each sets (set by the agent for now). */
function RunsControl({ id, value }: { id: string; value: TextRun[] }) {
  const t = useT();
  if (!value.length) {
    return (
      <output id={id} className="text-xs text-muted-foreground">
        {t('None')}
      </output>
    );
  }
  return (
    <ul id={id} className="grid grid-cols-1 gap-1 text-xs">
      {value.map((run) => (
        <li
          key={run.start}
          className="grid grid-cols-[max-content_minmax(0,1fr)] gap-2"
        >
          <span className="whitespace-nowrap tabular-nums">
            {run.start + 1}–{run.end}
          </span>
          <p className="text-muted-foreground [overflow-wrap:anywhere]">
            {[
              ...new Set(
                RUN_LABELS.filter(([key]) => run[key] !== undefined).map(
                  ([, label]) => t(label),
                ),
              ),
            ].join(', ')}
          </p>
        </li>
      ))}
    </ul>
  );
}

/** Field Blur's pins: each place and its blur (set on the photo). */
function PinsControl({ id, value }: { id: string; value: FieldPin[] }) {
  const t = useT();
  if (!value.length) {
    return (
      <output id={id} className="text-xs text-muted-foreground">
        {t('None')}
      </output>
    );
  }
  return (
    <ul id={id} className="grid grid-cols-1 gap-1 text-xs tabular-nums">
      {value.map((pin, index) => (
        <li
          // biome-ignore lint/suspicious/noArrayIndexKey: pins are kept in order
          key={index}
          className="flex items-baseline justify-between gap-2 whitespace-nowrap"
        >
          <span>
            {Math.round(pin.x * 100)}%, {Math.round(pin.y * 100)}%
          </span>
          <span className="text-muted-foreground">{pin.blur}%</span>
        </li>
      ))}
    </ul>
  );
}

function WidthsControl({ id, value }: { id: string; value: WidthPoint[] }) {
  const t = useT();
  if (!value.length) {
    return (
      <output id={id} className="text-xs text-muted-foreground">
        {t('None')}
      </output>
    );
  }
  return (
    <ul id={id} className="grid grid-cols-1 gap-1 text-xs tabular-nums">
      {value.map((point, index) => (
        <li
          // biome-ignore lint/suspicious/noArrayIndexKey: points are kept in order
          key={index}
          className="flex items-baseline justify-between gap-2 whitespace-nowrap"
        >
          <span>{point.at}%</span>
          <span className="text-muted-foreground">
            {point.one === undefined
              ? `${point.width}%`
              : `${point.one}% + ${Math.round((point.width - point.one) * 100) / 100}%`}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Live effects' names, as Illustrator's Effect menu has them. */
const EFFECT_NAMES: Record<VectorEffectType, string> = {
  offset: msg('Offset path'),
  roughen: msg('Roughen'),
  zigzag: msg('Zig zag'),
  pucker: msg('Pucker & bloat'),
  twist: msg('Twist'),
  round: msg('Round corners'),
  transform: msg('Transform'),
  tweak: msg('Tweak'),
  'free-distort': msg('Free distort'),
  scribble: msg('Scribble'),
  shape: msg('Convert to shape'),
};

/**
 * An outline's live effects, first applied first, by name. Read only until
 * a screen is designed for them.
 */
function EffectsControl({ id, value }: { id: string; value: VectorEffect[] }) {
  const t = useT();
  if (!value.length) {
    return (
      <output id={id} className="text-xs text-muted-foreground">
        {t('None')}
      </output>
    );
  }
  return (
    <ul id={id} className="grid grid-cols-1 gap-1 text-xs">
      {value.map((effect, index) => (
        <li
          // biome-ignore lint/suspicious/noArrayIndexKey: effects are kept in order
          key={index}
          className="flex items-baseline justify-between gap-2 whitespace-nowrap"
        >
          <span>{t(EFFECT_NAMES[effect.type])}</span>
          {effect.hidden ? (
            <span className="text-muted-foreground">{t('Hidden')}</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** An envelope's or a gradient mesh's points: how many (they move on the canvas, later). */
function MeshControl({ id, value }: { id: string; value: WarpMesh }) {
  const t = useT();
  return (
    <output id={id} className="text-xs text-muted-foreground tabular-nums">
      {t('{columns} × {rows} points', {
        columns: value.columns,
        rows: value.rows,
      })}
    </output>
  );
}

/** A live mask's parts, counted: they are put in and changed on the photo. */
function AreaControl({ id, value }: { id: string; value: unknown }) {
  const t = useT();
  const count = (value as { parts?: unknown[] } | null)?.parts?.length ?? 0;
  return (
    <output id={id} className="text-xs text-muted-foreground">
      <p className="[overflow-wrap:anywhere]">
        {count === 1
          ? t('One part, worked out from the picture under it.')
          : t('{count} parts, worked out from the picture under it.', {
              count,
            })}
      </p>
    </output>
  );
}

/** A Live Paint's kept colors: how many (they are set with the bucket on the canvas, later). */
/** A symbol set's copies: how many (sprayed and set on the photo). */
function SymbolsControl({ id, count }: { id: string; count: number }) {
  const t = useT();
  return (
    <output
      id={id}
      className="text-xs whitespace-nowrap text-muted-foreground tabular-nums"
    >
      {count === 1 ? t('1 copy') : t('{count} copies', { count })}
    </output>
  );
}

/** A freeform gradient's colors: how many (moved on the photo, later). */
function ColorPointsControl({ id, count }: { id: string; count: number }) {
  const t = useT();
  return (
    <output
      id={id}
      className="text-xs whitespace-nowrap text-muted-foreground tabular-nums"
    >
      {count === 1 ? t('1 color') : t('{count} colors', { count })}
    </output>
  );
}

/** Threaded text's further boxes: how many (moved on the photo, later). */
function PlacementsControl({ id, count }: { id: string; count: number }) {
  const t = useT();
  return (
    <output
      id={id}
      className="text-xs whitespace-nowrap text-muted-foreground tabular-nums"
    >
      {count === 1 ? t('1 box') : t('{count} boxes', { count })}
    </output>
  );
}

function PaintsControl({
  id,
  count,
  edges,
}: {
  id: string;
  count: number;
  edges: boolean;
}) {
  const t = useT();
  return (
    <output
      id={id}
      className="text-xs whitespace-nowrap text-muted-foreground tabular-nums"
    >
      {edges
        ? count === 1
          ? t('1 edge stroked')
          : t('{count} edges stroked', { count })
        : count === 1
          ? t('1 face painted')
          : t('{count} faces painted', { count })}
    </output>
  );
}

function LandmarksControl({ id, found }: { id: string; found: boolean }) {
  const t = useT();
  return (
    <output id={id} className="text-xs text-muted-foreground">
      <p className="[overflow-wrap:anywhere]">
        {found
          ? t('Found on this device and kept with the layer.')
          : t('No face found yet.')}
      </p>
    </output>
  );
}

/** Where a mockup's art lies: the tool's, not typed. */
function LaidControl({ id }: { id: string }) {
  const t = useT();
  return (
    <output id={id} className="text-xs text-muted-foreground">
      <p className="m-0 [overflow-wrap:anywhere]">
        {t('The Mockup tool moves it.')}
      </p>
    </output>
  );
}

/** A lens's profile: the lens, found from the photo's file; not typed. */
function LensControl({ id, lens }: { id: string; lens: string | null }) {
  const t = useT();
  return (
    <output id={id} className="text-xs text-muted-foreground">
      <p className="[overflow-wrap:anywhere]">{lens ?? t('No lens profile')}</p>
    </output>
  );
}

type PropControlProps = {
  id: string;
  spec: PropSpec;
  value: unknown;
  onChange: (value: unknown) => void;
  /** A shorter name to show, its group's left out; read in full. */
  short?: string;
  /** What stands beside the setting, on its first line (`SettingRow`). */
  aside?: ReactNode;
  ref?: Ref<HTMLDivElement>;
  /**
   * The values beside it, by the same keys as the spec's (a layer's
   * props): a control that shows them reads them, e.g. a gradient's ends.
   */
  values?: Record<string, unknown>;
  /** A slider's band of color (`NumberSlider`). */
  track?: string;
  /** Its name can be held down, to look at the photo without it. */
  without?: Without;
  /** Its name pressed twice: it goes back to where it starts, as in Lightroom. */
  onNameTwice?: () => void;
};

/** The sibling colors a gradient's stops run between, when both are given. */
function endsOf(
  ends: readonly [string, string] | undefined,
  values: Record<string, unknown> | undefined,
): [string, string] | undefined {
  const from = ends && values?.[ends[0]];
  const to = ends && values?.[ends[1]];
  return typeof from === 'string' && typeof to === 'string'
    ? [from, to]
    : undefined;
}

/**
 * A group's grid: names on the left, controls on the right (`PropControl`).
 * Its parent is the container (`@container`) it is as wide as.
 */
export const FORM_GRID =
  'grid grid-cols-[max-content_minmax(0,1fr)] gap-x-2 gap-y-2.5 @min-[304px]:gap-x-4';

/** Controls too wide to stand beside their name: under it, the form's width. */
const UNDER = new Set<PropSpec['type']>([
  'rect',
  'photos',
  'transform',
  'line',
  'curve',
  'lut',
  'stops',
  'colors',
  'widths',
  'appearance',
  'effects',
  'mesh',
  'colorMesh',
  'colorPoints',
  'paints',
  'pins',
  'symbols',
  'frames',
  'tracks',
  'runs',
  'asset',
  'landmarks',
  'laid',
  'lens',
  'flat',
  'area',
  'artboards',
  'path',
  'strokes',
]);

/** Short enough to stand beside their name in a narrow form too. */
const BESIDE = new Set<PropSpec['type']>(['number', 'boolean', 'color']);

/**
 * The control for any engine prop, chosen by its spec. Its name stands on
 * the left and the control on the right (designs 412, 416), in the form's
 * two columns (each control is a subgrid of them, so every name lines up);
 * a slider runs the full width under its name and value, and a wide control
 * (a curve, the photos, a gradient's stops, segments with long names) under
 * its name. In a form narrower than 304 px (a bar, a phone) only numbers,
 * switches and colors stay beside their name, and a color goes under it
 * where the two don't fit in one line whole. In one narrower still (240 px:
 * the column at its narrowest) a slider's number stands beside the slider.
 */
export function PropControl({
  id,
  spec,
  value,
  onChange,
  short,
  aside,
  ref,
  values,
  track,
  without,
  onNameTwice,
}: PropControlProps) {
  const t = useT();
  const held = useHeldName(without, t(spec.label));
  // Segments with long names need the form's width to stay on one line.
  const under =
    UNDER.has(spec.type) ||
    (spec.type === 'text' &&
      (spec.placeholder?.length ?? 0) > SAMPLE_BESIDE_LIMIT) ||
    (spec.type === 'select' &&
      !spec.search &&
      isSegmented(spec, value) &&
      letters(spec.options) > SEGMENT_BESIDE_LIMIT);
  const span = under
    ? 'col-span-2'
    : !BESIDE.has(spec.type) && 'col-span-2 @min-[304px]:col-span-1';
  // The names shown are short in a group that says the rest; read, whole.
  const whole = short ? t(spec.label) : undefined;
  const label = (
    <span
      className={cn(
        'flex min-h-5 items-center gap-1.5 pointer-coarse:min-h-9',
        span,
      )}
    >
      <label
        {...held}
        htmlFor={id}
        onDoubleClick={onNameTwice}
        className={cn(
          'min-w-0 text-xs font-medium whitespace-nowrap text-muted-foreground',
          without && HELD_CLASS,
        )}
      >
        {short ? t(short, undefined, 'color') : t(spec.label)}
      </label>
      {spec.hint ? (
        <HelpTip
          label={t('About {name}', { name: t(spec.label).toLowerCase() })}
        >
          <p>{t(spec.hint)}</p>
        </HelpTip>
      ) : null}
    </span>
  );

  // Its first line is the row `aside` stands in.
  const row =
    'relative col-span-2 grid grid-cols-subgrid grid-rows-[auto] items-center gap-y-1.5';
  if (spec.type === 'color') {
    return (
      <div
        ref={ref}
        className={cn(
          row,
          'flex flex-wrap gap-x-2 @min-[304px]:grid @min-[304px]:gap-x-4',
        )}
      >
        {label}
        <ColorControl
          id={id}
          spec={spec}
          value={String(value)}
          onChange={onChange}
          className="ml-auto @min-[304px]:ml-0"
        />
        {aside}
      </div>
    );
  }
  if (spec.type === 'boolean') {
    return (
      <div ref={ref} className={row}>
        {label}
        <Switch
          id={id}
          size="sm"
          checked={value === true}
          onCheckedChange={(checked) => onChange(checked)}
          className="justify-self-end"
        />
        {aside}
      </div>
    );
  }
  if (spec.type === 'number' && spec.slider) {
    return (
      <div
        ref={ref}
        className={cn(row, 'flex flex-wrap gap-x-2 @min-[240px]:grid')}
      >
        <div className="contents *:basis-full">{label}</div>
        <NumberControl
          id={id}
          spec={spec}
          value={Number(value)}
          onChange={onChange}
          label={whole}
          className="order-1 w-20 shrink-0 justify-self-end @min-[240px]:order-none"
        />
        <NumberSlider
          spec={spec}
          value={Number(value)}
          onChange={onChange}
          track={track}
        />
        {aside}
      </div>
    );
  }

  return (
    <div
      ref={ref}
      className={cn(
        row,
        // In the narrowest form a long name leaves a number too little: it
        // goes under it.
        spec.type === 'number' && 'flex flex-wrap gap-x-2 @min-[240px]:grid',
      )}
    >
      {label}
      <div
        className={cn(
          'grid min-w-0 grid-cols-1 gap-1.5',
          span,
          spec.type === 'number' &&
            'ml-auto w-24 @min-[240px]:ml-0 @min-[240px]:w-auto',
        )}
      >
        {spec.type === 'number' ? (
          <NumberControl
            id={id}
            spec={spec}
            value={Number(value)}
            onChange={onChange}
            label={whole}
          />
        ) : spec.type === 'select' && spec.preview === 'font' ? (
          <FontPicker
            id={id}
            label={t(spec.label)}
            value={String(value)}
            onChange={onChange}
          />
        ) : spec.type === 'select' && spec.search ? (
          <SearchSelect
            id={id}
            spec={spec}
            value={value as string | number}
            onChange={onChange}
          />
        ) : spec.type === 'select' ? (
          <SelectControl
            id={id}
            spec={spec}
            value={value as string | number}
            onChange={onChange}
            label={whole}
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
        ) : spec.type === 'stops' ? (
          <StopsControl
            id={id}
            value={Array.isArray(value) ? (value as ColorStop[]) : []}
            ends={endsOf(spec.ends, values)}
            between={spec.between && String(values?.[spec.between])}
            onChange={onChange}
          />
        ) : spec.type === 'colors' ? (
          <ColorsControl
            id={id}
            value={Array.isArray(value) ? (value as TableColor[]) : []}
            most={spec.most}
            onChange={onChange}
          />
        ) : spec.type === 'widths' ? (
          <WidthsControl
            id={id}
            value={Array.isArray(value) ? (value as WidthPoint[]) : []}
          />
        ) : spec.type === 'frames' ? (
          <FramesControl
            id={id}
            value={Array.isArray(value) ? (value as AnimationFrame[]) : []}
          />
        ) : spec.type === 'tracks' ? (
          <TracksControl
            id={id}
            value={Array.isArray(value) ? (value as TimelineTrack[]) : []}
          />
        ) : spec.type === 'appearance' ? (
          <AppearanceControl
            id={id}
            value={Array.isArray(value) ? (value as StoredEntry[]) : []}
          />
        ) : spec.type === 'effects' ? (
          <EffectsControl
            id={id}
            value={Array.isArray(value) ? (value as VectorEffect[]) : []}
          />
        ) : spec.type === 'mesh' ? (
          <MeshControl id={id} value={value as WarpMesh} />
        ) : spec.type === 'runs' ? (
          <RunsControl
            id={id}
            value={Array.isArray(value) ? (value as TextRun[]) : []}
          />
        ) : spec.type === 'paints' ? (
          <PaintsControl
            id={id}
            count={Array.isArray(value) ? value.length : 0}
            edges={!!spec.edges}
          />
        ) : spec.type === 'symbols' ? (
          <SymbolsControl
            id={id}
            count={Array.isArray(value) ? value.length : 0}
          />
        ) : spec.type === 'colorPoints' ? (
          <ColorPointsControl
            id={id}
            count={Array.isArray(value) ? value.length : 0}
          />
        ) : spec.type === 'colorMesh' ? (
          <MeshControl id={id} value={value as WarpMesh} />
        ) : spec.type === 'pins' ? (
          <PinsControl
            id={id}
            value={Array.isArray(value) ? (value as FieldPin[]) : []}
          />
        ) : spec.type === 'asset' ? (
          <AssetControl id={id} />
        ) : spec.type === 'area' ? (
          <AreaControl id={id} value={value} />
        ) : spec.type === 'landmarks' ? (
          <LandmarksControl
            id={id}
            found={Array.isArray(value) && value.length > 0}
          />
        ) : spec.type === 'laid' ? (
          <LaidControl id={id} />
        ) : spec.type === 'lens' ? (
          <LensControl
            id={id}
            lens={(value as { name?: string } | null)?.name ?? null}
          />
        ) : spec.type === 'flat' ? (
          <output
            id={id}
            className="text-xs text-muted-foreground [overflow-wrap:anywhere]"
          >
            {(value as { name?: string } | null)?.name ?? t('None')}
          </output>
        ) : spec.type === 'placements' ? (
          <PlacementsControl
            id={id}
            count={Array.isArray(value) ? value.length : 0}
          />
        ) : spec.type === 'artboards' ? (
          <ArtboardsControl
            id={id}
            value={Array.isArray(value) ? (value as Artboard[]) : []}
          />
        ) : spec.type === 'path' ? (
          <PathControl
            id={id}
            value={Array.isArray(value) ? (value as PathData) : []}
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
      </div>
      {aside}
    </div>
  );
}
