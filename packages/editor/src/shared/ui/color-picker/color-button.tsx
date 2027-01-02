'use client';

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import { useContext, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { useT } from '../../i18n';
import { useIsPhone } from '../../lib/hooks/use-phone';
import { cn } from '../../lib/utils';
import { ColorPicker } from './color-picker';
import { PhonePicker } from './phone-picker';
import { readRecent, rememberColor } from './recent';
import {
  ColorPlaceContext,
  type ColorPlaceOf,
  ColorSourcesContext,
  useFollowed,
} from './sources';

export type ColorButtonProps = {
  id?: string;
  /** What the color is of, translated. */
  label: string;
  /** `#rrggbb`, `#rrggbbaa`, or `transparent`. */
  value: string;
  /** It may be none; `part`: and seen through in part. */
  alpha?: boolean | 'part';
  /** Which color of which layer it is, when that isn't what it stands in: a swatch put there is followed. */
  place?: ColorPlaceOf;
  disabled?: boolean;
  className?: string;
  onChange: (value: string) => void;
};

/** What takes the whole screen on a phone already: a picker opens in it, not under it. */
const OVER = '[data-slot="drawer-content"], [data-slot="dialog-content"]';

/** A color, and the one picker there is for any, opened by pressing it. */
export function ColorButton({
  id,
  label,
  value,
  alpha = false,
  place: given,
  disabled,
  className,
  onChange,
}: ColorButtonProps) {
  const t = useT();
  const phone = useIsPhone();
  const sources = useContext(ColorSourcesContext);
  const within = useContext(ColorPlaceContext);
  const place = given ?? within ?? undefined;
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [below, setBelow] = useState(false);
  const none = value === 'transparent';
  const followed = useFollowed(place);
  const swatch = sources?.swatches.find((each) => each.id === followed);
  const change = (next: boolean) => {
    if (next) {
      readRecent();
      setBelow(phone && !button.current?.closest(OVER));
    } else if (open) rememberColor(value.slice(0, 7));
    setOpen(next);
  };
  const picker = (
    <ColorPicker
      value={value}
      alpha={alpha}
      place={place}
      onChange={onChange}
      onDrop={() => change(false)}
    />
  );
  const said = swatch ? swatch.name : none ? t('None') : value;
  return (
    <Popover open={open && !below} onOpenChange={change}>
      <PopoverTrigger
        render={
          <button
            ref={button}
            id={id}
            type="button"
            data-color={value}
            aria-label={`${label}: ${said}`}
            title={`${label}: ${said}`}
            disabled={disabled}
            className={cn(
              'relative size-8 shrink-0 cursor-pointer rounded-xl border outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:opacity-50 pointer-coarse:size-11',
              (none || value.length === 9) && 'bg-checkerboard',
              className,
            )}
          >
            {/* The color ends at the button's corners; the room a press has round it does not. */}
            <span
              aria-hidden="true"
              className="absolute inset-0 overflow-hidden rounded-[inherit]"
              style={{ background: value }}
            >
              {swatch ? (
                <span className="absolute right-0 bottom-0 size-3 rounded-tl-md border-t border-l border-foreground/40 bg-background" />
              ) : null}
            </span>
          </button>
        }
      />
      <PopoverContent
        side="left"
        align="start"
        sideOffset={8}
        aria-label={label}
        className="w-66 gap-0 rounded-2xl p-3"
      >
        {picker}
      </PopoverContent>
      {open && below
        ? createPortal(
            <PhonePicker title={label} onClose={() => change(false)}>
              {picker}
            </PhonePicker>,
            document.body,
          )
        : null}
    </Popover>
  );
}
