'use client';

import { type EffectAt, ownStepOf, shownBox } from '@photo/doc';
import {
  layerFrame,
  type Photo,
  PointHandles,
  pictureAspect,
  useT,
} from '@photo/editor';

import { effectForm } from '../lib/effects';
import { doEffects, useEffects, useOpenEffect } from '../model/effects';

const RADIANS = Math.PI / 180;
/** How far out a bevel's light stands when it is level with the picture, in % of its shorter side. */
const LIGHT = 16;
/** ⇧ turns by these. */
const STEP = 45;

type Way = { angle: number; length: number };

const LENGTHS: Partial<Record<EffectAt['effect'], string>> = {
  styleShadow: 'styleShadowDistance',
  styleInnerShadow: 'styleInnerShadowDistance',
  styleSatin: 'styleSatinDistance',
};

/** An angle as it is kept: whole degrees, −180 to 180. */
const kept = (degrees: number) => {
  const turned = ((((Math.round(degrees) + 180) % 360) + 360) % 360) - 180;
  return turned === -180 ? 180 : turned;
};

/**
 * Where the open effect goes, on the photo: a shadow and a satin by a point
 * as far from the middle of what is on the layer as they fall, a bevel's
 * light by where it comes from, nearer the middle the higher it stands.
 */
export function EffectOver({ photo }: { photo: Photo }) {
  const t = useT();
  const open = useEffects((s) => s.open);
  const effect = useOpenEffect(photo, open?.id);
  if (!open || !effect || effect.hidden) return null;
  const { effect: kind, values } = effect;
  const length = LENGTHS[kind];
  const isLight = kind === 'styleBevel';
  if (!length && !isLight) return null;
  const step =
    ownStepOf(photo, open.id) ?? photo.steps.find(({ id }) => id === open.id);
  const frame = layerFrame(photo);
  const box = step && shownBox(photo, step, frame, pictureAspect);
  if (!box) return null;
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const short = Math.min(frame.width, frame.height) / 100;
  const angle = Number(values[`${kind}Angle`]);
  const far = length
    ? Number(values[length])
    : LIGHT * (1 - Number(values.styleBevelAltitude) / 90);
  // A shadow falls away from where the light comes from.
  const side = length ? -1 : 1;
  const place = {
    x:
      middle.x + (side * Math.cos(angle * RADIANS) * far * short) / frame.width,
    y:
      middle.y -
      (side * Math.sin(angle * RADIANS) * far * short) / frame.height,
  };
  const wayTo = ({ x, y }: { x: number; y: number }): Way => {
    const across = (x - middle.x) * frame.width * side;
    const up = (middle.y - y) * frame.height * side;
    return {
      angle: Math.atan2(up, across) / RADIANS,
      length: Math.hypot(across, up) / short,
    };
  };
  const label = isLight
    ? t('Where the light comes from')
    : t('Where the {effect} goes', { effect: t(effectForm(kind).name) });
  return (
    <PointHandles
      live
      image={frame}
      points={[{ id: kind, label, ...place, line: middle }]}
      onMove={(_, to, straight) => {
        const way = wayTo(to);
        // On the middle there is no way: it keeps the one it had.
        const turned =
          way.length < 0.01
            ? angle
            : straight
              ? Math.round(way.angle / STEP) * STEP
              : way.angle;
        doEffects(photo.id, [open.id], {
          do: 'set',
          effect: kind,
          at: effect.at,
          values: {
            [`${kind}Angle`]: kept(turned),
            ...(length
              ? { [length]: Math.round(way.length * 100) / 100 }
              : {
                  styleBevelAltitude: Math.round(
                    90 * (1 - Math.min(1, way.length / LIGHT)),
                  ),
                }),
          },
        });
      }}
    />
  );
}
