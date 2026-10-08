'use client';

import {
  BrushHandles,
  cn,
  ImageStage,
  type Photo,
  StageHandles,
  shortenMiddle,
  useNudgeKeys,
  usePhotoStore,
  usePicked,
  useStageEdit,
  useT,
} from '@photo/editor';

import { useBeginner } from '../../../shared/model/beginner';
import { SelectionBar } from './selection-bar';

const selectPhoto = (photoId: string) => {
  usePicked.getState().clear();
  usePhotoStore.getState().select(photoId, { kind: 'source' });
};

const selectNothing = (photoId: string) => {
  usePicked.getState().clear();
  usePhotoStore.getState().select(photoId, { kind: 'output' });
};

/**
 * The photo on the dot grid, always the whole picture, its name and size
 * above it. A click on a text, shape or picture picks it (and drags it); on
 * the rest of the photo, the photo; off the photo, nothing. Crop shows its
 * frame over the uncropped photo; Erase paints what should go. The bar for
 * the selection floats beside it.
 */
export function BeginnerStage({
  photo,
  className,
}: {
  photo: Photo;
  className?: string;
}) {
  const t = useT();
  const panel = useBeginner((s) => s.panel);
  const strokes = useBeginner((s) => s.erase);
  const computing = usePhotoStore((s) => !!s.computing[photo.id]);
  const edit = useStageEdit(photo, { lab: false, whole: true });
  useNudgeKeys(photo, edit, true);
  const erasing = panel === 'erase';
  const frame = edit.shownFrame;

  return (
    <ImageStage
      image={edit.image}
      comparing={false}
      labels={{ before: t('Before'), after: t('After') }}
      alt={photo.name}
      busy={computing}
      className={cn('bg-dots px-24 pt-16 pb-24', className)}
      overlay={
        <>
          <p className="pointer-events-none absolute bottom-full left-0 mb-2.5 flex gap-2.5 text-xs whitespace-nowrap text-muted-foreground">
            {shortenMiddle(photo.name, 40)}
            <span className="font-mono text-[11px] text-faint">
              {frame.width} × {frame.height}
            </span>
          </p>
          {panel === 'crop' ? null : (
            // The photo itself, where nothing on it is pressed.
            <div
              aria-hidden="true"
              className="absolute inset-0"
              onPointerDown={() => selectPhoto(photo.id)}
            />
          )}
          {erasing ? (
            <BrushHandles
              strokes={strokes}
              feather={0}
              invert={false}
              tinted
              image={frame}
              label={t('Erase')}
              bar={false}
              onStroke={(next) => useBeginner.getState().setErase(next)}
            />
          ) : (
            <StageHandles
              photo={photo}
              edit={edit}
              lab={false}
              onEmpty={() => selectPhoto(photo.id)}
            />
          )}
          <SelectionBar photo={photo} edit={edit} />
        </>
      }
    >
      {/* Off the photo: nothing selected. */}
      <div
        aria-hidden="true"
        className="absolute inset-0"
        onPointerDown={() => {
          if (panel !== 'erase') selectNothing(photo.id);
        }}
      />
    </ImageStage>
  );
}
