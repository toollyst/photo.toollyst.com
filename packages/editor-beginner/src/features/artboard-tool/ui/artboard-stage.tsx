'use client';

import {
  copyArtboards,
  editArtboard,
  moveArtboards,
  onArtboards,
  snapSceneOf,
} from '@photo/doc';
import {
  cn,
  follow,
  goesFree,
  layerFrame,
  liveForm,
  type Photo,
  SnapMarks,
  type SnapMarksState,
  snapMove,
  snapSize,
  type ToolStageProps,
  usePhotoStore,
  useStageView,
  useT,
  useTools,
} from '@photo/editor';
import {
  type Artboard,
  MAX_ARTBOARDS,
  type Rect,
  type Size,
  type SnapScene,
  snapPoint,
} from '@photo/engine';
import {
  memo,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useState,
} from 'react';

import { crossCursor } from '../../../shared/lib/cross-cursor';
import {
  pictureUnder,
  pixelAt,
  type XY,
} from '../../../shared/lib/drag-on-stage';
import { useFrame } from '../../../shared/lib/use-frame';
import { PhotoSurface } from '../../../shared/ui/photo-surface';
import {
  boardsOf,
  dropArtboards,
  holdAll,
  nudgeArtboards,
  pickArtboards,
  putDrawn,
  useArtboards,
  usePickedArtboards,
} from '../model/artboards';
import { AddBeside } from './add-beside';

/** How far a press goes before it is a drag, and the least a page is drawn, in CSS px. */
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

type Signs = readonly [across: number, down: number];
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

const inside = ({ x, y }: XY, box: Rect) =>
  x >= box.x && y >= box.y && x <= box.x + box.width && y <= box.y + box.height;

/** The box from one place to another. */
const between = (a: XY, b: XY): Rect => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(a.x - b.x),
  height: Math.abs(a.y - b.y),
});

/** ⇧ held while drawing: a square. */
const squared = (from: XY, to: XY): XY => {
  const side = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
  return {
    x: from.x + side * Math.sign(to.x - from.x || 1),
    y: from.y + side * Math.sign(to.y - from.y || 1),
  };
};

/** A page with one side or corner dragged: ⇧ keeps its shape, ⌥ its middle. */
function resized(
  { x, y, width, height }: Rect,
  [sx, sy]: Signs,
  by: XY,
  keep: boolean,
  centered: boolean,
): Rect {
  const twice = centered ? 2 : 1;
  let w = Math.max(1, width + sx * by.x * twice);
  let h = Math.max(1, height + sy * by.y * twice);
  if (keep) {
    const k =
      sx && sy ? Math.max(w / width, h / height) : sx ? w / width : h / height;
    [w, h] = [width * k, height * k];
  }
  const start = (sign: number, from: number, was: number, now: number) =>
    centered || !sign
      ? from + (was - now) / 2
      : sign > 0
        ? from
        : from + was - now;
  return {
    x: start(sx, x, width, w),
    y: start(sy, y, height, h),
    width: w,
    height: h,
  };
}

const around = (boxes: readonly Rect[]): Rect => {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - y,
  };
};

/** What pages land on: the others, the canvas, guides and the grid. */
function sceneOf(photo: Photo, but: readonly number[]): SnapScene | null {
  const scene = snapSceneOf(photo, layerFrame(photo));
  const others = boardsOf(photo).filter((_, i) => !but.includes(i));
  // Each a thing too: as far from one as that from the next.
  return scene && { ...scene, artboards: others, objects: others };
}

export function ArtboardStage({ photoId }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Stage photo={photo} /> : null;
}

/**
 * The pages, in hand: one drawn on the empty part of the canvas, dragged
 * with what is on it, copied with ⌥, sized by its sides and corners, and
 * one more put beside it. The canvas grows to hold them.
 */
