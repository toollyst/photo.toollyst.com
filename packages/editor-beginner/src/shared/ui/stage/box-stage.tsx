'use client';

import {
  cn,
  follow,
  goesFree,
  SnapMarks,
  type SnapMarksState,
  snapMove,
  snapSize,
  useStageView,
  useTools,
} from '@photo/editor';
import { type Rect, type Size, type SnapScene, snapPoint } from '@photo/engine';
import {
  Fragment,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useState,
} from 'react';

import {
  around,
  between,
  boxStyle,
  inside,
  onPixels,
  resized,
  type Signs,
  squared,
} from '../../lib/stage/boxes';
import { crossCursor } from '../../lib/stage/cross-cursor';
import { pictureUnder, pixelAt, type XY } from '../../lib/stage/drag-on-stage';
import { PhotoSurface } from './photo-surface';

/** How far a press goes before it is a drag, and the least a box is drawn, in CSS px. */
const SLOP = 3;
const LEAST = 8;
/** Screen px a place lands from. */
const SNAP = 6;

const ARROWS: Readonly<Record<string, XY>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

const HANDLES: readonly { signs: Signs; at: string }[] = [
  { signs: [-1, -1], at: 'top-0 left-0 cursor-nwse-resize' },
  { signs: [0, -1], at: 'top-0 left-1/2 cursor-ns-resize' },
  { signs: [1, -1], at: 'top-0 left-full cursor-nesw-resize' },
  { signs: [1, 0], at: 'top-1/2 left-full cursor-ew-resize' },
  { signs: [1, 1], at: 'top-full left-full cursor-nwse-resize' },
  { signs: [0, 1], at: 'top-full left-1/2 cursor-ns-resize' },
  { signs: [-1, 1], at: 'top-full left-0 cursor-nesw-resize' },
  { signs: [-1, 0], at: 'top-1/2 left-0 cursor-ew-resize' },
];

/** What a drag of some boxes does. */
export type BoxesMoved<Id> = {
  /** Copies of them where they are, which go with the hand from there; null: none can be. */
  copy: () => readonly Id[] | null;
  to: (by: XY) => void;
};

/**
 * Boxes on the photo, in hand: one drawn where there is none, dragged,
 * copied with ⌥, sized by its sides and corners, moved by the arrows and
 * taken away with ⌫. They land on what `sceneOf` says. What they are, and
 * what each of these does to them, is the caller's.
 */
