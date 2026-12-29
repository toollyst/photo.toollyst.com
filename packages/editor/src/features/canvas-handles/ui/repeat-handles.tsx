'use client';

import type { StepPlace } from '../../../entities/photo';
import { useT } from '../../../shared/i18n';
import {
  heldIn,
  hundredths,
  type Pixels,
  shareOf,
  within180,
} from '../lib/place-geometry';
import type { StageRoom } from '../lib/use-stage-room';
import { Grip } from './grip';
import { aside, LightLine } from './light-line';
import type { Holding } from './place-handles';

/** How far from its middle a line's grips stand (CSS px), at any zoom. */
const OFF = 72;

/** A line across the whole photo, turned by a grip on either side of its middle. */
export function AxisHandles({
  axis,
  at,
  held,
  hold,
  set,
}: {
  axis: Extract<StepPlace, { type: 'axis' }>;
  at: StageRoom;
} & Holding) {
  const t = useT();
  const middle = heldIn(
    { x: axis.x * at.width, y: axis.y * at.height },
    at.room,
  );
  const angle = (axis.angle * Math.PI) / 180;
  const along = (by: number): Pixels => ({
    x: middle.x + Math.cos(angle) * by,
    y: middle.y + Math.sin(angle) * by,
  });
  const far = at.width + at.height;
  const [from, to] = [along(-far), along(far)];
  /** `side`: 1 or -1, which end of it is in hand. */
  const turn = (side: number, now: Pixels) =>
    set([
      [
        axis.prop,
        Math.round(
          within180(
            (Math.atan2(side * (now.y - middle.y), side * (now.x - middle.x)) *
              180) /
              Math.PI,
          ),
        ),
      ],
    ]);
  const name = t(axis.label);
  return (
    <>
      <svg aria-hidden="true" className="absolute inset-0 size-full">
        <LightLine d={`M ${from.x} ${from.y} L ${to.x} ${to.y}`} dashed />
      </svg>
      {[1, -1].map((side) => (
        <Grip
          key={side}
          at={along(side * OFF)}
          value={{
            label: t('{name}: turn', { name }),
            now: Math.round(axis.angle),
            min: -180,
            max: 180,
            text: `${Math.round(axis.angle)}°`,
          }}
          onPress={hold(`axis${side}`, (_from, now) => turn(side, now))}
          onStep={(by) =>
            set([[axis.prop, hundredths(within180(axis.angle + by))]])
          }
          className={aside(held, `axis${side}`)}
        />
      ))}
    </>
  );
}

/** The copy beside what is repeated and the one under it, each pulled nearer or farther: every other goes as far. */
export function SpacingHandles({
  spacing: { label, box, ways },
  at,
  held,
  hold,
  set,
}: {
  spacing: Extract<StepPlace, { type: 'spacing' }>;
  at: StageRoom;
} & Holding) {
  const t = useT();
  const short = Math.min(at.width, at.height);
  const middle = {
    x: (box.x + box.width / 2) * at.width,
    y: (box.y + box.height / 2) * at.height,
  };
  const size = { x: box.width * at.width, y: box.height * at.height };
  const names = {
    x: t('{name}: room across', { name: t(label) }),
    y: t('{name}: room down', { name: t(label) }),
  };
  return (
    <>
      {ways.map(({ way, prop, gap }) => {
        const put = (next: number) =>
          set([[prop, hundredths(Math.min(100, Math.max(-50, next)))]]);
        const place = {
          ...middle,
          [way]: middle[way] + size[way] + (gap / 100) * short,
        };
        return (
          <span key={way} className="contents">
            <svg
              aria-hidden="true"
              className="absolute inset-0 size-full overflow-visible"
            >
              <LightLine
                d={`M ${middle.x} ${middle.y} L ${place.x} ${place.y}`}
                dashed
              />
            </svg>
            <Grip
              at={heldIn(place, at.room)}
              value={{
                label: names[way],
                now: Math.round(gap),
                min: -50,
                max: 100,
                text: `${Math.round(gap * 10) / 10}%`,
              }}
              onPress={hold(`gap${way}`, (from, now) =>
                put(gap + shareOf(now[way] - from[way], at)),
              )}
              onStep={(by) => put(gap + by)}
              className={aside(held, `gap${way}`)}
            />
          </span>
        );
      })}
    </>
  );
}
