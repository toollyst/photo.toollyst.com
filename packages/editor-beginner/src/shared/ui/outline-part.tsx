'use client';

import type { Step } from '@photo/doc';
import { layerFrame, msg, type Photo, toolOf, useT } from '@photo/editor';
import {
  isVariableWidth,
  type PathData,
  type WidthPoint,
  type WidthProfile,
} from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { ArrowLeftRightIcon, ChevronDownIcon } from 'lucide-react';
import { useId } from 'react';
import { pressTool } from '../lib/photo-layers';
import { useSteady } from '../lib/use/use-steady';
import { selectedLayer } from '../model/layer-values';
import { ColorPicks } from './color/paint-colors';
import { BarChip, BarTile } from './glass';
import { LineBrush } from './line-brush';
import { ValueLine } from './px-slider';
import { Says } from './ways';

/** The tool that changes a line's width on the photo. */
export const WIDTH_TOOL = 'line-width';

/** What the part shows of an outline's values: the form leaves them out. */
export const OUTLINE_KEYS = [
  'strokeWidth',
  'stroke',
  'dash',
  'cap',
  'join',
  'strokeAlign',
  'widthProfile',
  'widthPoints',
  'arrowStart',
  'arrowEnd',
  'arrowSize',
  'arrowEndSize',
  'brushType',
] as const;

/** An outline as it is first put on, seen on most photos: % of the shorter side. */
const FIRST = { strokeWidth: 1, stroke: '#ffffff' };
/** As thick as it goes by the slider, % of the shorter side; any more is typed. */
const MOST = 100;

type Glyph = { value: string; name: string; d: string; filled?: boolean };

/** Small pictures of what each does to a line, 20 × 20. */
export const STYLES: readonly Glyph[] = [
  { value: 'solid', name: msg('Solid'), d: 'M2 10h16' },
  { value: 'dashed', name: msg('Dashed'), d: 'M2 10h4M8 10h4M14 10h4' },
  { value: 'dotted', name: msg('Dotted'), d: 'M3 10h0M8 10h0M13 10h0M18 10h0' },
  { value: 'custom', name: msg('Custom dashes'), d: 'M2 10h7M12 10h1M16 10h2' },
];
export const ENDS: readonly Glyph[] = [
  { value: 'butt', name: msg('Flat ends'), d: 'M10 4v12M10 6h8M10 14h8' },
  {
    value: 'round',
    name: msg('Round ends'),
    d: 'M18 6h-8a4 4 0 0 0 0 8h8M10 10h8',
  },
  { value: 'square', name: msg('Square ends'), d: 'M18 6H5v8h13M10 10h8' },
];
export const CORNERS: readonly Glyph[] = [
  { value: 'miter', name: msg('Sharp corners'), d: 'M4 17V4h13' },
  { value: 'round', name: msg('Round corners'), d: 'M4 17v-6a7 7 0 0 1 7-7h6' },
  { value: 'bevel', name: msg('Beveled corners'), d: 'M4 17v-7l6-6h7' },
];
export const PLACES: readonly Glyph[] = [
  {
    value: 'center',
    name: msg('Over the edge'),
    d: 'M4 4h12v12H4zM7 7h6v6H7z',
  },
  {
    value: 'inside',
    name: msg('Inside the edge'),
    d: 'M4 4h12v12H4zM9 9h2v2H9z',
  },
  {
    value: 'outside',
    name: msg('Outside the edge'),
    d: 'M2 2h16v16H2zM7 7h6v6H7z',
  },
];
export const PROFILES: readonly Glyph[] = [
  { value: 'uniform', name: msg('Uniform'), d: 'M2 8h16v4H2z', filled: true },
  {
    value: 'lens',
    name: msg('Thin at both ends'),
    d: 'M2 10Q10 3 18 10Q10 17 2 10z',
    filled: true,
  },
  {
    value: 'taper-start',
    name: msg('Thin at the start'),
    d: 'M2 10L18 6v8z',
    filled: true,
  },
  {
    value: 'taper-end',
    name: msg('Thin at the end'),
    d: 'M18 10L2 6v8z',
    filled: true,
  },
  {
    value: 'pinch',
    name: msg('Thin in the middle'),
    d: 'M2 6Q10 10 18 6v8Q10 10 2 14z',
    filled: true,
  },
];
const ARROWS: readonly Glyph[] = [
  { value: 'none', name: msg('None'), d: 'M3 10h14' },
  {
    value: 'triangle',
    name: msg('Triangle'),
    d: 'M3 10h8M11 5l7 5-7 5z',
  },
  { value: 'open', name: msg('Open arrow'), d: 'M3 10h14M12 5l5 5-5 5' },
  {
    value: 'circle',
    name: msg('Circle'),
    d: 'M3 10h7M10 10a4 4 0 1 0 8 0a4 4 0 1 0-8 0z',
  },
  { value: 'square', name: msg('Square'), d: 'M3 10h7M10 6h8v8h-8z' },
  { value: 'bar', name: msg('Bar'), d: 'M3 10h14M17 5v10' },
];

