'use client';

import {
  brushSelection,
  itemsOf,
  type ToolStageProps,
  useAimedAt,
  useMaskHeld,
  useModelsNeed,
} from '@photo/editor';
import { normalizeStroke, type Stroke } from '@photo/engine';
import { useEffect, useRef } from 'react';

import { useFrame } from '../../../shared/lib/use/use-frame';
import { pxBrush, usePxBrush } from '../../../shared/model/tools/px-brush';
import {
  cameStrokes,
  comeStrokes,
  paintLive,
} from '../../../shared/model/tools/strokes';
import { startReading, useReadingOf } from '../model/reading';
import { OBJECT_BRUSH, QUICK_TOOL, takesAway, useRub } from '../model/rub';
import { SpreadAhead } from '../model/spread-ahead';
import { BrushSurface, useAltHeld } from './brush-surface';

/** A stroke as the document keeps it: found under the hand by the same as after. */
const strokeOf = (points: number[], size: number, erase: boolean, soft = 0) =>
  normalizeStroke({ points, size, erase, soft }, 'anywhere') as Stroke;

/** ⌥ held turns the brush round, whatever is under the pointer. */
const useTurnedByAlt = () =>
  useAltHeld((alt) => {
    if (useRub.getState().turned !== alt) useRub.setState({ turned: alt });
  });

/** What was painted shows until what it does is done. */
function showUntil(photoId: string, stroke: Stroke, made: Promise<unknown>) {
  const shown = [{ stroke, look: { kind: 'tint' as const } }];
  comeStrokes(photoId, shown);
  made
    .catch((error: unknown) => console.warn(error))
    .finally(() => cameStrokes(photoId, shown));
}

/**
 * The brush that selects what it is rubbed over: what it takes shows as it
 * goes, spread to the edges there or as it is painted, and is selected, or
 * taken away, once it is let go of. One stroke is one undo.
 */
export function RubStage({ photoId }: Pick<ToolStageProps, 'photoId'>) {
  const frame = useFrame(photoId);
  const short = Math.min(frame.width, frame.height);
  const { spreads, back, turned } = useRub();
  const away = back !== turned;
  const px = usePxBrush(QUICK_TOOL, short);
  const selected = !!useAimedAt(photoId)?.area;
  const masked = !!useMaskHeld(photoId);
  const area = useAimedAt(photoId)?.area;
  const reading = useReadingOf(photoId, 'color');
  const ahead = useRef<SpreadAhead | null>(null);
  const stroke = useRef<{ now: Stroke | null; erase: boolean } | null>(null);
  const size = useRef(frame);
  useEffect(() => {
    size.current = frame;
  }, [frame]);

  useTurnedByAlt();
  useEffect(
    () => (spreads ? startReading(photoId, 'color') : undefined),
    [spreads, photoId],
  );
  useEffect(() => {
    if (!spreads) return;
    const made = new SpreadAhead(
      photoId,
      () => size.current,
      (stroke) =>
        paintLive(photoId, stroke && { stroke, look: { kind: 'tint' } }),
    );
    ahead.current = made;
    return () => {
      made.close();
      ahead.current = null;
    };
  }, [spreads, photoId]);

  // What is selected now is what the next stroke goes on: ready before it comes.
  const there = reading?.state === 'there';
  // biome-ignore lint/correctness/useExhaustiveDependencies: as what is selected changes
  useEffect(() => {
    const middle = strokeOf([0.5, 0.5], (100 * px) / short, away);
    if (there && (area || !away)) ahead.current?.prepare(middle);
    if (there) ahead.current?.look();
  }, [there, area, masked]);

  /** Where the brush is, or was last: the cells round it are made ready. */
  const near = useRef<{ x: number; y: number } | null>(null);
  const ready = () => {
    const at = near.current;
    if (!at || !spreads) return;
    ahead.current?.near(
      strokeOf(
        [at.x / frame.width, at.y / frame.height],
        (100 * pxBrush(QUICK_TOOL, short)) / short,
        false,
      ),
    );
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: another brush sees the photo another way
  useEffect(ready, [there, px]);

  return (
    <BrushSurface
      photoId={photoId}
      frame={frame}
      tool={QUICK_TOOL}
      sign={away ? '−' : '+'}
      name={away ? 'take' : 'add'}
      on={selected || masked || !away}
      busy={spreads && reading?.state === 'reading'}
      soft={
        spreads
          ? undefined
          : {
              get: () => useRub.getState().soft,
              set: (soft) => useRub.setState({ soft }),
            }
      }
      strokes={{
        over: (at) => {
          near.current = at;
          ready();
        },
        begin: (alt) => {
          stroke.current = {
            now: null,
            erase: takesAway({ back: useRub.getState().back, turned: alt }),
          };
        },
        go: (points, brush) => {
          const { current } = stroke;
          if (!current) return;
          const { soft } = useRub.getState();
          current.now = strokeOf(
            points,
            brush,
            current.erase,
            spreads ? 0 : soft,
          );
          if (spreads) {
            void ahead.current?.to(current.now);
            if (there) ahead.current?.near(current.now);
          } else {
            const look = { kind: 'tint' as const };
            paintLive(photoId, { stroke: current.now, look });
          }
        },
        end: (done) => {
          const now = stroke.current?.now;
          stroke.current = null;
          // Spread, what was painted is seen until what it takes is.
          const spread = spreads && there && done && !!now;
          const found = spread ? ahead.current?.found() : undefined;
          if (!spread) {
            ahead.current?.off();
            paintLive(photoId, null);
          }
          if (!done || !now) return;
          const made = brushSelection(
            photoId,
            spreads ? 'quick' : 'paint',
            now,
            found,
          );
          if (spread) void ahead.current?.drop(made);
          else showUntil(photoId, now, made);
        },
      }}
    />
  );
}

/**
 * The object tool's brush: the thing under each stroke is found once it is
 * let go of, and selected with what is, or taken away. What was painted
 * shows until then.
 */
export function ObjectBrushStage({ photoId }: Pick<ToolStageProps, 'photoId'>) {
  const frame = useFrame(photoId);
  const { back, turned } = useRub();
  const away = back !== turned;
  const area = useAimedAt(photoId)?.area;
  const masked = !!useMaskHeld(photoId);
  const here = useModelsNeed(itemsOf('object')).state === 'here';
  const reading = useReadingOf(photoId, 'object');
  const stroke = useRef<{ now: Stroke | null; erase: boolean } | null>(null);
  useTurnedByAlt();
  // Looked at ahead, so the first stroke doesn't wait for all of it.
  useEffect(
    () => (here ? startReading(photoId, 'object') : undefined),
    [here, photoId],
  );
  return (
    <BrushSurface
      photoId={photoId}
      frame={frame}
      tool={OBJECT_BRUSH}
      sign={away ? '−' : '+'}
      name={away ? 'take' : 'add'}
      on={!!area || masked || !away}
      busy={reading?.state === 'reading'}
      strokes={{
        begin: (alt) => {
          stroke.current = {
            now: null,
            erase: takesAway({ back: useRub.getState().back, turned: alt }),
          };
        },
        go: (points, brush) => {
          const { current } = stroke;
          if (!current) return;
          current.now = strokeOf(points, brush, current.erase);
          paintLive(photoId, { stroke: current.now, look: { kind: 'tint' } });
        },
        end: (done) => {
          const now = stroke.current?.now;
          stroke.current = null;
          paintLive(photoId, null);
          if (done && now) {
            showUntil(photoId, now, brushSelection(photoId, 'object', now));
          }
        },
      }}
    />
  );
}
