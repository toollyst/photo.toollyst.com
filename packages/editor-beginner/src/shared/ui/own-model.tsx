'use client';

import {
  CROP_TOOL,
  holdsPhotos,
  isStepOn,
  isSwitched,
  ownStep,
  PERSPECTIVE_CROP_TOOL,
} from '@photo/doc';
import {
  cn,
  deviceAbilities,
  FailedCard,
  failureIn,
  isRawPhoto,
  ModelsCard,
  msg,
  retryNotDrawn,
  useModelsNeed,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { Label } from '@photo/ui/components/label';
import { Switch } from '@photo/ui/components/switch';
import {
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { showWhole } from '../lib/stage/show-whole';
import {
  getOwnModel,
  leaveOwnModel,
  type OwnModel,
  ownModelSeen,
  pressOwnModel,
  useOwnModelUnseen,
  useOwnModelWaits,
} from '../model/own-model';
import { useBlankBottom } from '../model/stage/counted-picture';
import { LongLayerNote } from './long-layer';

/** What takes a part of the photo away. */
const CUTS: ReadonlySet<string> = new Set([
  CROP_TOOL,
  PERSPECTIVE_CROP_TOOL,
  'layer:trim',
]);

const MODEL = msg('It needs a model on this device: {size}, once.');
const NOTE = 'm-0 text-xs text-muted-foreground [overflow-wrap:anywhere]';

/** Whether the device has a GPU the model runs on; null until that is known. */
function useGpu() {
  const [gpu, setGpu] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void deviceAbilities().then((can) => live && setGpu(!!can.webgpu));
    return () => {
      live = false;
    };
  }, []);
  return gpu;
}

/**
 * What a model on this device does to the photo itself: its switch, and
 * under it what there is to know now: what to do first, the model to get,
 * how far it is and Stop, or why it couldn't be done.
 */
export function OwnModelSwitch({
  model,
  photoId,
  blankWords,
  children,
}: {
  model: OwnModel;
  photoId: string;
  /** Why there is nothing for it to do on a blank canvas. */
  blankWords: string;
  /** What to know before it is turned on. */
  children?: ReactNode;
}) {
  const { toolId, items, name } = model;
  const t = useT();
  const id = useId();
  const on = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    return !!photo && !!ownStep(photo, toolId)?.enabled;
  });
  const placed = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    return !!photo && holdsPhotos(photo);
  });
  const raw = isRawPhoto(photoId);
  const failed = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    const step = photo && ownStep(photo, toolId);
    return step ? failureIn(s.results[photoId])(step.id) : undefined;
  });
  // Turned on now it goes under the crop; one made over it stays there.
  const cut = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    return (
      !!photo &&
      (ownStep(photo, toolId)?.photoSide ?? true) &&
      photo.steps.some((step) => CUTS.has(step.toolId) && isStepOn(photo, step))
    );
  });
  // The other one is at work: that is said under its own switch.
  const busyElsewhere = usePhotoStore((s) => {
    const at = s.progress[photoId]?.step;
    const step = s.photos[photoId]?.steps.find(({ id }) => id === at);
    return !!step && step.toolId !== toolId && isSwitched(step.toolId);
  });
  const blank = useBlankBottom(photoId, placed) === true;
  const need = useModelsNeed(items);
  const waits = useOwnModelWaits(model, photoId);
  const gpu = useGpu();
  const off = !on && !waits;
  // Asked for, from the Add sheet too: once all there is to say is there,
  // it comes into view.
  const box = useRef<HTMLDivElement>(null);
  const unseen = useOwnModelUnseen(model, photoId);
  const said = gpu !== null && need.state !== 'asking';
  useLayoutEffect(() => {
    if (!unseen || !said || !box.current) return;
    showWhole(box.current);
    ownModelSeen();
  }, [unseen, said]);
  return (
    <div
      ref={box}
      data-own-model={toolId}
      className="mb-3 grid grid-cols-1 gap-2"
    >
      <div className="flex min-h-7 items-center justify-between gap-2 pointer-coarse:min-h-11">
        <Label htmlFor={id} className="text-xs font-normal whitespace-nowrap">
          {t(name)}
        </Label>
        <Switch
          id={id}
          checked={on || waits}
          disabled={blank && off}
          onCheckedChange={() =>
            pressOwnModel(model, photoId, need.state === 'here')
          }
        />
      </div>
      {blank && off ? (
        <p className={NOTE}>{t(blankWords)}</p>
      ) : off ? (
        <>
          {children}
          {raw ? (
            <p className={NOTE}>
              {t(
                'Set the exposure and white balance first, and you won’t wait again.',
              )}
            </p>
          ) : null}
          {cut ? (
            <p className={NOTE}>
              {t(
                'It looks at the whole photo, what is cropped off too, so it takes as long as without the crop.',
              )}
            </p>
          ) : null}
        </>
      ) : null}
      {gpu === false && !blank && (off || waits) ? (
        <p className={cn(NOTE, 'text-warning')}>
          {t(
            'This device has no GPU the model can use, so it takes long: over an hour for a large photo.',
          )}
        </p>
      ) : null}
      {waits ? (
        <ModelsCard
          items={items}
          words={MODEL}
          onGet={() => void getOwnModel(model)}
          onStop={() => leaveOwnModel(model)}
          onClose={() => leaveOwnModel(model)}
        />
      ) : null}
      {on && failed ? (
        <FailedCard words={t(failed)} onAgain={() => retryNotDrawn(photoId)} />
      ) : null}
      {on && !busyElsewhere ? <LongLayerNote photoId={photoId} /> : null}
    </div>
  );
}
