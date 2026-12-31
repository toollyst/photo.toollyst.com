'use client';

import { cn } from '@photo/editor';
import { memo } from 'react';

import {
  areaPath,
  CHANNELS,
  type Channel,
  heightFor,
  lowest,
  TALL,
} from '../../lib/histogram';

type Channels = Readonly<Record<Channel, ArrayLike<number>>>;

const INK: Record<Channel, string> = {
  red: 'var(--histogram-red)',
  green: 'var(--histogram-green)',
  blue: 'var(--histogram-blue)',
};

/**
 * The color of channels together, from each one's own: yellow, magenta and
 * cyan lie halfway round the hues between two, lighter than either as light
 * adds up, and all three have none.
 */
export function inkOf(channels: readonly Channel[]): string {
  const [one, other] = channels.map((channel) => INK[channel]);
  if (channels.length > 2) return 'var(--foreground)';
  return other
    ? `oklch(from color-mix(in oklch, ${one}, ${other}) calc(l + 0.1) c h)`
    : one;
}

/** What is drawn, one over another: each channel, two together, then all three. */
const LAYERS: readonly { of: readonly Channel[]; fill: string }[] = [
  ...CHANNELS.map((channel) => ({ of: [channel], fill: inkOf([channel]) })),
  ...[
    ['red', 'green'],
    ['red', 'blue'],
    ['green', 'blue'],
  ].map((pair) => ({
    of: pair as Channel[],
    fill: inkOf(pair as Channel[]),
  })),
  { of: CHANNELS, fill: 'var(--muted-foreground)' },
];

function Drawing({
  shapes,
  className,
}: {
  shapes: readonly { key: string; path: string; fill: string }[];
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      data-histogram
      viewBox={`0 0 256 ${TALL}`}
      preserveAspectRatio="none"
      className={cn(
        'pointer-events-none absolute inset-0 size-full',
        className,
      )}
    >
      {shapes.map(({ key, path, fill }) => (
        <path key={key} d={path} style={{ fill }} data-ink={key} />
      ))}
    </svg>
  );
}

/**
 * Red, green and blue over one another, black on the left and white on the
 * right: gray where all three are, yellow, magenta or cyan where two.
 * `only`: one of them alone.
 */
export const ColorHistogram = memo(function ColorHistogram({
  channels,
  shown,
  only,
  className,
}: {
  channels: Channels;
  /** How many pixels were counted. */
  shown: number;
  only?: Channel;
  className?: string;
}) {
  const drawn = only
    ? LAYERS.filter(({ of }) => of.length === 1 && of[0] === only)
    : LAYERS;
  const height = heightFor(
    (only ? [only] : CHANNELS).map((channel) => channels[channel]),
    shown,
  );
  return (
    <Drawing
      className={className}
      shapes={drawn.map(({ of, fill }) => ({
        key: of.join(' '),
        path: areaPath(
          of.length > 1
            ? lowest(of.map((channel) => channels[channel]))
            : channels[of[0]],
          height,
        ),
        fill,
      }))}
    />
  );
});

/** How bright the picture is, in one color. */
export const BrightnessHistogram = memo(function BrightnessHistogram({
  luma,
  shown,
  className,
}: {
  luma: ArrayLike<number>;
  shown: number;
  className?: string;
}) {
  return (
    <Drawing
      className={className}
      shapes={[
        {
          key: 'luma',
          path: areaPath(luma, heightFor([luma], shown)),
          fill: 'var(--muted-foreground)',
        },
      ]}
    />
  );
});
