'use client';

import { ColorButton, usePhotoStore, useT } from '@photo/editor';
import { gradedFill } from '@photo/engine';
import { Trash2Icon } from 'lucide-react';
import { useId } from 'react';
import { usePickedPoints } from '../../../shared/model/tools/picked-points';
import {
  GradientBar,
  PickedColor,
} from '../../../shared/ui/color/gradient-bar';
import { BarChip } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { Says } from '../../../shared/ui/ways';
import { changeMesh, meshIn } from '../model/mesh';
import { type Graded, pointsOf, useGraded } from '../model/on-photo';
import { changePoints, removePoints } from '../model/points';

type Props = { photoId: string; graded: Graded };

const line = (graded: Graded) =>
  graded.kind === 'layer' || gradedFill(graded.values);

/** The color of a freeform gradient's points picked; nothing while none is. */
function PointColor({ photoId, graded }: Props) {
  const t = useT();
  const points = pointsOf(graded);
  const [first, ...more] = usePickedPoints(graded.stepId, points.length);
  const point = points[first];
  if (!point) return null;
  return (
    <ColorButton
      label={t('Color {number}', { number: first + 1 })}
      value={point.color}
      alpha
      place={
        more.length
          ? undefined
          : { stepId: graded.stepId, at: `fillPoints.${first}` }
      }
      onChange={(color) =>
        changePoints(photoId, ({ swatch: _gone, ...each }) => ({
          ...each,
          color,
        }))
      }
    />
  );
}

/** The same of a mesh's points. */
function MeshColor({ photoId, graded }: Props) {
  const t = useT();
  const mesh = meshIn(graded);
  const [first, ...more] = usePickedPoints(
    graded.stepId,
    mesh?.colors.length ?? 0,
  );
  if (!mesh || first === undefined) return null;
  return (
    <ColorButton
      label={t('Color {number}', { number: first + 1 })}
      value={mesh.colors[first]}
      place={
        more.length ? undefined : { stepId: graded.stepId, at: `mesh.${first}` }
      }
      onChange={(color) => changeMesh(photoId, () => ({ color }))}
    />
  );
}

/** The color of the freeform gradient picked, and how far it spreads. */
function PointOptions({ photoId, graded }: Props) {
  const t = useT();
  const id = useId();
  const points = pointsOf(graded);
  const picked = usePickedPoints(graded.stepId, points.length);
  const point = points[picked[0]];
  return (
    <>
      <Says>
        {t(
          'Press the shape to put a color there, drag one to move it, and drag its ring for how far it spreads.',
        )}
      </Says>
      {point ? (
        <>
          <PointColor photoId={photoId} graded={graded} />
          <ValueLine
            id={`${id}-spread`}
            name={t('Spread')}
            unit="%"
            value={Math.round(point.spread)}
            least={0}
            most={100}
            toSlider={(at) => at / 100}
            fromSlider={(at) => Math.round(at * 100)}
            onChange={(spread) =>
              changePoints(photoId, (each) => ({ ...each, spread }))
            }
          />
        </>
      ) : null}
      <PointButtons photoId={photoId} graded={graded} />
    </>
  );
}

function PointButtons({ photoId, graded }: Props) {
  const t = useT();
  const count = pointsOf(graded).length;
  const picked = usePickedPoints(graded.stepId, count);
  return (
    <BarChip
      disabled={!picked.length || picked.length >= count}
      onClick={() => removePoints(photoId)}
      className="shrink-0 justify-self-start"
    >
      <Trash2Icon className="size-4" />
      {t('Remove color')}
    </BarChip>
  );
}

/** The colors of the mesh picked together. */
function MeshOptions({ photoId, graded }: Props) {
  const t = useT();
  const id = useId();
  const mesh = meshIn(graded);
  const picked = usePickedPoints(graded.stepId, mesh?.colors.length ?? 0);
  if (!mesh) return null;
  const [first] = picked;
  return (
    <>
      <Says>
        {t(
          'Drag a point to bend the colors round it. A press on the mesh adds lines there, and ⇧ picks several points.',
        )}
      </Says>
      {first === undefined ? (
        <Says>
          {t('{columns} × {rows} points', {
            columns: mesh.columns,
            rows: mesh.rows,
          })}
        </Says>
      ) : (
        <>
          <MeshColor photoId={photoId} graded={graded} />
          <ValueLine
            id={`${id}-opacity`}
            name={t('Opacity')}
            unit="%"
            value={mesh.opacity?.[first] ?? 100}
            least={0}
            most={100}
            toSlider={(at) => at / 100}
            fromSlider={(at) => Math.round(at * 100)}
            onChange={(opacity) => changeMesh(photoId, () => ({ opacity }))}
          />
        </>
      )}
    </>
  );
}

/** What the gradient in hand is made of: its colors, and the one picked. */
export function GradientOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const graded = useGraded(photoId);
  const photo = usePhotoStore((s) => s.photos[photoId]);
  if (!graded || !photo) {
    return <Says>{t('Select a shape, a path or a gradient first.')}</Says>;
  }
  return (
    <div className="grid grid-cols-1 gap-3">
      {graded.kind === 'mesh' ? (
        <MeshOptions photoId={photoId} graded={graded} />
      ) : graded.kind === 'fill' && graded.values.fillStyle === 'freeform' ? (
        <PointOptions photoId={photoId} graded={graded} />
      ) : (
        <>
          <Says>
            {t(
              'Drag the ends of the line, or draw it anew over the photo. A press on it adds a color.',
            )}
          </Says>
          {line(graded) ? (
            <GradientBar
              photo={photo}
              where={{ stepId: graded.stepId, of: 'fill' }}
            />
          ) : null}
        </>
      )}
    </div>
  );
}

/** The one picked, in a phone's row: its color, and taking it away. */
export function GradientRow({ photoId }: { photoId: string }) {
  const t = useT();
  const graded = useGraded(photoId);
  const photo = usePhotoStore((s) => s.photos[photoId]);
  if (!graded || !photo) {
    return <Says>{t('Select a shape, a path or a gradient first.')}</Says>;
  }
  if (graded.kind === 'mesh') {
    return <MeshColor photoId={photoId} graded={graded} />;
  }
  if (graded.kind === 'fill' && graded.values.fillStyle === 'freeform') {
    return (
      <>
        <PointColor photoId={photoId} graded={graded} />
        <PointButtons photoId={photoId} graded={graded} />
      </>
    );
  }
  return line(graded) ? (
    <PickedColor photo={photo} where={{ stepId: graded.stepId, of: 'fill' }} />
  ) : null;
}
