'use client';

import type { Step } from '@photo/doc';
import { usePhotoStore, useT } from '@photo/editor';
import { ValueSlider } from '@photo/ui-fields';
import {
  CircleIcon,
  LayersIcon,
  ScanFaceIcon,
  SquareIcon,
  Trash2Icon,
} from 'lucide-react';

import { placedBlur } from '../../../shared/model/stage/blur';
import {
  toggleDepthView,
  useDepthView,
} from '../../../shared/model/stage/depth-view';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { pickFocus } from '../model/focus';
import { useBlurTools } from '../model/options';
import { usePin, usePoint } from './place-values';

/*
 * What a tool of the blur has on a phone, in the row under the photo: the
 * rest is in the sheet with its values.
 */

const TILE = 'shrink-0 pointer-coarse:size-11';

const usePlacedNow = (photoId: string, method: string) =>
  usePhotoStore(() => placedBlur(photoId, method));

/** Where the row's own things are, at its end. */
const End = ({ children }: { children: React.ReactNode }) => (
  <div className="ml-auto flex shrink-0 items-center gap-1">{children}</div>
);

export function FocusRow({ photoId }: { photoId: string }) {
  const t = useT();
  const step = usePlacedNow(photoId, 'depth');
  const widen = useBlurTools((s) => s.widen);
  const shown = useDepthView((s) => !!step && s.on === step.id);
  return (
    <End>
      <BarChip
        pressed={widen}
        onClick={() => useBlurTools.setState({ widen: !widen })}
      >
        {t('Widen')}
      </BarChip>
      <BarTile
        label={t('Fit the subject')}
        onClick={() => void pickFocus(photoId, null)}
        icon={<ScanFaceIcon className="size-4" />}
        className={TILE}
      />
      <BarTile
        label={t('Show depth')}
        pressed={shown}
        onClick={() => step && toggleDepthView(step.id)}
        icon={<LayersIcon className="size-4" />}
        className={TILE}
      />
    </End>
  );
}

function PinTools({ photoId, step }: { photoId: string; step: Step }) {
  const t = useT();
  const { index, blur, setBlur, remove } = usePin(photoId, step);
  return (
    <>
      <ValueSlider
        aria-label={t('Pin blur')}
        min={0}
        max={100}
        value={[blur]}
        onValueChange={(next) =>
          setBlur(Array.isArray(next) ? next[0] : Number(next))
        }
        className="min-w-16 flex-1"
      />
      <BarTile
        label={t('Remove pin {number}', { number: index + 1 })}
        disabled={!remove}
        onClick={() => remove?.()}
        icon={<Trash2Icon className="size-4" />}
        className={TILE}
      />
    </>
  );
}

export function PinRow({ photoId }: { photoId: string }) {
  const step = usePlacedNow(photoId, 'field');
  return step ? <PinTools photoId={photoId} step={step} /> : null;
}

function PointTools({ photoId, step }: { photoId: string; step: Step }) {
  const t = useT();
  const { round, turn, remove } = usePoint(photoId, step);
  return (
    <End>
      <BarTile
        label={round ? t('Make it a corner') : t('Make it round')}
        disabled={!turn}
        onClick={() => turn?.()}
        icon={
          round ? (
            <SquareIcon className="size-4" />
          ) : (
            <CircleIcon className="size-4" />
          )
        }
        className={TILE}
      />
      <BarTile
        label={t('Remove point')}
        disabled={!remove}
        onClick={() => remove?.()}
        icon={<Trash2Icon className="size-4" />}
        className={TILE}
      />
    </End>
  );
}

export function LineRow({ photoId }: { photoId: string }) {
  const step = usePlacedNow(photoId, 'path');
  return step ? <PointTools photoId={photoId} step={step} /> : null;
}
