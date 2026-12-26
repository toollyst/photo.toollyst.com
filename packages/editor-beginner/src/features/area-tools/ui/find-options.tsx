'use client';

import {
  cn,
  msg,
  type ReadThing,
  SettingRows,
  useFinding,
  useT,
  ValueRow,
} from '@photo/editor';
import {
  OBJECT_TAKES,
  type ObjectTake,
  PERSON_PARTS,
  type PersonPart,
  type PropSpec,
  type RangePreset,
} from '@photo/engine';
import { Skeleton } from '@photo/ui/components/skeleton';
import { Switch } from '@photo/ui/components/switch';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@photo/ui/components/toggle-group';
import { NumberInput } from '@photo/ui-fields';
import { useEffect, useId, useRef, useState } from 'react';
import { keysOf } from '../../../shared/lib/drag-on-stage';
import { PART_NAMES } from '../../../shared/lib/person-parts';
import { useFrame } from '../../../shared/lib/use-frame';
import { paint } from '../../../shared/model/painted';
import { BarChip, Swatch } from '../../../shared/ui/glass';
import {
  type Handle,
  HandleNumbers,
  HandleTrack,
} from '../../../shared/ui/handle-track';
import { FailedCard } from '../../../shared/ui/models-card';
import {
  pickDepth,
  pickPerson,
  pickReady,
  retake,
  useTakesOf,
} from '../model/find';
import {
  FIND_START,
  findValues,
  setFindValues,
  setPaintAhead,
  useFindValues,
  useLastPick,
  usePaintAhead,
} from '../model/find-values';
import { saysOf, useReadingOf } from '../model/reading';
import { useObjectDrag } from '../model/rub';
import { ObjectBrushSize } from './rub-options';

/** Whether what a press would select is painted before it: every tool that finds has it. */
function PaintSwitch() {
  const t = useT();
  const id = useId();
  const on = usePaintAhead((s) => s.on);
  return (
    <div className="flex min-h-8 items-center gap-2 pointer-coarse:min-h-11">
      <label
        htmlFor={id}
        className="flex-1 text-(length:--text-ui) whitespace-nowrap"
      >
        {t('Paint before you press')}
      </label>
      <Switch id={id} checked={on} onCheckedChange={setPaintAhead} />
    </div>
  );
}

const TAKES: Record<ObjectTake, string> = {
  part: msg('Part'),
  middle: msg('Middle'),
  whole: msg('Whole'),
};

