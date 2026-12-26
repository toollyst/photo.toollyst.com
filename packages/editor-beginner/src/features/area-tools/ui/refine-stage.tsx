'use client';

import {
  BRUSH_KEYS,
  handOnEdge,
  isTypingTarget,
  keyCommand,
  strokeEdge,
  strokeOnEdge,
  type ToolStageProps,
  useAimedAt,
} from '@photo/editor';
import type { EdgeStroke } from '@photo/engine';
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  dragOnStage,
  keysOf,
  type Moved,
} from '../../../shared/lib/drag-on-stage';
import { useFrame } from '../../../shared/lib/use-frame';
import {
  nextEdgeLook,
  REFINE_TOOL,
  showBefore,
} from '../../../shared/model/edge-look';
import {
  brushStep,
  pxBrush,
  setPxBrush,
  usePxBrush,
} from '../../../shared/model/px-brush';
import { fingerGone, showUnder } from '../../../shared/ui/finger-loupe';
import type { XY } from '../lib/box';
import { KeysHeld } from '../lib/keys';
import { REFINE_KEYS, strokeDoes, useRefineBrush } from '../model/refine';
import { AreaSurface, type Hover } from './area-surface';

/** A hand moves this far on the screen, in CSS px, for a point of its way. */
const GAP = 0.75;
/** To where a pixel of the largest photo is told in a hundredth. */
const share = (value: number) => Math.round(value * 1e7) / 1e7;

/** A stroke under way: where it went, in pixels of the picture. */
type Way = { points: XY[]; stroke: EdgeStroke };

/**
 * The brush that refines the edge of what is selected: a stroke finds the
 * edge under it again, adds or takes away, and shows as it is painted. One
 * stroke is one undo. The keys of the brush, the views and the edge before
 * refining are the tool's too.
 */
