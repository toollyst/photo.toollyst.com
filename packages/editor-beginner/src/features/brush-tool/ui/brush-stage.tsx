'use client';

import {
  type Photo,
  type ToolStageProps,
  usePhotoStore,
  useStageView,
  useT,
} from '@photo/editor';
import { renderEngine, type Stroke } from '@photo/engine';
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { colorShown } from '../../../shared/lib/stage/color-shown';
import { dragOnStage, type XY } from '../../../shared/lib/stage/drag-on-stage';
import { followStroke } from '../../../shared/lib/stage/follow-stroke';
import type { Way } from '../../../shared/lib/stage/hand-stroke';
import { SteadyHand } from '../../../shared/lib/stage/steady-hand';
import { strokeEnd, strokeEnded } from '../../../shared/lib/stage/stroke-ends';
import { useBrushKeys } from '../../../shared/lib/use/use-brush-keys';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { insideFor, watchSelection } from '../../../shared/model/tools/inside';
import { useLike } from '../../../shared/model/tools/like';
import { usePaint } from '../../../shared/model/tools/paint';
import { pxBrush } from '../../../shared/model/tools/px-brush';
import { paintLive, strokesPlaced } from '../../../shared/model/tools/strokes';
import {
  BrushRing,
  type RingHandle,
} from '../../../shared/ui/stage/brush-ring';
import {
  type Over,
  overOf,
  PhotoSurface,
} from '../../../shared/ui/stage/photo-surface';
import { allOver, forgetAllOver } from '../model/all-over';
import { beneathReady, forgetBeneath } from '../model/beneath';
import {
  BRUSH,
  changeBrush,
  strokeOfWay,
  useBrushInHand,
  useBrushScreen,
} from '../model/brush';
import { LivePaint } from '../model/live';
import { canPaint, putStroke } from '../model/paint';
import { forgetWet, wetReady } from '../model/wet';
import { SymmetryLines } from './symmetry-lines';

/** Paint, over the photo. */
export function BrushStage({ photoId }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Painting photo={photo} /> : null;
}

