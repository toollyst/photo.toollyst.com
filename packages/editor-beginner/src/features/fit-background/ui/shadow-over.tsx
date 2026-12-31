'use client';

import { fitsOf, layerToFit } from '@photo/doc';
import {
  layerFrame,
  type Photo,
  PointHandles,
  usePhotoStore,
  useT,
} from '@photo/editor';

import { useDrawnBox } from '../model/drawn-box';

const RADIANS = Math.PI / 180;
/** As finely as its layer keeps it: the end stays under the hand. */
const tenth = (value: number) => Math.round(value * 10) / 10;
/** ⇧ turns by these. */
const TURN = 15;
/** The shortest and longest its layer draws, % of the picture's height on it. */
const [SHORTEST, LONGEST] = [5, 300];

/**
 * Where the shadow of the picture selected falls, on the photo: by the end
 * of it, as far from the picture's foot as its top is laid down.
 */
export function ShadowOver({ photo }: { photo: Photo }) {
  const t = useT();
  const layerId = layerToFit(photo);
  const step = layerId ? fitsOf(photo, layerId)['cast-shadow'] : undefined;
  const on = step?.enabled ? step : null;
  const box = useDrawnBox(photo, on ? layerId : null);
  if (!on || !box) return null;
  const frame = layerFrame(photo);
  const foot = { x: box.x + box.width / 2, y: box.y + box.height };
  const tall = box.height * frame.height;
  const angle = Number(on.values.angle ?? 60);
  const length = Number(on.values.length ?? 60);
  const far = (tall * length) / 100;
  const tip = {
    x: foot.x + (Math.cos(angle * RADIANS) * far) / frame.width,
    y: foot.y - (Math.sin(angle * RADIANS) * far) / frame.height,
  };
  return (
    <PointHandles
      image={frame}
      points={[
        { id: 'shadow', label: t('Where the shadow ends'), ...tip, line: foot },
      ]}
      onMove={(_, to, straight) => {
        const across = (to.x - foot.x) * frame.width;
        const up = (foot.y - to.y) * frame.height;
        const reach = Math.hypot(across, up);
        if (reach < 1) return;
        const way = Math.atan2(up, across) / RADIANS;
        const { editStepProps } = usePhotoStore.getState();
        editStepProps(photo.id, on.id, [
          [
            'layer.angle',
            straight ? Math.round(way / TURN) * TURN : tenth(way),
          ],
          [
            'layer.length',
            Math.min(LONGEST, Math.max(SHORTEST, tenth((reach / tall) * 100))),
          ],
        ]);
      }}
    />
  );
}
