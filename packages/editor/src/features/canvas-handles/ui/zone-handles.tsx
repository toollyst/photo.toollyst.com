'use client';

import type { StepPlace } from '../../../entities/photo';
import { useT } from '../../../shared/i18n';
import {
  axesOf,
  farOf,
  heldIn,
  hundredths,
  type Pixels,
  pixelsOf,
  radiiOf,
  shareOf,
  wayTo,
  within180,
  withRadius,
} from '../lib/place-geometry';
import type { StageRoom } from '../lib/use-stage-room';
import { Grip } from './grip';
import { aside, GRIP, LightLine } from './light-line';
import type { Holding } from './place-handles';

type Zone = Extract<StepPlace, { type: 'zone' }>;

/** Grips stand this far apart (CSS px): each is taken on its own, by a finger too, however small the zone. */
const APART = 46;
/** The least a grip of an ellipse stands off its middle. */
const OFF = 34;
const LENGTH = { min: 0, max: 1000 };

const plus = (a: Pixels, b: Pixels, by = 1): Pixels => ({
  x: a.x + b.x * by,
  y: a.y + b.y * by,
});
const minus = (a: Pixels, b: Pixels): Pixels => plus(a, b, -1);

/**
 * A sharp zone on the photo, as Tilt-Shift and Iris Blur show theirs: what
 * stays sharp within the solid line, all of the blur past the dashed one.
 * Either is pulled anywhere along it, or by its grip; the grip past them
 * turns the zone. Its middle is one of the stage's places (`PointHandles`).
 */
