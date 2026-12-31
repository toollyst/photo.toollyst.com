'use client';

import {
  type Photo,
  pushedLayer,
  type ToolStageProps,
  usePhotoStore,
  useStageView,
} from '@photo/editor';
import type { Stroke } from '@photo/engine';
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { say } from '../../../shared/lib/say';
import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { followStroke } from '../../../shared/lib/stage/follow-stroke';
import { strokeOf, type Way } from '../../../shared/lib/stage/hand-stroke';
import { useBrushKeys } from '../../../shared/lib/use/use-brush-keys';
import { useCover } from '../../../shared/lib/use/use-cover';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { useInside } from '../../../shared/lib/use/use-inside';
import {
  atNow,
  canPaint,
  lookUnder,
  useRetouchOn,
} from '../../../shared/model/stage/aim';
import { OUTSIDE } from '../../../shared/model/stage/aim-words';
import {
  type Bending,
  newStrokeId,
  setBending,
  told,
} from '../../../shared/model/tools/bending';
import { useOnlyInside } from '../../../shared/model/tools/inside';
import { usePen } from '../../../shared/model/tools/pen';
import { pxBrush } from '../../../shared/model/tools/px-brush';
import {
  BrushRing,
  type RingHandle,
} from '../../../shared/ui/stage/brush-ring';
import {
  type Over,
  overOf,
  PhotoSurface,
} from '../../../shared/ui/stage/photo-surface';
import { bendingOf, liquifyLayer, putPush } from '../model/liquify';
import { goesOnHeld, LIQUIFY, modeNow, useLiquify } from '../model/settings';
import { useShapesUnder } from '../model/shapes-under';
import { ShapeLiquifying } from './shape-liquify';

/** Held where it is, a brush goes on so often, in ms. */
const HOLD_MS = 50;

/** The photo under liquify's brush. */
export function LiquifyStage({ photoId }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <OnWhat photo={photo} /> : null;
}

/** The shapes selected move as the outlines they are; the photo else. */
function OnWhat({ photo }: { photo: Photo }) {
  const ids = useShapesUnder(photo);
  return ids.length ? (
    <ShapeLiquifying photo={photo} ids={ids} />
  ) : (
    <Pushing photo={photo} />
  );
}

