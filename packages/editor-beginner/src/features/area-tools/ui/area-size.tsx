'use client';

import { useSelectionBox, useT } from '@photo/editor';

/**
 * How large what is selected is and where, in the photo's pixels, or why no
 * line shows round it. To read: the edge itself is drawn and moved on the
 * photo.
 */
export function AreaSize({ photoId }: { photoId: string }) {
  const t = useT();
  const now = useSelectionBox(photoId);
  const { box } = now ?? {};
  if (now && !box) {
    return (
      <p
        data-area-size=""
        className="m-0 min-h-14 py-1.5 text-xs text-muted-foreground [overflow-wrap:anywhere]"
      >
        {now.lost
          ? t('What it was selected by is gone, so no line shows round it.')
          : t(
              'No pixel of the photo is in it by half or more, so no line shows round it.',
            )}
      </p>
    );
  }
  const rows = [
    [t('Size'), box && `${box.width} × ${box.height} px`],
    [t('Position'), box && `${box.x}, ${box.y} px`],
  ] as const;
  return (
    <dl
      data-area-size={box ? `${box.x} ${box.y} ${box.width} ${box.height}` : ''}
      className="m-0 grid min-h-14 grid-cols-1"
    >
      {rows.map(([name, value]) => (
        <div
          key={name}
          className="flex h-7 items-center justify-between gap-2 text-xs"
        >
          <dt className="whitespace-nowrap text-muted-foreground">{name}</dt>
          <dd className="m-0 font-mono whitespace-nowrap tabular-nums">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
