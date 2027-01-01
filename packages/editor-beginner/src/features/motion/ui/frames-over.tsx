'use client';

import { frameDocument, frameStarts } from '@photo/doc';
import {
  boxOn,
  flatAt,
  layerFrame,
  type Photo,
  selectOne,
  takeApart,
  usePicked,
  usePlayer,
} from '@photo/editor';
import { type PointerEvent, useEffect } from 'react';

import { selectedLayers } from '../../../shared/model/layer-actions';
import { boxOf, cornersOf, inBox } from '../lib/pose';
import { changeInFrame, frameAt, inFrame } from '../model/frames';
import { motionRows, topIds, useMotion } from '../model/motion';
import { MomentCanvas } from './moment-canvas';
import { PoseBox, type Pull } from './pose-box';

/**
 * The frame shown, in the photo's place while the frames are open. The
 * layers selected are dragged in it, and stay where they are in the rest.
 */
export function FramesOver({ photo }: { photo: Photo }) {
  const time = usePlayer((s) => s.time);
  const isPlaying = usePlayer((s) => s.isPlaying);
  const onion = useMotion((s) => s.onion);
  const picked = usePicked((s) => (s.photoId === photo.id ? s.ids : null));
  const size = layerFrame(photo);
  const index = frameAt(photo, time);
  const shown = frameDocument(photo, index);
  const rows = motionRows(photo).slice(1);
  const ids = topIds(
    photo,
    selectedLayers(photo, picked?.length ? picked : null),
  ).filter((id) => rows.some((row) => row.id === id));
  const near = ids.join();
  useEffect(() => takeApart(near ? near.split(',') : []), [near]);
  const box = !isPlaying && ids.length ? boxOf(shown, ids, size) : null;

  const start = () => {
    const was = ids.map((id) => ({ id, ...inFrame(photo, index, id) }));
    return (pull: Pull) => {
      if (!('by' in pull)) return;
      changeInFrame(
        photo.id,
        index,
        was.map(({ id, dx, dy }) => ({
          id,
          dx: dx + pull.by.x,
          dy: dy + pull.by.y,
        })),
      );
    };
  };
  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const area = boxOn(event.currentTarget);
    const at = {
      x: (flatAt(event).x - area.left) / area.width,
      y: (flatAt(event).y - area.top) / area.height,
    };
    const under = rows.find(({ id }) => {
      if (inFrame(photo, index, id).hidden) return false;
      const own = boxOf(shown, [id], size);
      return !!own && inBox(at, own);
    });
    selectOne(
      photo.id,
      !under
        ? { kind: 'output' }
        : photo.groups[under.id]
          ? { kind: 'group', groupId: under.id }
          : { kind: 'step', stepId: under.id },
    );
  };
  return (
    <div data-motion-over className="absolute inset-0">
      <div className="absolute inset-0 touch-none" onPointerDown={pick} />
      <MomentCanvas
        photoId={photo.id}
        around={() => {
          const starts = frameStarts(photo);
          if (!onion || isPlaying || !starts) return [];
          return [index - 1, index + 1]
            .filter((i) => i >= 0 && i < starts.length - 1)
            .map((i) => starts[i]);
        }}
      />
      {box ? (
        <PoseBox
          corners={cornersOf(box)}
          size={size}
          isMoveOnly
          start={start}
        />
      ) : null}
    </div>
  );
}
