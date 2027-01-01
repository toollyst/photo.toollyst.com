'use client';

import { changeSlice, slicesOf, snapSceneOf } from '@photo/doc';
import {
  cn,
  layerFrame,
  liveForm,
  type Photo,
  type ToolStageProps,
  usePhotoStore,
  useT,
} from '@photo/editor';
import type { Rect, Size, SnapScene } from '@photo/engine';
import { memo } from 'react';

import { boxStyle } from '../../../shared/lib/stage/boxes';
import { useFrame } from '../../../shared/lib/use/use-frame';
import {
  pickSlices,
  usePickedSlices,
} from '../../../shared/model/tools/slice-picks';
import { BoxStage } from '../../../shared/ui/stage/box-stage';
import { useSliceFiles } from '../lib/use-slice-files';
import {
  drawSlice,
  dropSlices,
  movingSlices,
  nudgeSlices,
} from '../model/slices';

/** What slices land on: each other, layers, guides, the canvas and the grid. */
function sceneOf(photo: Photo, but: readonly string[]): SnapScene | null {
  const scene = snapSceneOf(photo, layerFrame(photo));
  const others = slicesOf(photo).flatMap(({ id, box }) =>
    box && !but.includes(id) ? [box] : [],
  );
  return scene && { ...scene, objects: [...(scene.objects ?? []), ...others] };
}

export function SliceStage({ photoId }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Stage photo={photo} /> : null;
}

/** The slices, in hand: drawn, moved, copied and sized as boxes; a layer's shows where it is and is only picked. */
function Stage({ photo }: { photo: Photo }) {
  const t = useT();
  const photoId = photo.id;
  const frame = useFrame(photoId);
  const slices = slicesOf(photo);
  const { boxes } = useSliceFiles(photo);
  const picked = usePickedSlices(photo);
  return (
    <BoxStage
      photoId={photoId}
      frame={frame}
      handle="slice"
      boxes={slices.flatMap(({ id, of }) => {
        const box = boxes.get(id);
        return box ? [{ id, box, still: !!of }] : [];
      })}
      picked={picked}
      onPick={(ids) => pickSlices(photoId, ids)}
      sceneOf={(but) => sceneOf(photo, but)}
      onMove={(which) => movingSlices(photoId, which)}
      onSize={(id) => {
        const lay = liveForm(photoId, 'slice');
        return (box) => lay((start) => changeSlice(start, id, { box }));
      }}
      onDraw={(box) => drawSlice(photoId, box)}
      onNudge={(by) => nudgeSlices(photoId, picked, by)}
      onRemove={() => dropSlices(photoId, picked)}
      words={{
        label: t('Slices on the photo'),
        about: t(
          'The arrow keys move those picked in the list, ⌫ takes them away.',
        ),
      }}
      draw={({ id, box, picked: on }) => (
        <SliceBox
          box={box}
          number={slices.findIndex((slice) => slice.id === id) + 1}
          picked={on}
          frame={frame}
        />
      )}
    />
  );
}

/** One slice: its edge and its number, and its size in hand. Its name, however long, is in the list. */
const SliceBox = memo(function SliceBox({
  box,
  number,
  picked,
  frame,
}: {
  box: Rect;
  /** Its place in the list; 0 while it is drawn. */
  number: number;
  picked: boolean;
  frame: Size;
}) {
  return (
    <span
      aria-hidden="true"
      data-slice={number}
      data-picked={picked || undefined}
      style={boxStyle(box, frame)}
      className={cn(
        'pointer-events-none absolute outline-1 outline-brand/70 outline-solid',
        picked && 'bg-brand/8 outline-2 outline-brand',
      )}
    >
      <span
        className={cn(
          'stage-upright absolute top-0 left-0 flex w-max gap-x-1.5 bg-glass px-1 py-0.5 text-2xs text-foreground',
          picked && 'z-10 bg-brand text-brand-foreground',
        )}
      >
        {number ? <span className="tabular-nums">{number}</span> : null}
        {picked ? (
          <span className="font-mono whitespace-nowrap tabular-nums">
            {Math.round(box.width)} × {Math.round(box.height)}
          </span>
        ) : null}
      </span>
    </span>
  );
});
