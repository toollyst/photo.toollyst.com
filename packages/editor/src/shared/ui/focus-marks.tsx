import type { FocusPlace } from '@photo/doc';
import { cn } from '../lib/utils';

const share = (n: number) => `${n * 100}%`;
/** As large as the camera says, never so small that the frame hides what it is round. */
const long = (n: number) => `max(14px, ${share(n)})`;

/**
 * Where the camera focused, over a photo that fills the same box: a frame
 * round each place, solid where the camera says it was sharp, dashed where it
 * was only told to look. One with no size is marked as large whatever the
 * zoom. Only the frames are drawn: what they are round shows.
 */
export function FocusMarks({
  places,
  sure,
}: {
  places: readonly FocusPlace[];
  sure: boolean;
}) {
  return (
    <div
      aria-hidden="true"
      data-focus-marks
      className="pointer-events-none absolute inset-0"
    >
      {places.map(({ x, y, width, height }, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: places alike, in the camera's order
          key={i}
          data-focus-place={sure ? 'sure' : 'told'}
          className={cn(
            'absolute size-6 -translate-1/2 rounded-xs border-2 border-camera-focus ring-1 ring-black/50',
            !sure && 'border-dashed',
          )}
          style={{
            left: share(x),
            top: share(y),
            ...(width && height
              ? { width: long(width), height: long(height) }
              : {}),
          }}
        />
      ))}
    </div>
  );
}
