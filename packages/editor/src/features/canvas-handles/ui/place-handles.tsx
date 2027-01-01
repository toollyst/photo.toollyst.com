'use client';

import type { PathXY, Size } from '@photo/engine';
import { useRef, useState } from 'react';
import { follow, type StepPlace } from '../../../entities/photo';
import { useT } from '../../../shared/i18n';
import { boxOn, flatAt } from '../../../shared/lib/stage-turn';
import { heldIn, hundredths, type Pixels } from '../lib/place-geometry';
import { useStageRoom } from '../lib/use-stage-room';
import { ArcHandles } from './arc-handles';
import { CornerHandles } from './corner-handles';
import { EndsHandles } from './ends-handles';
import { aside } from './light-line';
import { PathPlaces } from './path-places';
import { PinHandles } from './pin-handles';
import { PointHandles } from './point-handles';
import { AxisHandles, SpacingHandles } from './repeat-handles';
import { TurnHandles, WayHandles } from './way-handles';
import { ZoneHandles } from './zone-handles';

/** What the handles of one place are given to be dragged with. */
export type Holding = {
  /** What is in hand; null when nothing is. */
  held: string | null;
  /** Follows a press from its place to where the pointer is, both in CSS pixels of the picture's box. */
  hold: (
    id: string,
    move: (from: Pixels, now: Pixels, event: PointerEvent) => void,
  ) => (event: React.PointerEvent<Element>) => void;
  /**
   * Writes values the step holds, by their props' paths. `once`: an undo of
   * its own, not one with the change before it.
   */
  set: (values: [path: string, value: unknown][], once?: boolean) => void;
};

/**
 * What a layer's values draw on the photo, dragged there: places, a sharp
 * zone, a way, a turn, a line across, the room between copies, pins, a path
 * (`StagePlace`). Each is drawn and moved
 * by what it is, whatever the layer. One past the stage's edge stands at it,
 * to be pulled back. What isn't in hand dims while something is dragged, so
 * the result shows.
 */
export function PlaceHandles({
  places,
  stepId,
  image,
  view,
  onChange,
}: {
  places: readonly StepPlace[];
  stepId: string;
  /** The picture they are on, in pixels. */
  image: Size;
  /** Another whenever the picture moved on its stage. */
  view: unknown;
  onChange: Holding['set'];
}) {
  const t = useT();
  const area = useRef<HTMLDivElement>(null);
  const at = useStageRoom(area, view);
  const [held, setHeld] = useState<string | null>(null);

  const hold: Holding['hold'] = (id, move) => (event) => {
    const element = area.current;
    if (!element || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget;
    if (target instanceof HTMLElement) target.focus({ preventScroll: true });
    const box = boxOn(element);
    const place = (e: { clientX: number; clientY: number }) => ({
      x: flatAt(e).x - box.left,
      y: flatAt(e).y - box.top,
    });
    const from = place(event);
    follow(event, {
      move: (e) => {
        setHeld(id);
        move(from, place(e), e);
      },
      end: () => setHeld(null),
    });
  };
  const holding = { held, hold, set: onChange };

  const middles = places.flatMap((place) =>
    place.type === 'point' ||
    place.type === 'zone' ||
    place.type === 'turn' ||
    place.type === 'axis'
      ? [
          {
            id: place.paths.join(),
            label:
              place.type === 'point'
                ? t(place.label)
                : t('{name}: center', { name: t(place.label) }),
            x: place.x,
            y: place.y,
            ...(place.type === 'point'
              ? { line: place.line, within: place.within }
              : {}),
            paths: place.paths,
          },
        ]
      : [],
  );
  /** A place of the picture as it is shown: at the stage's edge when it is past it. */
  const shown = ({ x, y }: PathXY): PathXY => {
    if (!at?.width || !at.height) return { x, y };
    const to = heldIn({ x: x * at.width, y: y * at.height }, at.room);
    return { x: to.x / at.width, y: to.y / at.height };
  };

  return (
    <div
      ref={area}
      data-testid="place-handles"
      className="pointer-events-none absolute inset-0 select-none"
    >
      {at?.width
        ? places.map((place) => {
            switch (place.type) {
              case 'zone':
                return (
                  <ZoneHandles
                    key={place.label}
                    zone={place}
                    at={at}
                    {...holding}
                  />
                );
              case 'way':
                return (
                  <WayHandles
                    key={place.label}
                    way={place}
                    at={at}
                    {...holding}
                  />
                );
              case 'turn':
                return (
                  <TurnHandles
                    key={place.label}
                    turn={place}
                    at={at}
                    {...holding}
                  />
                );
              case 'axis':
                return (
                  <AxisHandles
                    key={place.label}
                    axis={place}
                    at={at}
                    {...holding}
                  />
                );
              case 'spacing':
                return (
                  <SpacingHandles
                    key={place.label}
                    spacing={place}
                    at={at}
                    {...holding}
                  />
                );
              case 'ends':
                return (
                  <EndsHandles
                    key={place.label}
                    ends={place}
                    image={image}
                    at={at}
                    {...holding}
                  />
                );
              case 'corners':
                return (
                  <CornerHandles
                    key={place.label}
                    rounded={place}
                    image={image}
                    at={at}
                    {...holding}
                  />
                );
              case 'arc':
                return (
                  <ArcHandles
                    key={place.label}
                    arc={place}
                    image={image}
                    at={at}
                    {...holding}
                  />
                );
              case 'pins':
                return (
                  <PinHandles
                    key={place.prop}
                    pins={place}
                    stepId={stepId}
                    at={at}
                    {...holding}
                  />
                );
              case 'path':
                return (
                  <PathPlaces
                    key={place.prop}
                    lines={place}
                    stepId={stepId}
                    image={image}
                    at={at}
                    shown={shown}
                    set={onChange}
                  />
                );
              default:
                return null;
            }
          })
        : null}
      {middles.length ? (
        <PointHandles
          points={middles}
          image={image}
          shown={shown}
          className={aside(held)}
          onMove={(id, to) => {
            const point = middles.find((each) => each.id === id);
            if (!point) return;
            onChange([
              [point.paths[0], hundredths(to.x * 100)],
              [point.paths[1], hundredths(to.y * 100)],
            ]);
          }}
        />
      ) : null}
    </div>
  );
}
