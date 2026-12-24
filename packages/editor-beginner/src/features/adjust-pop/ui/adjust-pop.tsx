'use client';

import { ownStep, removeTools } from '@photo/doc';
import { cn, type Photo, usePhotoStore, useT } from '@photo/editor';
import { useState } from 'react';

import { setPhotoProp } from '../../../shared/lib/photo-layers';
import { Ruler } from '../../../shared/ui/ruler';
import { RESET, SETTINGS, settingValue } from '../lib/settings';

const signed = (value: number) =>
  value > 0 ? `+${value}` : value < 0 ? `−${-value}` : '0';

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
 * Light and color, over the dock: each setting as a round button
 * whose ring fills as far as it is changed, the one picked on a ruler.
 */
export function AdjustPop({ photo }: { photo: Photo }) {
  const t = useT();
  const [picked, setPicked] = useState<(typeof SETTINGS)[number]['id']>(
    SETTINGS[0].id,
  );
  const setting = SETTINGS.find((each) => each.id === picked) ?? SETTINGS[0];
  const value = settingValue(photo, setting.layer, setting.id);
  const changed = RESET.some((tool) => ownStep(photo, tool));

  return (
    <div className="flex w-[496px] max-w-full flex-col gap-2.5">
      <div
        role="toolbar"
        aria-label={t('Adjust')}
        // Edge to edge of the popover when a phone has no room for them all.
        className="-mx-4 flex justify-between gap-1 overflow-x-auto px-4 py-0.5 scrollbar-none"
      >
        {SETTINGS.map(({ id, name, layer, icon: Icon }) => {
          const amount = settingValue(photo, layer, id);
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
          widest={signed(-100)}
          value={value}
          min={-100}
          max={100}
          scale={2}
          ticks={[5, 25]}
          onChange={(next) =>
            setPhotoProp(photo.id, setting.layer, setting.path, next)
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
