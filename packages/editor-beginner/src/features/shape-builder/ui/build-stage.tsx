'use client';

import {
  shapeToolsHere,
  type ToolStageProps,
  useStageView,
  useT,
} from '@photo/editor';
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from 'react';

import { along } from '../../../shared/lib/along';
import { toEighth } from '../../../shared/lib/eighths';
import { crossCursor } from '../../../shared/lib/stage/cross-cursor';
import { pictureUnder, type XY } from '../../../shared/lib/stage/drag-on-stage';
import { followStroke } from '../../../shared/lib/stage/follow-stroke';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { InkOver } from '../../../shared/ui/ink';
import {
  DrawnLine,
  LitPart,
  OnPicture,
} from '../../../shared/ui/stage/drawn-line';
import {
  type Over,
  PhotoSurface,
} from '../../../shared/ui/stage/photo-surface';
import { type Parts, useBuildsOn, useParts } from '../model/parts';
import { bringInFront, build, cut } from '../model/run';
import { type BuildWay, useBuildWay, wayWith } from '../model/ways';

/** Of the screen, how close together a hand's way asks what is under it. */
const STEP = 1;

/** The parts' edges, thin, on any picture. */
const EDGE = 'fill-none [vector-effect:non-scaling-stroke]';
const EDGE_UNDER = `${EDGE} stroke-black stroke-2`;
const EDGE_OVER = `${EDGE} stroke-white stroke-1`;

/** What a hand is doing: the parts it went over, or the line it draws. */
type Doing = { way: BuildWay; found: readonly number[]; line: readonly XY[] };

const lineD = (points: readonly XY[], closed: boolean) =>
  points.length > 1
    ? `M${points.map(({ x, y }) => `${x} ${y}`).join('L')}${closed ? 'Z' : ''}`
    : '';

/**
 * Shapes joined, taken away, cut and linked by hand. The parts they make
 * are worked out before the hand comes, so a drag only asks which it is on.
 * By the keyboard, Enter at one place and at another is a drag between.
 */
export function BuildStage({ photoId }: Pick<ToolStageProps, 'photoId'>) {
  const t = useT();
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const way = useBuildWay((s) => s.way);
  const ids = useBuildsOn(photoId);
  const made = useParts(photoId);
  const parts = made === 'none' ? null : made;
  const [doing, setDoing] = useState<Doing | null>(null);
  const [over, setOver] = useState<{ on: number; alt: boolean } | null>(null);
  /** Where Enter was pressed so far. */
  const [corners, setCorners] = useState<{
    way: BuildWay;
    at: readonly XY[];
  } | null>(null);
  const put = corners?.way === way ? corners.at : [];
  // A press before the parts are there waits for them.
  const waits = useRef<((parts: Parts) => void) | null>(null);

  useEffect(() => void shapeToolsHere(), []);
  useEffect(() => {
    if (!parts) return;
    waits.current?.(parts);
    waits.current = null;
  }, [parts]);

  /** What a line drawn does, by a hand or between the places Enter was pressed at. */
  const finish = (how: BuildWay, line: readonly XY[], step: number) => {
    if (how === 'cut') return void cut(photoId, line, frame, ids);
    if (how === 'front') return bringInFront(photoId, line, frame);
    const go = (now: Parts) =>
      void build(photoId, now, along(now.hits, step)(line), how === 'join');
    if (parts) go(parts);
    else if (made !== 'none') waits.current = go;
  };

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const box = pictureUnder(event.currentTarget).getBoundingClientRect();
    const scale = frame.width / box.width;
    const how = wayWith(way, event.altKey);
    const finds = how === 'join' || how === 'take';
    const go = finds && parts ? along(parts.hits, STEP * scale) : null;
    let seen = 0;
    let line: readonly XY[] = [];
    setOver(null);
    setCorners(null);
    followStroke(event, {
      photoId,
      frame,
      px: 12 * scale,
      scale,
      go: ({ points }, hand, { shift }) => {
        line =
          how === 'cut' && shift
            ? [points[0], toEighth(points[0], hand, { width: 1, height: 1 })]
            : points;
        const found = go ? [...go(points.slice(seen))] : [];
        seen = points.length;
        setDoing({ way: how, found, line: [...line] });
      },
      end: (done) => {
        setDoing(null);
        if (done && line.length) finish(how, line, STEP * scale);
      },
    });
  };

  const onEnter = (at: XY) => {
    const [first] = put;
    if (way === 'take') return finish(way, [at], 1);
    if (!first) return setCorners({ way, at: [at] });
    if (way !== 'front') {
      setCorners(null);
      return finish(way, [first, at], 1);
    }
    // Back where it began, it goes round.
    const near = Math.hypot(at.x - first.x, at.y - first.y);
    if (put.length > 2 && near <= Math.max(frame.width, frame.height) / 100) {
      setCorners(null);
      return finish(way, put, 1);
    }
    setCorners({ way, at: [...put, at] });
  };

  const onHover = (now: Over | null) => {
    const on = now && parts ? parts.hits.at(now.at, over?.on) : -1;
    const alt = !!now?.alt;
    if (on !== (over?.on ?? -1) || alt !== !!over?.alt) setOver({ on, alt });
  };

  const finds = way === 'join' || way === 'take';
  const lit = doing?.found ?? (finds && over && over.on >= 0 ? [over.on] : []);
  const how = doing?.way ?? wayWith(way, !!over?.alt);
  const line = doing ? doing.line : put;

  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={crossCursor()}
      onPress={onPress}
      onHover={onHover}
      onEnter={onEnter}
      tellsKeys
      words={{
        label: t('Build with the shapes on the photo'),
        about: t(
          'Enter puts a cross on the photo and the arrows move it. Enter at one place and at another is a drag between them.',
        ),
      }}
    >
      <OnPicture frame={frame}>
        {parts && way !== 'front' ? (
          <g data-parts={parts.hits.ds.length} className="opacity-60">
            <path d={parts.hits.ds.join('')} className={EDGE_UNDER} />
            <path d={parts.hits.ds.join('')} className={EDGE_OVER} />
          </g>
        ) : null}
        {parts && lit.length ? (
          <g data-lit={lit.join(' ')} data-does={how}>
            <LitPart
              d={lit.map((hit) => parts.hits.ds[hit]).join('')}
              goes={how === 'take'}
            />
          </g>
        ) : null}
        {line.length ? (
          <DrawnLine d={lineD(line, how === 'front' && !!doing)} />
        ) : null}
      </OnPicture>
      <InkOver photoId={photoId} frame={frame} />
    </PhotoSurface>
  );
}