export function BoxStage<Id extends string | number>({
  photoId,
  frame,
  boxes,
  picked,
  onPick,
  sceneOf,
  onMove,
  onSize,
  onDraw,
  onDone,
  onNudge,
  onRemove,
  words,
  draw,
  handle,
  beside,
}: {
  photoId: string;
  frame: Size;
  /** From the bottom up. One that is `still` is picked, not moved or sized. */
  boxes: readonly { id: Id; box: Rect; still?: boolean }[];
  picked: readonly Id[];
  onPick: (ids: readonly Id[]) => void;
  /** What boxes land on, but for these. */
  sceneOf: (but: readonly Id[]) => SnapScene | null;
  onMove: (ids: readonly Id[]) => BoxesMoved<Id>;
  onSize: (id: Id) => (box: Rect) => void;
  onDraw: (box: Rect) => void;
  /** A drag that moved or sized some is over. */
  onDone?: () => void;
  onNudge: (by: XY) => void;
  onRemove: () => void;
  words: { label: string; about: string };
  /** How one is drawn; null: the one being drawn. */
  draw: (one: { id: Id | null; box: Rect; picked: boolean }) => ReactNode;
  /** Named so for tests. */
  handle: string;
  /** More beside the one in hand, while nothing is dragged. */
  beside?: ReactNode;
}) {
  const view = useStageView((s) => s.views[photoId]);
  const dragging = useTools((s) => s.dragging);
  const [drawn, setDrawn] = useState<Rect | null>(null);
  const [marks, setMarks] = useState<SnapMarksState | null>(null);
  const [cursor, setCursor] = useState<'move' | 'draw' | 'default'>('draw');

  const units = (box: Rect): Rect => ({
    x: box.x / frame.width,
    y: box.y / frame.height,
    width: box.width / frame.width,
    height: box.height / frame.height,
  });
  /** The topmost there: a later one lies over those before it. */
  const boxAt = (at: XY) => boxes.findLast(({ box }) => inside(at, box));

  /** A press followed in the canvas's pixels. */
  const press = (
    event: ReactPointerEvent<HTMLElement>,
    {
      move,
      end,
    }: {
      move: (by: XY, event: PointerEvent, scale: number) => void;
      end: (done: boolean, went: boolean) => void;
    },
  ) => {
    const box = pictureUnder(event.currentTarget).getBoundingClientRect();
    const scale = box.width / frame.width;
    const from = { x: event.clientX, y: event.clientY };
    follow(event, {
      of: [],
      slop: SLOP,
      move: (e) =>
        move(
          { x: (e.clientX - from.x) / scale, y: (e.clientY - from.y) / scale },
          e,
          scale,
        ),
      end: (done, went) => {
        setMarks(null);
        end(done, went);
        if (done && went) onDone?.();
      },
    });
  };

  const moveFrom = (event: ReactPointerEvent<HTMLElement>, id: Id) => {
    const adding = event.shiftKey;
    const was = picked.includes(id);
    const which = was ? picked : adding ? [...picked, id] : [id];
    if (!was) onPick(which);
    const going = boxes.filter((each) => which.includes(each.id));
    const moving = going.filter(({ still }) => !still);
    const whole = moving.length ? around(moving.map(({ box }) => box)) : null;
    let scene = sceneOf(which);
    const lay = onMove(which);
    let copying: boolean | null = null;
    press(event, {
      move: (by, e, scale) => {
        if (!whole) return;
        if (copying === null) {
          copying = e.altKey;
          // Once, where they are: the copies go with the hand from there.
          const copies = copying ? lay.copy() : null;
          if (copies) {
            onPick(copies);
            // Those they are copies of stay, to land on.
            scene = sceneOf([]);
          }
        }
        let to = by;
        // ⇧: straight across or down.
        if (e.shiftKey) {
          to =
            Math.abs(by.x) > Math.abs(by.y)
              ? { x: by.x, y: 0 }
              : { x: 0, y: by.y };
        }
        if (scene && !goesFree(e)) {
          const landed = snapMove(
            units({ ...whole, x: whole.x + to.x, y: whole.y + to.y }),
            scene,
            frame,
            scale,
          );
          to = {
            x: to.x + landed.dx * frame.width,
            y: to.y + landed.dy * frame.height,
          };
          setMarks(landed.marks);
        } else setMarks(null);
        lay.to(to);
      },
      end: (done, went) => {
        if (!done) onPick(which);
        else if (!went && was) {
          // A press alone: that one, or with ⇧ all but it.
          onPick(adding ? picked.filter((each) => each !== id) : [id]);
        }
      },
    });
  };

  const drawFrom = (event: ReactPointerEvent<HTMLElement>, start: XY) => {
    const scene = sceneOf([]);
    const box = pictureUnder(event.currentTarget).getBoundingClientRect();
    const near = (SNAP * frame.width) / box.width;
    const land = (at: XY, free: boolean): XY => {
      if (!scene || free) return at;
      const { dx, dy } = snapPoint(at, scene, near);
      return { x: at.x + dx, y: at.y + dy };
    };
    const from = land(start, goesFree(event));
    let to: Rect | null = null;
    press(event, {
      move: (by, e, scale) => {
        const at = land(
          { x: start.x + by.x, y: start.y + by.y },
          goesFree(e) || e.shiftKey,
        );
        const next = between(from, e.shiftKey ? squared(from, at) : at);
        to =
          next.width * scale >= LEAST && next.height * scale >= LEAST
            ? next
            : null;
        setDrawn(to);
      },
      end: (done) => {
        setDrawn(null);
        if (done && to) onDraw(to);
        else onPick([]);
      },
    });
  };

  const sizeFrom =
    (id: Id, from: Rect, signs: Signs) =>
    (event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      const scene = sceneOf([id]);
      const lay = onSize(id);
      press(event, {
        move: (by, e, scale) => {
          const how = { keep: e.shiftKey, centered: e.altKey };
          let to = resized(from, signs, by, how.keep, how.centered);
          if (scene && !goesFree(e)) {
            const landed = snapSize(units(to), signs, how, scene, frame, scale);
            const { rect } = landed;
            to = {
              x: rect.x * frame.width,
              y: rect.y * frame.height,
              width: rect.width * frame.width,
              height: rect.height * frame.height,
            };
            setMarks(landed.marks);
          } else setMarks(null);
          lay(onPixels(to));
        },
        end: () => {},
      });
    };

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const box = pictureUnder(event.currentTarget).getBoundingClientRect();
    const at = pixelAt(box, frame, { x: event.clientX, y: event.clientY });
    const on = boxAt(at);
    if (on) moveFrom(event, on.id);
    else drawFrom(event, at);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    const way = ARROWS[event.key];
    const by = event.shiftKey ? 10 : 1;
    if (way && picked.length) onNudge({ x: way.x * by, y: way.y * by });
    else if (event.key === 'Delete' || event.key === 'Backspace') {
      if (!picked.length) return;
      onRemove();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const alone =
    picked.length === 1 && !drawn
      ? boxes.find(({ id, still }) => id === picked[0] && !still)
      : undefined;
  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={cursor === 'draw' ? crossCursor() : cursor}
      onPress={onPress}
      onHover={(over) => {
        const on = over && boxAt(over.at);
        setCursor(on ? (on.still ? 'default' : 'move') : 'draw');
      }}
      onKeyDown={onKeyDown}
      words={words}
    >
      {boxes.map(({ id, box }) => (
        <Fragment key={id}>
          {draw({ id, box, picked: picked.includes(id) })}
        </Fragment>
      ))}
      {drawn ? draw({ id: null, box: drawn, picked: true }) : null}
      {alone ? (
        <div
          className="pointer-events-none absolute"
          style={boxStyle(alone.box, frame)}
        >
          {HANDLES.map(({ signs, at }) => (
            <span
              key={at}
              aria-hidden="true"
              data-box-handle={`${handle} ${signs.join(' ')}`}
              onPointerDown={sizeFrom(alone.id, alone.box, signs)}
              className={cn(
                'pointer-events-auto absolute grid size-7 -translate-1/2 touch-none place-items-center pointer-coarse:size-11',
                at,
              )}
            >
              <span className="block size-2.5 border border-brand bg-white shadow-sm" />
            </span>
          ))}
        </div>
      ) : null}
      {drawn || dragging ? null : beside}
      <SnapMarks marks={marks} />
    </PhotoSurface>
  );
}
