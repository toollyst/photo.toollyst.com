'use client';

import { follow, useStageView, useT } from '@photo/editor';
import { type PointerEvent as ReactPointerEvent, useState } from 'react';

import { along } from '../../../shared/lib/along';
import { crossCursor } from '../../../shared/lib/cross-cursor';
import type { XY } from '../../../shared/lib/drag-on-stage';
import { LANDS, pressAt, REACH } from '../../../shared/lib/reach';
import { useFrame } from '../../../shared/lib/use-frame';
import { DrawnLine, LitPart, OnPicture } from '../../../shared/ui/drawn-line';
import { fingerGone, showUnder } from '../../../shared/ui/finger-loupe';
import { InkOver, UNDER } from '../../../shared/ui/ink';
import { type Over, PhotoSurface } from '../../../shared/ui/photo-surface';
import { type BucketWay, useBucket } from '../model/bucket';
import { type Seen, useCanvas } from '../model/canvas';
import { useBucketColor } from '../model/color';
import { colorAt, painter } from '../model/run';

/** What a way finds at a place: a space, or a line within reach. */
const finder = (seen: Seen, way: BucketWay, reach: number) => ({
  at: (place: XY) =>
    way === 'line' ? seen.lineAt(place, reach) : seen.spaceAt(place),
});

/**
 * The spaces a drawing's lines close off, painted by a press or by a drag
 * across them, and its lines between crossings. By the keyboard, Enter
 * paints what the cross is on.
 */
export function BucketStage({ photoId }: { photoId: string }) {
  const t = useT();
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const way = useBucket((s) => s.way);
  const color = useBucketColor(photoId);
  const { canvas, seen } = useCanvas(photoId);
  const [over, setOver] = useState<{ on: number; alt: boolean } | null>(null);

  const press = (event: ReactPointerEvent<HTMLElement>) => {
    if (!seen) return;
    const { at, place, reach, finger } = pressAt(event, frame);
    const hits = finder(seen, way, reach);
    if (event.altKey) {
      const on = hits.at(at);
      const there = on >= 0 ? colorAt(photoId, seen, way, on) : null;
      if (there) useBucket.setState({ color: there });
      return;
    }
    const paint = painter(photoId, seen);
    const go = along(hits, reach / REACH.mouse);
    let done = 0;
    const on = (places: readonly XY[]) => {
      const found = go(places);
      for (const index of found.slice(done)) paint(way, index, color);
      done = found.length;
    };
    setOver(null);
    follow(event, {
      of: canvas?.stepId ? [canvas.stepId] : [],
      start: () => on([at]),
      move: (moved) => {
        const hand = place(moved);
        if (finger) {
          showUnder(
            {
              at: hand,
              client: { x: moved.clientX, y: moved.clientY },
              keys: { shift: moved.shiftKey, alt: moved.altKey },
              trail: [],
              dragged: true,
              space: false,
            },
            '',
            frame,
          );
        }
        on([hand]);
      },
      end: fingerGone,
    });
  };

  const onEnter = (at: XY) => {
    if (!seen) return;
    const index = finder(seen, way, (LANDS.mouse * frame.width) / 1000).at(at);
    if (index >= 0) painter(photoId, seen)(way, index, color);
  };
  const onHover = (now: Over | null) => {
    const on =
      now && seen ? finder(seen, way, REACH.mouse * now.px).at(now.at) : -1;
    const alt = !!now?.alt;
    if (on !== (over?.on ?? -1) || alt !== !!over?.alt) setOver({ on, alt });
  };

  const lit = over && over.on >= 0 ? over.on : -1;
  const d =
    !seen || lit < 0 ? '' : way === 'line' ? seen.lineD(lit) : seen.spaceD(lit);
  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={canvas && !seen ? 'progress' : crossCursor()}
      onPress={press}
      onHover={onHover}
      onEnter={onEnter}
      tellsKeys
      words={{
        label: t('Paint the spaces between the lines on the photo'),
        about: t(
          'Enter puts a cross on the photo and paints what it is on. The arrow keys move it.',
        ),
      }}
    >
      <OnPicture frame={frame}>
        <g data-bucket={seen ? seen.layout.graph.faces.length : 'working'}>
          {d ? (
            <g data-lit={lit}>
              {way === 'line' || over?.alt ? (
                <DrawnLine d={d} />
              ) : way === 'clear' ? (
                <LitPart d={d} goes />
              ) : (
                <>
                  {/* The person's own color, not the app's. */}
                  <path d={d} fill={color} fillOpacity={UNDER} />
                  <DrawnLine d={d} />
                </>
              )}
            </g>
          ) : null}
          {seen?.gapsD ? (
            // A short bar over each, as thick at any zoom.
            <g
              data-gaps={seen.layout.graph.gaps.length}
              className="fill-none [stroke-linecap:round] *:[vector-effect:non-scaling-stroke]"
            >
              <path d={seen.gapsD} className="stroke-white stroke-10" />
              <path d={seen.gapsD} className="stroke-brand stroke-6" />
            </g>
          ) : null}
        </g>
      </OnPicture>
      <InkOver photoId={photoId} frame={frame} />
    </PhotoSurface>
  );
}
