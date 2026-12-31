'use client';

import {
  aimedAt,
  itemsOf,
  type ReadThing,
  type ToolStageProps,
  useModelsNeed,
} from '@photo/editor';
import type { Rect } from '@photo/engine';
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import { keysOf, type Moved } from '../../../shared/lib/stage/drag-on-stage';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { OnPicture } from '../../../shared/ui/stage/drawn-line';
import { boxFrom, type XY } from '../lib/box';
import { KeysHeld } from '../lib/keys';
import { boxPath } from '../lib/live-line';
import { pressOnPhoto } from '../lib/press-on-photo';
import { useLiveLine } from '../lib/use-live-line';
import { pickAt, pickInBox } from '../model/find';
import { useFindValues, usePaintAhead } from '../model/find-values';
import { useAreaTools } from '../model/options';
import { type HandAt, PaintAhead } from '../model/paint-ahead';
import { startReading, useReadingOf } from '../model/reading';
import { AreaSurface, type Hover } from './area-surface';

/** How far (CSS px) a press goes before it is a drag. */
const SLOP = { mouse: 3, finger: 8 };
/** A finger that rests this long (ms) looks for its place; one that goes on at once draws a box. */
const REST = 250;

/**
 * The tools that find: what is under the pointer is painted before it is
 * pressed, a press picks it, on what is selected too. A drag boxes a thing
 * (`object`); with the others the paint follows it, and it picks where it
 * is let go of. A finger sees what is under it once it has rested.
 */
export function FindStage({
  photoId,
  thing,
}: Pick<ToolStageProps, 'photoId'> & { thing: ReadThing }) {
  const frame = useFrame(photoId);
  const [keys] = useState(() => new KeysHeld());
  const { within, line } = useLiveLine();
  const pressing = useRef(false);
  const ahead = useRef<PaintAhead | null>(null);
  /** Where it was last told to be: what paints may come later, when its models are known of. */
  const hand = useRef<HandAt | null>(null);
  const paints = usePaintAhead((s) => s.on);
  const here = useModelsNeed(itemsOf(thing)).state === 'here';
  // Who and how far is there, a press asks too; a thing is only painted for.
  const reads = here && (paints || thing === 'people' || thing === 'depth');
  const reading = useReadingOf(photoId, thing);
  /** What it is painted by, besides the place. */
  const values = JSON.stringify([
    useFindValues(photoId, 'color'),
    useFindValues(photoId, 'people'),
  ]);
  const sizeNow = useRef(frame);
  useEffect(() => {
    sizeNow.current = frame;
  }, [frame]);

  useEffect(
    () => (reads ? startReading(photoId, thing) : undefined),
    [reads, photoId, thing],
  );

  useEffect(() => {
    if (!reads || !paints || thing === 'depth') return;
    const made = new PaintAhead(photoId, thing, () => sizeNow.current);
    ahead.current = made;
    made.to(hand.current);
    return () => {
      made.close();
      ahead.current = null;
    };
  }, [reads, paints, photoId, thing]);

  // Read just now, or other values to go by: the place it is at is painted anew.
  const state = reading?.state;
  // biome-ignore lint/correctness/useExhaustiveDependencies: as any of them changes
  useEffect(() => ahead.current?.again(), [state, values]);

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const finger = event.pointerType === 'touch';
    const selected = !!aimedAt(photoId)?.area;
    const change =
      keys.press(keysOf(event), selected) ?? useAreaTools.getState().change;
    let start: XY | null = null;
    let last: Moved | null = null;
    let box: Rect | null = null;
    /** The paint follows it: no box. */
    let looks = thing !== 'object';
    const rest = finger
      ? setTimeout(() => {
          if (last?.dragged) return;
          looks = true;
          if (last) ahead.current?.to(last);
        }, REST)
      : undefined;

    const draw = (to: Moved) => {
      start ??= to.at;
      last = to;
      if (!to.dragged) return;
      if (looks) {
        ahead.current?.to(to);
        return;
      }
      const { shift: square, alt: middle } = keys.shaping(to.keys);
      ahead.current?.clear();
      box = boxFrom(start, to.at, { fit: 'free' }, { square, middle });
      line.current?.set(boxPath('rect', box));
    };
    const off = () => {
      clearTimeout(rest);
      pressing.current = false;
      line.current?.clear();
      if (finger) ahead.current?.to(null);
      useAreaTools.setState({ drawing: null });
    };

    pressing.current = true;
    useAreaTools.setState({ drawing: change });
    pressOnPhoto(event, {
      photoId,
      frame,
      slop: finger ? SLOP.finger : SLOP.mouse,
      pushes: false,
      draw,
      drop: (to) => {
        ahead.current?.press(to);
        off();
        if (box) void pickInBox(photoId, box, change, frame);
        else void pickAt(photoId, thing, to.at, change, frame);
      },
      off,
    });
  };

  const onHover = (now: Hover | null) => {
    if (pressing.current) return;
    hand.current = now;
    ahead.current?.to(now);
  };

  const onEnter = (at: XY) => {
    ahead.current?.press({ at, client: null });
    void pickAt(photoId, thing, at, useAreaTools.getState().change, frame);
  };

  return (
    <AreaSurface
      photoId={photoId}
      frame={frame}
      keys={keys}
      onPress={onPress}
      onHover={onHover}
      onEnter={onEnter}
      finds
      cursor={reading?.state === 'reading' ? 'progress' : undefined}
    >
      <OnPicture frame={frame} ref={within} />
    </AreaSurface>
  );
}
