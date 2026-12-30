'use client';

import { useT } from '@photo/editor';
import {
  type MeanColor,
  onVectorscope,
  SCOPE_REACH,
  type ScopeAsk,
  SKIN_ANGLE,
  SKIN_ASIDE,
} from '@photo/engine';
import { memo, useLayoutEffect, useRef } from 'react';

/*
 * A scope as the render worker drew it, what it is read against over it,
 * and where one color lies on it.
 */

const Picture = memo(function Picture({ picture }: { picture: ImageBitmap }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const { current } = canvas;
    if (!current) return;
    // The same size, it is cleared by hand: set again, it would flash.
    if (current.width !== picture.width || current.height !== picture.height) {
      current.width = picture.width;
      current.height = picture.height;
    }
    const context = current.getContext('2d');
    context?.clearRect(0, 0, picture.width, picture.height);
    context?.drawImage(picture, 0, 0);
  }, [picture]);
  return (
    <canvas
      ref={canvas}
      data-scope-picture
      className="absolute inset-0 size-full"
    />
  );
});

const FULL: readonly (readonly [
  letter: string,
  color: readonly [number, number, number],
])[] = [
  ['R', [1, 0, 0]],
  ['M', [1, 0, 1]],
  ['B', [0, 0, 1]],
  ['C', [0, 1, 1]],
  ['G', [0, 1, 0]],
  ['Y', [1, 1, 0]],
];

const wayTo = (angle: number, far: number) => {
  const turn = (angle * Math.PI) / 180;
  return `${50 + far * Math.cos(turn)} ${50 - far * Math.sin(turn)}`;
};
/** As far as a color can be, in % of the box. */
const EDGE = 50 * (0.5 / SCOPE_REACH);

/** Rings of how strong a color is, the six full ones and where they are at 75%, and the line all skin is near. */
const Round = memo(function Round({ near }: { near: boolean }) {
  const line =
    'fill-none stroke-foreground/25 [vector-effect:non-scaling-stroke]';
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      className="absolute inset-0 size-full"
    >
      <path
        data-skin-line
        d={`M50 50L${wayTo(SKIN_ANGLE - SKIN_ASIDE, EDGE)}A${EDGE} ${EDGE} 0 0 0 ${wayTo(SKIN_ANGLE + SKIN_ASIDE, EDGE)}Z`}
        className="fill-foreground/10"
      />
      <path
        d={`M50 50L${wayTo(SKIN_ANGLE, EDGE)}`}
        className="fill-none stroke-foreground/60 [vector-effect:non-scaling-stroke]"
      />
      {[0.25, 0.5, 0.75, 1].map((share) => (
        <circle key={share} cx={50} cy={50} r={EDGE * share} className={line} />
      ))}
      <path d={`M50 46V54M46 50H54`} className={line} />
      {near
        ? null
        : FULL.flatMap(([letter, color]) =>
            [255, 191].map((level) => {
              const [r, g, b] = color.map((each) => each * level);
              const { x, y } = onVectorscope(r, g, b);
              const [left, top] = [x * 100, y * 100];
              return (
                <g key={`${letter} ${level}`} data-target={letter}>
                  <rect
                    x={left - 2}
                    y={top - 2}
                    width={4}
                    height={4}
                    className="fill-none stroke-foreground/45 [vector-effect:non-scaling-stroke]"
                  />
                  {level === 255 ? null : (
                    <text
                      x={50 + (left - 50) * 0.84}
                      y={50 + (top - 50) * 0.84}
                      textAnchor="middle"
                      dominantBaseline="central"
                      className="fill-foreground/60 text-[5px]"
                    >
                      {letter}
                    </text>
                  )}
                </g>
              );
            }),
          )}
    </svg>
  );
});

/** Black, white, and the quarters between. */
const Levels = memo(function Levels({ parts }: { parts: number }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="absolute inset-0 size-full"
    >
      <path
        d={[
          ...[0.5, 25, 50, 75, 99.5].map((y) => `M0 ${y}H100`),
          ...Array.from(
            { length: parts - 1 },
            (_, i) => `M${((i + 1) / parts) * 100} 0V100`,
          ),
        ].join('')}
        className="fill-none stroke-foreground/20 [vector-effect:non-scaling-stroke]"
      />
    </svg>
  );
});

const lightOf = ([r, g, b]: readonly number[]) =>
  0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Where a color of the photo lies on a scope, 0–1 of it; `across`: where in the photo it is. */
export function placesOn(
  { kind, near }: ScopeAsk,
  { rgb }: Pick<MeanColor, 'rgb'>,
  across: number,
): { x: number; y: number }[] {
  if (kind === 'vectorscope') {
    const at = onVectorscope(...rgb, near);
    return [at];
  }
  const down = (level: number) => (255.5 - level) / 256;
  return kind === 'waveform'
    ? [{ x: across, y: down(lightOf(rgb)) }]
    : rgb.map((level, i) => ({ x: (i + across) / 3, y: down(level) }));
}

export type OnScope = { color: MeanColor; across: number };

/** The scope, what it is read against, and the color under the mouse on it. */
export function Scope({
  picture,
  kind: ask,
  under,
}: {
  picture: ImageBitmap | null;
  kind: ScopeAsk;
  under: OnScope | null;
}) {
  const t = useT();
  const round = ask.kind === 'vectorscope';
  const marks = under ? placesOn(ask, under.color, under.across) : [];
  return (
    <div
      role="img"
      aria-label={
        round
          ? t('Vectorscope')
          : ask.kind === 'waveform'
            ? t('Waveform')
            : t('RGB parade')
      }
      data-scope={ask.kind}
      className={
        round
          ? 'absolute inset-y-1 left-1/2 aspect-square -translate-x-1/2'
          : 'absolute inset-0'
      }
    >
      {round ? (
        <Round near={ask.near === true} />
      ) : (
        <Levels parts={ask.kind === 'parade' ? 3 : 1} />
      )}
      {picture ? <Picture picture={picture} /> : null}
      {marks.map(({ x, y }, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: a channel each
          key={i}
          data-scope-mark
          aria-hidden="true"
          style={{
            left: `${Math.min(1, Math.max(0, x)) * 100}%`,
            top: `${Math.min(1, Math.max(0, y)) * 100}%`,
          }}
          className="pointer-events-none absolute size-2 -translate-1/2 rounded-full border border-white shadow-[0_0_0_1px_rgb(0_0_0/0.7)]"
        />
      ))}
    </div>
  );
}
