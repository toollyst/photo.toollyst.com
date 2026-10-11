'use client';

import { cn, msg, type Photo, usePhotoStore, useT } from '@photo/editor';
import { valuesOf } from '@photo/engine';
import { ownStep, removeTools } from '@photo/engine-director';
import { getTool } from '@photo/engine-tools';
import {
  CircleDotIcon,
  ContrastIcon,
  DropletIcon,
  MoonIcon,
  PaletteIcon,
  SunIcon,
  SunMediumIcon,
  ThermometerIcon,
  Wand2Icon,
} from 'lucide-react';
import { useState } from 'react';

import {
  ensurePhotoStep,
  PHOTO_TOOLS,
  setPhotoToolProp,
} from '../../../shared/lib/photo-tools';
import { Ruler } from '../../../shared/ui/ruler';

/** Each setting: the photo's tool it belongs to, and its prop. */
const SETTINGS = [
  {
    id: 'brightness',
    name: msg('Brightness'),
    tool: PHOTO_TOOLS.adjust,
    path: 'light.brightness',
    icon: SunIcon,
  },
  {
    id: 'contrast',
    name: msg('Contrast'),
    tool: PHOTO_TOOLS.adjust,
    path: 'light.contrast',
    icon: ContrastIcon,
  },
  {
    id: 'highlights',
    name: msg('Highlights'),
    tool: PHOTO_TOOLS.adjust,
    path: 'tone.highlights',
    icon: SunMediumIcon,
  },
  {
    id: 'shadows',
    name: msg('Shadows'),
    tool: PHOTO_TOOLS.adjust,
    path: 'tone.shadows',
    icon: MoonIcon,
  },
  {
    id: 'temperature',
    name: msg('Warmth'),
    tool: PHOTO_TOOLS.adjust,
    path: 'light.temperature',
    icon: ThermometerIcon,
  },
  {
    id: 'tint',
    name: msg('Tint'),
    tool: PHOTO_TOOLS.adjust,
    path: 'light.tint',
    icon: DropletIcon,
  },
  {
    id: 'saturation',
    name: msg('Saturation'),
    tool: PHOTO_TOOLS.adjust,
    path: 'light.saturation',
    icon: PaletteIcon,
  },
  {
    id: 'amount',
    name: msg('Vignette'),
    tool: PHOTO_TOOLS.vignette,
    path: 'edges.amount',
    icon: CircleDotIcon,
  },
] as const;

/** The photo's tools these settings belong to, reset together. */
const RESET = [PHOTO_TOOLS.adjust, PHOTO_TOOLS.auto, PHOTO_TOOLS.vignette];

const signed = (value: number) =>
  value > 0 ? `+${value}` : value < 0 ? `−${-value}` : '0';

/** A setting's value: the photo's own tool's, or nothing changed while there is none. */
function settingValue(photo: Photo, tool: string, id: string): number {
  const step = ownStep(photo, tool);
  const found = step ? getTool(step.toolId) : undefined;
  return found && step ? Number(valuesOf(found, step)[id] ?? 0) : 0;
}

/** A ring around a round button, as far round as the value goes. */
const ring = (value: number): React.CSSProperties => {
  const sweep = Math.abs(value) * 3.6;
  return {
    background: `conic-gradient(from ${value < 0 ? 360 - sweep : 0}deg, currentColor 0 ${sweep}deg, transparent 0)`,
    mask: 'radial-gradient(farthest-side, transparent calc(100% - 2px), black calc(100% - 1.5px))',
  };
};

const KNOB =
  'relative grid size-11 shrink-0 place-items-center rounded-full ring-1 ring-foreground/10 ring-inset outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none';

/**
 * Light and color, over the dock: Auto and each setting as a round button
 * whose ring fills as far as it is changed, the one picked on a ruler.
 */
export function AdjustPop({ photo }: { photo: Photo }) {
  const t = useT();
  const [picked, setPicked] = useState<(typeof SETTINGS)[number]['id']>(
    SETTINGS[0].id,
  );
  const setting = SETTINGS.find((each) => each.id === picked) ?? SETTINGS[0];
  const value = settingValue(photo, setting.tool, setting.id);
  // The photo's own, not a look's.
  const auto = ownStep(photo, PHOTO_TOOLS.auto);
  const changed = RESET.some((tool) => ownStep(photo, tool));

  return (
    <div className="flex w-[496px] max-w-full flex-col gap-2.5">
      <div
        role="toolbar"
        aria-label={t('Adjust')}
        // Edge to edge of the popover when a phone has no room for them all.
        className="-mx-4 flex justify-between gap-1 overflow-x-auto px-4 py-0.5 scrollbar-none"
      >
        <button
          type="button"
          title={t('Auto')}
          aria-label={t('Auto')}
          aria-pressed={!!auto}
          onClick={() => {
            if (auto) {
              usePhotoStore
                .getState()
                .removeStep(photo.id, photo.steps.indexOf(auto));
            } else {
              ensurePhotoStep(photo.id, PHOTO_TOOLS.auto);
            }
          }}
          className={cn(
            KNOB,
            'bg-foreground/5 text-brand hover:bg-foreground/10 aria-pressed:bg-brand/20',
          )}
        >
          <Wand2Icon className="size-[19px]" />
        </button>
        {SETTINGS.map(({ id, name, tool, icon: Icon }) => {
          const amount = settingValue(photo, tool, id);
          const on = id === picked;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              aria-label={t(name)}
              title={t(name)}
              onClick={() => setPicked(id)}
              className={cn(
                KNOB,
                on
                  ? 'bg-foreground/15 text-foreground'
                  : 'bg-foreground/5 text-muted-foreground hover:text-foreground',
              )}
            >
              {amount ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute inset-0 rounded-full',
                    on ? 'text-foreground' : 'text-brand',
                  )}
                  style={ring(amount)}
                />
              ) : null}
              <Icon className="size-[19px]" />
            </button>
          );
        })}
      </div>
      <div className="relative">
        <Ruler
          name={t(setting.name)}
          valueText={signed(value)}
          value={value}
          min={-100}
          max={100}
          scale={2}
          ticks={[5, 25]}
          onChange={(next) =>
            setPhotoToolProp(photo.id, setting.tool, setting.path, next)
          }
        />
        <button
          type="button"
          onClick={() =>
            usePhotoStore
              .getState()
              .edit(photo.id, (now) => removeTools(now, RESET))
          }
          className={cn(
            'absolute top-0 right-0 h-5 rounded-md px-1 text-xs text-brand outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring',
            !changed && 'invisible',
          )}
        >
          {t('Reset')}
        </button>
      </div>
    </div>
  );
}
