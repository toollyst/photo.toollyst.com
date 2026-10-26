import { Image, Link } from '@photo/editor/host';
import { type Locale, localePath, type Translate } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import type { CSSProperties, ReactNode } from 'react';

import { finalImage, type Sample, samplePath } from '../../../entities/sample';

/**
 * How many rows the wall has; each has every sample, from a different one.
 * Tilted 7°, the rows must span a band of width × sin 7° + height × cos 7°
 * across the section: six rows of a computer's cards (262.5 px tall, 30 px
 * apart, 1755 px) cover a 1048 px screen up to a 5800 px window, and a run
 * of 22 samples (238 px each) covers it along up to a 4300 px one.
 */
const ROWS = 6;

/** The cards' coloured shadows and slight tilts, one after another. */
const SHADOWS = [
  'shadow-pop-lg pop-cast-violet',
  'shadow-pop-lg pop-cast-sky',
  'shadow-pop-lg pop-cast-mint',
  'shadow-pop-lg pop-cast-tang',
];
const TILT = [-2, 1.5, -1, 2, 1.5, -2, 1, -1.5];

/**
 * The rows drift sideways, each its own way, and stop only while a picture
 * is under the mouse or in the keyboard's focus, so it can be picked (the
 * last words over them let them drift on); with less motion they stand still.
 */
const WALL_CSS = `
@keyframes site-wall-drift { to { transform: translateX(-50%); } }
.site-wall-row {
  animation: site-wall-drift var(--drift) linear infinite;
  animation-direction: var(--way);
}
.site-wall:has(.site-wall-row a:hover, .site-wall-row a:focus-visible) .site-wall-row {
  animation-play-state: paused;
}
@media (prefers-reduced-motion: reduce) {
  .site-wall-row { animation: none; }
}
`;

/** Row `row` of the wall: every sample, starting further along each row. */
const rowOf = (samples: readonly Sample[], row: number) => {
  const from = (row * 8) % samples.length;
  return [...samples.slice(from), ...samples.slice(0, from)];
};

/**
 * The page's end (the design canvas, 930): every finished sample on tilted
 * rows that drift over the night, each a way to its replay, with the last
 * words over it (the parent's `children`). Each row is there twice in a run
 * so the drift never shows its end. A reader gets the first row's first
 * run, every sample once; the rest is only for the eye.
 */
export function SampleWall({
  t,
  locale,
  samples,
  children,
  className,
}: {
  t: Translate;
  locale: Locale;
  samples: readonly Sample[];
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'site-wall relative isolate overflow-hidden bg-pop-night text-pop-night-text',
        className,
      )}
    >
      <style>{WALL_CSS}</style>
      <div
        data-bleed
        className="absolute -inset-x-2/5 -inset-y-32 -z-10 grid -rotate-7 content-center gap-6 lg:-inset-x-1/5 lg:gap-7.5"
      >
        {Array.from({ length: ROWS }, (_, row) => (
          <ul
            // biome-ignore lint/suspicious/noArrayIndexKey: the rows are fixed
            key={row}
            className="site-wall-row flex w-max gap-5 lg:gap-7"
            style={
              {
                '--drift': `${70 + row * 12}s`,
                '--way': row % 2 ? 'reverse' : 'normal',
              } as CSSProperties
            }
          >
            {[0, 1].map((copy) =>
              rowOf(samples, row).map((sample, at) => (
                <li
                  key={`${copy}-${sample.id}`}
                  aria-hidden={row > 0 || copy > 0 || undefined}
                  style={{ rotate: `${TILT[(at + row) % TILT.length]}deg` }}
                >
                  <Link
                    href={localePath(locale, samplePath(sample))}
                    tabIndex={row > 0 || copy > 0 ? -1 : undefined}
                    aria-label={t(sample.title)}
                    className={cn(
                      'relative block aspect-4/5 w-37.5 overflow-hidden rounded-pop-md border-3 border-pop-night-text outline-none focus-visible:ring-3 focus-visible:ring-pop-lemon sm:w-45 lg:w-52.5',
                      SHADOWS[(at + row) % SHADOWS.length],
                    )}
                  >
                    <Image
                      src={finalImage(sample)}
                      alt=""
                      fill
                      unoptimized
                      className="object-cover"
                    />
                  </Link>
                </li>
              )),
            )}
          </ul>
        ))}
      </div>
      <div className="pointer-events-none mx-auto grid max-w-310 place-items-center px-4 py-18 *:pointer-events-auto sm:px-8 sm:py-16">
        {children}
      </div>
    </div>
  );
}
