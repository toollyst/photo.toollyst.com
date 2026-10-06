'use client';

import {
  CanvasPicker,
  ImageStage,
  inGroup,
  inputAt,
  isLook,
  matchesQuery,
  msg,
  outputOf,
  type Photo,
  placedItems,
  quickGroupOf,
  quickStepsOf,
  RectHandles,
  rich,
  stageOf,
  TransformHandles,
  type Translate,
  useDelayed,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { fieldSpec, fitAspect, type Placement, type Size } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { Button } from '@photo/ui/components/button';
import { cn } from '@photo/ui/lib/utils';
import {
  LoaderCircleIcon,
  SlidersHorizontalIcon,
  SplitSquareHorizontalIcon,
  TypeIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { ADJUST_PANEL_ID } from '../lib/ids';
import { type OnPhotoInput, onPhotoInput } from '../lib/on-photo';

/**
 * Texts on the finished photo whose words the recipe pins, each with the
 * box in the Adjust panel that changes it.
 */
function pinnedTexts(photo: Photo, frame: Size, t: Translate) {
  const group = quickGroupOf(photo);
  if (!group) return [];
  const aspect = (id: string) => {
    const { photos, results } = usePhotoStore.getState();
    const other = photos[id];
    if (!other) return 0;
    const size = outputOf(other, results[id]);
    return size.height ? size.width / size.height : 0;
  };
  return placedItems(photo, photo.steps.length - 1, frame, aspect).flatMap(
    (item) => {
      const step = photo.steps.find((s) => s.id === item.stepId);
      const tool = step && getTool(step.toolId);
      if (!step?.knobs || !inGroup(photo.groups, step, group.id) || !tool) {
        return [];
      }
      const key = Object.keys(step.knobs).find(
        (k) => k in tool.fields && fieldSpec(tool, k).type === 'text',
      );
      if (!key) return [];
      return [
        {
          ...item,
          name: t(step.knobs[key].label ?? fieldSpec(tool, key).label),
          inputId: `knob-${step.id}-${key}`,
        },
      ];
    },
  );
}

/** The frame or box of a pinned place on the photo, to drag. Only this photo's moves. */
function PhotoInputHandles({
  photoId,
  input,
}: {
  photoId: string;
  input: OnPhotoInput;
}) {
  const t = useT();
  const { step, handles, frame } = input;
  // Named as the Pro canvas names them, in the reader's language.
  const name = t(getTool(step.toolId)?.name ?? '');
  // Width / height of the picture a box follows, e.g. a logo.
  const shapeAspect = usePhotoStore((s) => {
    const id = handles.shapeOf;
    const other = id ? s.photos[id] : undefined;
    if (!id || !other) return 0;
    const size = outputOf(other, s.results[id]);
    return size.height ? size.width / size.height : 0;
  });
  const store = usePhotoStore.getState;
  if (handles.type === 'transform') {
    return (
      <TransformHandles
        placement={handles.value as Placement}
        aspect={shapeAspect || handles.measured}
        image={frame}
        label={t('{name} box', { name })}
        onChange={(placement) => {
          // Text in a fixed spot is placed by hand once it moves.
          if (handles.anchored) {
            store().editStepProps(photoId, step.id, [
              [handles.anchored.path, handles.anchored.free],
              [handles.path, placement],
            ]);
          } else {
            store().editStepProp(photoId, step.id, handles.path, placement);
          }
        }}
      />
    );
  }
  return (
    <RectHandles
      rect={fitAspect(handles.rect, handles.aspect, frame)}
      image={frame}
      aspect={handles.aspect}
      label={t('{name} frame', { name })}
      // Over the finished photo the effect stays in view; a crop dims the rest.
      variant={input.final ? 'mask' : 'crop'}
      ellipse={input.ellipse}
      onChange={(rect) =>
        store().editStepProp(photoId, step.id, handles.path, rect)
      }
    />
  );
}

/** Quick view's picture: the active photo as it will save; the original while Compare is held. */
export function QuickStage({
  photoId,
  className,
}: {
  photoId: string;
  className?: string;
}) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const results = usePhotoStore((s) => s.results[photoId]);
  const computing = usePhotoStore((s) => s.computing[photoId] ?? false);
  const status = usePhotoStore((s) => s.status[photoId]);
  const slow = useDelayed(computing) || (computing && !!status);
  const [holding, setHolding] = useState(false);
  // Let go anywhere, even off the button, and the edit comes back.
  useEffect(() => {
    if (!holding) return;
    const release = () => setHolding(false);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      window.removeEventListener('blur', release);
    };
  }, [holding]);
  if (!photo) return null;
  const recipe = quickGroupOf(photo)?.name;
  const changed = photo.steps.length > 0;
  const before = holding && changed;
  // A place on the photo to drag; a crop shows the photo before it.
  const input = before ? null : onPhotoInput(photo, results);
  const framing = !!input && !input.final;
  // The worker's latest pixels, not the saved file: they follow a drag or a
  // slider as it moves, and the picture never waits for the file to encode.
  const live = changed ? inputAt(photo, results, photo.steps.length) : null;
  const picture = live ?? photo.source;
  const texts =
    before || framing || results?.tiles?.length
      ? []
      : pinnedTexts(photo, picture, t).filter(
          (item) => item.stepId !== input?.step.id,
        );
  const quickSteps = quickStepsOf(photo);
  // Phones show the settings under the recipes; this chip takes you there.
  const adjustable =
    isLook(quickSteps) ||
    quickSteps.some((step) => Object.keys(step.knobs ?? {}).length);
  const hold = (event: React.KeyboardEvent) =>
    (event.key === ' ' || event.key === 'Enter') && !event.repeat;

  return (
    <section
      aria-label={t('Photo')}
      className={cn('relative flex min-h-0 flex-1 flex-col', className)}
    >
      <ImageStage
        image={
          framing
            ? stageOf(photo.id, input.frame)
            : before || !live
              ? {
                  width: photo.source.width,
                  height: photo.source.height,
                  url: photo.source.url,
                  thumbUrl: photo.source.thumbUrl,
                }
              : stageOf(photo.id, live)
        }
        busy={computing}
        comparing={false}
        overlay={
          <>
            {texts.length ? (
              <CanvasPicker
                items={texts}
                image={picture}
                onPick={(stepId) => {
                  const box = document.getElementById(
                    texts.find((item) => item.stepId === stepId)?.inputId ?? '',
                  );
                  if (
                    !(
                      box instanceof HTMLInputElement ||
                      box instanceof HTMLTextAreaElement
                    )
                  )
                    return;
                  box.focus();
                  box.select();
                }}
              />
            ) : null}
            {input ? (
              <PhotoInputHandles
                key={input.step.id}
                photoId={photo.id}
                input={input}
              />
            ) : null}
          </>
        }
        labels={{
          before: t('Original'),
          after: t(recipe ?? msg('Edited')),
        }}
        alt={
          before
            ? t('{name}, before', { name: photo.name })
            : recipe !== undefined
              ? `${photo.name}, ${t(recipe)}`
              : changed
                ? t('{name}, edited', { name: photo.name })
                : t('{name}, original', { name: photo.name })
        }
      >
        {before ? (
          <span className="pointer-events-none absolute top-3 left-3 z-20 rounded-md bg-black/60 px-2 py-0.5 font-mono text-[11px] text-white">
            {t('Before')}
          </span>
        ) : null}
        {adjustable ? (
          <button
            type="button"
            onClick={() =>
              document.getElementById(ADJUST_PANEL_ID)?.scrollIntoView({
                behavior: matchesQuery('(prefers-reduced-motion: reduce)')
                  ? 'auto'
                  : 'smooth',
                block: 'start',
              })
            }
            className="absolute right-3 bottom-3 z-20 inline-flex items-center gap-1.5 rounded-full border bg-background px-3 py-1 text-xs font-semibold whitespace-nowrap text-brand shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40 lg:hidden"
          >
            <SlidersHorizontalIcon className="size-3.5" />
            {t('Adjust')}
          </button>
        ) : null}
        {texts.length ? (
          <p className="pointer-events-none absolute bottom-3 left-3 z-20 inline-flex items-center gap-1.5 rounded-full border bg-background/90 px-3 py-1 text-xs font-medium whitespace-nowrap text-muted-foreground shadow-sm">
            <TypeIcon className="size-3.5" />
            {rich(t('{press} the text to change it'), {
              press: (
                <>
                  <span className="max-lg:hidden">{t('Click')}</span>
                  <span className="lg:hidden">{t('Tap')}</span>
                </>
              ),
            })}
          </p>
        ) : null}
        <span className="absolute top-3 right-3 z-20 flex items-center gap-2">
          {slow ? (
            <span
              role="status"
              className="inline-flex items-center gap-1.5 rounded-2xl border bg-background px-3 py-1 text-xs font-medium whitespace-nowrap text-brand shadow-sm"
            >
              <LoaderCircleIcon className="size-3.5 animate-spin" />
              {t(status ?? msg('Updating'))}
            </span>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            aria-pressed={before}
            disabled={!changed}
            title={t('Hold to see the photo before the recipe')}
            onPointerDown={(event) => {
              event.preventDefault();
              setHolding(true);
            }}
            onKeyDown={(event) => {
              if (!hold(event)) return;
              event.preventDefault();
              setHolding(true);
            }}
            onKeyUp={(event) => {
              if (event.key === ' ' || event.key === 'Enter') setHolding(false);
            }}
            onBlur={() => setHolding(false)}
            onContextMenu={(event) => event.preventDefault()}
            className={cn(
              'touch-none rounded-full bg-background shadow-sm whitespace-nowrap select-none',
              before && 'bg-brand/10 text-brand',
            )}
          >
            <SplitSquareHorizontalIcon />
            {t('Hold to compare')}
          </Button>
        </span>
      </ImageStage>
    </section>
  );
}
