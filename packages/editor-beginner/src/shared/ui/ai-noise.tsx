'use client';

import { DENOISE_TOOL, holdsPhotos, ownStep } from '@photo/doc';
import {
  cn,
  deviceAbilities,
  failureIn,
  isRawPhoto,
  msg,
  retryNotDrawn,
  useModelsNeed,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { Label } from '@photo/ui/components/label';
import { Switch } from '@photo/ui/components/switch';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import { showWhole } from '../lib/show-whole';
import {
  aiNoiseSeen,
  getAiNoise,
  leaveAiNoise,
  NOISE_MODELS,
  pressAiNoise,
  useAiNoiseUnseen,
  useAiNoiseWaits,
} from '../model/ai-noise';
import { useBlankBottom } from '../model/counted-picture';
import { LongLayerNote } from './long-layer';
import { FailedCard, ModelsCard } from './models-card';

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
 * The photo's noise taken out by a model on this device: its switch, and
 * under it what there is to know now: what to do first, the model to get,
 * how far it is and Stop, or why it couldn't be done.
 */
export function AiNoise({ photoId }: { photoId: string }) {
  const t = useT();
  const id = useId();
  const on = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    return !!photo && !!ownStep(photo, DENOISE_TOOL)?.enabled;
  });
  const placed = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    return !!photo && holdsPhotos(photo);
  });
  const raw = isRawPhoto(photoId);
  const failed = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    const step = photo && ownStep(photo, DENOISE_TOOL);
    return step ? failureIn(s.results[photoId])(step.id) : undefined;
  });
  const blank = useBlankBottom(photoId, placed) === true;
  const need = useModelsNeed(NOISE_MODELS);
  const waits = useAiNoiseWaits(photoId);
  const gpu = useGpu();
  const off = !on && !waits;
  // Asked for, from the Add sheet too: once all there is to say is there,
  // it comes into view.
  const box = useRef<HTMLDivElement>(null);
  const unseen = useAiNoiseUnseen(photoId);
  const said = gpu !== null && need.state !== 'asking';
  useLayoutEffect(() => {
    if (!unseen || !said || !box.current) return;
    showWhole(box.current);
    aiNoiseSeen();
  }, [unseen, said]);
  return (
    <div ref={box} data-ai-noise className="mb-3 grid grid-cols-1 gap-2">
      <div className="flex min-h-7 items-center justify-between gap-2 pointer-coarse:min-h-11">
        <Label htmlFor={id} className="text-xs font-normal whitespace-nowrap">
          {t('AI noise reduction')}
        </Label>
        <Switch
          id={id}
          checked={on || waits}
          disabled={blank && off}
          onCheckedChange={() => pressAiNoise(photoId, need.state === 'here')}
        />
      </div>
      {blank && off ? (
        <p className={NOTE}>
          {t('There is no photo under the layers to take noise out of.')}
        </p>
      ) : off ? (
        <p className={NOTE}>
          {raw
            ? t(
                'Set the crop, size, exposure and white balance first, and you won’t wait again.',
              )
            : t('Set the crop and size first, and you won’t wait again.')}
        </p>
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
          items={NOISE_MODELS}
          words={MODEL}
          onGet={() => void getAiNoise()}
          onStop={leaveAiNoise}
          onClose={leaveAiNoise}
        />
      ) : null}
      {on && failed ? (
        <FailedCard words={t(failed)} onAgain={() => retryNotDrawn(photoId)} />
      ) : null}
      {on ? <LongLayerNote photoId={photoId} /> : null}
    </div>
  );
}
