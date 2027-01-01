'use client';

import {
  boxOn,
  flatAt,
  follow,
  pickPin,
  StepPlaces,
  stepPlaces,
  type ToolStageProps,
  usePhotoStore,
  useT,
} from '@photo/editor';
import type { FieldPin } from '@photo/engine';
import { useRef } from 'react';

import type { Place } from '../../../shared/lib/stage/stage-places';
import { usePlaced } from '../lib/use-placed';
import { write } from '../model/write';
import { PlaceSurface } from './place-surface';

const PINS = 'layer.pins';

/**
 * Pins put on the photo: a press puts one that keeps what is there sharp,
 * dragged on in the same press. Those there already are dragged as ever.
 */
export function PinStage({ photoId, image }: ToolStageProps) {
  const t = useT();
  const step = usePlaced(photoId, 'field');
  const around = useRef<HTMLDivElement>(null);
  if (!step) return null;
  const pinsNow = () =>
    (usePhotoStore
      .getState()
      .photos[photoId]?.steps.find(({ id }) => id === step.id)?.values.pins ?? [
      { x: 0.5, y: 0.5, blur: 100 },
    ]) as FieldPin[];
  const put = (at: Place) => {
    const pins = [...pinsNow(), { ...at, blur: 0 }];
    write(photoId, step.id, PINS, pins);
    pickPin(step.id, pins.length - 1);
    return pins;
  };
  /** The keyboard goes on with the pin put there: ⌫ takes it, not the layer. */
  const focus = (index: number) =>
    requestAnimationFrame(() =>
      around.current
        ?.querySelectorAll<HTMLElement>('[data-pin]')
        [index]?.focus({ preventScroll: true }),
    );
  return (
    <div ref={around} className="contents">
      <PlaceSurface
        label={t('Press where the photo stays sharp to put a pin there.')}
        onPress={(event, at) => {
          const box = boxOn(event.currentTarget);
          let pins: FieldPin[] = [];
          follow(event, {
            start: () => {
              pins = put(at);
            },
            move: (moved) =>
              write(
                photoId,
                step.id,
                PINS,
                pins.map((pin, index) =>
                  index === pins.length - 1
                    ? {
                        ...pin,
                        x: (flatAt(moved).x - box.left) / box.width,
                        y: (flatAt(moved).y - box.top) / box.height,
                      }
                    : pin,
                ),
              ),
            end: (done) => {
              if (done) focus(pins.length - 1);
            },
          });
        }}
        onEnter={(at) => put(at)}
      >
        <StepPlaces
          photoId={photoId}
          stepId={step.id}
          places={stepPlaces(step)}
          image={image}
        />
      </PlaceSurface>
    </div>
  );
}
