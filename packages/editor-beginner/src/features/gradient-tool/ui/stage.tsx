'use client';

import type { ToolStageProps } from '@photo/editor';
import { useStageView, useT } from '@photo/editor';

import { crossCursor } from '../../../shared/lib/stage/cross-cursor';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { PhotoSurface } from '../../../shared/ui/stage/photo-surface';
import { useGraded } from '../model/on-photo';
import { GradientLineStage } from './line-stage';
import { MeshStage } from './mesh-stage';
import { PointsStage } from './points-stage';

/** The gradient of the layer selected, on the photo: a mesh, points, or a line (drawn by a drag where there is none). */
export function GradientStage({ photoId }: ToolStageProps) {
  const graded = useGraded(photoId);
  if (!graded) return <Nothing photoId={photoId} />;
  if (graded.kind === 'mesh') {
    return <MeshStage key={graded.stepId} photoId={photoId} graded={graded} />;
  }
  if (graded.kind === 'fill' && graded.values.fillStyle === 'freeform') {
    return (
      <PointsStage key={graded.stepId} photoId={photoId} graded={graded} />
    );
  }
  return (
    <GradientLineStage key={graded.stepId} photoId={photoId} graded={graded} />
  );
}

/** Nothing selected has a gradient: the photo waits, and the options say what for. */
function Nothing({ photoId }: { photoId: string }) {
  const t = useT();
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={crossCursor()}
      onPress={() => {}}
      onHover={() => {}}
      words={{
        label: t('Drag the gradient on the photo'),
        about: t('Select a shape, a path or a gradient first.'),
      }}
    />
  );
}
