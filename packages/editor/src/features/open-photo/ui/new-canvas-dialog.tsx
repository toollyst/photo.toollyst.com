'use client';

import { Button } from '@photo/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { toast } from '@photo/ui/components/toast';
import { NumberInput } from '@photo/ui-fields';
import { useId, useState } from 'react';
import { msg, useT } from '../../../shared/i18n';
import { formatDimensions } from '../../../shared/lib/format';
import { cn } from '../../../shared/lib/utils';

import {
  CANVAS_SIZES,
  type CanvasBackground,
  MAX_CANVAS_SIDE,
  newCanvas,
  useNewCanvasStore,
} from '../model/new-canvas';

const BACKGROUNDS: { value: CanvasBackground; label: string }[] = [
  { value: '#ffffff', label: msg('White') },
  { value: '#000000', label: msg('Black') },
  { value: 'transparent', label: msg('Transparent') },
];

const optionClass =
  'grid min-w-0 gap-0.5 rounded-xl border px-3 py-2 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/40 aria-pressed:bg-brand/10 aria-pressed:text-brand';

/** Starts a blank canvas: a size from presets or typed, and a background. */
export function NewCanvasDialog() {
  const t = useT();
  const open = useNewCanvasStore((s) => s.open);
  const setOpen = useNewCanvasStore((s) => s.setOpen);
  const [size, setSize] = useState({ width: 1080, height: 1080 });
  const [background, setBackground] = useState<CanvasBackground>('#ffffff');
  const [busy, setBusy] = useState(false);
  const widthId = useId();
  const heightId = useId();
  const colorId = useId();
  const preset = BACKGROUNDS.some((each) => each.value === background);

  const create = async () => {
    setBusy(true);
    try {
      const id = await newCanvas({ ...size, background });
      if (id) setOpen(false);
    } catch (error) {
      toast.add({
        type: 'error',
        title: t('Couldn’t make the canvas'),
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t('New canvas')}</DialogTitle>
          <DialogDescription>
            {t('A blank canvas to compose on with text, shapes and images.')}
          </DialogDescription>
        </DialogHeader>
        <div className="grid max-h-[60vh] grid-cols-1 gap-4 overflow-y-auto scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent">
          <section
            aria-label={t('Size')}
            className="grid grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-3"
          >
            <div className="grid min-w-0 gap-1.5">
              <label
                htmlFor={widthId}
                className="text-xs font-medium whitespace-nowrap"
              >
                {t('Width (px)')}
              </label>
              <NumberInput
                id={widthId}
                value={size.width}
                min={1}
                max={MAX_CANVAS_SIDE}
                onChange={(width) => setSize((now) => ({ ...now, width }))}
              />
            </div>
            <div className="grid min-w-0 gap-1.5">
              <label
                htmlFor={heightId}
                className="text-xs font-medium whitespace-nowrap"
              >
                {t('Height (px)')}
              </label>
              <NumberInput
                id={heightId}
                value={size.height}
                min={1}
                max={MAX_CANVAS_SIDE}
                onChange={(height) => setSize((now) => ({ ...now, height }))}
              />
            </div>
          </section>
          <fieldset className="m-0 grid min-w-0 gap-1.5 border-0 p-0">
            <legend className="mb-1.5 text-xs font-medium whitespace-nowrap">
              {t('Background')}
            </legend>
            <div className="flex flex-wrap items-center gap-1.5">
              {BACKGROUNDS.map((each) => (
                <button
                  key={each.value}
                  type="button"
                  aria-pressed={background === each.value}
                  onClick={() => setBackground(each.value)}
                  className={cn(
                    optionClass,
                    'flex items-center gap-2 py-1.5 text-sm whitespace-nowrap',
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      'size-4 shrink-0 rounded-full border',
                      each.value === 'transparent' && 'bg-checkerboard',
                    )}
                    style={
                      each.value === 'transparent'
                        ? undefined
                        : { backgroundColor: each.value }
                    }
                  />
                  {t(each.label, undefined, 'color')}
                </button>
              ))}
              <label
                htmlFor={colorId}
                data-selected={!preset}
                className={cn(
                  optionClass,
                  'flex cursor-pointer items-center gap-2 py-1.5 text-sm whitespace-nowrap data-[selected=true]:bg-brand/10 data-[selected=true]:text-brand',
                )}
              >
                <input
                  id={colorId}
                  type="color"
                  value={preset ? '#3366ff' : background}
                  onChange={(event) => setBackground(event.target.value)}
                  className="size-4 shrink-0 cursor-pointer rounded-full border-0 bg-transparent p-0"
                />
                {t('Color')}
              </label>
            </div>
          </fieldset>
          {CANVAS_SIZES.map((group) => (
            <section
              key={group.id}
              aria-label={t(group.title, undefined, 'canvas-size')}
              className="grid grid-cols-1 gap-1.5"
            >
              <h3 className="text-[11px] font-semibold tracking-[0.08em] whitespace-nowrap text-muted-foreground uppercase">
                {t(group.title, undefined, 'canvas-size')}
              </h3>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-1.5">
                {group.sizes.map((each) => (
                  <button
                    key={each.id}
                    type="button"
                    aria-pressed={
                      size.width === each.width && size.height === each.height
                    }
                    onClick={() =>
                      setSize({ width: each.width, height: each.height })
                    }
                    className={optionClass}
                  >
                    <span className="text-sm font-medium whitespace-nowrap">
                      {t(each.label)}
                    </span>
                    <span className="font-mono text-[11px] whitespace-nowrap text-muted-foreground">
                      {formatDimensions(each.width, each.height)}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t('Cancel')}
          </Button>
          <Button disabled={busy} onClick={() => void create()}>
            {t('Create {size}', {
              size: formatDimensions(size.width, size.height),
            })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
