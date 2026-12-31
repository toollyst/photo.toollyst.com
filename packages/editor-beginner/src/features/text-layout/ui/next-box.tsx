'use client';

import {
  addTextBox,
  isStepLocked,
  isStepOn,
  type PhotoDocument,
  pathOnPicture,
  selectedThing,
  textBoxes,
  threadText,
} from '@photo/doc';
import {
  putDown,
  type ToolStageProps,
  usePhotoStore,
  useStageView,
  useT,
} from '@photo/editor';
import { type Placement, pathHolds, type Size } from '@photo/engine';
import { useState } from 'react';
import { pathD } from '../../../shared/lib/path-svg';
import { crossCursor } from '../../../shared/lib/stage/cross-cursor';
import { dragOnStage, type XY } from '../../../shared/lib/stage/drag-on-stage';
import { pressAt } from '../../../shared/lib/stage/reach';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { useTextBox } from '../../../shared/model/tools/text-room';
import {
  DrawnLine,
  LitPart,
  OnPicture,
} from '../../../shared/ui/stage/drawn-line';
import { PhotoSurface } from '../../../shared/ui/stage/photo-surface';
import { Says } from '../../../shared/ui/ways';

const PLUS = 'M20 21h7M23.5 17.5v7';

const boxOf = (from: XY, to: XY, frame: Size): Placement => ({
  x: Math.min(from.x, to.x) / frame.width,
  y: Math.min(from.y, to.y) / frame.height,
  width: Math.abs(to.x - from.x) / frame.width,
  height: Math.abs(to.y - from.y) / frame.height,
  rotation: 0,
});

/** The shape under a place, that would be the next box. */
const shapeAt = (photo: PhotoDocument, at: XY, frame: Size) =>
  photo.steps.findLast((step) => {
    if (!isStepOn(photo, step) || isStepLocked(photo, step)) return false;
    const path = pathOnPicture(photo, step.id, frame);
    return !!path && pathHolds(path, at);
  })?.id ?? null;

/** A drag draws the next box of the text selected; a press puts one as big as the last, or takes the shape under it. */
export function NextBoxStage({ photoId }: ToolStageProps) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const [box, setBox] = useState<Placement | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const text = photo && selectedThing(photo);
  if (!photo || !text) return null;
  const shape = over && pathOnPicture(photo, over, frame);

  const add = (next: Placement) => {
    const store = usePhotoStore.getState();
    const { length } = textBoxes(photo, text.id);
    store.edit(photoId, (now) => addTextBox(now, text.id, next));
    useTextBox.setState({ stepId: text.id, index: length });
    putDown(photoId);
  };
  /** As big as the last box, its corner there, on the photo. */
  const beside = (at: XY): Placement | null => {
    const last = textBoxes(photo, text.id).at(-1);
    return last
      ? {
          ...last,
          x: Math.min(Math.max(0, at.x / frame.width), 1 - last.width),
          y: Math.min(Math.max(0, at.y / frame.height), 1 - last.height),
          rotation: 0,
        }
      : null;
  };

  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={crossCursor(PLUS)}
      onPress={(event) => {
        const { at, slop } = pressAt(event, frame);
        const under = shapeAt(photo, at, frame);
        let next: Placement | null = null;
        dragOnStage(event, {
          photoId,
          frame,
          slop,
          move: (now) => {
            if (!now.dragged) return;
            next = boxOf(at, now.at, frame);
            setBox(next);
          },
          end: (done) => {
            setBox(null);
            if (!done) return;
            if (next) return add(next);
            if (under) {
              usePhotoStore
                .getState()
                .edit(photoId, (now) => threadText(now, text.id, under));
              putDown(photoId);
              return;
            }
            const same = beside(at);
            if (same) add(same);
          },
        });
      }}
      onHover={(now) =>
        setOver(now && !now.finger ? shapeAt(photo, now.at, frame) : null)
      }
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        event.stopPropagation();
        // By the last one, where there is room for it.
        const last = textBoxes(photo, text.id).at(-1);
        if (!last) return;
        const gap = 0.02;
        const right = last.x + last.width + gap;
        const next = beside(
          right + last.width <= 1
            ? { x: right * frame.width, y: last.y * frame.height }
            : {
                x: last.x * frame.width,
                y: (last.y + last.height + gap) * frame.height,
              },
        );
        if (next) add(next);
      }}
      words={{
        label: t('Draw the next text box'),
        about: t('Enter puts one beside the last, as big.'),
      }}
    >
      <OnPicture frame={frame}>
        {shape && !box ? <LitPart d={pathD(shape)} /> : null}
        {box ? (
          <DrawnLine
            d={`M${box.x * frame.width} ${box.y * frame.height}h${box.width * frame.width}v${box.height * frame.height}h${-box.width * frame.width}Z`}
          />
        ) : null}
      </OnPicture>
    </PhotoSurface>
  );
}

export function NextBoxOptions() {
  const t = useT();
  return (
    <Says>
      {t(
        'Drag a box where the text goes on. A press puts one as big as the last; on a shape, the text goes on in it.',
      )}
    </Says>
  );
}
