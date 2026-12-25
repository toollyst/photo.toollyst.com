'use client';

import type { Step } from '@photo/doc';
import { setBrush, useBrush, usePhotoStore, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { Slider } from '@photo/ui/components/slider';
import { HelpTip } from '@photo/ui-fields';
import { RotateCcwIcon } from 'lucide-react';

import { BLUR_BRUSH, placedBlur } from '../../../shared/model/blur';
import { BrushSize, BrushSlider } from '../../../shared/ui/brush-size';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { useBlurTools } from '../model/options';
import { write } from '../model/write';

const usePaintedOn = (photoId: string): Step | null =>
  usePhotoStore(() => placedBlur(photoId, 'depth'));

const strokesOn = (step: Step | null) =>
  ((step?.values.focusStrokes ?? []) as unknown[]).length;

const clear = (photoId: string, step: Step | null) => {
  if (!step) return;
  write(photoId, step.id, 'layer.focusStrokes', []);
};

/** Which of the two the brush paints. */
function Ways() {
  const t = useT();
  const { erase: blurs } = useBrush(BLUR_BRUSH);
  return (
    <fieldset
      aria-label={t('What it paints')}
      className="m-0 flex min-w-0 gap-1 border-0 p-0"
    >
      <BarChip
        pressed={!blurs}
        onClick={() => setBrush(BLUR_BRUSH, { erase: false })}
      >
        {t('Sharp', undefined, 'blur')}
      </BarChip>
      <BarChip
        pressed={blurs}
        onClick={() => setBrush(BLUR_BRUSH, { erase: true })}
      >
        {t('Blurry')}
      </BarChip>
    </fieldset>
  );
}

function Softness({ id }: { id: string }) {
  const t = useT();
  const soft = useBlurTools((s) => s.soft);
  return (
    <div className="grid grid-cols-1 gap-2">
      <span id={id} className="text-(length:--text-ui) whitespace-nowrap">
        {t('Soft edge')}
      </span>
      <Slider
        aria-labelledby={id}
        min={0}
        max={100}
        value={[soft]}
        onValueChange={(next) =>
          useBlurTools.setState({
            soft: Array.isArray(next) ? next[0] : Number(next),
          })
        }
      />
    </div>
  );
}

/** The brush that paints sharp or blurry over what the depth says: which, how large, how soft, and all of it away. */
export function FocusBrushOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const step = usePaintedOn(photoId);
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="flex items-center gap-1.5">
        <Ways />
        <HelpTip label={t('What painting it does')}>
          <p className="m-0">
            {t(
              'Where the depth is wrong, paint what should be sharp or blurry. It stays as the focus changes. ⌥ paints the other way.',
            )}
          </p>
        </HelpTip>
      </div>
      <BrushSize tool={BLUR_BRUSH} id={`${photoId}-focus-brush`} />
      <Softness id={`${photoId}-focus-soft`} />
      <div>
        <Button
          size="sm"
          variant="ghost"
          className="pointer-coarse:h-11"
          disabled={!strokesOn(step)}
          onClick={() => clear(photoId, step)}
        >
          <RotateCcwIcon />
          {t('Clear what is painted')}
        </Button>
      </div>
    </div>
  );
}

/**
 * The same in a phone's row: it paints sharp, as its name says, or blurry
 * while that is pressed. Both ways as words leave the size no room there.
 */
export function FocusBrushRow({ photoId }: { photoId: string }) {
  const t = useT();
  const step = usePaintedOn(photoId);
  const { erase: blurs } = useBrush(BLUR_BRUSH);
  return (
    <>
      <BarChip
        pressed={blurs}
        onClick={() => setBrush(BLUR_BRUSH, { erase: !blurs })}
      >
        {t('Blurry')}
      </BarChip>
      <BrushSlider tool={BLUR_BRUSH} className="min-w-14 flex-1" />
      <BarTile
        label={t('Clear what is painted')}
        disabled={!strokesOn(step)}
        onClick={() => clear(photoId, step)}
        icon={<RotateCcwIcon className="size-4" />}
        className="shrink-0 pointer-coarse:size-11"
      />
    </>
  );
}
