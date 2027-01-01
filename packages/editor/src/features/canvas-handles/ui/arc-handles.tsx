'use client';

import { boxToImage, imageToBox, type Size } from '@photo/engine';
import { useRef } from 'react';

import type { StepPlace } from '../../../entities/photo';
import { useT } from '../../../shared/i18n';
import { hundredths, type Pixels } from '../lib/place-geometry';
import type { StageRoom } from '../lib/use-stage-room';
import { Grip } from './grip';
import { aside } from './light-line';
import type { Holding } from './place-handles';

/** Held to these with ⇧, degrees. */
const STEP = 15;
/** Two presses this close together make it whole again, ms. */
const TWICE = 400;

const turnOf = (degrees: number) => ((degrees % 360) + 360) % 360;

/**
 * Where a piece of an ellipse begins and where it ends, on its edge: one
 * dragged round changes the piece, and two presses on either make it the
 * whole ellipse again. Whole, one place stands for both: dragged round one
 * way it is where the piece begins, the other way where it ends.
 */
export function ArcHandles({
  arc,
  image,
  at,
  held,
  hold,
  set,
}: {
  arc: Extract<StepPlace, { type: 'arc' }>;
  image: Size;
  at: StageRoom;
} & Holding) {
  const t = useT();
  const last = useRef({ on: '', at: 0 });
  const whole = turnOf(arc.end - arc.start) === 0;

  const placeOf = (degrees: number): Pixels => {
    const angle = (-degrees * Math.PI) / 180;
    const { x, y } = boxToImage(
      { x: 0.5 + Math.cos(angle) / 2, y: 0.5 + Math.sin(angle) / 2 },
      arc.box,
      image,
    );
    return { x: x * at.width, y: y * at.height };
  };
  /** Which way round a place is, as the edge of the ellipse there. */
  const angleOf = ({ x, y }: Pixels) => {
    const there = imageToBox(
      { x: x / at.width, y: y / at.height },
      arc.box,
      image,
    );
    return turnOf((Math.atan2(0.5 - there.y, there.x - 0.5) * 180) / Math.PI);
  };
  const put = (change: { start?: number; end?: number }) =>
    set(
      (['start', 'end'] as const).flatMap((key) => {
        const to = change[key];
        return to === undefined ? [] : [[arc.props[key], hundredths(to)]];
      }),
    );
  const wholeAgain = () => put({ start: 0, end: 360 });
  const turned = (key: 'start' | 'end', to: number) => {
    const other = key === 'start' ? arc.end : arc.start;
    // On the other it would be whole: it stands beside it.
    const clear = turnOf(to - other) === 0 ? to + 1 : to;
    put({ [key]: turnOf(clear) });
  };

  const grip = (key: 'start' | 'end') => {
    const now = arc[key];
    const label = whole
      ? t('Cut a piece')
      : key === 'start'
        ? t('Where the piece begins')
        : t('Where the piece ends');
    /** How far it was turned since it was pressed: past a whole turn is known. */
    let went = 0;
    let before: number | null = null;
    const follow = hold(key, (from, to, event) => {
      before ??= angleOf(from);
      const angle = angleOf(to);
      const by = turnOf(angle - before + 180) - 180;
      before = angle;
      went += by;
      const at15 = (degrees: number) =>
        event.shiftKey ? Math.round(degrees / STEP) * STEP : degrees;
      if (!whole) return turned(key, at15(angle));
      const turn = at15(arc.start + went);
      const away = turn - arc.start;
      if (away > 0) put({ start: turnOf(turn), end: turnOf(arc.start) || 360 });
      else if (away < 0) put({ start: turnOf(arc.start), end: turnOf(turn) });
    });
    return (
      <Grip
        key={key}
        at={placeOf(now)}
        value={{
          label,
          now: Math.round(now),
          min: 0,
          max: 360,
          text: `${Math.round(now * 10) / 10}°`,
        }}
        onPress={(event) => {
          const { on, at: then } = last.current;
          last.current = { on: key, at: event.timeStamp };
          if (on === key && event.timeStamp - then < TWICE && !whole) {
            event.preventDefault();
            wholeAgain();
            return;
          }
          follow(event);
        }}
        onStep={(by) => turned(key, now + by)}
        className={aside(held, key)}
      />
    );
  };
  return whole ? grip('end') : (['start', 'end'] as const).map(grip);
}
