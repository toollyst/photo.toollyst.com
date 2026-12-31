'use client';

import {
  leaningMask,
  type MaskStroke,
  placeLeaningMask,
  rowAt,
} from '@photo/doc';
import {
  BRUSH_KEYS,
  changeMaskRow,
  isTypingTarget,
  keyCommand,
  LineHandles,
  MASK_TOOL,
  RectHandles,
  type RowAt,
  type ToolStageProps,
  TransformHandles,
  useMaskHeld,
  usePhotoStore,
  useT,
} from '@photo/editor';
import type { Area, Size } from '@photo/engine';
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
} from '../../../shared/lib/stage/drag-on-stage';
import { strokeEnd, strokeEnded } from '../../../shared/lib/stage/stroke-ends';
import { pxSize, useBrushHand } from '../../../shared/lib/use/use-brush-hand';
import { useFrame } from '../../../shared/lib/use/use-frame';
import {
  nextCoverColor,
  OVERLAY_KEYS,
} from '../../../shared/model/stage/mask-cover';
import { useLike } from '../../../shared/model/tools/like';
import {
  brushStep,
  pxBrush,
  setPxBrush,
  usePxBrush,
} from '../../../shared/model/tools/px-brush';
import { fingerGone, showUnder } from '../../../shared/ui/stage/finger-loupe';
import type { XY } from '../lib/box';
import { KeysHeld } from '../lib/keys';
import { likeOfMask, strokeMask, useMaskStrokes } from '../model/mask-strokes';
import {
  hasBrush,
  maskState,
  strokeHides,
  takeBrush,
  toggleCover,
  touchMask,
  useMaskBrush,
} from '../model/mask-tool';
import { startReading } from '../model/reading';
import { AreaSurface, type Hover } from './area-surface';
import { MovedMask } from './mask-move';

/** A hand moves this far on the screen, in CSS px, for a point of its way. */
const GAP = 0.75;
/** To where a pixel of the largest photo is told in a hundredth. */
const share = (value: number) => Math.round(value * 1e7) / 1e7;

/** A stroke under way: where it went, in pixels of the picture. */
type Way = { points: XY[]; stroke: MaskStroke };

