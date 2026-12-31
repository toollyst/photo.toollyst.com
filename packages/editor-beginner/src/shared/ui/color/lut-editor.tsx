'use client';

import { holdsPhotos, LUT_TOOL, takeLutOff } from '@photo/doc';
import {
  addLutFiles,
  addLutFolder,
  LUT_BROWSER,
  msg,
  type Photo,
  SettingRows,
  usePhotoStore,
  useT,
} from '@photo/editor';
import type { Lut } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import { IconButton } from '@photo/ui-fields';
import { FileUpIcon, FolderPlusIcon, LayersIcon, XIcon } from 'lucide-react';

import { useSmallPicture } from '../../lib/use/use-small-picture';
import type { LayerValues } from '../../model/layer-values';
import { pickLutFor } from '../../model/lut-pick';
import { useBlankBottom } from '../../model/stage/counted-picture';
import { triedHeld } from '../../model/tools/held';
import { OPENS } from '../../model/tools/pick-grid';
import { LayerRow } from '../layer-row';
import { MOST_RATIO } from '../tile-picture';
import { LutTile } from './lut-tile';

/** The values of a LUT layer this shows, for a form beside it to leave out. */
export const LUT_SHOWN: readonly string[] = ['lut', 'opacity'];

/** The small picture beside its name, in px. */
const THUMB = { width: 56, height: 42 };

const opens = { [OPENS]: LUT_BROWSER };

/** Opens the LUTs for these values: the photo's own, or the layer selected. */
const pickFor = ({ photoId, laid }: LayerValues) =>
  pickLutFor(
    photoId,
    laid ? { kind: 'step', stepId: laid } : { kind: 'whole' },
  );

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

/** Takes the LUT off, its layer with it; the focus goes to what picks another. */
function takeOff({ photoId, after }: LayerValues) {
  const photo = photoOf(photoId);
  if (!photo) return;
  const stepId = after(photo);
  const { edit } = usePhotoStore.getState();
  let held = false;
  edit(photoId, (now) => {
    const off = takeLutOff(now, stepId);
    held = !off;
    return off;
  });
  if (held) triedHeld();
  else {
    requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      document
        .querySelector<HTMLElement>(`[${OPENS}="${LUT_BROWSER}"]`)
        ?.focus();
    });
  }
}

/** The LUT there is: what it makes of the photo and its name, which open the others; how strong it is; and off. */
function Picked({ of, lut }: { of: LayerValues; lut: Lut }) {
  const t = useT();
  const { photoId } = of;
  const step = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    return photo ? of.after(photo) : null;
  });
  const ratio = Math.min(MOST_RATIO, window.devicePixelRatio);
  const picture = useSmallPicture(photoId, step, {
    width: THUMB.width * ratio,
    height: THUMB.height * ratio,
  });
  return (
    <>
      <div className="flex min-w-0 items-center gap-1">
        <button
          type="button"
          {...opens}
          onClick={() => pickFor(of)}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg text-left outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/30"
        >
          <span style={THUMB} className="shrink-0 overflow-hidden rounded-lg">
            <LutTile picture={picture} table={null} />
          </span>
          <span className="sr-only">{t('Pick another LUT')}</span>
          <span className="min-w-0 text-xs [overflow-wrap:anywhere]">
            {lut.name || t('Unnamed LUT')}
          </span>
        </button>
        <IconButton
          label={t('Take the LUT off')}
          icon={<XIcon />}
          onClick={() => takeOff(of)}
          className="shrink-0 pointer-coarse:size-11"
        />
      </div>
      <SettingRows inset>
        <LayerRow
          of={of}
          toolId={LUT_TOOL}
          field="opacity"
          name={msg('Strength')}
        />
      </SettingRows>
    </>
  );
}

const WIDE = 'w-full pointer-coarse:h-11';

/**
 * A LUT and how strong it is: the photo's own in its panel, or a layer's.
 * With none, the ways to one; where there is no photo under the layers, it
 * goes on top of them, and there it is set.
 */
export function LutEditor({ of }: { of: LayerValues }) {
  const t = useT();
  const { photoId, laid } = of;
  const lut = of.values.lut as Lut | undefined;
  const placed = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    return !!photo && holdsPhotos(photo);
  });
  const own = laid === null;
  const blank = useBlankBottom(photoId, placed, own);
  return (
    <div data-lut className="grid grid-cols-1 gap-2.5">
      {lut?.asset ? (
        <Picked of={of} lut={lut} />
      ) : own && blank ? (
        <>
          <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {t(
              'There is no photo under the layers, so a LUT goes on top of them all.',
            )}
          </p>
          <Button
            variant="outline"
            size="sm"
            {...opens}
            onClick={() => pickFor(of)}
            className={WIDE}
          >
            <LayersIcon />
            {t('Put a LUT on top')}
          </Button>
        </>
      ) : (
        <>
          <Button
            variant="outline"
            size="sm"
            {...opens}
            onClick={() => pickFor(of)}
            className={WIDE}
          >
            {t('Pick a LUT')}
          </Button>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void addLutFiles()}
              className={WIDE}
            >
              <FileUpIcon />
              {t('Add files')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void addLutFolder()}
              className={WIDE}
            >
              <FolderPlusIcon />
              {t('Add folder')}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