/** How much of the thing pressed on last is selected. */
function ObjectOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const last = useLastPick(photoId, 'object');
  // While another is looked for, it is not that one's.
  const sought = useFinding(({ now }) => now?.thing === 'object');
  const pressed = last?.at && !sought ? last : null;
  const takes = useTakesOf(pressed);
  return (
    <ToggleGroup
      aria-label={t('How much of it')}
      variant="outline"
      size="sm"
      spacing={0}
      className="w-full"
      disabled={!pressed}
      value={pressed?.take ? [pressed.take] : []}
      onValueChange={(next) => {
        const take = OBJECT_TAKES.find((each) => each === next[0]);
        if (take) retake(photoId, take);
      }}
    >
      {OBJECT_TAKES.map((take) => (
        <ToggleGroupItem
          key={take}
          value={take}
          disabled={
            !pressed ||
            // About the same as another: that one stands for it.
            (!!takes && !takes.includes(take) && pressed.take !== take)
          }
          className="flex-auto text-xs whitespace-nowrap aria-pressed:bg-brand/10 aria-pressed:text-brand pointer-coarse:h-11"
        >
          {t(TAKES[take])}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

const CHIP =
  'h-8 shrink-0 border px-2 pointer-coarse:min-w-11 text-xs aria-pressed:border-brand/40 aria-pressed:bg-brand/10 aria-pressed:text-brand';

/** The people there are, to select by name, and the parts of them to take. */
function PeopleOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const frame = useFrame(photoId);
  const reading = useReadingOf(photoId, 'people');
  const { parts } = useFindValues(photoId, 'people');
  const last = useLastPick(photoId, 'people');
  const paints = usePaintAhead((s) => s.on);
  // What the list painted goes with it.
  useEffect(() => () => paint(null), []);

  /** Paints a person of the list (null: everyone) in the parts given. */
  const show = (
    person: number | null,
    shown: readonly PersonPart[] = parts,
  ) => {
    const answer = saysOf(photoId, 'people')?.kept;
    const painted = shown.filter((part) => part !== 'teeth');
    paint(
      paints && answer && painted.length
        ? {
            photoId,
            answer,
            what: { kind: 'people', person, parts: painted },
            size: frame,
          }
        : null,
    );
  };
  const hide = () => paint(null);
  const shows = (person: number | null, of?: readonly PersonPart[]) => ({
    onPointerEnter: () => show(person, of),
    onPointerLeave: hide,
    onFocus: () => show(person, of),
    onBlur: hide,
  });

  const toggle = (part: PersonPart) => {
    hide();
    const whole = part === 'person';
    const others = parts.filter((each) => each !== 'person' && each !== part);
    const next = whole
      ? []
      : parts.includes(part)
        ? others
        : PERSON_PARTS.filter((each) => each === part || others.includes(each));
    setFindValues(photoId, 'people', {
      parts: next.length ? next : ['person'],
    });
  };

  const people = reading?.people ?? [];
  return (
    <div className="grid grid-cols-1 gap-3">
      {!reading ? null : reading.state === 'reading' ? (
        <div className="flex gap-1" aria-hidden="true">
          <Skeleton className="h-8 w-20 pointer-coarse:h-11" />
          <Skeleton className="h-8 w-20 pointer-coarse:h-11" />
        </div>
      ) : reading.state === 'failed' ? (
        <FailedCard
          words={t('It couldn’t be found on this device.')}
          onAgain={() => saysOf(photoId, 'people')?.again()}
        />
      ) : people.length ? (
        <div
          role="toolbar"
          aria-label={t('People')}
          className="flex flex-wrap gap-1"
        >
          {people.map((_, person) => (
            <BarChip
              // biome-ignore lint/suspicious/noArrayIndexKey: their number is who they are here
              key={person}
              data-person={person + 1}
              pressed={last?.person === person}
              className={CHIP}
              {...shows(person)}
              onClick={(event) => {
                hide();
                void pickPerson(photoId, person, keysOf(event));
              }}
            >
              {t('Person {number}', { number: person + 1 })}
            </BarChip>
          ))}
          {people.length > 1 ? (
            <BarChip
              data-person="all"
              pressed={last?.person === null}
              className={CHIP}
              {...shows(null)}
              onClick={(event) => {
                hide();
                void pickPerson(photoId, null, keysOf(event));
              }}
            >
              {t('Everyone')}
            </BarChip>
          ) : null}
        </div>
      ) : (
        <p
          role="status"
          className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]"
        >
          {t(
            'No person was found. Press them with Object, or drag a box round them.',
          )}
        </p>
      )}
      <fieldset
        aria-label={t('Parts of them')}
        className="m-0 flex min-w-0 flex-wrap gap-1 border-0 p-0"
      >
        {PERSON_PARTS.map((part) => (
          <BarChip
            key={part}
            data-part={part}
            pressed={parts.includes(part)}
            className={CHIP}
            // Of whoever is selected: what it would be with this part alone.
            {...(last ? shows(last.person, [part]) : {})}
            onClick={() => toggle(part)}
          >
            {t(PART_NAMES[part])}
          </BarChip>
        ))}
      </fieldset>
    </div>
  );
}

const slider = (label: string, max: number, start: number): PropSpec =>
  ({
    type: 'number',
    label,
    min: 0,
    max,
    step: 1,
    slider: true,
    default: start,
  }) as PropSpec;

const TOLERANCE = slider(msg('Tolerance'), 255, FIND_START.color.tolerance);
const FUZZINESS = slider(
  msg('Reach of a ready color'),
  200,
  FIND_START.range.fuzziness,
);
const FADE = slider(msg('Softness'), 100, FIND_START.depth.feather);

const FAMILIES: { select: RangePreset; name: string; hue: number }[] = [
  { select: 'reds', name: msg('Reds'), hue: 0 },
  { select: 'yellows', name: msg('Yellows'), hue: 55 },
  { select: 'greens', name: msg('Greens'), hue: 125 },
  { select: 'cyans', name: msg('Cyans'), hue: 185 },
  { select: 'blues', name: msg('Blues'), hue: 225 },
  { select: 'magentas', name: msg('Magentas'), hue: 300 },
];
const TONES: { select: RangePreset; name: string }[] = [
  { select: 'highlights', name: msg('Highlights') },
  { select: 'midtones', name: msg('Midtones') },
  { select: 'shadows', name: msg('Shadows') },
  { select: 'luminance', name: msg('A range of light') },
  { select: 'skin', name: msg('Skin') },
];
const FAMILY = new Set<string>(FAMILIES.map(({ select }) => select));

/** Two ends of a range 0–100 on a track, and their numbers. */
function RangeTrack({
  of,
  low,
  high,
  names,
  band,
  onChange,
  onRelease,
}: {
  /** Names its handles. */
  of: string;
  low: number;
  high: number;
  names: readonly [low: string, high: string];
  /** What the track shows, as a class. */
  band: string;
  /** Under the hand. */
  onChange: (range: { low: number; high: number }) => void;
  /** Let go of, or moved by a key or typed; `done` false: the drag was called off. */
  onRelease?: (done: boolean) => void;
}) {
  const within = (value: number, least: number, most: number) =>
    Math.min(most, Math.max(least, Math.round(value)));
  const setLow = (value: number) =>
    onChange({ low: within(value, 0, high), high });
  const setHigh = (value: number) =>
    onChange({ low, high: within(value, low, 100) });
  const then = (set: (value: number) => void) => (value: number) => {
    set(value);
    onRelease?.(true);
  };
  const handles: Handle[] = [
    {
      key: `${of}-low`,
      label: names[0],
      at: low / 100,
      value: low,
      ends: [0, high],
      fill: 'fill-background',
      first: low > 50,
      onDrag: (at) => setLow(at * 100),
      onStep: (by) => then(setLow)(low + by),
      onPress: () => (done) => onRelease?.(done),
    },
    {
      key: `${of}-high`,
      label: names[1],
      at: high / 100,
      value: high,
      ends: [low, 100],
      fill: 'fill-foreground',
      first: high <= 50,
      onDrag: (at) => setHigh(at * 100),
      onStep: (by) => then(setHigh)(high + by),
      onPress: () => (done) => onRelease?.(done),
    },
  ];
  return (
    <div className="grid grid-cols-1 gap-1.5 px-1.5">
      <div aria-hidden="true" className={cn('h-2 rounded-full', band)} />
      <HandleTrack handles={handles} />
      <HandleNumbers>
        <NumberInput
          label={names[0]}
          value={low}
          min={0}
          max={high}
          onChange={then(setLow)}
          className="[&>input]:pointer-coarse:h-11"
        />
        <NumberInput
          label={names[1]}
          value={high}
          min={low}
          max={100}
          onChange={then(setHigh)}
          className="[&>input]:pointer-coarse:h-11"
        />
      </HandleNumbers>
    </div>
  );
}

/** How near the color picked, joined or everywhere; and the ready colors, a press each. */
function ColorOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const id = useId();
  const color = useFindValues(photoId, 'color');
  const range = useFindValues(photoId, 'range');
  const last = useLastPick(photoId, 'range');
  const family = !!last && FAMILY.has(last.select);
  const row = (
    spec: PropSpec,
    kind: 'color' | 'range',
    field: string,
    value: number,
    start: number,
  ) => (
    <ValueRow
      id={`${id}-${field}`}
      field={field}
      spec={spec}
      value={value}
      changed={value === start ? undefined : 'value'}
      onChange={(next) => setFindValues(photoId, kind, { [field]: next })}
      onReset={() => setFindValues(photoId, kind, { [field]: start })}
    />
  );
  return (
    <div className="grid grid-cols-1 gap-3">
      <SettingRows>
        {row(TOLERANCE, 'color', 'tolerance', color.tolerance, 32)}
      </SettingRows>
      <div className="flex min-h-8 items-center gap-2 pointer-coarse:min-h-11">
        <label
          htmlFor={`${id}-joined`}
          className="flex-1 text-(length:--text-ui) whitespace-nowrap"
        >
          {t('Only what is joined')}
        </label>
        <Switch
          id={`${id}-joined`}
          checked={color.contiguous}
          onCheckedChange={(contiguous) =>
            setFindValues(photoId, 'color', { contiguous })
          }
        />
      </div>
      <fieldset
        aria-label={t('Ready colors')}
        className="m-0 grid min-w-0 grid-cols-1 gap-2 border-0 border-t p-0 pt-3"
      >
        <div className="flex gap-1.5">
          {FAMILIES.map(({ select, name, hue }) => (
            <Swatch
              key={select}
              paint={`hsl(${hue} 85% 50%)`}
              label={t(name)}
              selected={last?.select === select}
              onClick={(event) =>
                void pickReady(photoId, select, keysOf(event))
              }
            />
          ))}
        </div>
        <div className="flex flex-wrap gap-1">
          {TONES.map(({ select, name }) => (
            <BarChip
              key={select}
              data-ready={select}
              pressed={last?.select === select}
              className={CHIP}
              onClick={(event) =>
                void pickReady(photoId, select, keysOf(event))
              }
            >
              {t(name)}
            </BarChip>
          ))}
        </div>
        {last?.select === 'luminance' ? (
          <RangeTrack
            of="light"
            low={range.low}
            high={range.high}
            names={[t('Darkest'), t('Lightest')]}
            band="bg-linear-to-r from-black to-white ring-1 ring-border"
            onChange={(next) => setFindValues(photoId, 'range', next)}
          />
        ) : null}
        {/* A family of colors is all of it: there is no reach to set. */}
        <div
          inert={family}
          className={cn('transition-opacity', family && 'opacity-50')}
        >
          <SettingRows>
            {row(FUZZINESS, 'range', 'fuzziness', range.fuzziness, 40)}
          </SettingRows>
        </div>
      </fieldset>
    </div>
  );
}

/** From how near to how far, and how softly it ends. */
function DepthOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const id = useId();
  const frame = useFrame(photoId);
  const set = useFindValues(photoId, 'depth');
  const paints = usePaintAhead((s) => s.on);
  /** Under the hand: set once it is let go of. */
  const [dragged, setDragged] = useState<{ low: number; high: number } | null>(
    null,
  );
  const { near, far } = dragged
    ? { near: dragged.low, far: dragged.high }
    : set;
  useEffect(() => () => paint(null), []);

  const reading = useReadingOf(photoId, 'depth');
  const under = useRef<{ low: number; high: number } | null>(null);
  const change = (range: { low: number; high: number }) => {
    under.current = range;
    setDragged(range);
    const answer = saysOf(photoId, 'depth')?.kept;
    if (!paints || !answer) return;
    const { feather } = findValues(photoId, 'depth');
    paint({
      photoId,
      answer,
      what: { kind: 'depth', near: range.low, far: range.high, feather },
      size: frame,
    });
  };
  const release = (done: boolean) => {
    const range = under.current;
    under.current = null;
    paint(null);
    setDragged(null);
    if (!range || !done) return;
    // Of a depth picked last it is another range; else one is picked with it.
    const { low: near, high: far } = range;
    if (!setFindValues(photoId, 'depth', { near, far })) {
      void pickDepth(photoId);
    }
  };
  return (
    <div className="grid grid-cols-1 gap-3">
      {reading?.state === 'failed' ? (
        <FailedCard
          words={t('It couldn’t be found on this device.')}
          onAgain={() => saysOf(photoId, 'depth')?.again()}
        />
      ) : null}
      <RangeTrack
        of="depth"
        low={near}
        high={far}
        names={[t('Nearest'), t('Farthest')]}
        band="bg-linear-to-r from-foreground to-foreground/10"
        onChange={change}
        onRelease={release}
      />
      <SettingRows>
        <ValueRow
          id={`${id}-feather`}
          field="feather"
          spec={FADE}
          value={set.feather}
          changed={set.feather === FADE.default ? undefined : 'value'}
          onChange={(feather) =>
            setFindValues(photoId, 'depth', { feather: feather as number })
          }
          onReset={() =>
            setFindValues(photoId, 'depth', {
              feather: FIND_START.depth.feather,
            })
          }
        />
      </SettingRows>
    </div>
  );
}

/** What is a tool's own of those that find, then the paint's switch. */
export function FindOptions({
  photoId,
  thing,
}: {
  photoId: string;
  thing: ReadThing;
}) {
  const paints = useObjectDrag((s) => s.paints);
  return (
    <>
      {thing === 'object' ? (
        paints ? (
          <ObjectBrushSize photoId={photoId} />
        ) : (
          <ObjectOptions photoId={photoId} />
        )
      ) : null}
      {thing === 'people' ? <PeopleOptions photoId={photoId} /> : null}
      {thing === 'color' ? <ColorOptions photoId={photoId} /> : null}
      {thing === 'depth' ? <DepthOptions photoId={photoId} /> : null}
      {thing === 'object' && paints ? null : <PaintSwitch />}
    </>
  );
}
