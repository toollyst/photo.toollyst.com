'use client';

import {
  enlarged,
  type ImageSizing,
  imageSizePlan,
  type SizeSet,
  setImageSize,
} from '@photo/doc';
import {
  cn,
  formatDimensions,
  originalSize,
  type Photo,
  useOriginalSize,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { type Size, stableStringify } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@photo/ui/components/toggle-group';
import { IconButton } from '@photo/ui-fields';
import { Link2Icon, Link2OffIcon } from 'lucide-react';
import { useState } from 'react';

import {
  blankBottom,
  fits,
  NO_PAPER,
  type Paper,
  printOf,
  shownSize,
  sizingOf,
} from '../lib/sizing';
import { MadeSection } from './made-section';
import { NotMade } from './not-made';
import { NumberField } from './number-field';
import { PrintSection } from './print-section';
import { Section } from './section';

/** Image size, once the photo's own size is known. */
export function ImageSizeForm({
  photo,
  onDone,
}: {
  photo: Photo;
  onDone: () => void;
}) {
  const t = useT();
  const known = useOriginalSize(photo.id);
  // While it is drawn again its last size stands in, and nothing applies.
  const [original, setOriginal] = useState(known);
  if (known && known !== original) setOriginal(known);
  if (!original) {
    return (
      <p role="status" className="m-0 py-8 text-center text-muted-foreground">
        {t('Working out the photo’s size…')}
      </p>
    );
  }
  return (
    <Fields
      photo={photo}
      original={original}
      settled={!!known}
      onDone={onDone}
    />
  );
}

/** The sizes picked with one press, % of the original. */
const QUICK = [100, 200, 400] as const;

function Fields({
  photo,
  original,
  settled,
  onDone,
}: {
  photo: Photo;
  original: Size;
  settled: boolean;
  onDone: () => void;
}) {
  const t = useT();
  const blank = blankBottom(photo);
  const [first] = useState(() => sizingOf(photo, original, blank));
  const [sizing, setSizing] = useState(first);
  const [paper, setPaper] = useState<Paper>({
    name: NO_PAPER,
    width: 200,
    height: 300,
    unit: 'mm',
  });

  const plan = imageSizePlan(original, sizing, fits);
  const print = plan.problem ? null : printOf(plan.size, paper);
  // As it was opened, its steps stay as they are, whoever made them.
  const untouched = stableStringify(sizing) === stableStringify(first);
  const editOf = (now: Photo, from: Size) =>
    setImageSize(now, from, untouched ? null : sizing, {
      fits,
      ppi: print?.dpi,
    });
  const ready = settled && !plan.problem && !!editOf(photo, original);

  const { size } = sizing;
  const shown = shownSize(sizing, plan, original);
  const setSize = (next: SizeSet) =>
    setSizing((now) => ({ ...now, size: next }));
  const change = (change: Partial<ImageSizing>) =>
    setSizing((now) => ({ ...now, ...change }));
  const locked = size.by !== 'free';
  const setLocked = (lock: boolean) => {
    const now = plan.size.width ? plan.size : original;
    setSize(
      lock
        ? { by: 'width', width: now.width }
        : { by: 'free', ...now, fill: 'stretch' },
    );
  };

  const apply = () => {
    if (!ready) return;
    usePhotoStore.getState().edit(photo.id, (now) => {
      const from = originalSize(photo.id);
      return from && editOf(now as Photo, from);
    });
    onDone();
  };

  const problem =
    plan.problem === 'empty'
      ? t('Type a size of at least 1 pixel.')
      : plan.problem === 'too-large'
        ? t('This is larger than this device can edit. Make it smaller.')
        : null;
  const unset = plan.problem === 'empty';
  const from = formatDimensions(original.width, original.height);
  const to = formatDimensions(plan.size.width, plan.size.height);

  return (
    <form
      noValidate
      className="grid min-w-0 grid-cols-1 gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        apply();
      }}
    >
      <NotMade photoId={photo.id} />
      <Section title={t('Size')}>
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_minmax(0,0.8fr)] items-end gap-x-2 gap-y-2.5 max-sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <NumberField
            label={t('Width')}
            unit="px"
            value={shown.width}
            invalid={unset && size.by !== 'height' && !(shown.width > 0)}
            onChange={(width) =>
              setSize(
                size.by === 'free'
                  ? { ...size, width }
                  : { by: 'width', width },
              )
            }
          />
          <IconButton
            type="button"
            label={t('Keep the ratio')}
            aria-pressed={locked}
            icon={locked ? <Link2Icon /> : <Link2OffIcon />}
            onClick={() => setLocked(!locked)}
            className="aria-pressed:text-brand max-sm:size-11 pointer-coarse:size-11"
          />
          <NumberField
            label={t('Height')}
            unit="px"
            value={shown.height}
            invalid={unset && size.by !== 'width' && !(shown.height > 0)}
            onChange={(height) =>
              setSize(
                size.by === 'free'
                  ? { ...size, height }
                  : { by: 'height', height },
              )
            }
          />
          {/* On a phone Scale is on the next row, by the sizes of one press:
              four fields in a row cut a scale like 173.59. */}
          <div className="contents max-sm:col-span-full max-sm:flex max-sm:items-end max-sm:gap-2">
            <NumberField
              label={t('Scale')}
              className="max-sm:flex-1"
              unit="%"
              value={shown.scale}
              invalid={unset && size.by === 'scale'}
              onChange={(scale) => setSize({ by: 'scale', scale })}
            />
            <ToggleGroup
              aria-label={t('Scale')}
              value={size.by === 'scale' ? [String(size.scale)] : []}
              onValueChange={(value) =>
                value[0] && setSize({ by: 'scale', scale: Number(value[0]) })
              }
              spacing={2}
              className="col-span-full flex w-full max-sm:w-auto max-sm:shrink-0 max-sm:gap-1.5"
            >
              {QUICK.map((scale) => (
                <ToggleGroupItem
                  key={scale}
                  value={String(scale)}
                  size="sm"
                  className="rounded-lg border border-border bg-secondary px-3 font-normal whitespace-nowrap hover:bg-accent aria-pressed:border-brand/55 aria-pressed:bg-brand/15 max-sm:h-11 max-sm:min-w-11 max-sm:px-2 pointer-coarse:h-11"
                >
                  {scale === 100
                    ? t('Original size')
                    : t('{times}×', { times: scale / 100 })}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        </div>
      </Section>

      <MadeSection
        sizing={sizing}
        plan={plan}
        blank={blank}
        onChange={change}
      />

      <PrintSection
        paper={paper}
        print={print}
        fitsAt={(factor) =>
          !imageSizePlan(
            original,
            { ...sizing, size: enlarged(size, factor) },
            fits,
          ).problem
        }
        onPaper={setPaper}
        onEnlarge={(factor) =>
          change({ size: enlarged(size, factor), ai: !blank })
        }
      />

      {/* On a phone the sheet scrolls under it: the size it makes stays in view. */}
      <div className="flex items-center gap-3 pt-1 max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:-mx-4 max-sm:bg-popover max-sm:px-4 max-sm:py-3">
        <p
          aria-live="polite"
          data-result
          className={cn(
            'm-0 min-w-0 flex-1 text-muted-foreground [overflow-wrap:anywhere]',
            problem && 'text-destructive',
          )}
        >
          {problem ??
            (from === to ? to : t('{from} becomes {to}', { from, to }))}
        </p>
        <Button
          type="submit"
          disabled={!ready}
          className="h-10 rounded-lg px-5 max-sm:h-11 pointer-coarse:h-11"
        >
          {t('Apply')}
        </Button>
      </div>
    </form>
  );
}
