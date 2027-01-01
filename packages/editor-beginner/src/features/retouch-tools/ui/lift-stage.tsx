'use client';

import {
  boxOn,
  type Photo,
  TransformHandles,
  usePieces,
  useScreenRatio,
  useStageView,
  useT,
} from '@photo/editor';
import type { Area, Placement } from '@photo/engine';
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { dragOnStage, keysOf } from '../../../shared/lib/stage/drag-on-stage';
import { useCover } from '../../../shared/lib/use/use-cover';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { useInside } from '../../../shared/lib/use/use-inside';
import { canPaint, lookUnder } from '../../../shared/model/stage/aim';
import { leaveEdge } from '../../../shared/model/stage/shown-edge';
import { paintLive } from '../../../shared/model/tools/strokes';
import { overOf, PhotoSurface } from '../../../shared/ui/stage/photo-surface';
import { goingRound, SLOP } from '../lib/go-round';
import { useMarkKeys } from '../lib/keys';
import {
  type LiftOn,
  letGo,
  liftedAt,
  type Put,
  placementOf,
  putDown,
  putFrom,
  putOf,
  samePut,
  type Without,
} from '../model/lift';
import { useWithout } from '../model/lifted';
import { arrowOf } from '../model/mark-keys';
import {
  areaOfPatch,
  areaOfPieces,
  goRound,
  type OnPatch,
  patchIn,
  usePatches,
} from '../model/patch';
import { CoverEdge } from './cover-edge';
import { RoundLine } from './round-line';

/** What a drag of the box began on. */
type Start = { photo: Photo; on: LiftOn; put: Put; without: Without | null };

/**
 * What is gone round, or selected, moved or copied: a box round it to drag,
 * size and turn it by, and it follows the hand. Pressed anywhere else, the
 * hand goes round something else. Put down, it is a layer, and its box
 * stays to take it up again.
 */
export function LiftStage({ photo }: { photo: Photo }) {
  const t = useT();
  const photoId = photo.id;
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const ratio = useScreenRatio();
  const pieces = usePieces(photoId);
  const up = usePatches((s) => s.up[photoId]);
  const op = usePatches((s) => s.op);
  const held = usePatches((s) => s.put);
  const selected = useInside(photo);
  const step = patchIn(photo, up);
  const area: Area | null = step
    ? areaOfPatch(step)
    : (areaOfPieces(pieces) ?? selected);
  const { cover, told } = useCover(photoId, area);
  const root = useRef<HTMLDivElement>(null);
  const line = useRef<SVGPathElement>(null);
  const [scale, setScale] = useState(1);
  // biome-ignore lint/correctness/useExhaustiveDependencies: as large as it shows
  useLayoutEffect(() => {
    const width = root.current && boxOn(root.current).width;
    if (width) setScale((width * ratio) / frame.width);
  }, [view, ratio, frame.width]);
  const without = useWithout(photo, step, told ? cover : null, scale);
  const start = useRef<Start | null>(null);
  const last = useRef<Put | null>(null);

  const on: LiftOn | null =
    area && cover && told ? { step, area, cover } : null;
  const put = held ?? putOf(step, photo);
  // Its shape is changed where it was, not where it is put.
  const boxed = op === 'replace';

  useEffect(() => {
    void lookUnder(photoId);
  }, [photoId]);
  useLayoutEffect(() => () => letGo(photoId), [photoId]);
  /** By a key: an edit of its own, those one after another one undo. */
  const byKey = (now: Put) => {
    if (!on || held || samePut(now, put)) return;
    void putDown(photoId, on, now, without, `lift ${step?.id ?? ''}`);
  };
  useMarkKeys(true, (event) => {
    const way = arrowOf(event);
    if (!way || !on) return false;
    byKey({ ...put, by: { x: put.by.x + way.x, y: put.by.y + way.y } });
    return true;
  });

  const gone = !!step || !!held;
  useLayoutEffect(() => {
    if (!gone) return;
    leaveEdge(photoId);
    return () => leaveEdge(null);
  }, [photoId, gone]);

  const onChange = (placement: Placement) => {
    const from = start.current;
    if (!from) {
      if (on) byKey(putFrom(placement, put, on.cover, frame));
      return;
    }
    const now = putFrom(placement, from.put, from.on.cover, frame);
    last.current = now;
    usePatches.setState({ put: now });
    // On a layer whose photo without it isn't there yet, only its box goes.
    if (!from.on.step || from.without) {
      paintLive(photoId, liftedAt(from.photo, from.on, now, from.without));
    }
  };
  const onDrag = (drags: boolean, done: boolean) => {
    if (drags) {
      start.current =
        on && canPaint(photoId) ? { photo, on, put, without } : null;
      last.current = null;
      return;
    }
    const from = start.current;
    const now = last.current;
    start.current = null;
    if (from && now && done && !samePut(now, from.put)) {
      void putDown(photoId, from.on, now, from.without);
      return;
    }
    letGo(photoId);
  };

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const first = overOf(event.currentTarget, frame, event);
    if (!canPaint(photoId)) return;
    const { shift, alt } = keysOf(event);
    const how = shift ? 'add' : alt ? 'subtract' : op;
    const now: OnPatch = { step, area };
    const hand = goingRound(first, {
      frame,
      draw: (d) => line.current?.setAttribute('d', d),
      done: (points) => goRound(photoId, points, how, now),
    });
    dragOnStage(event, { photoId, frame, slop: SLOP, ...hand });
  };

  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor="crosshair"
      onPress={onPress}
      onHover={() => {}}
    >
      <div
        ref={root}
        data-lift={step?.id ?? ''}
        aria-busy={!!area && !on}
        className="pointer-events-none absolute inset-0"
      >
        {on && (!step || !boxed) && !held ? (
          <CoverEdge cover={on.cover} frame={frame} by={null} />
        ) : null}
        {on && boxed ? (
          <TransformHandles
            placement={placementOf(put, on.cover, frame)}
            image={frame}
            label={t('What is moved')}
            edge
            onChange={onChange}
            onDrag={onDrag}
          />
        ) : null}
      </div>
      <RoundLine frame={frame} line={line} />
    </PhotoSurface>
  );
}
