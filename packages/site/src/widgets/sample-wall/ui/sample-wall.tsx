import { Image, Link } from '@photo/editor/host';
import { type Locale, localePath, type Translate } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import type { CSSProperties, ReactNode } from 'react';

import { finalImage, type Sample, samplePath } from '../../../entities/sample';

/**
 * The widest window the wall covers: a 5120 px ultrawide. Tilted 7°, the
 * rows must span a band of width × sin 7° + height × cos 7° across the
 * section (1664 px for a 1048 px screen there): six rows of a computer's
 * cards (262.5 px tall, 30 px apart) are 1725 px.
 */
const WIDEST = 5120;
const ROWS = 6;
/** A computer's card and the gap after it, along a row. */
const PITCH = 210 + 28;
/**
 * The cards in a run of a row, the samples over again as needed: a run
 * must reach past the widest window's corners, tilted, from the rows' start
 * a fifth of it out (about 1.2 times its width), wherever the drift is.
 */
const RUN = Math.ceil((WIDEST * 1.25) / PITCH);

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

/** A run of row `row`: the samples in turn, starting further along each row. */
const rowOf = (samples: readonly Sample[], row: number) =>
  Array.from(
    { length: Math.max(RUN, samples.length) },
    (_, at) => samples[(row * 8 + at) % samples.length] as Sample,
  );

/**
 * The page's end (the design canvas, 930): every finished sample on tilted
 * rows that drift over the night, each a way to its replay, with the last
 * words over it (the parent's `children`). Each row's run is there twice so
 * the drift never shows its end. A reader gets the first row's first run's
 * first turn, every sample once; the rest is only for the eye.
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
              rowOf(samples, row).map((sample, at) => {
                const eye = row > 0 || copy > 0 || at >= samples.length;
                return (
                  <li
                    // biome-ignore lint/suspicious/noArrayIndexKey: a run's places are fixed, a sample may come twice
                    key={`${copy}-${at}`}
                    aria-hidden={eye || undefined}
                    style={{ rotate: `${TILT[(at + row) % TILT.length]}deg` }}
                  >
                    <Link
                      href={localePath(locale, samplePath(sample))}
                      tabIndex={eye ? -1 : undefined}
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
                );
              }),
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