const Picture = ({
  glyph: { d, filled },
  back = false,
}: {
  glyph: Glyph;
  /** Turned the other way: at the start of a line. */
  back?: boolean;
}) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 20 20"
    className={
      filled
        ? 'size-5 fill-current stroke-none'
        : 'size-5 fill-none stroke-current stroke-[1.75] [stroke-linecap:round] [stroke-linejoin:round]'
    }
  >
    <path d={d} transform={back ? 'matrix(-1 0 0 1 20 0)' : undefined} />
  </svg>
);

type PicksProps = {
  name: string;
  glyphs: readonly Glyph[];
  value: string;
  disabled?: boolean;
  onPick: (value: string) => void;
};

/** A row of pictures under one name, one of them picked. */
export function Picks({ name, glyphs, value, disabled, onPick }: PicksProps) {
  const pick = useSteady(onPick);
  return (
    <PicksRow
      name={name}
      glyphs={glyphs}
      value={value}
      disabled={disabled}
      onPick={pick}
    />
  );
}

function PicksRow({
  name,
  glyphs,
  value,
  disabled = false,
  onPick,
}: PicksProps) {
  const t = useT();
  return (
    <div className="flex min-h-9 items-center justify-between gap-2">
      <span className="text-(length:--text-ui) whitespace-nowrap">
        {t(name)}
      </span>
      <div role="toolbar" aria-label={t(name)} className="flex">
        {glyphs.map((glyph) => (
          <BarTile
            key={glyph.value}
            data-pick={glyph.value}
            label={t(glyph.name)}
            pressed={glyph.value === value}
            disabled={disabled}
            onClick={() => onPick(glyph.value)}
            icon={<Picture glyph={glyph} />}
            className="size-9 shrink-0 pointer-coarse:size-11"
          />
        ))}
      </div>
    </div>
  );
}