export function ZoneHandles({
  zone,
  at,
  held,
  hold,
  set,
}: {
  zone: Zone;
  at: StageRoom;
} & Holding) {
  const t = useT();
  const { props } = zone;
  const isRound = zone.stretch !== undefined;
  const middle = { x: zone.x * at.width, y: zone.y * at.height };
  const { u, v } = axesOf(zone.angle);
  const inner = pixelsOf(zone.sharp, at);
  const outer = pixelsOf(zone.sharp + zone.fade, at);
  const name = t(zone.label);
  const said = (value: number) => `${Math.round(value * 10) / 10}%`;
  const length = (value: number) =>
    hundredths(Math.min(LENGTH.max, Math.max(LENGTH.min, value)));
  const seen = (place: Pixels) => heldIn(place, at.room);

  /** Follows how far from the middle the pointer is, as the zone counts, from what a value was. */
  const pull = (id: string, was: number, write: (to: number) => void) =>
    hold(id, (from, now) => {
      const far = (place: Pixels) =>
        shareOf(farOf(zone, minus(place, middle)), at);
      write(length(was + far(now) - far(from)));
    });
  const pullSharp = (id = 'sharp') =>
    pull(id, zone.sharp, (to) => set([[props.sharp, to]]));
  const pullFade = pull('fade', zone.fade, (to) => set([[props.fade, to]]));
  const turn = hold('turn', (from, now) => {
    const by = wayTo(minus(now, middle)) - wayTo(minus(from, middle));
    set([[props.angle, hundredths(within180(zone.angle + by))]]);
  });
  const stepTurn = (by: number) =>
    set([[props.angle, hundredths(within180(zone.angle + by))]]);
  const pullRadius = (which: 'along' | 'across') =>
    hold(which, (from, now) => {
      const axis = which === 'along' ? u : v;
      const by = (now.x - from.x) * axis.x + (now.y - from.y) * axis.y;
      const was = radiiOf(zone, inner)[which];
      writeRadius(which, was + by);
    });
  const writeRadius = (which: 'along' | 'across', to: number) => {
    if (!props.stretch) return;
    const next = withRadius(zone, which, to, at);
    set([
      [props.sharp, length(next.sharp)],
      [props.stretch, hundredths(next.stretch)],
    ]);
  };

  const shape = (reach: number) => {
    if (!isRound) return '';
    const { along, across } = radiiOf(zone, reach);
    const [a, b] = [plus(middle, u, along), plus(middle, u, -along)];
    const arc = `A ${along} ${across} ${zone.angle} 0 1`;
    return `M ${a.x} ${a.y} ${arc} ${b.x} ${b.y} ${arc} ${a.x} ${a.y}`;
  };
  /** A band's two lines, over all of the photo and past it. */
  const far = 2 * (at.width + at.height) + Math.hypot(middle.x, middle.y);
  const lines = (reach: number) =>
    [reach, -reach]
      .map((across) => {
        const on = plus(middle, v, across);
        const [a, b] = [plus(on, u, -far), plus(on, u, far)];
        return `M ${a.x} ${a.y} L ${b.x} ${b.y}`;
      })
      .join(' ');
  const outline = isRound ? shape : lines;

  const radii = radiiOf(zone, inner);
  const outerRadii = radiiOf(zone, outer);
  const turnAt = isRound
    ? plus(middle, v, -(Math.max(OFF, outerRadii.across) + OFF))
    : plus(middle, u, 2 * APART);

  return (
    <>
      <svg
        aria-hidden="true"
        className="absolute inset-0 size-full overflow-hidden"
      >
        <LightLine
          d={outline(outer)}
          dashed
          className={aside(held, 'fade')}
          onPress={pullFade}
        />
        <LightLine
          d={outline(inner)}
          className={aside(held, 'sharp', 'along', 'across')}
          onPress={pullSharp()}
        />
      </svg>
      <Grip
        at={seen(turnAt)}
        value={{
          label: t('{name}: turn', { name }),
          now: Math.round(zone.angle),
          min: -180,
          max: 180,
          text: `${Math.round(zone.angle * 10) / 10}°`,
        }}
        onPress={turn}
        onStep={stepTurn}
        className={aside(held, 'turn')}
      >
        <TurnLook />
      </Grip>
      <Grip
        at={seen(
          isRound
            ? plus(middle, u, -Math.max(2 * OFF, outerRadii.along))
            : plus(plus(middle, v, outer), u, -2 * APART),
        )}
        value={{
          label: t('{name}: all blurred from', { name }),
          now: Math.round(zone.fade),
          ...LENGTH,
          text: said(zone.fade),
        }}
        onPress={pullFade}
        onStep={(by) => set([[props.fade, length(zone.fade + by)]])}
        className={aside(held, 'fade')}
      />
      {isRound ? (
        <>
          <Grip
            at={seen(plus(middle, u, Math.max(OFF, radii.along)))}
            value={{
              label: t('{name}: sharp across', { name }),
              now: Math.round(shareOf(radii.along, at)),
              ...LENGTH,
              text: said(shareOf(radii.along, at)),
            }}
            onPress={pullRadius('along')}
            onStep={(by) =>
              writeRadius('along', radii.along + pixelsOf(by, at))
            }
            className={aside(held, 'along')}
          />
          <Grip
            at={seen(plus(middle, v, Math.max(OFF, radii.across)))}
            value={{
              label: t('{name}: sharp down', { name }),
              now: Math.round(shareOf(radii.across, at)),
              ...LENGTH,
              text: said(shareOf(radii.across, at)),
            }}
            onPress={pullRadius('across')}
            onStep={(by) =>
              writeRadius('across', radii.across + pixelsOf(by, at))
            }
            className={aside(held, 'across')}
          />
        </>
      ) : (
        <Grip
          at={seen(plus(plus(middle, v, inner), u, -APART))}
          value={{
            label: t('{name}: sharp to', { name }),
            now: Math.round(zone.sharp),
            ...LENGTH,
            text: said(zone.sharp),
          }}
          onPress={pullSharp()}
          onStep={(by) => set([[props.sharp, length(zone.sharp + by)]])}
          className={aside(held, 'sharp')}
        />
      )}
    </>
  );
}

/** A grip that turns: a ring, open in its middle. */
export const TurnLook = () => (
  <span className={`${GRIP} size-3.5 bg-black/50 pointer-coarse:size-4.5`} />
);
