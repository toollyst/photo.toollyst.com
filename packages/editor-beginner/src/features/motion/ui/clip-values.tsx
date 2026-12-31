'use client';

import type { MediaClip } from '@photo/doc';
import { type Photo, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import { SlidersHorizontalIcon } from 'lucide-react';

import { useAsked } from '../lib/use-asked';
import { ClipFields } from './clip-fields';

/** The clips picked, set in a box over the timeline. */
export function ClipValues({
  photo,
  clips,
}: {
  photo: Photo;
  clips: readonly MediaClip[];
}) {
  const t = useT();
  const [isOpen, setIsOpen] = useAsked('clip');
  return (
    <Popover open={isOpen && clips.length > 0} onOpenChange={setIsOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            disabled={!clips.length}
            className="shrink-0 gap-1.5 text-xs pointer-coarse:h-11"
          />
        }
      >
        <SlidersHorizontalIcon aria-hidden />
        {t('Clip')}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side="top"
        aria-label={t('Clip')}
        className="w-72 p-3"
      >
        <ClipFields
          photo={photo}
          clips={clips}
          onDetached={() => setIsOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}