function Painting({ photo }: { photo: Photo }) {
  const t = useT();
  const photoId = photo.id;
  const frame = useFrame(photoId);
  const short = Math.min(frame.width, frame.height);
  const view = useStageView((s) => s.views[photoId]);
  const { brush, erase } = useBrushInHand();
  const like = useLike((s) => s.brush.on);
  const color = usePaint((s) => s.color);
  const ring = useRef<RingHandle>(null);
  /** ⌥ is held: a press takes a color of the photo. */
  const [picks, setPicks] = useState(false);
  const swatch = useRef<HTMLSpanElement>(null);

  useBrushKeys(BRUSH, short, {
    turn: setPicks,
    swap: () => useBrushInHand.setState((s) => ({ erase: !s.erase })),
    soft: {
      get: () => 100 - (useBrushInHand.getState().brush.hardness ?? 100),
      set: (soft) => changeBrush({ hardness: 100 - soft }),
    },
    strength: {
      get: () => useBrushInHand.getState().brush.opacity ?? 100,
      set: (opacity) => changeBrush({ opacity }),
    },
  });
  useEffect(() => renderEngine.brush.ready(), []);
  // What is selected is drawn before the first stroke.
  const { area } = photo;
  useEffect(() => {
    if (!area) return;
    void Promise.resolve(insideFor(photoId, area)).catch(() => {});
    return watchSelection(photoId, area);
  }, [photoId, area]);
  // What the next stroke shows, drawn before it is painted.
  // biome-ignore lint/correctness/useExhaustiveDependencies: of the photo as it is now, as large as it is seen
  useEffect(() => {
    const timer = setTimeout(() => {
      const placed = strokesPlaced(photoId);
      if (!placed) return;
      const long = Math.max(
        frame.width * placed.scaleX,
        frame.height * placed.scaleY,
      );
      if (brush.mixer && !erase) {
        if (!brush.sampleAll) wetReady(photoId, long);
        return;
      }
      const way: Way = { points: [{ x: 0, y: 0 }], pressed: null };
      const stroke = strokeOfWay(way, 1, frame, color);
      allOver(photoId, stroke, long);
      if (like) beneathReady(photoId, stroke, long);
      else forgetBeneath(photoId);
    }, 150);
    return () => clearTimeout(timer);
  }, [
    photo.steps,
    photo.groups,
    photo.selection,
    brush,
    erase,
    color,
    view,
    like,
  ]);
  useEffect(
    () => () => {
      forgetAllOver(photoId);
      forgetWet(photoId);
      forgetBeneath(photoId);
    },
    [photoId],
  );
  useEffect(() => () => useBrushScreen.setState({ screen: 'brush' }), []);
  useLayoutEffect(() => () => paintLive(photoId, null), [photoId]);

  /** Shows the color under the mouse beside it; that color. */
  const seen = (at: XY | null): string | null => {
    const color = at && picks ? colorShown(photoId, at, frame) : null;
    const element = swatch.current;
    if (element) {
      element.style.opacity = at && color ? '1' : '0';
      if (at && color) {
        element.style.left = `${(100 * at.x) / frame.width}%`;
        element.style.top = `${(100 * at.y) / frame.height}%`;
        element.style.background = color;
      }
    }
    return color;
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: gone with the key
  useEffect(() => {
    if (!picks) seen(null);
  }, [picks]);

  const hover = (now: Over | null) => {
    ring.current?.put(now?.at ?? null, { cross: null });
    seen(now?.at ?? null);
  };

  /** ⌥: the color under the hand is the brush's, as long as it is pressed. */
  const pickColor = (event: ReactPointerEvent<HTMLElement>) =>
    dragOnStage(event, {
      photoId,
      frame,
      slop: 0,
      move: ({ at }) => {
        const color = seen(at);
        if (color) usePaint.setState({ color });
      },
      end: (done) => {
        if (!done) usePaint.setState({ color });
        else useBrushInHand.setState({ erase: false });
      },
    });

  const paint = (event: ReactPointerEvent<HTMLElement>) => {
    const first = overOf(event.currentTarget, frame, event);
    if (picks) {
      pickColor(event);
      return;
    }
    if (!canPaint(photoId)) return;
    const px = pxBrush(BRUSH, short);
    const hand = new SteadyHand(useBrushInHand.getState().steady, first.px);
    const live = new LivePaint(photoId, frame);
    const from = first.shift ? strokeEnd(BRUSH, photoId) : null;
    let made: Stroke | null = null;
    /** ⇧: from where the last one ended, straight to where this one begins. */
    const joined = (way: Way): Way =>
      from
        ? {
            points: [from, ...way.points],
            pressed: way.pressed && [way.pressed[0] ?? 1, ...way.pressed],
            leans: way.leans && [way.leans[0] ?? { x: 0, y: 0 }, ...way.leans],
          }
        : way;
    const strokeOf = (way: Way) => strokeOfWay(joined(way), px, frame, color);
    followStroke(event, {
      photoId,
      frame,
      px,
      scale: first.px,
      go: (way, at) => {
        made = strokeOf(hand.follow(way));
        live.go(made);
        ring.current?.put(at, { cross: null });
      },
      end: (done, way) => {
        paintLive(photoId, null);
        if (first.finger) ring.current?.put(null, { cross: null });
        if (!done || !made || !way) {
          live.drop();
          return;
        }
        made = strokeOf(hand.follow(way, true));
        live.go(made);
        const last = way.points.at(-1);
        if (last) strokeEnded(BRUSH, photoId, last);
        putStroke(photoId, made, live);
      },
    });
  };

  /** Enter, at the keyboard's cross: one dab. */
  const onEnter = (at: XY) => {
    if (!canPaint(photoId)) return;
    const px = pxBrush(BRUSH, short);
    const live = new LivePaint(photoId, frame);
    const stroke = strokeOfWay(
      { points: [at], pressed: null },
      px,
      frame,
      color,
    );
    live.go(stroke);
    strokeEnded(BRUSH, photoId, at);
    putStroke(photoId, stroke, live);
  };

  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={picks ? 'crosshair' : 'none'}
      tellsKeys
      onPress={paint}
      onHover={hover}
      onEnter={onEnter}
      words={{
        label: t('Paint on the photo'),
        about: t(
          'Enter puts a cross on the photo and paints with it. The arrow keys move it.',
        ),
      }}
    >
      <SymmetryLines photoId={photoId} frame={frame} />
      <BrushRing
        ref={ring}
        tool={BRUSH}
        frame={frame}
        back={erase}
        hidden={picks}
      />
      <span
        ref={swatch}
        aria-hidden="true"
        data-picks-color
        style={{ opacity: 0 }}
        className="pointer-events-none absolute size-7 translate-x-3 -translate-y-10 rounded-full border-2 border-white shadow-[0_0_0_1px_black]"
      />
    </PhotoSurface>
  );
}
