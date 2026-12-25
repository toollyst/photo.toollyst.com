'use client';

import type { PathData, PathXY, Size } from '@photo/engine';

import type { StepPlace } from '../../../entities/photo';
import { useT } from '../../../shared/i18n';
import type { StageRoom } from '../lib/use-stage-room';
import { pickPoint, usePickedPoint } from '../model/picked';
import { PathHandles } from './path-handles';
import { PathLine } from './path-line';
import type { Holding } from './place-handles';

/** A path over the whole picture, for handles made for one in a layer's box. */
const WHOLE = { x: 0, y: 0, width: 1, height: 1, rotation: 0 };

/** Lines on the photo a layer goes by: their points and curves dragged, and heads where they go one way. */
export function PathPlaces({
  lines: { prop, path, label, oneWay },
  stepId,
  image,
  at,
  shown,
  set,
}: {
  lines: Extract<StepPlace, { type: 'path' }>;
  stepId: string;
  image: Size;
  at: StageRoom;
  shown: (place: PathXY) => PathXY;
  set: Holding['set'];
}) {
  const t = useT();
  const picked = usePickedPoint(stepId, path);
  return (
    <>
      <PathLine path={path} at={at} heads={oneWay} />
      <PathHandles
        path={path}
        placement={WHOLE}
        image={image}
        label={t(label)}
        shown={shown}
        linesGo
        picked={picked}
        onPick={(place) => pickPoint(stepId, place)}
        onChange={(next: PathData, once) => set([[prop, next]], once)}
      />
    </>
  );
}
