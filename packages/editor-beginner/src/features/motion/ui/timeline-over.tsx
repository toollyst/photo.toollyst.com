'use client';

import { keyAt, keyMoments, timelineOf } from '@photo/doc';
import {
  boxOn,
  flatAt,
  layerFrame,
  type Photo,
  selectOne,
  takeApart,
  usePicked,
  usePlayer,
} from '@photo/editor';
import {
  invertAffine,
  type TimelineTrack,
  trackAt,
  VIEW_TRACK,
  viewAt,
} from '@photo/engine';
import { type PointerEvent, useEffect } from 'react';

import { selectedLayers } from '../../../shared/model/layer-actions';
import {
  boxOf,
  cornersOf,
  inBox,
  middleOf,
  through,
  trackAffine,
  viewAffine,
} from '../lib/pose';
import {
  editMotion,
  lengthOf,
  motionRows,
  topIds,
  useMotion,
} from '../model/motion';
import { MomentCanvas } from './moment-canvas';
import { PoseBox, type Pull } from './pose-box';

/** The moments seen with the one shown, in seconds from it. */
const AROUND = [-0.4, -0.2, 0.2, 0.4];
/** Points its way is drawn by. */
const WAY = 48;

const whole = (track: TimelineTrack): TimelineTrack => ({
  ...track,
  start: undefined,
  end: undefined,
});

/**
 * The photo at the moment shown, in the photo's place while the timeline is
 * open. The layer selected (or the whole picture) can be moved, sized and
 * turned as it is then: that is a key of the moment, the layer itself left
 * as it is. Its way is drawn, with a mark at each keyframe.
 */
export function TimelineOver({ photo }: { photo: Photo }) {
  const time = usePlayer((s) => s.time);
  const isPlaying = usePlayer((s) => s.isPlaying);
  const onion = useMotion((s) => s.onion);
  const isView = useMotion((s) => s.view);
  const picked = usePicked((s) => (s.photoId === photo.id ? s.ids : null));
  const { duration } = lengthOf(photo);
  const size = layerFrame(photo);
  const tracks = timelineOf(photo)?.timeline.tracks ?? [];
  const view = tracks.find(({ id }) => id === VIEW_TRACK);
  const selected = topIds(
    photo,
    selectedLayers(photo, picked?.length ? picked : null),
  );
  const rows = motionRows(photo);
  const near = selected.join();
  useEffect(() => takeApart(near ? near.split(',') : []), [near]);
  const only = selected.length === 1 ? selected[0] : null;
  const row = only
    ? rows.find(({ id }) => id === only)
    : isView && !selected.length
      ? rows[0]
      : undefined;
  const isWhole = row?.id === VIEW_TRACK;
  const box = !row
    ? null
    : isWhole
      ? { x: 0, y: 0, width: 1, height: 1 }
      : boxOf(photo, [row.id], size);
  const track = row ? (row.track ?? { id: row.id }) : null;
  const cornersAt = (t: number) =>
    box && track
      ? cornersOf(box).map((corner) =>
          through(
            corner,
            size,
            viewAffine(view, t, duration, size),
            isWhole ? null : trackAffine(box, track, t, duration, size),
          ),
        )
      : null;
  const corners = isPlaying ? null : cornersAt(time);

  const start = () => {
    const t = Math.min(time, duration - 1e-3);
    const lens = viewAt(view, t, duration);
    /** A way on the screen as it is on the picture itself. */
    const back = invertAffine(viewAffine(view, t, duration, size));
    const onPicture = (by: { x: number; y: number }) => {
      const from = through({ x: 0, y: 0 }, size, back);
      const to = through(by, size, back);
      return { x: to.x - from.x, y: to.y - from.y };
    };
    const id = track?.id ?? VIEW_TRACK;
    const was = isWhole ? lens : trackAt(whole(track ?? { id }), t, duration);
    return (pull: Pull) => {
      const values =
        'by' in pull
          ? (() => {
              const { x, y } = onPicture(pull.by);
              // The picture dragged is the view going the other way.
              const way = isWhole ? -1 : 1;
              return { x: was.x + way * x, y: was.y + way * y };
            })()
          : 'times' in pull
            ? { scale: Math.max(1, was.scale * pull.times) }
            : { rotation: was.rotation + pull.turn };
      editMotion(photo.id, (now) => keyAt(now, id, time, values));
    };
  };

  /** The layer on top where it is pressed, as it is then. */
  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const area = boxOn(event.currentTarget);
    const at = {
      x: (flatAt(event).x - area.left) / area.width,
      y: (flatAt(event).y - area.top) / area.height,
    };
    const lens = invertAffine(viewAffine(view, time, duration, size));
    const under = rows.find((each) => {
      if (each.id === VIEW_TRACK || time < each.start || time >= each.end) {
        return false;
      }
      const own = boxOf(photo, [each.id], size);
      if (!own) return false;
      const moved = trackAffine(
        own,
        each.track ?? { id: each.id },
        time,
        duration,
        size,
      );
      const back = moved && invertAffine(moved);
      return inBox(through(at, size, back, lens), own);
    });
    selectOne(
      photo.id,
      !under
        ? { kind: 'output' }
        : photo.groups[under.id]
          ? { kind: 'group', groupId: under.id }
          : { kind: 'step', stepId: under.id },
    );
  };

  const goes =
    !isPlaying && !isWhole && row && (track?.keys?.x || track?.keys?.y);
  const way = goes
    ? Array.from({ length: WAY + 1 }, (_, i) =>
        cornersAt(row.start + ((row.end - row.start) * i) / WAY),
      ).flatMap((each) => (each ? [middleOf(each)] : []))
    : [];
  const stops = goes
    ? keyMoments(track ?? undefined).flatMap(({ t }) => {
        const each = cornersAt(t);
        return each ? [{ t, ...middleOf(each) }] : [];
      })
    : [];

  return (
    <div data-motion-over className="absolute inset-0">
      <div className="absolute inset-0 touch-none" onPointerDown={pick} />
      <MomentCanvas
        photoId={photo.id}
        around={() =>
          onion && !isPlaying
            ? AROUND.map((by) => time + by)
                .filter((t) => t >= 0 && t < duration)
                .sort((a, b) => Math.abs(b - time) - Math.abs(a - time))
            : []
        }
      />
      {way.length ? (
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 size-full overflow-visible fill-none stroke-brand"
        >
          <polyline
            data-motion-way
            points={way.map(({ x, y }) => `${x * 100},${y * 100}`).join(' ')}
            vectorEffect="non-scaling-stroke"
            strokeWidth={1.5}
            strokeDasharray="4 4"
          />
        </svg>
      ) : null}
      {stops.map(({ t, x, y }) => (
        <span
          key={t}
          aria-hidden="true"
          className="pointer-events-none absolute size-2 -translate-1/2 rotate-45 border border-background bg-brand"
          style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
        />
      ))}
      {corners ? <PoseBox corners={corners} size={size} start={start} /> : null}
    </div>
  );
}