/** What a line ends in, at its start or its end. */
function Arrow({
  name,
  value,
  back = false,
  onPick,
}: {
  name: string;
  value: string;
  back?: boolean;
  onPick: (value: string) => void;
}) {
  const t = useT();
  const now = ARROWS.find((each) => each.value === value) ?? ARROWS[0];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <BarChip
            aria-label={`${t(name)}: ${t(now.name)}`}
            className="flex-1 justify-between bg-accent px-2"
          />
        }
      >
        <Picture glyph={now} back={back} />
        <ChevronDownIcon className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-max">
        <DropdownMenuRadioGroup
          value={now.value}
          onValueChange={(next) => onPick(String(next))}
        >
          {ARROWS.map((glyph) => (
            <DropdownMenuRadioItem
              key={glyph.value}
              value={glyph.value}
              closeOnClick
              className="pointer-coarse:min-h-11"
            >
              <Picture glyph={glyph} back={back} />
              {t(glyph.name)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Whether an outline has ends for arrowheads, and corners to turn. */
function linesIn(step: Step, values: Record<string, unknown>) {
  if (step.toolId !== 'layer:path') {
    const line = values.shape === 'line';
    return { open: line, corners: !line };
  }
  const path = (values.path ?? []) as PathData;
  return {
    open: path.some(({ closed }) => !closed),
    corners: path.some(({ closed, points }) => closed || points.length > 2),
    closed: path.some(({ closed }) => closed),
  };
}

/**
 * The outline of a shape or a path: its color and width, how it is drawn,
 * its ends, and how its width changes along it. What a line whose width
 * changes can't have is off, and says why.
 */
export function OutlinePart({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const id = useId();
  const layer = selectedLayer(photo, step);
  const { values, set } = layer;
  const width = Number(values.strokeWidth) || 0;
  // A line is its outline: there is nothing to turn off.
  const always = values.shape === 'line';
  const frame = layerFrame(photo);
  const short = Math.min(frame.width, frame.height);
  const most = Math.max(2, Math.round((short * MOST) / 100));
  const span = Math.log(most);
  const { open, corners, closed = corners } = linesIn(step, values);
  const varies = isVariableWidth(
    (values.widthProfile ?? 'uniform') as WidthProfile,
    (values.widthPoints ?? []) as WidthPoint[],
  );
  const arrows = [values.arrowStart, values.arrowEnd].map((each) =>
    String(each ?? 'none'),
  );
  const by = toolOf(WIDTH_TOOL);
  return (
    <section
      aria-label={t('Outline')}
      data-outline
      className="grid grid-cols-1 gap-1.5"
    >
      {always ? null : (
        <BarChip
          pressed={width > 0}
          onClick={() => set(width > 0 ? { strokeWidth: 0 } : FIRST)}
          className="justify-self-start"
        >
          <span
            aria-hidden="true"
            className="size-3.5 rounded-full border-2 border-current"
          />
          {t('Outline')}
        </BarChip>
      )}
      {width > 0 || always ? (
        <>
          <div className="flex flex-wrap items-center gap-y-1.5">
            <ColorPicks
              photoId={photo.id}
              label={t('Outline color')}
              color={String(values.stroke)}
              place={{ stepId: step.id, at: 'stroke' }}
              onPick={(stroke) => set({ stroke })}
            />
          </div>
          <ValueLine
            id={`${id}-width`}
            name={t('Outline width')}
            unit="px"
            value={Math.max(1, Math.round((short * width) / 100))}
            least={1}
            most={most}
            toSlider={(px) => Math.log(px) / span}
            fromSlider={(at) => Math.round(Math.exp(at * span))}
            onChange={(px) => set({ strokeWidth: (100 * px) / short })}
            of={layer}
            keys={['strokeWidth']}
          />
          <Picks
            name={msg('Style')}
            glyphs={STYLES}
            value={varies ? 'solid' : String(values.dash)}
            disabled={varies}
            onPick={(dash) => set({ dash })}
          />
          {closed ? (
            <Picks
              name={msg('Position')}
              glyphs={PLACES}
              value={varies ? 'center' : String(values.strokeAlign)}
              disabled={varies}
              onPick={(strokeAlign) => set({ strokeAlign })}
            />
          ) : null}
          {open || values.dash !== 'solid' ? (
            <Picks
              name={msg('Ends')}
              glyphs={ENDS}
              value={String(values.cap)}
              onPick={(cap) => set({ cap })}
            />
          ) : null}
          {corners ? (
            <Picks
              name={msg('Corners')}
              glyphs={CORNERS}
              value={String(values.join)}
              onPick={(join) => set({ join })}
            />
          ) : null}
          {open ? (
            <div className="flex items-center gap-1.5">
              <Arrow
                name={msg('Start arrow')}
                value={arrows[0]}
                back
                onPick={(arrowStart) => set({ arrowStart })}
              />
              <BarTile
                label={t('Swap the ends')}
                onClick={() =>
                  set({
                    arrowStart: arrows[1],
                    arrowEnd: arrows[0],
                    ...(Number(values.arrowEndSize) > 0
                      ? {
                          arrowSize: values.arrowEndSize,
                          arrowEndSize: values.arrowSize,
                        }
                      : {}),
                  })
                }
                icon={<ArrowLeftRightIcon className="size-4" />}
                className="size-9 shrink-0 pointer-coarse:size-11"
              />
              <Arrow
                name={msg('End arrow')}
                value={arrows[1]}
                onPick={(arrowEnd) => set({ arrowEnd })}
              />
            </div>
          ) : null}
          {open && arrows.some((each) => each !== 'none') ? (
            <ValueLine
              id={`${id}-arrow`}
              name={t('Arrow size')}
              unit="%"
              value={Math.round(Number(values.arrowSize))}
              least={25}
              most={500}
              toSlider={(at) => (at - 25) / 475}
              fromSlider={(at) => Math.round(25 + at * 475)}
              onChange={(arrowSize) => set({ arrowSize, arrowEndSize: 0 })}
              of={layer}
              keys={['arrowSize', 'arrowEndSize']}
            />
          ) : null}
          <Picks
            name={msg('Width')}
            glyphs={PROFILES}
            value={String(values.widthProfile)}
            onPick={(widthProfile) => set({ widthProfile })}
          />
          {varies ? (
            <Says>
              {t('A line whose width changes is solid, and over the edge.')}
            </Says>
          ) : null}
          <LineBrush photo={photo} step={step} layer={layer} />
          {by ? (
            <Button
              variant="outline"
              data-line-width
              onClick={() => pressTool(photo.id, WIDTH_TOOL)}
              className="h-9 w-full justify-start gap-2 rounded-lg px-2.5 text-(length:--text-ui) font-normal pointer-coarse:h-11"
            >
              <by.icon className="size-4 text-muted-foreground" />
              {t(by.name)}
            </Button>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
