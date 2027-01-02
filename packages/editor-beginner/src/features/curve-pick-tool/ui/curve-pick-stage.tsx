'use client';

import { heldOwn } from '@photo/doc';
import {
  cn,
  flatAt,
  type Photo,
  type Points,
  pointOf,
  putDown,
  type ToolStageProps,
  translate,
  usePhotoStore,
  useT,
  withChannel,
  withPointAt,
  withPointMoved,
} from '@photo/editor';
import {
  type KeyboardEvent,
  type PointerEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { meanAt } from '../../../shared/lib/mean-color';
import {
  type Place,
  placeByKey,
  placeOn,
  useStageFocus,
} from '../../../shared/lib/stage/stage-places';
import {
  colorRead,
  followColor,
  type Read,
  useStepColor,
} from '../../../shared/lib/step-color';
import { showColumnForLayer } from '../../../shared/model/column';
import { ownLayer, selectedLayer } from '../../../shared/model/layer-values';
import {
  CURVE_LAYER,
  type CurveValues,
  channelOf,
  useCurveView,
} from '../../../shared/model/stage/curve-view';
import { useTarget } from '../../../shared/model/stage/looking';
import { triedHeld } from '../../../shared/model/tools/held';
import { toneOn } from '../lib/tone';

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
  // The photo's own curve is under its layers: with no photo there, it has
  // nothing of what is seen.
  const color = useStepColor(photo, layer.into, !step);
  const [busy, setBusy] = useState(false);
  const [at, setAt] = useState<Place | null>(null);
  useStageFocus(stage);
  // As they are when the color is here: a press can wait for it.
  const latest = useRef(layer);
  useLayoutEffect(() => {
    latest.current = layer;
  });

  const point = (place: Place | null) => {
    const seen =
      !color.blank && place && color.picture && meanAt(color.picture, place);
    const channel = channelOf(useCurveView.getState().view);
    useCurveView.setState({
      mark: seen ? toneOn(layer.values as CurveValues, channel, seen) : null,
    });
  };

  /** Nothing can be taken now, whatever is under the pointer; why is said. */
  const refused = (): boolean => {
    if (busy) return true;
    if (!step && heldOwn(photo, [CURVE_LAYER]).length) {
      // The photo's values say why, and turn it back on.
      showColumnForLayer();
      triedHeld();
      putDown(photo.id);
      return true;
    }
    return false;
  };

  /** The point for a color, found or new, and the points with it; null, and why is said, where there is none. */
  const take = (read: Read) => {
    const seen = colorRead(
      read,
      translate(
        'This curve is on the empty canvas. Select what is on it and add Curves over it.',
      ),
    );
    if (!seen) return null;
    const values = latest.current.values as CurveValues;
    const channel = channelOf(useCurveView.getState().view);
    const { points, index } = withPointAt(
      values.curve[channel],
      toneOn(values, channel, seen),
      values.free,
    );
    const write = (next: Points) =>
      latest.current.set({ curve: withChannel(values.curve, channel, next) });
    useCurveView.setState({ mark: null, active: index });
    return { points, index, write, isNew: points !== values.curve[channel] };
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || !event.isPrimary) return;
    const place = placeOn(stage.current, flatAt(event).x, flatAt(event).y);
    if (!place || refused()) return;
    const { clientY } = event;
    followColor(event, color.read(place), {
      take,
      busy: setBusy,
      of: step ? [step.id] : [],
      start: ({ points, write, isNew }) => isNew && write(points),
      move: ({ points, index, write }, moved) => {
        const from = pointOf(points, index);
        write(
          withPointMoved(points, index, {
            x: from.x,
            y: from.y + (clientY - flatAt(moved).y) / 255,
          }),
        );
      },
      end: (done) => {
        if (!done) useCurveView.setState({ active: null });
      },
    });
  };

  const onKeyDown = async (event: KeyboardEvent) => {
    const place = placeByKey(event, at);
    if (place) {
      setAt(place);
      point(place);
      return;
    }
    if ((event.key !== 'Enter' && event.key !== ' ') || !at) return;
    event.preventDefault();
    event.stopPropagation();
    if (refused()) return;
    const read = color.read(at);
    setBusy(true);
    const taken = take(await read);
    setBusy(false);
    if (!taken) return;
    const { index } = taken;
    taken.write(taken.points);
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
      aria-busy={busy}
      className={cn(
        'absolute inset-0 h-full w-full touch-none appearance-none bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-ring',
        busy ? 'cursor-progress' : 'cursor-ns-resize',
      )}
      onPointerDown={onPointerDown}
      onPointerMove={(event) => {
        if (event.buttons || event.pointerType === 'touch') return;
        setAt(null);
        point(placeOn(stage.current, flatAt(event).x, flatAt(event).y));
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
