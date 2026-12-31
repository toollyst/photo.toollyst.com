'use client';

import {
  BrushHandles,
  cn,
  ImageStage,
  type Photo,
  ProposalPreview,
  StageHandles,
  useDelayed,
  useNudgeKeys,
  usePhotoStore,
  usePicked,
  useStageEdit,
  useT,
} from '@photo/editor';
import type { Stroke } from '@photo/engine';
import { Spinner } from '@photo/ui/components/spinner';

import { ADD_DRAG_TYPE, addItemById } from '../../../features/add-items';
import { useBeginner } from '../../../shared/model/stage/beginner';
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
  // A popover over the dock is the bar for now: the one beside goes.
  const popped = useBeginner((s) => !!s.pop);
  const strokes = useBeginner((s) => s.erase);
  const computing = usePhotoStore((s) => !!s.computing[photo.id]);
  // What a slow layer says it is doing; shown only once it takes a while.
  const status = usePhotoStore((s) => s.status[photo.id]);
  // How far a long layer is (denoise at full size): its tiles done.
  const progress = usePhotoStore((s) => s.progress[photo.id]);
  const slow = useDelayed(computing);
  const edit = useStageEdit(photo, { lab: false, whole: true });
  useNudgeKeys(photo, edit, true);
  const erasing = panel === 'erase';
  const frame = edit.shownFrame;
  // The brush paints on the selected paint layer, while painting is on.
  const painting = useBeginner((s) => s.painting);
  // The hand (H, or Space held) moves the view; presses reach nothing else.
  const hand = useBeginner((s) => s.hand || s.spaceHand);
  const paint =
    painting &&
    edit.node.kind === 'step' &&
    edit.node.step.toolId === 'layer:paint'
      ? edit.node.step
      : null;
  const paintStrokes = paint
    ? ((paint.values.strokes as Stroke[] | undefined) ?? [])
    : [];

  /** Something dragged from the Add sheet, dropped where it should go. */
  const onDrop = (event: React.DragEvent<HTMLDivElement>) => {
    const id = event.dataTransfer.getData(ADD_DRAG_TYPE);
    if (!id) return;
    event.preventDefault();
    const box = event.currentTarget.getBoundingClientRect();
    addItemById(photo.id, id, {
      x: (event.clientX - box.left) / box.width,
      y: (event.clientY - box.top) / box.height,
    });
  };

  return (
    <ImageStage
      image={edit.image}
      comparing={false}
      labels={{ before: t('Before'), after: t('After') }}
      alt={photo.name}
      busy={computing}
      zoom={photo.id}
      hand={hand ? 'pan' : null}
      // Its own layer: what floats over it (the dock, the layer stack, the
      // view's bar) stays over the hand and the bar beside the selection.
      // Held upright in a hand, the photo stands over the room the dock's
      // popovers rise into, so they never cover its edge (designs 405-T/M).
      className={cn(
        'isolate bg-dots px-24 pt-16 pb-24 max-sm:px-4 max-sm:pt-10 max-sm:pb-[300px] sm:pointer-coarse:portrait:pb-[320px]',
        className,
      )}
      overlay={
        // Where things dragged from the Add sheet land.
        <section
          aria-label={t('Photo')}
          className="absolute inset-0"
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes(ADD_DRAG_TYPE)) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'copy';
          }}
          onDrop={onDrop}
        >
          {/*
           * The whole name, wrapped within the photo's width; past the
           * room over the photo (three lines, two on a phone) it scrolls,
           * with a thin scrollbar that says there is more.
           */}
          <p className="absolute right-0 bottom-full left-0 m-0 mb-2.5 flex max-h-[3lh] flex-wrap items-baseline gap-x-2.5 overflow-y-auto text-xs leading-tight text-muted-foreground scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent max-sm:max-h-[2lh]">
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {photo.name}
            </span>
            {/* Its size once it is known, never the size of a step on the way. */}
            <span
              className={cn(
                'font-mono text-2xs whitespace-nowrap text-faint',
                edit.firstLooking && 'invisible',
              )}
            >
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
          {paint ? (
            <BrushHandles
              strokes={paintStrokes}
              feather={0}
              invert={false}
              tinted={false}
              image={frame}
              label={t('Brush')}
              bar={false}
              onStroke={(next) => {
                const color = useBeginner.getState().paintColor;
                usePhotoStore.getState().editStepProp(
                  photo.id,
                  paint.id,
                  'layer.strokes',
                  next.map((stroke) =>
                    stroke.color ? stroke : { ...stroke, color, soft: 20 },
                  ),
                  { separate: true },
                );
              }}
            />
          ) : erasing ? (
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
          {popped ? null : <SelectionBar photo={photo} edit={edit} />}
          {/* What an agent proposes. */}
          <ProposalPreview
            photoId={photo.id}
            pictureClassName="absolute inset-0"
          />
          {/* Over the photo, out of the flow: nothing moves when it shows. */}
          {slow ? (
            <p
              role="status"
              className="pointer-events-none absolute top-1/2 left-1/2 z-10 m-0 flex -translate-1/2 items-center gap-2 rounded-full bg-glass px-3 py-1.5 text-xs whitespace-nowrap text-foreground shadow-lg ring-1 ring-border backdrop-blur-xl"
            >
              <Spinner
                aria-hidden
                className="size-3.5 motion-reduce:animate-none"
              />
              {status ? t(status) : t('Recalculating…')}
              {progress ? (
                // As wide as the most it can say, so the count never moves the words.
                <span className="grid text-muted-foreground tabular-nums">
                  <span
                    aria-hidden
                    className="invisible col-start-1 row-start-1"
                  >
                    {t('{done} of {total}', {
                      done: progress.total,
                      total: progress.total,
                    })}
                  </span>
                  <span className="col-start-1 row-start-1 text-end">
                    {t('{done} of {total}', progress)}
                  </span>
                </span>
              ) : null}
            </p>
          ) : null}
        </section>
      }
    >
      {/* Off the photo: nothing selected. */}
      <div
        aria-hidden="true"
        className="absolute inset-0"
        onPointerDown={() => {
          if (panel !== 'erase' && !paint) selectNothing(photo.id);
        }}
      />
    </ImageStage>
  );
}
