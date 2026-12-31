'use client';

import { isStepOn, type LayerNode } from '@photo/doc';
import { cn, layerFrame, type Photo, useT } from '@photo/editor';
import { TypeIcon } from 'lucide-react';
import { useEffect, useState } from 'react';

import { textRoom } from '../../../shared/model/tools/text-room';
import { TEXT_TOOL } from '../../../shared/model/tools/typing';

/** How long a photo rests before its letters are looked at again, in ms. */
const REST_MS = 300;

/**
 * How many letters of a text have no room and aren't in the picture, said
 * on its row, selected or not. Looked at once the photo rests: letters are
 * measured for it.
 */
export function NoRoomMark({
  photo,
  node,
  className,
}: {
  photo: Photo;
  node: LayerNode | undefined;
  className?: string;
}) {
  const t = useT();
  const step = node?.thing ?? node?.step;
  const isText = step?.toolId === TEXT_TOOL;
  const [hidden, setHidden] = useState(0);
  useEffect(() => {
    if (!step || !isText) return;
    const look = setTimeout(() => {
      setHidden(
        isStepOn(photo, step)
          ? textRoom(photo, step, layerFrame(photo)).hidden
          : 0,
      );
    }, REST_MS);
    return () => clearTimeout(look);
  }, [photo, step, isText]);
  if (!isText || !hidden) return null;
  const said = t('{count} letters have no room', { count: hidden });
  return (
    <span
      role="img"
      aria-label={said}
      title={said}
      data-no-room={hidden}
      className={cn(
        'flex h-4 shrink-0 items-center gap-0.5 rounded-full bg-warning/15 px-1 text-2xs whitespace-nowrap text-warning tabular-nums',
        className,
      )}
    >
      <TypeIcon aria-hidden="true" className="size-2.5" />+{hidden}
    </span>
  );
}
