'use client';

import { kmPerPixel, zoomMap } from '@photo/doc';
import { cn, pickFiles, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import { IconButton } from '@photo/ui-fields';
import {
  BookmarkPlusIcon,
  MapIcon,
  MaximizeIcon,
  MinusIcon,
  PlusIcon,
  RouteIcon,
} from 'lucide-react';
import { useState } from 'react';

import {
  savePlace,
  turnStreets,
  useMap,
  viewMap,
} from '../../../shared/model/map';
import { showTrack } from '../model/place';
import { FURTHEST } from './cards';

const TOOL = 'rounded-lg pointer-coarse:size-11';
/** Buttons over the map, on one ground. */
const GROUP =
  'flex rounded-xl border border-border bg-popover p-0.5 shadow-float';

/** Turns the streets on, once what they tell is told, and off again. */
function StreetsButton() {
  const t = useT();
  const isOn = useMap((s) => s.streets);
  const [isAsking, setIsAsking] = useState(false);
  if (isOn) {
    return (
      <IconButton
        label={t('Streets')}
        icon={<MapIcon />}
        aria-pressed
        onClick={() => turnStreets(false)}
        className={cn(TOOL, 'bg-accent text-foreground')}
      />
    );
  }
  return (
    <Popover open={isAsking} onOpenChange={setIsAsking}>
      <PopoverTrigger
        render={
          <IconButton
            label={t('Streets')}
            icon={<MapIcon />}
            aria-pressed={false}
            className={TOOL}
          />
        }
      />
      <PopoverContent
        align="end"
        aria-label={t('Streets')}
        className="grid w-72 grid-cols-1 gap-3"
      >
        <p className="m-0 text-xs [overflow-wrap:anywhere]">
          {t(
            'Streets and names come over the network from OpenFreeMap. It can tell which part of the world the map shows, so about where your photos were taken, and your internet address.',
          )}
        </p>
        <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {t(
            'Your photos and what you say of them stay on this device. You can turn the streets off here at any time.',
          )}
        </p>
        <Button
          size="sm"
          onClick={() => {
            setIsAsking(false);
            turnStreets(true);
          }}
          className="justify-self-end pointer-coarse:h-11"
        >
          {t('Turn on the streets')}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

/** What can be done with the map itself. */
export function MapTools() {
  const t = useT();
  const saving = useMap((s) => s.saving !== null);
  return (
    // biome-ignore lint/a11y/useSemanticElements: buttons beside each other, not a form's
    <div
      role="group"
      aria-label={t('Map', undefined, 'world')}
      className={GROUP}
    >
      <IconButton
        label={t('Place by a track (GPX)…')}
        icon={<RouteIcon />}
        onClick={async () => {
          const files = await pickFiles({ accept: '.gpx', multiple: true });
          if (files.length) await showTrack(files);
        }}
        className={TOOL}
      />
      <IconButton
        label={t('Keep this place…')}
        icon={<BookmarkPlusIcon />}
        aria-pressed={saving}
        onClick={() => {
          const { view, size } = useMap.getState();
          if (saving || !view) savePlace(null);
          else {
            savePlace({
              id: null,
              name: '',
              km: Math.min(
                FURTHEST,
                kmPerPixel(view) * Math.min(size.width, size.height) * 0.3,
              ),
            });
          }
        }}
        className={cn(TOOL, saving && 'bg-accent text-foreground')}
      />
      <StreetsButton />
    </div>
  );
}

/** Nearer, further, and all of the photos. */
export function ZoomTools({ onAll }: { onAll: () => void }) {
  const t = useT();
  const by = (steps: number) => {
    const { view, size } = useMap.getState();
    if (view) viewMap(zoomMap(view, size, view.zoom + steps));
  };
  return (
    <div className={cn(GROUP, 'flex-col')}>
      <IconButton
        label={t('Nearer')}
        icon={<PlusIcon />}
        onClick={() => by(1)}
        className={cn(TOOL, 'pointer-coarse:hidden')}
      />
      <IconButton
        label={t('Further')}
        icon={<MinusIcon />}
        onClick={() => by(-1)}
        className={cn(TOOL, 'pointer-coarse:hidden')}
      />
      <IconButton
        label={t('Show every photo')}
        icon={<MaximizeIcon />}
        onClick={onAll}
        className={TOOL}
      />
    </div>
  );
}
