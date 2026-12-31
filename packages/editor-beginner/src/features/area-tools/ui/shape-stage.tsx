'use client';

import { aimedAt, deselect, type ToolStageProps } from '@photo/editor';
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
import { fingerGone, showUnder } from '../../../shared/ui/stage/finger-loupe';
import { boxFrom, type XY } from '../lib/box';
import { type Held, KeysHeld } from '../lib/keys';
import { boxPath } from '../lib/live-line';
import { pressOnPhoto } from '../lib/press-on-photo';
import { useLiveLine } from '../lib/use-live-line';
import { boxFit, useAreaTools } from '../model/options';
import { selectBox } from '../model/select';
import { AreaSurface, type Hover } from './area-surface';

/** How far (CSS px) a press goes before it is a drag. */
const SLOP = { mouse: 3, finger: 8 };
const NO_KEYS: Held = { shift: false, alt: false };

const moved = (from: XY, start: XY, now: XY): XY => ({
  x: from.x + Math.round(now.x - start.x),
  y: from.y + Math.round(now.y - start.y),
});

const areaOf = (photoId: string) => aimedAt(photoId)?.area;

/**
 * The rectangle and the ellipse: drawn from where the photo is pressed to
 * where it is let go of, or put there in the size set. A press off what is
 * selected, and no drag, selects nothing.
 */
export function ShapeStage({
  photoId,
  kind,
}: Pick<ToolStageProps, 'photoId'> & { kind: 'rect' | 'ellipse' }) {
  const frame = useFrame(photoId);
  const [keys] = useState(() => new KeysHeld());
  const { within, line } = useLiveLine();
  const pressing = useRef(false);
  /** Where the keyboard started one. */
  const anchor = useRef<XY | null>(null);

  // Another size or ratio, or the other of the two: started anew.
  // biome-ignore lint/correctness/useExhaustiveDependencies: of this photo and shape
  useEffect(
    () => () => {
      anchor.current = null;
    },
    [photoId, kind],
  );

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const finger = event.pointerType === 'touch';
    const selected = !!areaOf(photoId);
    const { change: chosen, fit } = useAreaTools.getState();
    const change = keys.press(keysOf(event), selected) ?? chosen;
    const fresh = selected && change === 'replace';
    // Of a set size it is there from the press on.
    const whole = fit === 'size';
    let start: XY | null = null;
    let last: XY | null = null;
    /** Space held: what it is moved from. */
    let grip: { at: XY; start: XY; end: XY } | null = null;
    let box: Rect | null = null;

    const boxAt = (from: XY, to: XY, held: Held) => {
      const { shift: square, alt: middle } = keys.shaping(held);
      return boxFrom(from, to, boxFit(), { square, middle });
    };
    const draw = (to: Moved) => {
      start ??= to.at;
      let end = to.at;
      if (to.space && last) {
        grip ??= { at: last, start, end: last };
        start = moved(grip.start, grip.at, to.at);
        end = moved(grip.end, grip.at, to.at);
      } else grip = null;
      last = to.at;
      if (!to.dragged && !whole) return;
      box = boxAt(start, end, to.keys);
      const d = boxPath(kind, box);
      line.current?.set(d);
      if (finger) showUnder(to, d, frame);
    };
    const off = () => {
      pressing.current = false;
      fingerGone();
      line.current?.clear();
      useAreaTools.setState({ drawing: null });
    };

    anchor.current = null;
    pressing.current = true;
    useAreaTools.setState({ drawing: change });
    pressOnPhoto(event, {
      photoId,
      frame,
      slop: finger ? SLOP.finger : SLOP.mouse,
      pushes: fresh,
      knows: whole,
      draw,
      drop: (to, on) => {
        if (to.dragged || whole) {
          const made = box ?? boxAt(to.at, to.at, to.keys);
          selectBox(photoId, kind, made, change, frame);
        } else if (fresh && !on) deselect(photoId);
        off();
      },
      off,
    });
  };

  const onHover = (now: Hover | null) => {
    if (pressing.current) return;
    const from = anchor.current;
    if (!now || now.client || !from) {
      anchor.current = null;
      line.current?.clear();
      return;
    }
    line.current?.set(boxPath(kind, boxFrom(from, now.at, boxFit())));
  };

  const onEnter = (at: XY) => {
    const { change, fit } = useAreaTools.getState();
    const from = anchor.current;
    if (!from && fit !== 'size') {
      anchor.current = at;
      onHover({ at, keys: NO_KEYS, client: null });
      return;
    }
    anchor.current = null;
    selectBox(photoId, kind, boxFrom(from ?? at, at, boxFit()), change, frame);
    line.current?.clear();
  };

  return (
    <AreaSurface
      photoId={photoId}
      frame={frame}
      keys={keys}
      onPress={onPress}
      onHover={onHover}
      onEnter={onEnter}
    >
      <OnPicture frame={frame} ref={within} />
    </AreaSurface>
  );
}