/** Hears the keys of the tool: the brush's size and which way it paints, and the cover. */
function useMaskKeys(photoId: string, short: number) {
  useEffect(() => {
    const tell = (turned: boolean) => {
      if (useMaskBrush.getState().turned !== turned) {
        useMaskBrush.setState({ turned });
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Alt') tell(event.type === 'keydown');
      if (event.type !== 'keydown' || isTypingTarget(event.target)) return;
      const command = keyCommand(event);
      const size = (way: 1 | -1) =>
        setPxBrush(MASK_TOOL, brushStep(pxBrush(MASK_TOOL, short), way));
      if (command === BRUSH_KEYS.smaller.id) size(-1);
      else if (command === BRUSH_KEYS.larger.id) size(1);
      else if (command === BRUSH_KEYS.swap.id) {
        takeBrush(!useMaskBrush.getState().hide);
      } else if (command === OVERLAY_KEYS.next.id) toggleCover(photoId);
      else if (command === OVERLAY_KEYS.way.id) nextCoverColor();
      else return;
      event.preventDefault();
    };
    const letGo = () => tell(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    window.addEventListener('blur', letGo);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', letGo);
      letGo();
    };
  }, [photoId, short]);
}

/**
 * The mask tool on the photo: with the brush in hand every press paints on
 * the mask, and on nothing else; with a part picked in the list, its
 * handles, and a press beside them does nothing.
 */
export function MaskStage({ photoId }: Pick<ToolStageProps, 'photoId'>) {
  const frame = useFrame(photoId);
  const hold = useMaskHeld(photoId);
  const short = Math.min(frame.width, frame.height);
  useMaskKeys(photoId, short);
  const photo = usePhotoStore((s) => s.photos[photoId]);
  if (!hold || !photo) return null;
  if (hold.moving) return <MovedMask photo={photo} frame={frame} />;
  return hasBrush(hold.row) ? (
    <MaskBrush photoId={photoId} frame={frame} short={short} />
  ) : (
    <Picked photoId={photoId} id={hold.id} row={hold.row} frame={frame} />
  );
}

function MaskBrush({
  photoId,
  frame,
  short,
}: {
  photoId: string;
  frame: Size;
  short: number;
}) {
  const [keys] = useState(() => new KeysHeld());
  const size = usePxBrush(MASK_TOOL, short);
  useBrushHand({
    size: pxSize(MASK_TOOL, short),
    soft: {
      get: () => useMaskBrush.getState().soft,
      set: (soft) => useMaskBrush.setState({ soft }),
    },
    strength: {
      get: () => useMaskBrush.getState().cover,
      set: (cover) => useMaskBrush.setState({ cover }),
    },
  });
  // What it is like is read before the first stroke, and stays there for
  // those just painted when the next is a plain one.
  const like = useLike((s) => s.mask.on);
  const [reads, setReads] = useState(like);
  if (like && !reads) setReads(true);
  useEffect(
    () => (reads ? startReading(photoId, 'color') : undefined),
    [photoId, reads],
  );
  const ring = useRef<HTMLSpanElement>(null);
  const way = useRef<Way | null>(null);
  const brush = useMaskBrush();
  const hides = strokeHides(brush);

  /** Puts the ring where the brush is; null: nowhere. */
  const putRing = (at: XY | null) => {
    const element = ring.current;
    if (!element) return;
    element.style.opacity = at ? '1' : '0';
    if (!at) return;
    element.style.left = `${(100 * at.x) / frame.width}%`;
    element.style.top = `${(100 * at.y) / frame.height}%`;
  };
  const begin = (at: XY, alt: boolean, joins = false) => {
    const { hide, soft, cover } = useMaskBrush.getState();
    way.current = {
      points: [],
      stroke: {
        size: (100 * pxBrush(MASK_TOOL, short)) / short,
        points: [],
        ...(soft ? { soft } : {}),
        ...(cover < 100 ? { cover } : {}),
        ...likeOfMask(photoId),
        hide: strokeHides({ hide, turned: alt }),
      },
    };
    touchMask();
    const from = joins ? strokeEnd(MASK_TOOL, photoId) : null;
    go(from ? [from, at] : [at], 0);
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
    useMaskStrokes.setState({ live: now.stroke });
  };
  const end = (done: boolean) => {
    const now = way.current;
    way.current = null;
    if (!now) return;
    const last = now.points.at(-1);
    if (done && last) strokeEnded(MASK_TOOL, photoId, last);
    if (done) void strokeMask(photoId, now.stroke);
    else useMaskStrokes.setState({ live: null });
  };

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const finger = event.pointerType === 'touch';
    const { alt, shift } = keysOf(event);
    let begun = false;
    const picture =
      event.currentTarget.closest('[data-photo-shown]') ?? event.currentTarget;
    const draw = ({ at, trail, client, keys: held }: Moved) => {
      if (!begun) {
        begun = true;
        begin(at, alt, shift);
      }
      const box = picture.getBoundingClientRect().width / frame.width;
      go(trail.length ? trail : [at], GAP / box);
      putRing(at);
      if (!finger) return;
      const reach = pxBrush(MASK_TOOL, short) / 2;
      const d = `M${at.x - reach} ${at.y}a${reach} ${reach} 0 1 0 ${2 * reach} 0a${reach} ${reach} 0 1 0 ${-2 * reach} 0Z`;
      showUnder(
        { at, trail, client, keys: held, dragged: true, space: false },
        d,
        frame,
      );
    };
    dragOnStage(event, {
      photoId,
      frame,
      slop: 0,
      move: draw,
      end: (done) => {
        fingerGone();
        end(done);
        if (finger) putRing(null);
      },
    });
  };
  const onHover = (now: Hover | null) => {
    // The keyboard's cross paints as it goes.
    if (way.current && now && !now.client) go([now.at], 0.01);
    putRing(now?.at ?? null);
  };
  /** Enter with the cross: a stroke begins there, and ends with the next. */
  const onEnter = (at: XY) => {
    if (way.current) end(true);
    else begin(at, false);
  };

  // Put down in the middle of a stroke, it is none.
  useLayoutEffect(
    () => () => {
      way.current = null;
      useMaskStrokes.setState({ live: null });
    },
    [],
  );

  return (
    <AreaSurface
      photoId={photoId}
      frame={frame}
      keys={keys}
      paints
      cursor="none"
      onPress={onPress}
      onHover={onHover}
      onEnter={onEnter}
    >
      <span
        ref={ring}
        aria-hidden="true"
        data-mask-brush={hides ? 'hide' : 'show'}
        style={{
          opacity: 0,
          width: `${(100 * size) / frame.width}%`,
          height: `${(100 * size) / frame.height}%`,
        }}
        className="pointer-events-none absolute grid -translate-1/2 place-items-center rounded-full border border-white shadow-[0_0_0_1px_black]"
      >
        <span className="font-mono text-2xs leading-none text-white [text-shadow:0_0_2px_black]">
          {hides ? '−' : '+'}
        </span>
      </span>
    </AreaSurface>
  );
}

/** The handles of the part picked; nothing else of the photo is pressed. */
function Picked({
  photoId,
  id,
  row: at,
  frame,
}: {
  photoId: string;
  id: string;
  row: RowAt | null;
  frame: Size;
}) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const state = photo && maskState(photo, id);
  const row = at && state?.mask ? rowAt(state.mask, at) : null;
  const shape = row?.shape;
  const change = (next: Parameters<typeof changeMaskRow>[2]['shape']) => {
    if (at) changeMaskRow(photoId, at, { shape: next });
  };
  // A frame that leans with the photo straightened under it is a turned box.
  const alone: Area | null = shape
    ? { parts: [{ op: 'add', shape }], feather: 0, invert: false }
    : null;
  const leaning = shape?.kind === 'moved' ? leaningMask(alone, frame) : null;
  return (
    <>
      <div
        aria-hidden="true"
        data-mask-idle
        className="absolute -inset-[100vmax] touch-none"
      />
      {!shape || state?.locked ? null : shape.kind === 'linear' ? (
        <LineHandles
          line={shape.line}
          image={frame}
          label={t('Linear gradient')}
          onChange={(line) => change({ ...shape, line })}
        />
      ) : shape.kind === 'rect' ||
        shape.kind === 'ellipse' ||
        shape.kind === 'radial' ? (
        <RectHandles
          variant="mask"
          ellipse={shape.kind !== 'rect'}
          rect={shape.rect}
          image={frame}
          aspect={0}
          label={t('Part of the mask')}
          onChange={(rect) => change({ ...shape, rect })}
        />
      ) : leaning && alone ? (
        <TransformHandles
          placement={leaning.placement}
          image={frame}
          snap={null}
          label={t('Part of the mask')}
          onChange={(box) => {
            const placed = placeLeaningMask(alone, box, frame);
            if (placed) change(placed.parts[0].shape);
          }}
        />
      ) : null}
    </>
  );
}
