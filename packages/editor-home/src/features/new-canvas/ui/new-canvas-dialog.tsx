'use client';

import {
  CANVAS_PRESETS,
  type CanvasBackground,
  ColorButton,
  canvasProblem,
  cn,
  formatDimensions,
  MAX_CANVAS_SIDE,
  msg,
  newCanvas,
  PhoneSheet,
  translate,
  useIsPhone,
  useNewCanvasStore,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { Label } from '@photo/ui/components/label';
import { toast } from '@photo/ui/components/toast';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@photo/ui/components/toggle-group';
import { NumberInput } from '@photo/ui-fields';
import { useId, useState } from 'react';

const CUSTOM = 'custom';

/** The backgrounds, and the words the summary uses for each. */
const BACKGROUNDS = [
  { id: 'white', label: msg('White'), summary: msg('white background') },
  { id: 'black', label: msg('Black'), summary: msg('black background') },
  { id: 'color', label: msg('Color'), summary: msg('color background') },
  { id: 'clear', label: msg('Clear'), summary: msg('clear background') },
] as const;

type Ground = (typeof BACKGROUNDS)[number]['id'];

/** The color a Color background starts at, until the person picks one. */
const FIRST_COLOR = '#e8b49a';

const optionClass =
  'h-auto min-w-0 justify-start gap-3 rounded-xl border border-border bg-secondary px-3 text-left font-normal whitespace-nowrap hover:bg-accent aria-pressed:border-brand/55 aria-pressed:bg-brand/15';

/** The size's outline, its shape at most 24 px across. */
function SizeShape({ width, height }: { width: number; height: number }) {
  const scale = 22 / Math.max(width, height);
  return (
    <span aria-hidden className="grid size-[30px] shrink-0 place-items-center">
      <span
        className="rounded-xs border-[1.5px] border-muted-foreground"
        style={{ width: width * scale, height: height * scale }}
      />
    </span>
  );
}

/**
 * New canvas (design 02): a size (posts, a story, a square, A4 at 300 dpi,
 * a screen, or typed) and a background (white, black, a color, clear), said
 * back in one line, then Create. Opened by Home's "New canvas", ⌘N and the
 * desktop app's File › New Canvas (the editor's New canvas state). On a
 * phone, a sheet from the bottom, the sizes two by two.
 */
export function NewCanvasDialog() {
  const t = useT();
  const open = useNewCanvasStore((s) => s.open);
  const setOpen = useNewCanvasStore((s) => s.setOpen);
  const phone = useIsPhone();
  const [sizeId, setSizeId] = useState<string>(CANVAS_PRESETS[0].id);
  const [custom, setCustom] = useState({ width: 1080, height: 1080 });
  const [ground, setGround] = useState<Ground>('white');
  const [color, setColor] = useState(FIRST_COLOR);
  const colorId = useId();
  const [busy, setBusy] = useState(false);
  const sizeHeading = useId();
  const groundHeading = useId();
  const widthId = useId();
  const heightId = useId();

  const preset = CANVAS_PRESETS.find((each) => each.id === sizeId);
  const size = preset ? { width: preset.width, height: preset.height } : custom;
  const problem = canvasProblem(size);
  const background: CanvasBackground =
    ground === 'white'
      ? '#ffffff'
      : ground === 'black'
        ? '#000000'
        : ground === 'color'
          ? color
          : 'transparent';
  const pixels = preset?.dpi
    ? t('{size} at {dpi} dpi', {
        size: formatDimensions(size.width, size.height),
        dpi: preset.dpi,
      })
    : formatDimensions(size.width, size.height);
  const summary = t('{size}, {pixels}, {background}', {
    size: preset ? t(preset.label, undefined, 'canvas-size') : t('Custom'),
    pixels,
    background: t(
      BACKGROUNDS.find((each) => each.id === ground)?.summary ?? '',
    ),
  });

  const create = async () => {
    setBusy(true);
    try {
      const id = await newCanvas({ ...size, background });
      if (id) setOpen(false);
    } catch (error) {
      toast.add({
        type: 'error',
        title: t('Couldn’t make the canvas'),
        description:
          error instanceof Error ? translate(error.message) : undefined,
      });
    } finally {
      setBusy(false);
    }
  };

  const form = (
    <>
      <section className="grid min-w-0 gap-2.5" aria-labelledby={sizeHeading}>
        <h3
          id={sizeHeading}
          className="font-mono text-2xs tracking-[0.08em] whitespace-nowrap text-faint uppercase"
        >
          {t('Size')}
        </h3>
        <ToggleGroup
          value={[sizeId]}
          onValueChange={(value) => value[0] && setSizeId(value[0])}
          spacing={2.5}
          className="grid w-full grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-2.5 max-sm:grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] max-sm:gap-2"
        >
          {CANVAS_PRESETS.map((each) => (
            <ToggleGroupItem
              key={each.id}
              value={each.id}
              className={cn(optionClass, 'p-3 max-sm:gap-2 max-sm:p-2.5')}
            >
              <SizeShape width={each.width} height={each.height} />
              <span className="grid min-w-0 gap-[3px]">
                <span className="whitespace-nowrap">
                  {t(each.label, undefined, 'canvas-size')}
                </span>
                <span className="font-mono text-2xs whitespace-nowrap text-muted-foreground">
                  {formatDimensions(each.width, each.height)}
                </span>
              </span>
            </ToggleGroupItem>
          ))}
          <ToggleGroupItem
            value={CUSTOM}
            className={cn(optionClass, 'p-3 max-sm:gap-2 max-sm:p-2.5')}
          >
            <SizeShape width={4} height={3} />
            <span className="grid min-w-0 gap-[3px]">
              <span className="whitespace-nowrap">{t('Custom')}</span>
              <span className="font-mono text-2xs whitespace-nowrap text-muted-foreground">
                {t('Any size')}
              </span>
            </span>
          </ToggleGroupItem>
        </ToggleGroup>
        {preset ? null : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2.5">
            <div className="grid min-w-0 gap-1.5">
              <Label
                htmlFor={widthId}
                className="text-xs font-normal whitespace-nowrap text-muted-foreground"
              >
                {t('Width (px)')}
              </Label>
              <NumberInput
                id={widthId}
                value={custom.width}
                min={1}
                max={MAX_CANVAS_SIDE}
                onChange={(width) => setCustom((now) => ({ ...now, width }))}
              />
            </div>
            <div className="grid min-w-0 gap-1.5">
              <Label
                htmlFor={heightId}
                className="text-xs font-normal whitespace-nowrap text-muted-foreground"
              >
                {t('Height (px)')}
              </Label>
              <NumberInput
                id={heightId}
                value={custom.height}
                min={1}
                max={MAX_CANVAS_SIDE}
                onChange={(height) => setCustom((now) => ({ ...now, height }))}
              />
            </div>
          </div>
        )}
      </section>

      <section className="grid min-w-0 gap-2.5" aria-labelledby={groundHeading}>
        <h3
          id={groundHeading}
          className="font-mono text-2xs tracking-[0.08em] whitespace-nowrap text-faint uppercase"
        >
          {t('Background')}
        </h3>
        <ToggleGroup
          value={[ground]}
          onValueChange={(value) => value[0] && setGround(value[0] as Ground)}
          spacing={2.5}
          className="grid w-full grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2.5 max-sm:grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] max-sm:gap-2"
        >
          {BACKGROUNDS.map((each) => (
            <ToggleGroupItem
              key={each.id}
              value={each.id}
              className={cn(
                optionClass,
                'h-10 gap-2.5 pr-3 pl-2 max-sm:h-auto max-sm:flex-col max-sm:justify-center max-sm:gap-1.5 max-sm:px-2 max-sm:py-2.5 max-sm:text-xs pointer-coarse:h-auto pointer-coarse:flex-col pointer-coarse:justify-center pointer-coarse:gap-1.5 pointer-coarse:py-2.5',
              )}
            >
              <span
                aria-hidden
                className={cn(
                  'size-6 shrink-0 rounded-md shadow-[inset_0_0_0_1px_var(--border)]',
                  each.id === 'clear' && 'bg-checkerboard',
                )}
                style={
                  each.id === 'clear'
                    ? undefined
                    : {
                        backgroundColor:
                          each.id === 'white'
                            ? '#ffffff'
                            : each.id === 'black'
                              ? '#000000'
                              : color,
                      }
                }
              />
              {t(each.label, undefined, 'color')}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {ground === 'color' ? (
          <label
            htmlFor={colorId}
            className="flex w-fit items-center gap-2 text-xs whitespace-nowrap text-muted-foreground"
          >
            <ColorButton
              id={colorId}
              label={t('Pick the color')}
              value={color}
              onChange={setColor}
            />
            {t('Pick the color')}
          </label>
        ) : null}
      </section>

      <div className="flex items-center gap-3 pt-1 max-sm:flex-col max-sm:items-stretch pointer-coarse:flex-col pointer-coarse:items-stretch">
        <p className="min-w-0 flex-1 text-muted-foreground [overflow-wrap:anywhere] max-sm:text-xs">
          {problem ?? summary}
        </p>
        <Button
          disabled={busy || problem !== null}
          onClick={() => void create()}
          className="h-10 rounded-lg px-5 pointer-coarse:h-11"
        >
          {t('Create')}
        </Button>
      </div>
    </>
  );

  if (phone) {
    return (
      <PhoneSheet
        title={t('New canvas')}
        open={open}
        onOpenChange={setOpen}
        close={t('Cancel')}
      >
        <div className="grid grid-cols-1 gap-4">{form}</div>
      </PhoneSheet>
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        showCloseButton={false}
        className="gap-[22px] rounded-(--radius-dialog) bg-popover/95 p-[26px] sm:max-w-[720px]"
      >
        <DialogHeader className="flex-row items-baseline gap-3">
          <DialogTitle className="flex-1 text-(length:--text-headline) font-normal tracking-[-0.01em] whitespace-nowrap">
            {t('New canvas')}
          </DialogTitle>
          <DialogClose
            render={
              <Button
                variant="link"
                className="h-auto p-0 text-muted-foreground hover:text-foreground"
              />
            }
          >
            {t('Cancel')}
          </DialogClose>
        </DialogHeader>
        <DialogDescription className="sr-only">
          {t('A blank canvas to compose on with text, shapes and images.')}
        </DialogDescription>

        {form}
      </DialogContent>
    </Dialog>
  );
}