function Stage({ photo }: { photo: Photo }) {
  const t = useT();
  const photoId = photo.id;
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const boards = boardsOf(photo);
  const picked = usePickedArtboards(photo);
  // One more goes beside a page at rest.
  const dragging = useTools((s) => s.dragging);
  const [drawn, setDrawn] = useState<Rect | null>(null);
  const [marks, setMarks] = useState<SnapMarksState | null>(null);
  const [cursor, setCursor] = useState<'move' | 'draw'>('draw');

  const units = (box: Rect): Rect => ({
    x: box.x / frame.width,
    y: box.y / frame.height,
    width: box.width / frame.width,
    height: box.height / frame.height,
  });
  /** The topmost page there: a later one lies over those before it. */
  const boardAt = (at: XY) =>
    boards.findLastIndex((board) => inside(at, board));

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
        if (done && went) holdAll(photoId);
      },
    });
  };

  const moveFrom = (event: ReactPointerEvent<HTMLElement>, at: number) => {
    const adding = event.shiftKey;
    const was = picked.includes(at);
    const which = was ? picked : adding ? [...picked, at] : [at];
    if (!was) pickArtboards(photoId, which);
    const { art } = useArtboards.getState();
    const whole = around(which.map((i) => boards[i]));
    const scene = sceneOf(photo, which);
    // What is on them as the hand takes them: it stays theirs on the way.
    const on = art ? onArtboards(photo, frame) : [];
    let going = { which, layers: which.flatMap((i) => on[i]) };
    const lay = liveForm(photoId, 'artboards');
    let copying: boolean | null = null;
    press(event, {
      move: (by, e, scale) => {
        const place = lay;
        if (copying === null) {
          copying = e.altKey;
          if (copying) {
            // Once, where they are: the copies go with the hand from there.
            usePhotoStore.getState().edit(photoId, (now) => {
              const made = copyArtboards(now, frame, which, STILL, { art });
              if (!made) return null;
              const { boards: next, layers } = made.result;
              going = { which: next, layers };
              pickArtboards(photoId, next);
              return made;
            });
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
        place((start) =>
          moveArtboards(start, frame, going.which, to, { art: going.layers }),
        );
      },
      end: (done, went) => {
        if (!done) pickArtboards(photoId, which);
        else if (!went && was) {
          // A press alone: that one, or with ⇧ all but it.
          pickArtboards(
            photoId,
            adding ? picked.filter((i) => i !== at) : [at],
          );
        }
      },
    });
  };

  const drawFrom = (event: ReactPointerEvent<HTMLElement>, start: XY) => {
    const scene = sceneOf(photo, []);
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
        if (done && to) putDrawn(photoId, to);
        else pickArtboards(photoId, []);
      },
    });
  };

  const sizeFrom =
    (at: number, signs: Signs) => (event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      const from = boards[at];
      const scene = sceneOf(photo, [at]);
      const lay = liveForm(photoId, 'artboard');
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
          // Its edges on whole pixels, the one not pulled where it is.
          const x = Math.round(to.x);
          const y = Math.round(to.y);
          const box = {
            x,
            y,
            width: Math.max(1, Math.round(to.x + to.width) - x),
            height: Math.max(1, Math.round(to.y + to.height) - y),
          };
          lay((start) => editArtboard(start, at, box));
        },
        end: () => {},
      });
    };

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const box = pictureUnder(event.currentTarget).getBoundingClientRect();
    const at = pixelAt(box, frame, { x: event.clientX, y: event.clientY });
    const on = boardAt(at);
    if (on < 0) drawFrom(event, at);
    else moveFrom(event, on);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    const way = ARROWS[event.key];
    const by = event.shiftKey ? 10 : 1;
    if (way && picked.length) {
      nudgeArtboards(photoId, picked, { x: way.x * by, y: way.y * by });
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      if (!picked.length) return;
      dropArtboards(photoId, picked);
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const alone = picked.length === 1 && !drawn ? picked[0] : -1;
  // Without a page the canvas is the first: one more goes beside it.
  const beside: { at: number; box: Rect } | null = boards[alone]
    ? { at: alone, box: boards[alone] }
    : !boards.length && !drawn
      ? { at: 0, box: { x: 0, y: 0, ...frame } }
      : null;
  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={cursor === 'move' ? 'move' : crossCursor()}
      onPress={onPress}
      onHover={(over) =>
        setCursor(over && boardAt(over.at) >= 0 ? 'move' : 'draw')
      }
      onKeyDown={onKeyDown}
      words={{
        label: t('Artboards on the photo'),
        about: t(
          'The arrow keys move those picked in the list, ⌫ takes them away.',
        ),
      }}
    >
      {boards.map((board, i) => (
        <Page
          // biome-ignore lint/suspicious/noArrayIndexKey: pages are kept in order
          key={i}
          board={board}
          picked={picked.includes(i)}
          frame={frame}
        />
      ))}
      {drawn ? (
        <Page board={{ ...drawn, name: '' }} picked frame={frame} />
      ) : null}
      {beside ? (
        <div
          className="pointer-events-none absolute"
          style={styleOf(beside.box, frame)}
        >
          {boards.length
            ? HANDLES.map(({ signs, at }) => (
                <span
                  key={at}
                  aria-hidden="true"
                  data-artboard-handle={signs.join(' ')}
                  onPointerDown={sizeFrom(beside.at, signs)}
                  className={cn(
                    'pointer-events-auto absolute grid size-7 -translate-1/2 touch-none place-items-center pointer-coarse:size-11',
                    at,
                  )}
                >
                  <span className="block size-2.5 border border-brand bg-white shadow-sm" />
                </span>
              ))
            : null}
          {boards.length < MAX_ARTBOARDS && !dragging ? (
            <AddBeside
              photoId={photoId}
              at={beside.at}
              view={JSON.stringify([view, beside.box])}
            />
          ) : null}
        </div>
      ) : null}
      <SnapMarks marks={marks} />
    </PhotoSurface>
  );
}
const STILL: XY = { x: 0, y: 0 };

const share = (value: number, of: number) => `${(value / of) * 100}%`;
const styleOf = (box: Rect, frame: Size) => ({
  left: share(box.x, frame.width),
  top: share(box.y, frame.height),
  width: share(box.width, frame.width),
  height: share(box.height, frame.height),
});

/** One page: its edge, its name on it, and its size while it is in hand. */
const Page = memo(function Page({
  board,
  picked,
  frame,
}: {
  board: Artboard;
  picked: boolean;
  frame: Size;
}) {
  return (
    <span
      aria-hidden="true"
      data-artboard={board.name}
      data-picked={picked || undefined}
      style={styleOf(board, frame)}
      className={cn(
        'pointer-events-none absolute outline-1 outline-foreground/60 outline-solid',
        picked && 'outline-2 outline-brand',
      )}
    >
      <span
        className={cn(
          'absolute top-2 left-2 flex max-w-[calc(100%-1rem)] flex-wrap gap-x-1.5 rounded-md bg-glass px-1.5 py-0.5 text-2xs text-foreground ring-1 ring-border',
          picked && 'bg-brand text-brand-foreground ring-0',
        )}
      >
        {board.name ? (
          <span className="min-w-0 [overflow-wrap:anywhere]">{board.name}</span>
        ) : null}
        {picked ? (
          <span className="font-mono whitespace-nowrap tabular-nums">
            {Math.round(board.width)} × {Math.round(board.height)}
          </span>
        ) : null}
      </span>
    </span>
  );
});
