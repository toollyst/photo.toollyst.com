'use client';

import { wideAngleStep, wideCurve } from '@photo/doc';
import {
  type Photo,
  type ToolStageProps,
  usePhotoStore,
  useT,
} from '@photo/editor';

import {
  perspectiveLines,
  putPerspectiveLines,
  putWideLines,
  useWideWay,
  WIDE_NAMES,
  wideLinesOf,
  withLine,
  without,
} from '../../../shared/model/tools/line-tools';
import { LineStage } from '../../../shared/ui/stage/line-stage';

type Props = { photo: Photo; image: ToolStageProps['image'] };

function PerspectiveLines({ photo, image }: Props) {
  const t = useT();
  const lines = perspectiveLines(photo);
  return (
    <LineStage
      photoId={photo.id}
      image={image}
      lines={lines}
      names={lines.map((_, index) => t('Line {number}', { number: index + 1 }))}
      onDraw={(line) => putPerspectiveLines(photo.id, [...lines, line])}
      onMove={(index, line, key) =>
        putPerspectiveLines(photo.id, withLine(lines, index, line), key)
      }
      onRemove={(index) => putPerspectiveLines(photo.id, without(lines, index))}
    />
  );
}

function WideLines({ photo, image }: Props) {
  const t = useT();
  const way = useWideWay((s) => s.way);
  const lines = wideLinesOf(photo);
  const step = wideAngleStep(photo);
  return (
    <LineStage
      photoId={photo.id}
      image={image}
      lines={lines}
      names={lines.map(
        (line, index) => `${t(WIDE_NAMES[line.way])} ${index + 1}`,
      )}
      runs={(line) =>
        step ? wideCurve(photo, step, line, photo.source) : [line.a, line.b]
      }
      onDraw={(line) => putWideLines(photo.id, [...lines, { way, ...line }])}
      onMove={(index, line, key) =>
        putWideLines(photo.id, withLine(lines, index, line), key)
      }
      onRemove={(index) => putWideLines(photo.id, without(lines, index))}
    />
  );
}

export function PerspectiveLinesStage({ photoId, image }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <PerspectiveLines photo={photo} image={image} /> : null;
}

export function WideLinesStage({ photoId, image }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <WideLines photo={photo} image={image} /> : null;
}