function Pushing({ photo }: { photo: Photo }) {
  const photoId = photo.id;
  const frame = useFrame(photoId);
  const short = Math.min(frame.width, frame.height);
  const view = useStageView((s) => s.views[photoId]);
  const on = useRetouchOn(photo);
  const { back, pinned, marks } = useLiquify();
  const onlyInside = useOnlyInside((s) => s.inside);
  const kept = useInside(photo);
  const selected = onlyInside ? (photo.area ?? null) : null;
  const area = selected ? kept : null;
  const { cover, told: covered } = useCover(photoId, area);
  /** What is selected isn't drawn yet: where a stroke may go isn't known. */
  const waits = !!selected && (!area || !covered);
  const ring = useRef<RingHandle>(null);
  const [pushes, setPushes] = useState(false);

  useBrushKeys(LIQUIFY, short, {
    turn: (turned) => useLiquify.setState({ turned }),
    swap: () => useLiquify.setState((s) => ({ back: !s.back })),
  });
  useEffect(() => {
    void lookUnder(photoId);
  }, [photoId]);

  const step = waits ? null : liquifyLayer(photo, on, area);
  const { steps, groups } = photo;
  // biome-ignore lint/correctness/useExhaustiveDependencies: what of the photo it is told by
  const rest = useMemo(
    () => bendingOf(photo, step, { on, within: cover, pinned, marks }),
    [steps, groups, step, on.on, on.stepId, cover, pinned, marks],
  );
  useLayoutEffect(() => {
    if (!pushes && !waits) setBending(photoId, rest);
  }, [photoId, pushes, waits, rest]);
  useLayoutEffect(() => () => setBending(photoId, null), [photoId]);

  const hover = (now: Over | null) =>
    ring.current?.put(now?.at ?? null, { cross: null });

  /** What a stroke that begins at `at` goes on with. */
  const begun = (at: XY): Bending => {
    const stroke: Stroke = {
      ...strokeOf(
        { points: [at], pressed: null },
        pxBrush(LIQUIFY, short),
        frame,
        { soft: 100, cover: 100, flow: 100 },
      ),
      mode: 'push',
    };
    const goes = pushedLayer(photo, {
      stroke,
      at: atNow(photoId),
      within: area,
      pinned: rest.bend.kind === 'strokes' && !!rest.bend.rules.pinned,
    });
    if ((goes?.id ?? null) === rest.stepId) return rest;
    return bendingOf(photo, goes, { on, within: cover, pinned, marks });
  };

  const outside = (way: Way, px: number) => {
    if (!selected) return false;
    if (!cover) return true;
    const { box } = cover;
    const r = px / 2;
    return !way.points.some(
      ({ x, y }) =>
        x + r > box.x * frame.width &&
        x - r < (box.x + box.width) * frame.width &&
        y + r > box.y * frame.height &&
        y - r < (box.y + box.height) * frame.height,
    );
  };

  /** A stroke as it goes: what the hand did, in the brush there is. */
  const pusher = (px: number, alt: boolean) => {
    const settings = useLiquify.getState();
    const { size, cover: strong } = usePen.getState();
    const { soft, strength } = settings.brushes[settings.way];
    const mode = modeNow({ ...settings, turned: alt });
    return {
      mode,
      of: (way: Way): Stroke => {
        const { brush: _, ...stroke } = strokeOf(way, px, frame, {
          soft,
          cover: 100,
          flow: 100,
        });
        return {
          ...stroke,
          mode,
          strength,
          ...(stroke.pressure
            ? {
                brush: {
                  ...(size ? { pressureSize: true } : {}),
                  ...(strong ? { pressureOpacity: true } : {}),
                },
              }
            : {}),
        };
      },
    };
  };

  const put = async (stroke: Stroke, id: number, from: Bending) => {
    if (from.bend.kind !== 'strokes') return;
    const { rules } = from.bend;
    const live = told(stroke, id);
    setBending(photoId, {
      ...from,
      bend: { ...from.bend, live },
      hand: 'rests',
    });
    await putPush(photoId, stroke, { selected, pinned: !!rules.pinned });
    setPushes(false);
  };

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    if (waits || !canPaint(photoId)) return;
    const now = overOf(event.currentTarget, frame, event);
    const px = pxBrush(LIQUIFY, short);
    const { mode, of } = pusher(px, now.alt);
    const from = begun(now.at);
    if (from.bend.kind !== 'strokes') return;
    const { bend } = from;
    const id = newStrokeId();
    let way: Way | null = null;
    let made: Stroke | null = null;
    let holds: ReturnType<typeof setTimeout> | undefined;
    const show = () => {
      if (!way) return;
      made = of(way);
      setBending(photoId, {
        ...from,
        bend: { ...bend, live: { id, stroke: made } },
        hand: 'moves',
      });
    };
    const hold = () => {
      clearTimeout(holds);
      if (!goesOnHeld(mode)) return;
      holds = setTimeout(() => {
        const last = way?.points.at(-1);
        if (!way || !last) return;
        way.points.push({ ...last });
        way.pressed?.push(way.pressed.at(-1) ?? 1);
        show();
        hold();
      }, HOLD_MS);
    };
    followStroke(event, {
      photoId,
      frame,
      px,
      scale: now.px,
      joins: LIQUIFY,
      go: (next, at) => {
        way = next;
        setPushes(true);
        show();
        hold();
        ring.current?.put(at, { cross: null });
      },
      end: (done) => {
        clearTimeout(holds);
        if (now.finger) ring.current?.put(null, { cross: null });
        const moves = mode !== 'push' || (way && way.points.length > 1);
        if (done && made && way && moves) {
          if (!outside(way, px)) {
            void put(made, id, from);
            return;
          }
          say(...OUTSIDE);
        }
        setPushes(false);
      },
    });
  };

  /** Enter, at the keyboard's cross: a dab there. */
  const onEnter = (at: XY) => {
    if (waits || !canPaint(photoId)) return;
    const px = pxBrush(LIQUIFY, short);
    const way: Way = { points: [at], pressed: null };
    if (outside(way, px)) {
      say(...OUTSIDE);
      return;
    }
    setPushes(true);
    void put(pusher(px, false).of(way), newStrokeId(), begun(at));
  };

  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      onPress={onPress}
      onHover={hover}
      onEnter={onEnter}
    >
      <BrushRing ref={ring} tool={LIQUIFY} frame={frame} back={back} />
    </PhotoSurface>
  );
}
