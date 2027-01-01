'use client';

import { TransformHandles, useT, useWorksStore } from '@photo/editor';
import { Image } from '@photo/editor/host';
import { cornersOnImage, type Placement } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { IconButton } from '@photo/ui-fields';
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef } from 'react';

import {
  addBox,
  boxesIn,
  endScans,
  type FoundScan,
  makePhotos,
  moveBox,
  pickBox,
  removeBox,
  showScan,
  useScans,
} from '../model/scan';

/** A box put in by a press alone: a third of the scan's sides, in its middle. */
const NEW_BOX: Placement = {
  x: 0.33,
  y: 0.33,
  width: 0.34,
  height: 0.34,
  rotation: 0,
};

/** The photos found on scans, as boxes over each, to be put right before they are made photos. */
export function ScanDialog() {
  const t = useT();
  const { ids, looks, at, picked, made } = useScans();
  const works = useWorksStore((s) => s.works);
  const look = looks[at];
  const name = works?.find((work) => work.id === ids?.[at])?.name ?? '';
  const count = boxesIn(looks);
  const looking = looks.length < (ids?.length ?? 0);
  const found = look && look.found !== 'failed' ? look.found : null;
  return (
    <Dialog
      open={ids !== null}
      onOpenChange={(open) => {
        if (!open) endScans();
      }}
    >
      <DialogContent className="max-h-[min(94svh,64rem)] grid-rows-[auto_minmax(0,1fr)_auto] font-studio sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{t('Photos on a scan')}</DialogTitle>
          <DialogDescription>
            {t(
              'Each box becomes a photo of its own, straight. Drag a box or its edges, or drag where there is none to add one.',
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="grid min-h-0 grid-cols-1 content-start gap-3 overflow-y-auto scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent">
          <div className="flex min-h-9 items-center gap-2 pointer-coarse:min-h-11">
            {ids && ids.length > 1 ? (
              <>
                <IconButton
                  label={t('Previous scan')}
                  icon={<ChevronLeft />}
                  disabled={at === 0}
                  onClick={() => showScan(at - 1)}
                  className="pointer-coarse:size-11"
                />
                <span className="text-xs whitespace-nowrap tabular-nums">
                  {`${at + 1} / ${ids.length}`}
                </span>
                <IconButton
                  label={t('Next scan')}
                  icon={<ChevronRight />}
                  disabled={at >= looks.length - 1}
                  onClick={() => showScan(at + 1)}
                  className="pointer-coarse:size-11"
                />
              </>
            ) : null}
            <span
              role="status"
              className="min-w-0 flex-1 text-xs text-muted-foreground tabular-nums [overflow-wrap:anywhere]"
            >
              {!look
                ? t('Looking for photos on it…')
                : !found
                  ? t('{name} can’t be read.', { name })
                  : found.boxes.length === 0
                    ? t('No photo was found. Drag on the scan to add one.')
                    : found.boxes.length === 1
                      ? t('1 photo on {name}', { name })
                      : t('{count} photos on {name}', {
                          count: found.boxes.length,
                          name,
                        })}
            </span>
            <IconButton
              label={t('Add a box')}
              icon={<Plus />}
              disabled={!found || made !== null}
              onClick={() => addBox(NEW_BOX)}
              className="pointer-coarse:size-11"
            />
            <IconButton
              label={t('Remove the box')}
              icon={<Trash2 />}
              disabled={picked === null || made !== null}
              onClick={() => picked !== null && removeBox(picked)}
              className="pointer-coarse:size-11"
            />
          </div>
          {found ? (
            <Boxes key={look.id} found={found} picked={picked} />
          ) : (
            <div className="h-[min(56svh,40rem)] rounded-lg bg-muted" />
          )}
        </div>
        <DialogFooter>
          <Button
            variant="secondary"
            disabled={made !== null}
            onClick={endScans}
            className="pointer-coarse:h-11"
          >
            {t('Cancel')}
          </Button>
          <Button
            disabled={!count || looking || made !== null}
            onClick={() => void makePhotos()}
            className="pointer-coarse:h-11"
          >
            {made !== null
              ? t('Making photos…')
              : count === 1
                ? t('Make 1 photo')
                : t('Make {count} photos', { count })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** How far a press goes, in CSS px, before it draws a box. */
const DRAWS = 6;

function Boxes({ found, picked }: { found: FoundScan; picked: number | null }) {
  const t = useT();
  const { url, size, boxes } = found;
  /** The box as it was when it began to be dragged. */
  const before = useRef<Placement | null>(null);
  const scan = useRef<HTMLElement>(null);
  // The keys go to the box whose handles show.
  useEffect(() => {
    if (picked === null) return;
    scan.current
      ?.querySelector<HTMLElement>('[aria-roledescription]')
      ?.focus({ preventScroll: true });
  }, [picked]);

  /** Where there is no box: a press lets go of the one picked, a drag draws one. */
  const draw = (event: React.PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || event.target !== event.currentTarget) return;
    const area = event.currentTarget.getBoundingClientRect();
    const from = { x: event.clientX, y: event.clientY };
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    let index: number | null = null;
    pickBox(null);
    const move = (e: PointerEvent) => {
      const far = Math.hypot(e.clientX - from.x, e.clientY - from.y);
      if (index === null && far < DRAWS) return;
      const inside = (n: number, start: number, long: number) =>
        Math.min(1, Math.max(0, (n - start) / long));
      const [x0, x1] = [from.x, e.clientX]
        .map((n) => inside(n, area.left, area.width))
        .sort((a, b) => a - b);
      const [y0, y1] = [from.y, e.clientY]
        .map((n) => inside(n, area.top, area.height))
        .sort((a, b) => a - b);
      const box: Placement = {
        x: x0,
        y: y0,
        width: Math.max(0.005, x1 - x0),
        height: Math.max(0.005, y1 - y0),
        rotation: 0,
      };
      if (index === null) {
        index = boxes.length;
        addBox(box);
      } else moveBox(index, box);
    };
    const end = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', end);
      target.removeEventListener('pointercancel', end);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', end);
    target.addEventListener('pointercancel', end);
  };

  return (
    <div className="grid place-items-center overflow-hidden rounded-lg bg-muted p-7">
      <section
        ref={scan}
        aria-label={t('The scan')}
        className="relative cursor-crosshair touch-none select-none"
        style={{
          aspectRatio: `${size.width} / ${size.height}`,
          width: `min(100%, calc(min(52svh, 38rem) * ${size.width / size.height}))`,
        }}
        onPointerDown={draw}
        onKeyDown={(event) => {
          if (event.key !== 'Delete' && event.key !== 'Backspace') return;
          if (picked === null) return;
          event.preventDefault();
          removeBox(picked);
        }}
      >
        <Image
          src={url}
          alt=""
          fill
          unoptimized
          className="pointer-events-none"
        />
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 size-full overflow-visible"
          viewBox="0 0 1 1"
          preserveAspectRatio="none"
        >
          {boxes.map((each, index) => (
            <polygon
              // biome-ignore lint/suspicious/noArrayIndexKey: a box is its place in the list
              key={index}
              points={cornersOnImage(each, size).join(' ')}
              className={
                index === picked
                  ? 'fill-none stroke-none'
                  : 'fill-brand/10 stroke-brand'
              }
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        {boxes.map((each, index) =>
          index === picked ? (
            // Over the others, in its own place among them for Tab.
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: a box is its place in the list
              key={index}
              className="pointer-events-none absolute inset-0 z-10"
            >
              <TransformHandles
                placement={each}
                image={size}
                snap={null}
                edge
                bends
                label={t('Photo {index}', { index: index + 1 })}
                onChange={(next) => moveBox(index, next)}
                onDrag={(on, done) => {
                  if (on) before.current = each;
                  else if (!done && before.current) {
                    moveBox(index, before.current);
                  }
                }}
              />
            </div>
          ) : (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: a box is its place in the list
              key={index}
              type="button"
              aria-label={t('Photo {index}', { index: index + 1 })}
              onFocus={() => pickBox(index)}
              onPointerDown={(event) => {
                event.preventDefault();
                pickBox(index);
              }}
              className="absolute grid cursor-pointer place-items-center outline-none"
              style={{
                left: `${each.x * 100}%`,
                top: `${each.y * 100}%`,
                width: `${each.width * 100}%`,
                height: `${each.height * 100}%`,
                transform: `rotate(${each.rotation}deg)`,
              }}
            >
              <span className="rounded-full bg-brand px-2 py-0.5 text-xs text-brand-foreground tabular-nums">
                {index + 1}
              </span>
            </button>
          ),
        )}
      </section>
    </div>
  );
}
