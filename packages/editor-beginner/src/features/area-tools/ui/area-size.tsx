'use client';

import {
  drawAgain,
  msg,
  type Undrawn,
  useSelectionBox,
  useT,
} from '@photo/editor';

import { FailedCard, ModelsCard } from '../../../shared/ui/models-card';

const NO_MODEL = msg(
  'The model that finds it is not on this device ({size}), so no line shows round it.',
);

const WORDS =
  'm-0 min-h-14 py-1.5 text-xs text-muted-foreground [overflow-wrap:anywhere]';

/** Why no line shows round what is selected, and what brings it back. */
function NoLine({ photoId, undrawn }: { photoId: string; undrawn: Undrawn }) {
  const t = useT();
  if (undrawn.why === 'gone') {
    return (
      <p data-area-size="" className={WORDS}>
        {t('What it was selected by is gone, so no line shows round it.')}
      </p>
    );
  }
  return (
    <div data-area-size="" className="py-1.5">
      {undrawn.why === 'models' ? (
        <ModelsCard
          items={undrawn.items}
          words={NO_MODEL}
          action={t('Download and show it')}
        />
      ) : (
        <FailedCard
          words={t(
            'It couldn’t be found on this device, so no line shows round it.',
          )}
          onAgain={() => drawAgain(photoId)}
        />
      )}
    </div>
  );
}

/**
 * How large what is selected is and where, in the photo's pixels, or why no
 * line shows round it. To read: the edge itself is drawn and moved on the
 * photo.
 */
export function AreaSize({ photoId }: { photoId: string }) {
  const t = useT();
  const now = useSelectionBox(photoId);
  const { box, undrawn } = now ?? {};
  if (undrawn) return <NoLine photoId={photoId} undrawn={undrawn} />;
  if (now && !box) {
    return (
      <p data-area-size="" className={WORDS}>
        {t(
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
