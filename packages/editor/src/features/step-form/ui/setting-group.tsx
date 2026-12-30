'use client';

import type { SettingGroup } from '@photo/engine-tools';
import { ChevronDownIcon } from 'lucide-react';
import { type ReactNode, useId, useRef } from 'react';

import { useT } from '../../../shared/i18n';
import { HELD_CLASS } from '../../../shared/lib/hooks/use-hold';
import { cn } from '../../../shared/lib/utils';
import { useHeldName, type Without } from '../model/look-without';
import { FORM_GRID } from './prop-control';
import { RESET_ROOM, ResetButton } from './reset-button';

/**
 * Settings in their two columns, as wide as the room beside the resets;
 * `inset`: where what holds them keeps that room already.
 */
export function SettingRows({
  inset = false,
  children,
}: {
  inset?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn('@container', !inset && RESET_ROOM)}>
      <div className={FORM_GRID}>{children}</div>
    </div>
  );
}

/**
 * A group out of sight is laid out and drawn as it is scrolled to, so a
 * phone's sheet with many of them opens without a hitch. Drawing one alone
 * cuts off what stands out of its box (a focus ring, a changed setting's
 * line on its left), but for a margin, in whole px alone: only where that
 * can be said.
 */
const UNSEEN =
  'supports-[overflow-clip-margin:1px]:[content-visibility:auto] [overflow-clip-margin:12px]';

/**
 * A named group of settings: its name folds and opens it, with how many
 * in it differ while it is folded, and beside it a reset of them all.
 * `aside`: a pick of its own on the name's line, there folded too. `own`:
 * its settings lay out their rows themselves.
 */
export function SettingGroupSection({
  group,
  open,
  changed,
  onOpenChange,
  onReset,
  without,
  aside,
  own = false,
  children,
}: {
  group: Pick<SettingGroup, 'id'> & { label: string };
  open: boolean;
  /** How many of its settings differ from the defaults. */
  changed: number;
  /** `all`: every group of the form, pressed with ⌘ (Ctrl) held, as in Lightroom. */
  onOpenChange: (open: boolean, all: boolean) => void;
  onReset: () => void;
  /** What `onReset` puts back, to look at the photo without it while its name is held. */
  without?: Without;
  aside?: ReactNode;
  own?: boolean;
  children: ReactNode;
}) {
  const t = useT();
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const name = t(group.label, undefined, 'group');
  const { ref: heldRef, ...held } = useHeldName(without, name);
  return (
    <section
      aria-label={name}
      data-setting-group={group.id}
      className={cn(
        'border-t first:border-t-0',
        UNSEEN,
        // How tall it is taken to be until it has been seen once.
        open
          ? '[contain-intrinsic-size:auto_--spacing(60)]'
          : '[contain-intrinsic-size:auto_--spacing(10)] pointer-coarse:[contain-intrinsic-size:auto_--spacing(11)]',
      )}
    >
      <div className={RESET_ROOM}>
        <div className="@container relative grid grid-rows-[auto]">
          <h3>
            {/* A plain button: a Collapsible measures each open group as it comes in, for a motion this has none of. */}
            <button
              {...held}
              ref={(element) => {
                trigger.current = element;
                heldRef(element);
              }}
              type="button"
              aria-expanded={open}
              aria-controls={open ? id : undefined}
              onClick={(event) =>
                onOpenChange(!open, event.metaKey || event.ctrlKey)
              }
              className={cn(
                'flex h-10 w-full cursor-pointer items-center gap-2 rounded-lg text-left text-xs font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/30 pointer-coarse:h-11',
                HELD_CLASS,
              )}
            >
              {name}
              {changed && !open ? (
                <>
                  <span
                    aria-hidden="true"
                    className="grid h-4 min-w-4 place-items-center rounded-full bg-brand/10 px-1 text-2xs text-brand tabular-nums"
                  >
                    {changed}
                  </span>
                  <span className="sr-only">
                    {t('{count} changed', { count: changed })}
                  </span>
                </>
              ) : null}
              <ChevronDownIcon
                className={cn(
                  'ml-auto size-4 text-muted-foreground transition-transform motion-reduce:transition-none',
                  open && 'rotate-180',
                )}
              />
            </button>
          </h3>
          {aside ? (
            // Over the name's button, which it can't be in, clear of its arrow.
            <div className="pointer-events-none absolute inset-y-0 right-6 flex items-center *:pointer-events-auto">
              {aside}
            </div>
          ) : null}
          {changed ? (
            <ResetButton
              label={t('Reset {name} settings', { name: name.toLowerCase() })}
              onClick={() => {
                trigger.current?.focus();
                onReset();
              }}
            />
          ) : null}
        </div>
      </div>
      {open ? (
        <div id={id} className="pt-1 pb-3">
          {own ? children : <SettingRows>{children}</SettingRows>}
        </div>
      ) : null}
    </section>
  );
}
