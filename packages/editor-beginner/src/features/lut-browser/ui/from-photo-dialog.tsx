'use client';

import { colorTablePlan } from '@photo/doc';
import {
  LUT_POINTS,
  type LutPoints,
  leftName,
  lutFromPhoto,
  PhoneSheet,
  type Photo,
  stripExtension,
  useIsPhone,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { Input } from '@photo/ui/components/input';
import { Label } from '@photo/ui/components/label';
import { Spinner } from '@photo/ui/components/spinner';
import { toast } from '@photo/ui/components/toast';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@photo/ui/components/toggle-group';
import { DownloadIcon, SwatchBookIcon } from 'lucide-react';
import { useEffect, useId, useState } from 'react';

import { closeLutMaking, useLutMaking } from '../model/from-photo';

/** What is made, and what can't be in it, said before it is. */
function Form({ photo }: { photo: Photo }) {
  const t = useT();
  const id = useId();
  const [name, setName] = useState(() => stripExtension(photo.name));
  const [points, setPoints] = useState<LutPoints>(LUT_POINTS[0]);
  const [busy, setBusy] = useState<'luts' | 'file' | null>(null);
  const { jobs, left } = colorTablePlan(photo);
  const make = async (to: 'luts' | 'file') => {
    setBusy(to);
    try {
      await lutFromPhoto(photo.id, { name, points, to });
      closeLutMaking();
    } catch {
      toast.add({
        type: 'error',
        title: t('The LUT could not be made'),
        description: t('Try again.'),
      });
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="grid grid-cols-1 gap-5">
      <p className="m-0 text-sm text-muted-foreground [overflow-wrap:anywhere]">
        {jobs.length
          ? t(
              'This photo’s color corrections as one .cube file, for other photos and other apps.',
            )
          : t('This photo has no color correction a LUT can hold.')}
      </p>
      <div className="grid grid-cols-1 gap-2">
        <Label htmlFor={`${id}-name`}>{t('Name')}</Label>
        <Input
          id={`${id}-name`}
          value={name}
          autoComplete="off"
          onChange={(event) => setName(event.target.value)}
          className="pointer-coarse:h-11"
        />
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm whitespace-nowrap">{t('Points a side')}</span>
        <ToggleGroup
          aria-label={t('Points a side')}
          value={[String(points)]}
          onValueChange={([next]) =>
            next && setPoints(Number(next) as LutPoints)
          }
          spacing={2}
        >
          {LUT_POINTS.map((each) => (
            <ToggleGroupItem
              key={each}
              value={String(each)}
              size="sm"
              className="rounded-lg border border-border bg-secondary px-3 font-normal hover:bg-accent aria-pressed:border-brand/55 aria-pressed:bg-brand/15 pointer-coarse:h-11 pointer-coarse:min-w-11"
            >
              {each}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      {left.length ? (
        <div className="grid grid-cols-1 gap-1 text-sm">
          <p className="m-0 [overflow-wrap:anywhere]">
            {t(
              'Not in it, as they go by more than a color: where it is, or what the whole photo is.',
            )}
          </p>
          <ul className="m-0 max-h-32 list-none overflow-y-auto p-0 text-muted-foreground scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent">
            {left.map(({ id: layer, why }) => (
              <li key={layer} className="[overflow-wrap:anywhere]">
                {why === 'mask'
                  ? t('{name} (its mask)', { name: leftName(photo.id, layer) })
                  : leftName(photo.id, layer)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="grid grid-cols-1 gap-2 sm:flex sm:justify-end">
        <Button
          variant="outline"
          disabled={!jobs.length || !!busy}
          onClick={() => void make('file')}
          className="pointer-coarse:h-11"
        >
          {busy === 'file' ? <Spinner /> : <DownloadIcon />}
          {t('Save a .cube file')}
        </Button>
        <Button
          disabled={!jobs.length || !!busy}
          onClick={() => void make('luts')}
          className="pointer-coarse:h-11"
        >
          {busy === 'luts' ? <Spinner /> : <SwatchBookIcon />}
          {t('Keep in my LUTs')}
        </Button>
      </div>
    </div>
  );
}

/** The photo's colors as a LUT (Photoshop's Export › Color Lookup Tables). */
export function LutFromPhotoDialog({ photoId }: { photoId: string }) {
  const t = useT();
  const phone = useIsPhone();
  const open = useLutMaking((s) => s.photoId === photoId);
  const photo = usePhotoStore((s) => s.photos[photoId]);
  // Left with the photo: it doesn't open by itself when that is back.
  useEffect(() => closeLutMaking, []);
  if (!photo) return null;
  const onOpenChange = (next: boolean) => {
    if (!next) closeLutMaking();
  };
  const title = t('Colors as a LUT');
  const form = open ? <Form photo={photo} /> : null;
  return phone ? (
    <PhoneSheet
      title={title}
      open={open}
      onOpenChange={onOpenChange}
      close={t('Cancel')}
    >
      {form}
    </PhoneSheet>
  ) : (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100svh-2rem)] grid-cols-1 gap-5 overflow-y-auto font-studio sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-(length:--text-headline) font-normal">
            {title}
          </DialogTitle>
        </DialogHeader>
        {form}
      </DialogContent>
    </Dialog>
  );
}
