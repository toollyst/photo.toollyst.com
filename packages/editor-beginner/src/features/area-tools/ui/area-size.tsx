'use client';

import { isEdgeReshaped } from '@photo/doc';
import {
  drawAgain,
  FailedCard,
  ModelsCard,
  msg,
  placeSelection,
  type Undrawn,
  usePhotoStore,
  useSelectionBox,
  useT,
} from '@photo/editor';

import type { Rect } from '@photo/engine';
import { IconButton } from '@photo/ui-fields';
import { LinkIcon, UnlinkIcon } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useFrame } from '../../../shared/lib/use/use-frame';
import { LengthNumber } from '../../../shared/ui/length-number';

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

const MOST = 300_000;

/**
 * How large what is selected is and where, in the document's unit, each to
 * be typed (of an inverted one, what it leaves out), or why no line shows
 * round it. As tall, and faint, while nothing is selected.
 */
export function AreaSize({ photoId }: { photoId: string }) {
  const t = useT();
  const now = useSelectionBox(photoId);
  const frame = useFrame(photoId);
  const layout = usePhotoStore((s) => s.photos[photoId]?.layout);
  const [locked, setLocked] = useState(true);
  const refined = usePhotoStore((s) => {
    const area = s.photos[photoId]?.area;
    return !!area && isEdgeReshaped(area);
  });
  /** Typed while the box was still that of what was selected before: done once its own is there. */
  const [typed, setTyped] = useState<Partial<Rect> | null>(null);
  const { box, current, undrawn } = now ?? {};
  const place = (to: Partial<Rect>) => {
    if (!box) return;
    if (!current) return setTyped({ ...typed, ...to });
    const next = { ...box, ...to };
    // Held to its shape: the other side goes along.
    if (locked && to.width) next.height = (box.height * to.width) / box.width;
    if (locked && to.height) next.width = (box.width * to.height) / box.height;
    placeSelection(photoId, box, next);
  };
  useEffect(() => {
    if (!typed || !current) return;
    setTyped(null);
    place(typed);
  });
  if (undrawn) return <NoLine photoId={photoId} undrawn={undrawn} />;
  if (now && !box) {
    return (
      <p data-area-size="" className={WORDS}>
        {refined
          ? t(
              'Its edge as refined leaves nothing selected. Change a value back, or undo.',
            )
          : t(
              'No pixel of the photo is in it by half or more, so no line shows round it.',
            )}
      </p>
    );
  }
  const side = (
    key: 'x' | 'y' | 'width' | 'height',
    mark: string,
    label: string,
  ) => (
    <LengthNumber
      photo={{ layout }}
      frame={frame}
      axis={key === 'x' || key === 'width' ? 'x' : 'y'}
      place={key === 'x' || key === 'y'}
      label={label}
      mark={mark}
      value={box ? box[key] : null}
      min={key === 'x' || key === 'y' ? -MOST : 1}
      max={MOST}
      onChange={(value) => place({ [key]: value })}
      className="flex-1"
    />
  );
  return (
    <div
      data-area-size={box ? `${box.x} ${box.y} ${box.width} ${box.height}` : ''}
      className="flex h-9 items-center gap-1 pointer-coarse:h-11"
    >
      {side('width', 'W', t('Width'))}
      <IconButton
        label={t('Keep its shape')}
        aria-pressed={locked}
        disabled={!box}
        onClick={() => setLocked(!locked)}
        icon={
          locked ? (
            <LinkIcon className="size-3" />
          ) : (
            <UnlinkIcon className="size-3" />
          )
        }
        className="size-5 shrink-0 pointer-coarse:size-11"
      />
      {side('height', 'H', t('Height'))}
      {side('x', 'X', t('From the left'))}
      {side('y', 'Y', t('From the top'))}
    </div>
  );
}
