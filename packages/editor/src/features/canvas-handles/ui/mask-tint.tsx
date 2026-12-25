'use client';

import {
  type Line,
  type Placement,
  placementAffine,
  type Rect,
  type Size,
  type Stroke,
} from '@photo/engine';
import { useId } from 'react';

type TintedMask =
  | { kind: 'rect' | 'ellipse'; value: Rect }
  | { kind: 'leaning'; value: Placement; shape: 'rect' | 'ellipse' }
  | { kind: 'linear'; value: Line }
  | { kind: 'brush'; value: Stroke[] };

type MaskTintProps = {
  mask: TintedMask;
  /** Soft edge, in % of the shorter side, as the engine blurs it. */
  feather: number;
  invert: boolean;
  /** The image the mask is on, in pixels. */
  image: Size;
};

/** A stroke as SVG, the way the engine paints it: round caps and joins. */
function StrokeShape({
  stroke,
  image,
  color,
}: {
  stroke: Stroke;
  image: Size;
  color: string;
}) {
  const { points } = stroke;
  const width = (stroke.size / 100) * Math.min(image.width, image.height);
  if (points.length === 2) {
    return (
      <circle
        cx={points[0] * image.width}
        cy={points[1] * image.height}
        r={width / 2}
        fill={color}
      />
    );
  }
  const d = points
    .map(
      (value, i) =>
        `${i % 2 ? '' : i ? 'L' : 'M'}${value * (i % 2 ? image.height : image.width)}`,
    )
    .join(' ');
  return (
    <path
      d={d}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

/**
 * Where a layer shows, tinted over the photo: the same shape, soft edge and
 * invert the engine uses, drawn as SVG so it follows every drag at once.
 */
export function MaskTint({ mask, feather, invert, image }: MaskTintProps) {
  const id = useId();
  const { width, height } = image;
  // Shown and hidden, as mask luminance: white shows the tint.
  const on = invert ? 'black' : 'white';
  const off = invert ? 'white' : 'black';
  // The engine blurs with sigma = shorter side × feather / 200.
  const sigma =
    mask.kind === 'linear' ? 0 : (Math.min(width, height) * feather) / 200;

  const shape = (() => {
    switch (mask.kind) {
      case 'rect':
      case 'ellipse': {
        const { x, y, width: w, height: h } = mask.value;
        return mask.kind === 'ellipse' ? (
          <ellipse
            cx={(x + w / 2) * width}
            cy={(y + h / 2) * height}
            rx={(w / 2) * width}
            ry={(h / 2) * height}
            fill={on}
          />
        ) : (
          <rect
            x={x * width}
            y={y * height}
            width={w * width}
            height={h * height}
            fill={on}
          />
        );
      }
      case 'leaning': {
        const transform = `matrix(${placementAffine(mask.value, image).join(' ')})`;
        return mask.shape === 'ellipse' ? (
          <ellipse
            cx={0.5}
            cy={0.5}
            rx={0.5}
            ry={0.5}
            transform={transform}
            fill={on}
          />
        ) : (
          <rect width={1} height={1} transform={transform} fill={on} />
        );
      }
      case 'linear':
        return <rect width={width} height={height} fill={`url(#${id}-g)`} />;
      case 'brush':
        return mask.value.map((stroke, i) => (
          <StrokeShape
            // Strokes are only ever added or cleared, so the index is stable.
            // biome-ignore lint/suspicious/noArrayIndexKey: see above
            key={i}
            stroke={stroke}
            image={image}
            color={stroke.erase ? off : on}
          />
        ));
    }
  })();

  return (
    <svg
      aria-hidden="true"
      data-testid="mask-tint"
      className="pointer-events-none absolute inset-0 size-full"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
    >
      <defs>
        {mask.kind === 'linear' ? (
          <linearGradient
            id={`${id}-g`}
            gradientUnits="userSpaceOnUse"
            x1={mask.value.x1 * width}
            y1={mask.value.y1 * height}
            x2={mask.value.x2 * width}
            y2={mask.value.y2 * height}
          >
            <stop offset="0" stopColor={on} />
            <stop offset="1" stopColor={off} />
          </linearGradient>
        ) : null}
        {sigma > 0 ? (
          <filter
            id={`${id}-f`}
            filterUnits="userSpaceOnUse"
            x={0}
            y={0}
            width={width}
            height={height}
          >
            <feGaussianBlur stdDeviation={sigma} edgeMode="duplicate" />
          </filter>
        ) : null}
        <mask
          id={`${id}-m`}
          maskUnits="userSpaceOnUse"
          x={0}
          y={0}
          width={width}
          height={height}
        >
          <rect width={width} height={height} fill={off} />
          <g filter={sigma > 0 ? `url(#${id}-f)` : undefined}>{shape}</g>
        </mask>
      </defs>
      <rect
        width={width}
        height={height}
        mask={`url(#${id}-m)`}
        className="fill-brand/45"
      />
    </svg>
  );
}
