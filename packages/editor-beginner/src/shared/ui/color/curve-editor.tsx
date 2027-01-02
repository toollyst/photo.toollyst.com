'use client';

import {
  CHANNEL_NAMES,
  CurveBox,
  CurveGraph,
  CurvePointFields,
  cn,
  msg,
  putDown,
  ResetButton,
  SettingRows,
  tablesBefore,
  toggleTool,
  useHeldTool,
  useT,
  ValueRow,
  withChannel,
} from '@photo/editor';
import {
  CURVE_CHANNELS,
  type CurveChannel,
  fieldSpec,
  isLinearCurve,
  type LevelCounts,
  LINEAR_POINTS,
  type PropSpec,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@photo/ui/components/toggle-group';
import { IconButton, NumberInput } from '@photo/ui-fields';
import { CrosshairIcon } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';

import { type Channel, movedBy } from '../../lib/histogram';
import { splitEnds, splitWithin } from '../../lib/splits';
import { useSeen } from '../../lib/use/use-seen';
import type { LayerValues } from '../../model/layer-values';
import { useLevels } from '../../model/stage/counting';
import {
  CURVE_LAYER,
  CURVE_PICK,
  type CurveValues,
  type CurveView,
  rangesTable,
  showCurve,
  splitsOf,
  useCurveView,
} from '../../model/stage/curve-view';
import { LayerRow } from '../layer-row';
import { type Handle, HandleNumbers, HandleTrack } from '../stage/handle-track';
import { ColorHistogram } from './histogram';

const VIEWS: readonly CurveView[] = [...CURVE_CHANNELS, 'ranges'];

const DOTS: Partial<Record<CurveView, string>> = {
  red: 'bg-histogram-red',
  green: 'bg-histogram-green',
  blue: 'bg-histogram-blue',
};

/** The ranges as Lightroom lists them, the brightest first. */
const RANGES = [
  {
    key: 'highlights',
    name: msg('Curve highlights'),
    short: msg('Highlights'),
  },
  { key: 'lights', name: msg('Curve lights'), short: msg('Lights') },
  { key: 'darks', name: msg('Curve darks'), short: msg('Darks') },
  { key: 'shadows', name: msg('Curve shadows'), short: msg('Shadows') },
] as const;
const SPLITS = [
  { key: 'splitShadows', name: msg('Shadows split') },
  { key: 'splitMidtones', name: msg('Midtones split') },
  { key: 'splitHighlights', name: msg('Highlights split') },
] as const;
const SPLIT_KEYS = SPLITS.map(({ key }) => key);

/** The values of Curves this shows, for a form beside it to leave out. */
export const CURVE_SHOWN: readonly string[] = [
  'curve',
  'refine',
  'free',
  ...RANGES.map(({ key }) => key),
  ...SPLIT_KEYS,
];

const rangeSpec = (key: string, label: string): PropSpec | null => {
  const tool = getTool(CURVE_LAYER);
  return tool
    ? ({ ...fieldSpec(tool, key), label, hint: undefined } as PropSpec)
    : null;
};

/**
 * The box as wide as the column, and as tall, but no taller than what is
 * seen of the column with the line over it (`--over`: what stays on top of
 * it as it scrolls).
 */
const BOX =
  'aspect-auto h-[min(100cqw,max(6rem,calc(100cqh-var(--over,0px)-3.25rem)))] pointer-coarse:h-[min(100cqw,max(6rem,calc(100cqh-var(--over,0px)-4rem)))]';

/** The line over the box: what it shows, and picking on the photo; `reset` in the room beside it. */
function Views({
  photoId,
  view,
  reset,
}: {
  photoId: string;
  view: CurveView;
  reset: ReactNode;
}) {
  const t = useT();
  const held = useHeldTool(photoId) === CURVE_PICK;
  return (
    <div className="@container relative grid">
      <div className="flex items-center gap-1.5">
        <ToggleGroup
          aria-label={t('What the curve shows')}
          variant="outline"
          size="sm"
          spacing={0}
          className="min-w-0 flex-1"
          value={[view]}
          onValueChange={(next) => {
            const picked = VIEWS.find((each) => each === next[0]);
            if (!picked) return;
            showCurve(picked);
            // The ranges have no point to pick.
            if (picked === 'ranges' && held) putDown(photoId);
          }}
        >
          {VIEWS.map((each) => {
            const name =
              each === 'ranges' ? t('Ranges') : t(CHANNEL_NAMES[each]);
            const dot = DOTS[each];
            return (
              <ToggleGroupItem
                key={each}
                value={each}
                aria-label={name}
                className="flex-auto gap-1 whitespace-nowrap group-data-[spacing=0]/toggle-group:px-1.5 aria-pressed:bg-brand/10 aria-pressed:text-brand pointer-coarse:h-11"
              >
                {dot ? (
                  <>
                    <span
                      aria-hidden="true"
                      className={cn('size-2 shrink-0 rounded-full', dot)}
                    />
                    <span className="hidden @min-[19rem]:inline">{name}</span>
                  </>
                ) : (
                  name
                )}
              </ToggleGroupItem>
            );
          })}
        </ToggleGroup>
        <IconButton
          label={t('Pick a tone on the photo')}
          icon={<CrosshairIcon />}
          aria-pressed={held}
          onClick={() => toggleTool(photoId, CURVE_PICK)}
          className="shrink-0 aria-pressed:bg-brand/10 aria-pressed:text-brand pointer-coarse:size-11"
        />
      </div>
      {reset}
    </div>
  );
}

/** A channel's points, over the tones as they reach them. */
function PointsView({
  of,
  channel,
  behind,
}: {
  of: LayerValues;
  channel: CurveChannel;
  behind: ReactNode;
}) {
  const { curve, free } = of.values as CurveValues;
  const { active, mark } = useCurveView();
  const onActive = (index: number | null) =>
    useCurveView.setState({ active: index });
  return (
    <>
      <CurveGraph
        value={curve}
        channel={channel}
        active={active}
        onActive={onActive}
        mark={mark}
        free={free}
        behind={behind}
        className={BOX}
        onChange={(next) => of.set({ curve: next })}
      />
      <CurvePointFields
        points={curve[channel]}
        active={active}
        onChange={(points) =>
          of.set({ curve: withChannel(curve, channel, points) })
        }
      />
    </>
  );
}

/** What a table (0–255 to 0–255) makes of a tone, 0–1, read between its levels. */
function heightIn(table: ArrayLike<number>, tone: number): number {
  const level = Math.min(254, Math.floor(tone * 255));
  const along = tone * 255 - level;
  return (table[level] * (1 - along) + table[level + 1] * along) / 255;
}

/** The four ranges of tones, what they make of each over the picture's, and where they part. */
function RangesView({ of, behind }: { of: LayerValues; behind: ReactNode }) {
  const t = useT();
  const values = of.values as CurveValues;
  const table = rangesTable(values);
  const splits = splitsOf(values);
  const put = (index: number, to: number) =>
    of.set({ [SPLITS[index].key]: splitWithin(splits, index, to) });
  const handles: Handle[] = SPLITS.map(({ key, name }, index) => ({
    key,
    label: t(name),
    at: splits[index] / 100,
    value: splits[index],
    ends: splitEnds(splits, index),
    fill: 'fill-muted-foreground',
    onDrag: (at) => put(index, at * 100),
    onStep: (by) => put(index, splits[index] + by),
  }));
  return (
    <>
      <div>
        <CurveBox
          label={t('Curve of the ranges')}
          behind={behind}
          className={BOX}
          lines={[
            {
              key: 'ranges',
              at: (x) => heightIn(table, x),
              className: 'stroke-foreground',
              strong: true,
            },
          ]}
        />
        <HandleTrack handles={handles} />
      </div>
      <HandleNumbers
        reset={
          SPLIT_KEYS.some(of.changed) ? (
            <ResetButton
              label={t('Reset where the ranges part')}
              onClick={() => of.reset(SPLIT_KEYS)}
            />
          ) : null
        }
      >
        {handles.map(({ key, label, value, ends }, index) => (
          <NumberInput
            key={key}
            label={label}
            value={value}
            min={ends[0]}
            max={ends[1]}
            unit="%"
            onChange={(to) => put(index, to)}
            className="pointer-coarse:[&_input]:h-11"
          />
        ))}
      </HandleNumbers>
      <SettingRows inset>
        {RANGES.map(({ key, name, short }) => {
          const spec = rangeSpec(key, name);
          return spec ? (
            <ValueRow
              key={key}
              id={`${of.photoId}-curve-${key}`}
              field={key}
              spec={spec}
              short={short}
              value={values[key]}
              changed={of.changed(key) ? 'value' : undefined}
              onChange={(next) => of.set({ [key]: next })}
              onReset={() => of.reset([key])}
            />
          ) : null;
        })}
      </SettingRows>
    </>
  );
}

/**
 * The tone curve, as wide as the column it is in: the points of all
 * channels or of one, or Lightroom's four ranges, one curve at a time,
 * over the histogram of what reaches it. The engine takes the ranges
 * first, then each color's points, then those of all of them, so behind a
 * channel's points the tones stand where what comes before puts them.
 */
export function CurveEditor({ of }: { of: LayerValues }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const seen = useSeen(box);
  const counts = useLevels(of.photoId, of.into, { on: seen });
  const { view } = useCurveView();
  const values = of.values as CurveValues;
  const { curve } = values;
  // The point picked is this photo's: gone for the next one's curve.
  // biome-ignore lint/correctness/useExhaustiveDependencies: with each photo
  useEffect(() => () => showCurve(useCurveView.getState().view), [of.photoId]);

  const before =
    view === 'ranges'
      ? null
      : tablesBefore(curve, view, rangesTable(values), values.free);
  const reaching = (levels: LevelCounts, channel: Channel) =>
    before ? movedBy(levels[channel], before[channel]) : levels[channel];
  const behind = counts ? (
    <ColorHistogram
      channels={{
        red: reaching(counts, 'red'),
        green: reaching(counts, 'green'),
        blue: reaching(counts, 'blue'),
      }}
      shown={counts.shown}
      only={view === 'rgb' || view === 'ranges' ? undefined : view}
      className="rounded-lg opacity-50"
    />
  ) : null;

  const ranges = RANGES.map(({ key }) => key);
  const straight = view === 'ranges' || isLinearCurve(curve[view]);
  const reset =
    view === 'ranges' ? (
      ranges.some(of.changed) ? (
        <ResetButton
          label={t('Reset the ranges')}
          onClick={() => of.reset(ranges)}
        />
      ) : null
    ) : straight ? null : (
      <ResetButton
        label={t('Reset the {channel} curve', {
          channel: t(CHANNEL_NAMES[view]),
        })}
        onClick={() => {
          useCurveView.setState({ active: null });
          of.set({ curve: withChannel(curve, view, LINEAR_POINTS) });
        }}
      />
    );

  return (
    <div ref={box} data-curve className="grid grid-cols-1 gap-2">
      <Views photoId={of.photoId} view={view} reset={reset} />
      <div className="[container-type:inline-size] grid grid-cols-1 gap-2">
        {view === 'ranges' ? (
          <RangesView of={of} behind={behind} />
        ) : (
          <PointsView of={of} channel={view} behind={behind} />
        )}
      </div>
      <SettingRows inset>
        <LayerRow of={of} toolId={CURVE_LAYER} field="refine" />
        <LayerRow of={of} toolId={CURVE_LAYER} field="free" />
      </SettingRows>
    </div>
  );
}