export function RefineStage({ photoId }: Pick<ToolStageProps, 'photoId'>) {
  const frame = useFrame(photoId);
  const [keys] = useState(() => new KeysHeld());
  const short = Math.min(frame.width, frame.height);
  const size = usePxBrush(REFINE_TOOL, short);
  const ring = useRef<HTMLSpanElement>(null);
  const way = useRef<Way | null>(null);
  const selected = !!useAimedAt(photoId)?.area;
  const { brush, turned } = useRefineBrush();
  const does = strokeDoes(brush, turned);

  /** Puts the ring where the brush is; null: nowhere. */
  const putRing = (at: XY | null) => {
    const element = ring.current;
    if (!element) return;
    element.style.opacity = at ? '1' : '0';
    if (!at) return;
    element.style.left = `${(100 * at.x) / frame.width}%`;
    element.style.top = `${(100 * at.y) / frame.height}%`;
  };

  const begin = (at: XY, alt: boolean) => {
    const now = pxBrush(REFINE_TOOL, short);
    const stroke: EdgeStroke = {
      brush: strokeDoes(useRefineBrush.getState().brush, alt),
      size: (100 * now) / short,
      points: [],
    };
    way.current = { points: [], stroke };
    handOnEdge(photoId);
    go([at], 0);
  };
  /** On through these, those nearer than `gap` pixels to the last left out. */
  const go = (points: readonly XY[], gap: number) => {
    const now = way.current;
    if (!now) return;
    let added = false;
    for (const point of points) {
      const last = now.points.at(-1);
      if (last && Math.hypot(point.x - last.x, point.y - last.y) < gap) {
        continue;
      }
      now.points.push(point);
      added = true;
    }
    if (!added) return;
    now.stroke = {
      ...now.stroke,
      points: now.points.flatMap(({ x, y }) => [
        share(x / frame.width),
        share(y / frame.height),
      ]),
    };
    strokeOnEdge({ photoId, stroke: now.stroke });
  };
  const end = (done: boolean) => {
    const now = way.current;
    way.current = null;
    if (!now) return;
    // The edit first: the stroke goes on showing as the edge's own.
    if (done) strokeEdge(photoId, now.stroke);
    strokeOnEdge(null);
    handOnEdge(null);
  };

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    if (!selected) return;
    const finger = event.pointerType === 'touch';
    const { alt } = keysOf(event);
    let begun = false;
    const draw = ({ at, trail, client, keys: held }: Moved, box: number) => {
      if (!begun) {
        begun = true;
        begin(at, alt);
      }
      // ⇧ held from the press on goes straight.
      go(trail.length ? trail : [at], GAP / box);
      putRing(at);
      if (finger) {
        const reach = pxBrush(REFINE_TOOL, short) / 2;
        const d = `M${at.x - reach} ${at.y}a${reach} ${reach} 0 1 0 ${2 * reach} 0a${reach} ${reach} 0 1 0 ${-2 * reach} 0Z`;
        showUnder(
          { at, trail, client, keys: held, dragged: true, space: false },
          d,
          frame,
        );
      }
    };
    const picture =
      event.currentTarget.closest('[data-photo-shown]') ?? event.currentTarget;
    dragOnStage(event, {
      photoId,
      frame,
      slop: 0,
      move: (now) =>
        draw(now, picture.getBoundingClientRect().width / frame.width),
      end: (done) => {
        fingerGone();
        end(done);
        if (finger) putRing(null);
      },
    });
  };

  const onHover = (now: Hover | null) => {
    if (way.current && !now?.client) {
      // The keyboard's cross paints as it goes.
      if (now) go([now.at], 0.01);
    }
    putRing(now?.at ?? null);
  };
  /** Enter with the cross: a stroke begins there, and ends with the next. */
  const onEnter = (at: XY) => {
    if (!selected) return;
    if (way.current) end(true);
    else begin(at, false);
  };

  // ⌥ turns the brush round, whatever is under the pointer.
  useEffect(() => {
    const tell = (alt: boolean) => {
      if (useRefineBrush.getState().turned !== alt) {
        useRefineBrush.setState({ turned: alt });
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Alt') tell(event.type === 'keydown');
      if (isTypingTarget(event.target)) return;
      const command = keyCommand(event);
      if (command === REFINE_KEYS.before.id) {
        event.preventDefault();
        showBefore(event.type === 'keydown');
        return;
      }
      if (event.type !== 'keydown') return;
      if (command === REFINE_KEYS.look.id) nextEdgeLook();
      else if (command === BRUSH_KEYS.smaller.id) {
        setPxBrush(REFINE_TOOL, brushStep(pxBrush(REFINE_TOOL, short), -1));
      } else if (command === BRUSH_KEYS.larger.id) {
        setPxBrush(REFINE_TOOL, brushStep(pxBrush(REFINE_TOOL, short), 1));
      } else return;
      event.preventDefault();
    };
    const letGo = () => {
      tell(false);
      showBefore(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    window.addEventListener('blur', letGo);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', letGo);
      letGo();
    };
  }, [short]);

  // Put down in the middle of a stroke, it is none.
  useLayoutEffect(
    () => () => {
      if (!way.current) return;
      way.current = null;
      strokeOnEdge(null);
      handOnEdge(null);
    },
    [],
  );

  return (
    <AreaSurface
      photoId={photoId}
      frame={frame}
      keys={keys}
      paints
      cursor={selected ? 'none' : 'not-allowed'}
      onPress={onPress}
      onHover={onHover}
      onEnter={onEnter}
    >
      <span
        ref={ring}
        aria-hidden="true"
        data-edge-brush={does}
        style={{
          opacity: 0,
          width: `${(100 * size) / frame.width}%`,
          height: `${(100 * size) / frame.height}%`,
        }}
        className="pointer-events-none absolute grid -translate-1/2 place-items-center rounded-full border border-white shadow-[0_0_0_1px_black]"
      >
        <span className="font-mono text-2xs leading-none text-white [text-shadow:0_0_2px_black]">
          {does === 'add' ? '+' : does === 'take' ? '−' : ''}
        </span>
      </span>
    </AreaSurface>
  );
}
