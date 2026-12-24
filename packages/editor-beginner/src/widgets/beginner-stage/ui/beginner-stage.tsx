'use client';

import {
  cn,
  ImageStage,
  type Photo,
  ProposalPreview,
  StageHandles,
  selectOne,
  toolOf,
  useDelayed,
  useHeldTool,
  useNudgeKeys,
  usePhotoStore,
  useStageEdit,
  useT,
  useTools,
} from '@photo/editor';
import { Spinner } from '@photo/ui/components/spinner';

import { ADD_DRAG_TYPE, addItemById } from '../../../features/add-items';
import { selectPhoto } from '../../../shared/lib/photo-layers';
import { useBeginner } from '../../../shared/model/beginner';
import { SelectionBar } from './selection-bar';

const selectNothing = (photoId: string) =>
  selectOne(photoId, { kind: 'output' });

/**
 * The photo on the dot grid, always the whole picture, its name and size
 * above it. A click on a text, shape or picture picks it (and drags it); on
 * the rest of the photo, the photo; off the photo, nothing. Crop shows its
 * frame over the uncropped photo; a tool with a part on the stage (Erase, the
 * brush) has the presses to itself. The bar for the selection floats beside it.
 */
export function BeginnerStage({
  photo,
  beside = false,
  still = false,
  onDrawn,
  className,
}: {
  photo: Photo;
  /** The column is on the right: no bar floats beside the selection. */
  beside?: boolean;
  /** Another photo is on its way here, or this one is: nothing on it is held. */
  still?: boolean;
  /** Called once its picture shows. */
  onDrawn?: () => void;
  className?: string;
}) {
  const t = useT();
  const held = useHeldTool(photo.id);
  const lent = useTools((s) => s.lent);
  const tool = toolOf(held);
  const Tool = tool?.kind === 'held' ? tool.Stage : undefined;
  const cropping = held === 'crop';
  // A popover over the dock is the bar for now: the one beside goes.
  const popped = useBeginner((s) => s.adjusting) || cropping;
  const computing = usePhotoStore((s) => !!s.computing[photo.id]);
  // What a slow layer says it is doing; shown only once it takes a while.
  const status = usePhotoStore((s) => s.status[photo.id]);
  // How far a long layer is (denoise at full size): its tiles done.
  const progress = usePhotoStore((s) => s.progress[photo.id]);
  const slow = useDelayed(computing);
  const edit = useStageEdit(photo, { lab: false, whole: true });
  useNudgeKeys(photo, edit, !still);
  const frame = edit.shownFrame;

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
      onDrawn={onDrawn}
      // The hand (H, or Space held) moves the view; presses reach nothing else.
      hand={(lent ?? held) === 'hand' ? 'pan' : null}
      // Its own layer: what floats over it (the dock, the layer stack, the
      // view's bar) stays over the hand and the bar beside the selection.
      // Held upright in a hand, the photo stands over the room the dock's
      // popovers rise into, so they never cover its edge (designs 405-T/M).
      className={cn(
        'isolate bg-dots pt-16 pb-24',
        beside
          ? 'px-6'
          : 'px-24 max-sm:px-4 max-sm:pt-10 max-sm:pb-[300px] sm:pointer-coarse:portrait:pb-[320px]',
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
          {cropping || still ? null : (
            // The photo itself, where nothing on it is pressed.
            <div
              aria-hidden="true"
              className="absolute inset-0"
              onPointerDown={() => selectPhoto(photo.id)}
            />
          )}
          {still ? null : Tool ? (
            <Tool photoId={photo.id} image={frame} />
          ) : (
            <StageHandles
              photo={photo}
              edit={edit}
              lab={false}
              onEmpty={() => selectPhoto(photo.id)}
            />
          )}
          {popped || beside || still ? null : (
            <SelectionBar photo={photo} edit={edit} />
          )}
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
          if (!Tool) selectNothing(photo.id);
        }}
      />
    </ImageStage>
  );
}
