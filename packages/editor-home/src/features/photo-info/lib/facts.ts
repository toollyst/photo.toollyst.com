import type { FileMetadata, GeoPoint } from '@photo/doc';

/** A time as a camera says it: 1/250, or whole seconds. */
export const shutterText = (seconds: number) =>
  seconds >= 0.3
    ? `${Number(seconds.toFixed(1))}s`
    : `1/${Math.round(1 / seconds)}`;

/** How a photo was exposed, in one line: "35 mm · f/2.8 · 1/250 · ISO 400". */
export function exposureText(file: FileMetadata): string {
  const { focalLength, aperture, shutter, iso } = file;
  return [
    focalLength && `${Number(focalLength.toFixed(1))} mm`,
    aperture && `f/${Number(aperture.toFixed(1))}`,
    shutter && shutterText(shutter),
    iso && `ISO ${iso}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** A place in degrees, to about ten metres. */
export const placeText = ({ latitude, longitude }: GeoPoint) =>
  `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;

/** A capture time as it reads there, in no zone: "2026-09-29T18:35:12". */
export function takenText(taken: string, locale: string): string {
  const at = Date.parse(`${taken.slice(0, 19)}Z`);
  if (!Number.isFinite(at)) return taken;
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'medium',
    timeZone: 'UTC',
  }).format(at);
}
