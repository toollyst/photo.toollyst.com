'use client';

import { follow, useEscape, useStageView, useT } from '@photo/editor';
import { meshLines } from '@photo/engine';
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { crossCursor } from '../../../shared/lib/stage/cross-cursor';
import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { nearest } from '../../../shared/lib/stage/places';
import { LANDS, pressAt } from '../../../shared/lib/stage/reach';
import { usePointKeys } from '../../../shared/lib/use/use-point-keys';
import {
  letPointsGo,
  pickPoints,
  usePickedPoints,
} from '../../../shared/model/tools/picked-points';
import { ColorDots } from '../../../shared/ui/stage/color-dots';
import { OnPicture } from '../../../shared/ui/stage/drawn-line';
import { fingerGone, showUnder } from '../../../shared/ui/stage/finger-loupe';
import { Line } from '../../../shared/ui/stage/path-dots';
import {
  type Over,
  PhotoSurface,
} from '../../../shared/ui/stage/photo-surface';
import { addLinesAt, changeMesh, meshIn, meshPlaces } from '../model/mesh';
import { type Graded, gradedNow } from '../model/on-photo';
import { inBox, ofBox } from '../model/points';

const lineD = (places: readonly XY[]) =>
  `M${places
    .map(
      ({ x, y }) => `${Math.round(x * 100) / 100} ${Math.round(y * 100) / 100}`,
    )
    .join('L')}`;

/**
 * A gradient mesh on the photo: its lines, and a color where they cross. A
 * point is dragged with its color, a press on the mesh puts lines both ways
 * through there, and ⇧ picks several.
 */
export function MeshStage({
  photoId,
  graded,
}: {
  photoId: string;
  graded: Graded;
}) {
  const t = useT();
  const { stepId, frame, out, into } = graded;
  const view = useStageView((s) => s.views[photoId]);
  const mesh = useMemo(() => meshIn(graded), [graded]);
  const count = mesh?.colors.length ?? 0;
  const picked = usePickedPoints(stepId, count);
  const [adds, setAdds] = useState(true);
  const places = mesh
    ? meshPlaces(mesh).map((at) => out(ofBox(graded, at)))
    : [];
  const lines = useMemo(
    () =>
      mesh
        ? meshLines(mesh)
            .map((line) =>
              lineD(line.map((at) => graded.out(ofBox(graded, at)))),
            )
            .join('')
        : '',
    [mesh, graded],
  );

  useEscape('work', letPointsGo);
  useEffect(() => () => void letPointsGo(), []);

  const press = (event: ReactPointerEvent<HTMLElement>) => {
    const { at: from, place, reach, finger, slop } = pressAt(event, frame);
    if (!mesh) return;
    const hit = nearest(places, from, reach);
    const at = inBox(graded, into(from));
    const was = meshPlaces(mesh);
    let held = picked;
    if (hit >= 0) {
      held = event.shiftKey
        ? picked.includes(hit)
          ? picked.filter((index) => index !== hit)
          : [...picked, hit]
        : picked.includes(hit)
          ? picked
          : [hit];
      pickPoints(stepId, held);
    }
    follow(event, {
      of: [stepId],
      slop,
      move: (moved) => {
        if (hit < 0) return;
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
        const to = inBox(graded, into(hand));
        const by = { x: to.x - at.x, y: to.y - at.y };
        const from = [...held];
        // Each from where it was as they were pressed.
        let next = 0;
        changeMesh(photoId, () => {
          const start = was[from[next]];
          next++;
          return { at: { x: start.x + by.x, y: start.y + by.y } };
        });
      },
      end: (done, moved) => {
        fingerGone();
        if (!done || moved || hit >= 0) return;
        const now = gradedNow(photoId);
        // As near as a press reaches, in shares of the box.
        const near =
          reach / Math.max(1, Math.min(graded.box.width, graded.box.height));
        if (!now || !addLinesAt(photoId, now, at, near)) letPointsGo();
      },
    });
  };

  const move = (by: XY) =>
    changeMesh(photoId, ({ at }) => {
      const now = out(ofBox(graded, at));
      return { at: inBox(graded, into({ x: now.x + by.x, y: now.y + by.y })) };
    });
  usePointKeys({ stepId, count, picked, onMove: move });

  const onHover = (now: Over | null) =>
    setAdds(!now || nearest(places, now.at, LANDS.mouse * now.px) < 0);

  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={adds ? crossCursor('M22 18v8M18 22h8') : crossCursor()}
      onPress={press}
      onHover={onHover}
      words={{
        label: t('Drag the mesh on the photo'),
        about: t(
          'Comma and period go from point to point, and the arrow keys move the one picked.',
        ),
      }}
    >
      {mesh ? (
        <OnPicture frame={frame}>
          <g data-gradient-mesh={`${mesh.columns}x${mesh.rows}`}>
            <Line d={lines} faint />
            <ColorDots
              dots={mesh.colors.map((color, index) => ({
                at: places[index],
                color,
                picked: picked.includes(index),
              }))}
            />
          </g>
        </OnPicture>
      ) : null}
    </PhotoSurface>
  );
}
