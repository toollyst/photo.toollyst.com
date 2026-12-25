'use client';

import { useState } from 'react';

import type { StepPlace } from '../../../entities/photo';
import { useT } from '../../../shared/i18n';
import {
  arcPath,
  arrowEnd,
  arrowTo,
  heldIn,
  hundredths,
  onCircle,
  type Pixels,
  reachOf,
  turnTo,
  within180,
} from '../lib/place-geometry';
import type { StageRoom } from '../lib/use-stage-room';
import { Grip } from './grip';
import { aside, LightLine } from './light-line';
import type { Holding } from './place-handles';

/** The least the arrow's grip stands off its middle (CSS px), however short it is. */
const OFF = 36;
/** How far from its middle a turn's arc is drawn (CSS px), at any zoom. */
const ARC = 64;

/** An arrow's head, its point at `to`. */
export function headAt(to: Pixels, angle: number, size = 11): string {
  const side = (turn: number) =>
    `${to.x - size * Math.cos(angle + turn)} ${to.y - size * Math.sin(angle + turn)}`;
  return `M ${side(0.5)} L ${to.x} ${to.y} L ${side(-0.5)}`;
}

/** The way everything moved and how far: an arrow about the photo's middle, its end pulled anywhere. */
export function WayHandles({
  way,
  at,
  held,
  hold,
  set,
}: {
  way: Extract<StepPlace, { type: 'way' }>;
  at: StageRoom;
} & Holding) {
  const t = useT();
  const middle = { x: at.width / 2, y: at.height / 2 };
  const end = arrowEnd(way.angle, way.length, at);
  const half = Math.hypot(end.x, end.y);
  const angle = (-way.angle * Math.PI) / 180;
  const along = (by: number): Pixels => ({
    x: middle.x + Math.cos(angle) * by,
    y: middle.y + Math.sin(angle) * by,
  });
  /** How far its grips stand from the middle: past the end of a short one. */
  const stands = Math.max(OFF, half);
  /** As far as the one in hand is pulled, whatever the arrow makes of it. */
  const [pulled, setPulled] = useState(stands);
  const standsAs = (id: string) => (held === id ? pulled : stands);
  /** One grip pulled by so much: `side` 1 at its end, -1 at its tail. */
  const pull = (side: 1 | -1, by: Pixels) => {
    const grip = along(side * stands);
    const x = side * (grip.x + by.x - middle.x);
    const y = side * (grip.y + by.y - middle.y);
    const far = Math.hypot(x, y);
    if (!far) return;
    setPulled(far);
    const share = reachOf(far, half, OFF) / far;
    const next = arrowTo({ x: x * share, y: y * share }, at);
    set([
      [way.props.angle, hundredths(next.angle)],
      [
        way.props.length,
        hundredths(Math.min(200, Math.max(0.01, next.length))),
      ],
    ]);
  };
  const name = t(way.label);
  const [from, to] = [along(-half), along(half)];
  const past = along(standsAs('way'));
  return (
    <>
      <svg
        aria-hidden="true"
        className="absolute inset-0 size-full overflow-visible"
      >
        {half < standsAs('way') ? (
          <LightLine
            d={`M ${to.x} ${to.y} L ${past.x} ${past.y}`}
            dashed
            className="opacity-50"
          />
        ) : null}
        <LightLine
          d={`M ${from.x} ${from.y} L ${to.x} ${to.y} ${headAt(to, angle)}`}
        />
      </svg>
      <Grip
        at={heldIn(along(standsAs('way')), at.room)}
        value={{
          label: t('{name}: way and distance', { name }),
          now: Math.round(way.length),
          min: 0,
          max: 200,
          text: t('{length}% at {angle}°', {
            length: Math.round(way.length * 10) / 10,
            angle: Math.round(way.angle * 10) / 10,
          }),
        }}
        onPress={hold('way', (start, now) =>
          pull(1, { x: now.x - start.x, y: now.y - start.y }),
        )}
        // The keys pull its end: longer and shorter, and round.
        onStep={(by) =>
          set([
            [
              way.props.length,
              hundredths(Math.min(200, Math.max(0.01, way.length + by))),
            ],
          ])
        }
        className={aside(held, 'way')}
      />
      <Grip
        at={heldIn(along(-standsAs('tail')), at.room)}
        value={{
          label: t('{name}: turn', { name }),
          now: Math.round(way.angle),
          min: -180,
          max: 180,
          text: `${Math.round(way.angle * 10) / 10}°`,
        }}
        onPress={hold('tail', (start, now) =>
          pull(-1, { x: now.x - start.x, y: now.y - start.y }),
        )}
        onStep={(by) =>
          set([[way.props.angle, hundredths(within180(way.angle + by))]])
        }
        className={aside(held, 'tail')}
      />
    </>
  );
}

/** How far everything turned: an arc about its middle, as much of it as the turn, evenly to both sides of up. */
export function TurnHandles({
  turn,
  at,
  held,
  hold,
  set,
}: {
  turn: Extract<StepPlace, { type: 'turn' }>;
  at: StageRoom;
} & Holding) {
  const t = useT();
  const middle = heldIn(
    { x: turn.x * at.width, y: turn.y * at.height },
    at.room,
  );
  const half = turn.turn / 720;
  const end = onCircle(half, ARC);
  // The whole way round the arc's end would be under its start.
  const by = (steps: number) =>
    set([
      [turn.prop, Math.min(360, Math.max(1, Math.round(turn.turn + steps)))],
    ]);
  return (
    <>
      <svg
        aria-hidden="true"
        className="absolute inset-0 size-full overflow-visible"
      >
        <g transform={`translate(${middle.x} ${middle.y})`}>
          <LightLine
            d={`${arcPath(-half, half, ARC)} ${headAt(end, 2 * Math.PI * half, 9)}`}
          />
        </g>
      </svg>
      <Grip
        at={{ x: middle.x + end.x, y: middle.y + end.y }}
        value={{
          label: t('{name}: how far', { name: t(turn.label) }),
          now: Math.round(turn.turn),
          min: 1,
          max: 360,
          text: `${Math.round(turn.turn)}°`,
        }}
        onPress={hold('spin', (_start, now) =>
          set([
            [
              turn.prop,
              Math.round(turnTo({ x: now.x - middle.x, y: now.y - middle.y })),
            ],
          ]),
        )}
        onStep={by}
        className={aside(held, 'spin')}
      />
    </>
  );
}
