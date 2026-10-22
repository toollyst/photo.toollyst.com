import { Image, Link } from '@photo/editor/host';
import { type Locale, localePath, type Translate } from '@photo/editor/i18n';
import type { CSSProperties, ReactNode } from 'react';

import { finalImage, type Sample, samplePath } from '../../../entities/sample';

/** How many rows the wall has; each has every sample, from a different one. */
const ROWS = 6;

/**
 * The rows drift sideways, each its own way, and stop under the mouse or
 * focus so a picture can be picked; with less motion they stand still.
 */
const WALL_CSS = `
@keyframes site-wall-drift { to { transform: translateX(-50%); } }
.site-wall-row {
  animation: site-wall-drift var(--drift) linear infinite;
  animation-direction: var(--way);
}
.site-wall:hover .site-wall-row,
.site-wall:focus-within .site-wall-row { animation-play-state: paused; }
@media (prefers-reduced-motion: reduce) {
  .site-wall-row { animation: none; }
}
`;

/** Row `row` of the wall: every sample, starting further along each row. */
const rowOf = (samples: readonly Sample[], row: number) => {
  const from = (row * 7) % samples.length;
  const turned = [...samples.slice(from), ...samples.slice(0, from)];
  // Every other row backwards, so a picture never sits by its neighbour above.
  return row % 2 ? turned.reverse() : turned;
};

/**
 * The page's end: every finished sample on a tilted wall that drifts, each a
 * way to its replay, with the last words over it (the parent's `children`).
 * Each row is there twice in a run so the drift never shows its end. A
 * reader gets the first row's first run, every sample once; the rest is
 * only for the eye.
 */
export function SampleWall({
  t,
  locale,
  samples,
  children,
}: {
  t: Translate;
  locale: Locale;
  samples: readonly Sample[];
  children: ReactNode;
}) {
  return (
    <div className="site-wall relative isolate grid min-h-[max(100svh,44rem)] place-items-center overflow-hidden">
      <style>{WALL_CSS}</style>
      <div className="absolute top-[-12%] left-[-30%] -z-10 w-[160%] [perspective:1600px]">
        <div className="grid gap-3 [transform:rotateX(28deg)_rotateZ(-12deg)] [transform-origin:50%_0] sm:gap-4.5">
          {Array.from({ length: ROWS }, (_, row) => (
            <ul
              // biome-ignore lint/suspicious/noArrayIndexKey: the rows are fixed
              key={row}
              className="site-wall-row flex w-max gap-3 sm:gap-4.5"
              style={
                {
                  '--drift': `${150 + row * 30}s`,
                  '--way': row % 2 ? 'reverse' : 'normal',
                  marginLeft: `${-row * 6}rem`,
                } as CSSProperties
              }
            >
              {[0, 1].map((copy) =>
                rowOf(samples, row).map((sample) => (
                  <li
                    key={`${copy}-${sample.id}`}
                    aria-hidden={row > 0 || copy > 0 || undefined}
                  >
                    <Link
                      href={localePath(locale, samplePath(sample))}
                      tabIndex={row > 0 || copy > 0 ? -1 : undefined}
                      aria-label={t(sample.title)}
                      className="group relative block h-48 overflow-hidden rounded-xl bg-muted outline-none ring-1 ring-foreground/10 focus-visible:ring-2 focus-visible:ring-ring sm:h-72 sm:rounded-2xl lg:h-60"
                      style={{
                        aspectRatio: `${sample.width} / ${sample.height}`,
                      }}
                    >
                      <Image
                        src={finalImage(sample)}
                        alt=""
                        fill
                        unoptimized
                        className="object-cover transition-transform duration-700 ease-out group-hover:scale-105 motion-reduce:transition-none"
                      />
                    </Link>
                  </li>
                )),
              )}
            </ul>
          ))}
        </div>
      </div>
      {/* The words read over the pictures: the page's ground in the middle. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 [background:radial-gradient(100%_40%_at_50%_50%,color-mix(in_oklab,var(--background)_97%,transparent)_20%,color-mix(in_oklab,var(--background)_82%,transparent)_55%,color-mix(in_oklab,var(--background)_25%,transparent))] sm:[background:radial-gradient(52%_56%_at_50%_52%,color-mix(in_oklab,var(--background)_97%,transparent)_20%,color-mix(in_oklab,var(--background)_82%,transparent)_55%,color-mix(in_oklab,var(--background)_25%,transparent))]"
      />
      <div className="pointer-events-none px-4 py-24 *:pointer-events-auto">
        {children}
      </div>
    </div>
  );
}
