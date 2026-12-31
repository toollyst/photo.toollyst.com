'use client';

import { cn, useT } from '@photo/editor';
import {
  type Affine,
  copiedThrough,
  invertAffine,
  type Size,
  type Stroke,
} from '@photo/engine';
import { type CSSProperties, useId, useRef } from 'react';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { useBox } from '../../../shared/lib/use/use-box';
import { type Dot, fromOf, startOf, widthOf } from '../lib/marks';
import type { PickedStroke } from '../model/marks';

/** The way a stroke goes, in pixels of the picture. */
const wayOf = ({ points }: Stroke, { width, height }: Size) => {
  let d = '';
  for (let i = 0; i + 1 < points.length; i += 2) {
    d += `${i ? 'L' : 'M'}${points[i] * width} ${points[i + 1] * height}`;
  }
  return points.length === 2 ? `${d}h0` : d;
};

/** The edge of what a stroke is on: the line round it, white with a dark one on either side, dashed where it copies from. */
function Edge({
  d,
  width,
  px,
  by,
  dashed = false,
}: {
  d: string;
  width: number;
  /** One px of the screen, in pixels of the picture. */
  px: number;
  /** What it is the edge of is there, larger or turned. */
  by?: Affine;
  dashed?: boolean;
}) {
  const id = useId();
  const line = (wide: number, color: string) => (
    <path
      d={d}
      fill="none"
      stroke={color}
      strokeWidth={wide}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
  return (
    <g transform={by ? `matrix(${by.join(' ')})` : undefined}>
      <mask
        id={id}
        maskUnits="userSpaceOnUse"
        x="-100%"
        y="-100%"
        width="300%"
        height="300%"
      >
        {line(width + 3 * px, 'white')}
        {line(Math.max(0, width - px), 'black')}
      </mask>
      <g mask={`url(#${id})`}>
        {line(width + 3 * px, 'black')}
        {line(width + px * 1.5, dashed ? 'var(--brand)' : 'white')}
      </g>
    </g>
  );
}

const share = (at: XY, frame: Size) => ({
  left: `${(100 * at.x) / frame.width}%`,
  top: `${(100 * at.y) / frame.height}%`,
});

function DotMark({
  id,
  on,
  style,
}: {
  id: string;
  on: boolean;
  /** Where it is, when nothing else puts it there. */
  style?: CSSProperties;
}) {
  return (
    <span
      data-stroke-dot={id}
      style={style}
      className={cn(
        'size-2 rounded-full border border-white bg-black/60 shadow-[0_0_0_1px_rgb(0_0_0/0.4)]',
        style && 'absolute -translate-1/2',
        on && 'bg-brand',
      )}
    />
  );
}

/**
 * The marks of strokes on the photo: a dot for each painted before, and of
 * the one picked its edge, that of where it copies from, and a line between
 * the two. What they are over shows: only edges are drawn.
 */
export function StrokeMarks({
  frame,
  dots,
  picked,
  away,
  hands,
}: {
  frame: Size;
  dots: readonly Dot[];
  /** With where it copies from as it is moved now, along a plane, or on another photo. */
  picked:
    | ({ stepId: string; index: number } & Pick<
        PickedStroke,
        'stroke' | 'plane' | 'elsewhere'
      >)
    | null;
  /** The hand paints, or isn't over the photo. */
  away: boolean;
  /** With no tool in hand the marks are pressed themselves. */
  hands?: {
    pick: (dot: Dot) => void;
    drag: (event: React.PointerEvent<HTMLElement>) => void;
  };
}) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const size = useBox(box);
  const px = size?.width ? frame.width / size.width : 1;
  const stroke = picked?.stroke;
  const start = stroke && startOf(stroke, frame);
  const from = stroke && !picked.elsewhere && fromOf(stroke, frame);
  // Along a plane what it copies has another shape at each place.
  const go = from && !picked.plane ? copiedThrough(stroke, frame) : null;
  const back = go && invertAffine(go);
  const width = stroke ? widthOf(stroke, frame) : 0;
  const d = stroke ? wayOf(stroke, frame) : '';
  return (
    <div
      ref={box}
      aria-hidden={hands ? undefined : true}
      data-stroke-marks={away ? 'away' : dots.length}
      className={cn(
        'pointer-events-none absolute inset-0',
        away && 'invisible',
      )}
    >
      {stroke && start && size ? (
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${frame.width} ${frame.height}`}
          preserveAspectRatio="none"
          className="absolute inset-0 size-full overflow-visible"
        >
          <Edge d={d} width={width} px={px} />
          {from ? (
            <>
              <path
                d={`M${start.x} ${start.y}L${from.x} ${from.y}`}
                stroke="black"
                strokeOpacity={0.5}
                strokeWidth={3 * px}
              />
              <path
                d={`M${start.x} ${start.y}L${from.x} ${from.y}`}
                stroke="white"
                strokeWidth={1.25 * px}
                strokeDasharray={`${4 * px} ${3 * px}`}
              />
              {back ? (
                <Edge
                  d={d}
                  width={width}
                  // As thick on the screen however large that is.
                  px={px / Math.hypot(back[0], back[1])}
                  by={back}
                  dashed
                />
              ) : null}
            </>
          ) : null}
        </svg>
      ) : null}
      {dots.map((dot) => {
        const { stepId, index, at } = dot;
        const on = picked?.stepId === stepId && picked.index === index;
        const key = `${stepId} ${index}`;
        return hands ? (
          <button
            key={key}
            type="button"
            aria-label={t('Stroke {n}', { n: index + 1 })}
            aria-pressed={on}
            style={share(at, frame)}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => hands.pick(dot)}
            className="pointer-events-auto absolute grid size-5 -translate-1/2 cursor-pointer place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
          >
            <DotMark id={key} on={on} />
          </button>
        ) : (
          <DotMark key={key} id={key} on={on} style={share(at, frame)} />
        );
      })}
      {from ? (
        <span
          data-stroke-source
          style={share(from, frame)}
          onPointerDown={
            hands &&
            ((event) => {
              event.stopPropagation();
              hands.drag(event);
            })
          }
          className={cn(
            'absolute grid size-3 -translate-1/2 place-items-center rounded-full border-2 border-white bg-brand shadow-[0_0_0_1px_black]',
            hands &&
              'pointer-events-auto cursor-move touch-none before:absolute before:size-6 before:rounded-full pointer-coarse:before:size-11',
          )}
        />
      ) : null}
    </div>
  );
}
