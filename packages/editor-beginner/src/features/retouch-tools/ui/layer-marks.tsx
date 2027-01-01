'use client';

import { type Photo, SELECT, useHeldTool } from '@photo/editor';

import { useFrame } from '../../../shared/lib/use/use-frame';
import { useMarkKeys } from '../lib/keys';
import { dotsOf } from '../lib/marks';
import { hearMarks } from '../model/mark-keys';
import { pickedLayer, pickStroke, usePickedStroke } from '../model/marks';
import { dragSource, useMovingSource } from '../model/move-source';
import { isCopyTool } from '../model/settings';
import { StrokeMarks } from './stroke-marks';

/**
 * The strokes of the healing or cloning layer picked in the list, with no
 * tool in hand: each is pressed, and where it copies from moved.
 */
export function LayerMarks({ photo }: { photo: Photo }) {
  const held = useHeldTool(photo.id);
  const layer = held === SELECT ? pickedLayer(photo) : null;
  return layer && isCopyTool(layer.kind) ? (
    <Marks key={layer.step.id} photo={photo} stepId={layer.step.id} />
  ) : null;
}

function Marks({ photo, stepId }: { photo: Photo; stepId: string }) {
  const frame = useFrame(photo.id);
  const step = photo.steps.find(({ id }) => id === stepId);
  const dots = step ? dotsOf([step], frame) : [];
  const now = usePickedStroke(photo);
  const moving = useMovingSource((s) => s[photo.id]);
  const picked = now?.on.stepId === stepId ? now : null;
  useMarkKeys(!!picked, (event) => hearMarks(photo.id, event));
  return (
    <StrokeMarks
      frame={frame}
      dots={dots}
      picked={
        picked && {
          ...picked,
          ...picked.on,
          stroke: moving ? { ...picked.stroke, from: moving } : picked.stroke,
        }
      }
      away={false}
      hands={{
        pick: ({ index }) => pickStroke(photo.id, { stepId, index }),
        drag: (event) => dragSource(event, photo.id, frame),
      }}
    />
  );
}
