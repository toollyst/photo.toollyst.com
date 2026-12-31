'use client';

import {
  isStepLocked,
  isStepOn,
  pathOnPicture,
  putTextInShape,
  putTextOnPath,
  selectedThing,
} from '@photo/doc';
import {
  type Photo,
  putDown,
  type ToolStageProps,
  usePhotoStore,
  useStageView,
  useT,
} from '@photo/editor';
import {
  nearestOnPath,
  type PathData,
  pathHolds,
  type Size,
} from '@photo/engine';
import { Switch } from '@photo/ui/components/switch';
import { useId, useState } from 'react';
import { pathD } from '../../../shared/lib/path-svg';
import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { pressAt } from '../../../shared/lib/stage/reach';
import { useFrame } from '../../../shared/lib/use/use-frame';
import {
  lineOfText,
  type Onto,
  putRoom,
  startOn,
  useOnto,
} from '../../../shared/model/tools/text-room';
import {
  DrawnLine,
  LitPart,
  OnPicture,
} from '../../../shared/ui/stage/drawn-line';
import { PhotoSurface } from '../../../shared/ui/stage/photo-surface';
import { Says } from '../../../shared/ui/ways';

type Target = { id: string; path: PathData };

/** The lines, or the shapes, a text can go on, the top one first. */
function targetsOf(photo: Photo, frame: Size, way: Onto): Target[] {
  return photo.steps
    .flatMap((step): Target[] => {
      if (!isStepOn(photo, step)) return [];
      const path = pathOnPicture(photo, step.id, frame)?.filter(
        ({ points, closed }) =>
          way === 'line' ? points.length > 1 : closed && points.length > 2,
      );
      return path?.length ? [{ id: step.id, path }] : [];
    })
    .reverse();
}

/** The one a press is on: by its line, or in it. */
const targetAt = (targets: readonly Target[], at: XY, reach: number) =>
  targets.find(({ path }) => {
    const near = nearestOnPath(path, at);
    return near && near.distance <= reach;
  }) ?? targets.find(({ path }) => pathHolds(path, at));

/** The lines or shapes there are, lit as the hand is on one; a press puts the text there. */
export function OntoStage({ photoId }: ToolStageProps) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const { way, keep } = useOnto();
  const [on, setOn] = useState<string | null>(null);
  const text = photo && selectedThing(photo);
  if (!photo || !text) return null;
  const targets = targetsOf(photo, frame, way);
  const lit = targets.find(({ id }) => id === on);

  const put = (target: Target, at?: XY) => {
    const store = usePhotoStore.getState();
    const step = photo.steps.find(({ id }) => id === target.id);
    // A locked one can't be used up.
    const kept = { keep: keep || (!!step && isStepLocked(photo, step)) };
    const key = `onto:${crypto.randomUUID()}`;
    const done = store.edit(photoId, (now) => {
      const edit =
        way === 'line'
          ? putTextOnPath(now, text.id, target.id, frame, kept)
          : putTextInShape(now, text.id, target.id, frame, kept);
      return edit && { ...edit, key };
    });
    if (!done) return;
    const after = usePhotoStore.getState().photos[photoId];
    const own = after?.steps.find(({ id }) => id === text.id);
    // On a line it starts where it was pressed.
    const line = way === 'line' && at && own && lineOfText(after, own, frame);
    if (line) putRoom(photoId, text.id, startOn(line, at), key);
    putDown(photoId);
  };

  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={lit ? 'pointer' : 'default'}
      onPress={(event) => {
        const { at, reach } = pressAt(event, frame);
        const target = targetAt(targets, at, reach);
        if (target) put(target, at);
      }}
      onHover={(over) =>
        setOn(
          over && !over.finger
            ? (targetAt(targets, over.at, 8 * over.px)?.id ?? null)
            : null,
        )
      }
      onKeyDown={(event) => {
        const index = targets.findIndex(({ id }) => id === on);
        if (event.key === 'Tab' && targets.length) {
          const next = index + (event.shiftKey ? -1 : 1);
          if (!targets[next]) return;
          setOn(targets[next].id);
        } else if (event.key === 'Enter' && lit) put(lit);
        else return;
        event.preventDefault();
        event.stopPropagation();
      }}
      words={{
        label:
          way === 'line'
            ? t('Lines the text can go on')
            : t('Shapes the text can go in'),
        about: t('Tab goes from one to the next, Enter puts the text there.'),
      }}
    >
      <OnPicture frame={frame}>
        {targets.map(({ id, path }) =>
          id === on ? (
            <LitPart key={id} d={pathD(path)} />
          ) : (
            <DrawnLine key={id} d={pathD(path)} />
          ),
        )}
      </OnPicture>
      <span role="status" className="sr-only">
        {lit
          ? t('{index} of {count}', {
              index: targets.indexOf(lit) + 1,
              count: targets.length,
            })
          : ''}
      </span>
    </PhotoSurface>
  );
}

/** What a press does, and whether what it is on stays. */
export function OntoOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const id = useId();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const frame = useFrame(photoId);
  const { way, keep } = useOnto();
  const none = !!photo && !targetsOf(photo, frame, way).length;
  return (
    <div className="grid grid-cols-1 gap-2">
      <Says>
        {none
          ? way === 'line'
            ? t(
                'There is no line or shape on the photo yet. Draw one with the pen or add a shape.',
              )
            : t('There is no closed shape on the photo yet. Add one first.')
          : way === 'line'
            ? t(
                'Press a line or a shape’s edge: the text runs along it from there.',
              )
            : t('Press a shape: the text’s lines break inside it.')}
      </Says>
      <div className="flex min-h-9 items-center justify-between gap-2 pointer-coarse:min-h-11">
        <label
          htmlFor={id}
          className="text-(length:--text-ui) whitespace-nowrap"
        >
          {t('Keep the shape')}
        </label>
        <Switch
          id={id}
          data-keep-shape
          checked={keep}
          onCheckedChange={(next) => useOnto.setState({ keep: next })}
        />
      </div>
    </div>
  );
}
