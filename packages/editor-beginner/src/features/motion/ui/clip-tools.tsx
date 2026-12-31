'use client';

import { clipGaps } from '@photo/doc';
import { type Photo, useKeyLabels, usePlayer, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { IconButton } from '@photo/ui-fields';
import {
  FoldHorizontalIcon,
  PlusIcon,
  ScissorsIcon,
  Trash2Icon,
} from 'lucide-react';
import { useState } from 'react';

import { closeUp, cutAt, pickMedia, splitHere, takeOff } from '../model/clips';
import { SPLIT_KEY } from '../model/keys';
import type { MotionRow } from '../model/motion';
import { ClipValues } from './clip-values';
import { TOUCH } from './transport';

/** What is done to clips: files put on, those picked cut, set and taken off, the gaps between them closed. */
export function ClipTools({
  photo,
  rows,
  picked,
}: {
  photo: Photo;
  rows: readonly MotionRow[];
  picked: readonly string[];
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  const { id: photoId } = photo;
  const time = usePlayer((s) => s.time);
  const [isAdding, setIsAdding] = useState(false);
  const clips = rows.flatMap(({ id, clip }) =>
    clip && picked.includes(id) ? [clip] : [],
  );
  const hasClips = rows.some(({ clip }) => clip);
  const gaps = clipGaps(photo);
  const add = async () => {
    setIsAdding(true);
    await pickMedia(photoId).finally(() => setIsAdding(false));
  };
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      {hasClips ? (
        <IconButton
          label={t('Video or sound')}
          icon={<PlusIcon />}
          disabled={isAdding}
          onClick={add}
          className={TOUCH}
        />
      ) : (
        <Button
          variant="ghost"
          size="sm"
          disabled={isAdding}
          onClick={add}
          className="shrink-0 gap-1.5 text-xs pointer-coarse:h-11"
        >
          <PlusIcon aria-hidden />
          {t('Video or sound')}
        </Button>
      )}
      <IconButton
        label={t('Split here')}
        shortcut={keyOf(SPLIT_KEY.id)}
        icon={<ScissorsIcon />}
        disabled={!cutAt(photo, picked, time).length}
        onClick={() => splitHere(photoId, picked)}
        className={TOUCH}
      />
      {hasClips ? <ClipValues photo={photo} clips={clips} /> : null}
      {gaps.length ? (
        <IconButton
          label={t('Remove the gaps')}
          icon={<FoldHorizontalIcon />}
          onClick={() => closeUp(photoId)}
          className={TOUCH}
        />
      ) : null}
      {clips.length ? (
        <IconButton
          label={t('Take the clip off')}
          icon={<Trash2Icon />}
          onClick={() => takeOff(photo, picked)}
          className={TOUCH}
        />
      ) : null}
    </div>
  );
}
