'use client';

import { heldOwn } from '@photo/doc';
import {
  follow,
  type Photo,
  pointOf,
  putDown,
  type ToolStageProps,
  translate,
  usePhotoStore,
  useStepPicture,
  useT,
  withChannel,
  withPointAt,
  withPointMoved,
} from '@photo/editor';
import { toast } from '@photo/ui/components/toast';
import { type KeyboardEvent, type PointerEvent, useRef, useState } from 'react';

import { meanAt } from '../../../shared/lib/mean-color';
import { holdsPhotos } from '../../../shared/lib/other-photos';
import {
  type Place,
  placeByKey,
  placeOn,
  useStageFocus,
} from '../../../shared/lib/stage-places';
import { showColumnForLayer } from '../../../shared/model/column';
import { useBlankBottom } from '../../../shared/model/counted-picture';
import {
  CURVE_LAYER,
  type CurveValues,
  channelOf,
  useCurveView,
} from '../../../shared/model/curve-view';
import { triedHeld } from '../../../shared/model/held';
import { ownLayer, selectedLayer } from '../../../shared/model/layer-values';
import { useTarget } from '../../../shared/model/looking';
import { toneOn } from '../lib/tone';

const say = (title: string, description?: string) =>
  toast.add({ type: 'info', title, description });

/**
 * Picking a tone of the photo on its curve: over the photo the graph shows
 * where on it the tone under the pointer is, a press takes the point there
 * (or puts one), and up and down moves it a level a pixel. One drag is one
 * undo. By the keys: the arrows move the place, Enter takes it, and the
 * point on the graph has the arrows from there.
 */
export function CurvePickStage({ photoId }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Stage photo={photo} /> : null;
}

function Stage({ photo }: { photo: Photo }) {
  const t = useT();
  const stage = useRef<HTMLButtonElement>(null);
  const { target } = useTarget(photo);
  const step =
    target.kind === 'step' && target.step.toolId === CURVE_LAYER
      ? target.step
      : null;
  const layer = step
    ? selectedLayer(photo, step)
    : ownLayer(photo, CURVE_LAYER);
  const picture = useStepPicture(photo.id, layer.into);
  // The photo's own curve is under its layers: with no photo there, it has
  // nothing of what is seen.
  const blank = useBlankBottom(photo.id, holdsPhotos(photo), !step) && !step;
  const [at, setAt] = useState<Place | null>(null);
  useStageFocus(stage);

  const values = layer.values as CurveValues;
  const toneAt = (place: Place | null) => {
    const color = place && picture && meanAt(picture, place);
    return color
      ? toneOn(values, channelOf(useCurveView.getState().view), color)
      : null;
  };
  const point = (place: Place | null) =>
    useCurveView.setState({ mark: blank ? null : toneAt(place) });

  /** The point for a place, found or new, and the points with it; null, and why is said, where there is none. */
  const take = (place: Place) => {
    if (blank) {
      say(
        translate('There is no photo under what you see'),
        translate(
          'This curve is on the empty canvas. Select what is on it and add Curves over it.',
        ),
      );
      return null;
    }
    if (!step && heldOwn(photo, [CURVE_LAYER]).length) {
      // The photo's values say why, and turn it back on.
      showColumnForLayer();
      triedHeld();
      putDown(photo.id);
      return null;
    }
    if (!picture) return null;
    const tone = toneAt(place);
    if (tone === null) {
      say(translate('Nothing of the photo is there'));
      return null;
    }
    const channel = channelOf(useCurveView.getState().view);
    return { channel, ...withPointAt(values.curve[channel], tone) };
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || !event.isPrimary) return;
    const place = placeOn(stage.current, event.clientX, event.clientY);
    const taken = place && take(place);
    if (!taken) return;
    const { channel, points, index } = taken;
    const from = pointOf(points, index);
    const { clientY } = event;
    const write = (next: typeof points) =>
      layer.set({ curve: withChannel(values.curve, channel, next) });
    useCurveView.setState({ mark: null, active: index });
    follow(event, {
      live: true,
      of: step ? [step.id] : [],
      start: () => {
        if (points !== values.curve[channel]) write(points);
      },
      move: (moved) =>
        write(
          withPointMoved(points, index, {
            x: from.x,
            y: from.y + (clientY - moved.clientY) / 255,
          }),
        ),
      end: (done) => {
        if (!done) useCurveView.setState({ active: null });
      },
    });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const place = placeByKey(event, at);
    if (place) {
      setAt(place);
      point(place);
      return;
    }
    if ((event.key !== 'Enter' && event.key !== ' ') || !at) return;
    event.preventDefault();
    event.stopPropagation();
    const taken = take(at);
    if (!taken) return;
    const { channel, points, index } = taken;
    layer.set({ curve: withChannel(values.curve, channel, points) });
    useCurveView.setState({ mark: null, active: index });
    showColumnForLayer();
    // The point once it is drawn: the arrows are its from here.
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>(`[data-curve-point="${index}"]`)
          ?.focus(),
      ),
    );
  };

  return (
    <button
      ref={stage}
      type="button"
      data-curve-pick
      aria-label={t('Pick a tone on the photo')}
      className="absolute inset-0 h-full w-full cursor-ns-resize touch-none appearance-none bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onPointerDown={onPointerDown}
      onPointerMove={(event) => {
        if (event.buttons || event.pointerType === 'touch') return;
        setAt(null);
        point(placeOn(stage.current, event.clientX, event.clientY));
      }}
      onPointerLeave={(event) => {
        if (!event.buttons) point(null);
      }}
      onKeyDown={onKeyDown}
    >
      {at ? (
        <span
          aria-hidden="true"
          style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }}
          className="absolute size-3 -translate-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_black]"
        />
      ) : null}
    </button>
  );
}
