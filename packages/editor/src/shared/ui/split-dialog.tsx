'use client';

import { Button } from '@photo/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { type ReactNode, useId } from 'react';

import { useT } from '../i18n';
import { cn } from '../lib/utils';

/*
 * A dialog about photos: what comes of them on the left, what is asked on
 * the right, what does it under both. On a phone the photos are on top.
 */

/** A part of what is asked, under its name. */
export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3
        id={id}
        className="m-0 text-xs font-medium whitespace-nowrap text-muted-foreground"
      >
        {title}
      </h3>
      {children}
    </section>
  );
}

export function SplitDialog({
  open,
  onClose,
  isNarrow = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  /** With no photos beside it: only as large as what is asked. */
  isNarrow?: boolean;
  children: ReactNode;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent
        className={cn(
          'flex flex-col gap-0 overflow-hidden rounded-3xl p-0 font-studio max-sm:h-dvh max-sm:max-w-full max-sm:rounded-none',
          isNarrow
            ? 'max-h-[min(88dvh,820px)] sm:max-w-md'
            : 'h-[min(88dvh,820px)] sm:max-w-[min(1120px,calc(100%-3rem))]',
        )}
      >
        {open ? children : null}
      </DialogContent>
    </Dialog>
  );
}

export function SplitScreen({
  title,
  description,
  head,
  photos,
  children,
  submit,
  other,
  onClose,
}: {
  title: string;
  description: ReactNode;
  /** What is chosen of all of it, over both sides. */
  head?: ReactNode;
  /** The photos; none where there is nothing to show. */
  photos: ReactNode;
  children: ReactNode;
  /** What does it; none where there is nothing to do it on. */
  submit: { label: string; run: (() => void) | null } | null;
  /** Another thing it can do, beside that. */
  other?: { label: string; run: (() => void) | null };
  onClose: () => void;
}) {
  const t = useT();
  return (
    <form
      // Its fields settle on what can be as they are left.
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        submit?.run?.();
      }}
    >
      <div className="flex min-w-0 flex-col gap-1 px-5 pt-5 pr-14 pb-3">
        <DialogTitle className="text-(length:--text-title) font-medium whitespace-nowrap">
          {title}
        </DialogTitle>
        <DialogDescription className="m-0 text-xs [overflow-wrap:anywhere]">
          {description}
        </DialogDescription>
      </div>
      {head ? <div className="min-w-0 shrink-0 px-5 pb-3">{head}</div> : null}
      <div className="flex min-h-0 flex-1 max-sm:flex-col">
        {photos}
        <div
          className={cn(
            'flex scrollbar-thin flex-col gap-5 overflow-y-auto border-border p-5 scrollbar-thumb-border scrollbar-track-transparent max-sm:min-h-0 max-sm:w-full max-sm:flex-1 max-sm:border-t max-sm:border-l-0 max-sm:py-4',
            photos ? 'w-76 shrink-0 border-l' : 'min-w-0 flex-1 border-t',
          )}
        >
          {children}
        </div>
      </div>
      <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-5 py-3.5">
        <Button
          type="button"
          variant={submit ? 'ghost' : 'default'}
          onClick={onClose}
          className="pointer-coarse:h-11"
        >
          {submit ? t('Cancel') : t('Done')}
        </Button>
        {other ? (
          <Button
            type="button"
            variant="outline"
            disabled={!other.run}
            onClick={() => other.run?.()}
            className="tabular-nums pointer-coarse:h-11"
          >
            {other.label}
          </Button>
        ) : null}
        {submit ? (
          <Button
            type="submit"
            disabled={!submit.run}
            className="tabular-nums pointer-coarse:h-11"
          >
            {submit.label}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
