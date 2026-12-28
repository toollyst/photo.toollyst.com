'use client';

import { ModelsCard, msg, useModelsNeed, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { Checkbox } from '@photo/ui/components/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { useState } from 'react';
import { askSearch, useSearchAsk } from '../../../shared/model/look';
import { REASON_WORDS } from '../lib/words';
import { searchPhotos } from '../model/search';
import { FACE_MODELS } from './look-faces';

/** What to look for before many photos are read. */
export function SearchDialog() {
  const t = useT();
  const ids = useSearchAsk((s) => s.ids);
  const [eyes, setEyes] = useState(true);
  const [focus, setFocus] = useState(true);
  const need = useModelsNeed(FACE_MODELS);
  const waits = eyes && need.state !== 'here';
  return (
    <Dialog
      open={ids !== null}
      onOpenChange={(open) => {
        if (!open) askSearch(null);
      }}
    >
      <DialogContent className="font-studio">
        <DialogHeader>
          <DialogTitle>{t('Find photos to set aside')}</DialogTitle>
          <DialogDescription>
            {t(
              'Read on this device. You look at what is found, and nothing is marked until you do.',
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3">
          {(
            [
              ['eyes-closed', eyes, setEyes],
              ['out-of-focus', focus, setFocus],
            ] as const
          ).map(([reason, isOn, set]) => (
            // biome-ignore lint/a11y/noLabelWithoutControl: the checkbox is in it
            <label
              key={reason}
              className="flex items-center gap-2.5 text-(length:--text-ui) whitespace-nowrap pointer-coarse:min-h-11"
            >
              <Checkbox checked={isOn} onCheckedChange={set} />
              {t(REASON_WORDS[reason])}
            </label>
          ))}
          {eyes ? (
            <ModelsCard
              items={FACE_MODELS}
              words={msg('Finding faces needs a model on this device: {size}.')}
            />
          ) : null}
        </div>
        <DialogFooter>
          <Button
            disabled={waits || (!eyes && !focus)}
            onClick={() => {
              if (!ids) return;
              askSearch(null);
              void searchPhotos(ids, { eyes, focus });
            }}
            className="pointer-coarse:h-11"
          >
            {ids?.length === 1
              ? t('Look through 1 photo')
              : t('Look through {count} photos', { count: ids?.length ?? 0 })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
