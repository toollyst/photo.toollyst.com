'use client';

import {
  PhoneSheet,
  type Photo,
  shortenMiddle,
  translate,
  useIsPhone,
  useT,
} from '@photo/editor';
import { PLATES } from '@photo/engine';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import { toast } from '@photo/ui/components/toast';
import { ChevronDownIcon, PrinterIcon, XIcon } from 'lucide-react';
import { useState } from 'react';
import {
  endPrint,
  hasInks,
  limitOf,
  type PrintShow,
  selectChanged,
  togglePlate,
  usePrint,
} from '../../../shared/model/stage/print';
import { spotInksOf } from '../../../shared/model/stage/spot-print';
import {
  BarChip,
  BarSeparator,
  BarTile,
  GlassBar,
} from '../../../shared/ui/glass';
import { useInkUnder, usePrintReading } from '../lib/use-print-reading';
import { pressName, SHOW_NAMES } from '../model/words';
import { PressSettings } from './press-settings';

/** A finger's 44 px, past a bar that keeps clear of the photo. */
const FINGER =
  'relative pointer-coarse:after:absolute pointer-coarse:after:-top-1.75 pointer-coarse:after:-bottom-2.75 pointer-coarse:after:inset-x-0 pointer-coarse:min-w-11 pointer-coarse:min-h-0';
const CHIP = `h-7 px-2 text-xs ${FINGER}`;

const NAME = 18;

const percent = (value: number) =>
  value > 0 && value < 1 ? '<1' : String(Math.round(value));

/** The ink under the mouse or a finger: each, and all together. */
function InkUnder({ photo }: { photo: Photo }) {
  const t = useT();
  const ink = useInkUnder(photo);
  const spots = spotInksOf(photo);
  const total = ink?.reduce((sum, value) => sum + value, 0);
  return (
    <output
      data-ink-under
      aria-label={t('Ink under the pointer')}
      className="flex gap-1.5 px-1.5 max-sm:gap-0.5 max-sm:px-1 font-mono text-2xs whitespace-nowrap text-muted-foreground tabular-nums"
    >
      {PLATES.map((plate, i) => (
        <span key={plate} className="min-w-[4ch]">
          {plate.toUpperCase()}
          {ink ? ink[i] : '–'}
        </span>
      ))}
      {spots.map((name, i) => (
        <span key={name} title={name} className="min-w-[4ch]">
          {shortenMiddle(name, 8)} {ink?.[PLATES.length + i] ?? '–'}
        </span>
      ))}
      <span className="min-w-[4ch] text-right text-foreground max-sm:hidden">
        {total === undefined ? '–' : `${total}%`}
      </span>
    </output>
  );
}

function Changes({ photo }: { photo: Photo }) {
  const t = useT();
  const limit = usePrint((s) => s.limit);
  const reading = usePrintReading(photo, limit);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <span
        data-print-changed
        className="min-w-[4ch] px-1.5 text-right text-xs whitespace-nowrap tabular-nums"
      >
        {reading ? `${percent(reading.changed)}%` : '–'}
      </span>
      <BarChip
        disabled={busy || !reading?.changed}
        onClick={async () => {
          setBusy(true);
          const made = await selectChanged(photo.id).catch(() => false);
          setBusy(false);
          if (!made) {
            toast.add({
              type: 'info',
              title: translate('Nothing changes on this paper'),
            });
          }
        }}
        className={CHIP}
      >
        {t('Select it')}
      </BarChip>
    </>
  );
}

function Total({ photo }: { photo: Photo }) {
  const t = useT();
  const limit = usePrint((s) => s.limit);
  const reading = usePrintReading(photo, limit);
  const most = reading?.most ?? null;
  const allowed = limitOf(photo, limit);
  return (
    <span
      data-print-total
      className="px-1.5 text-xs whitespace-nowrap tabular-nums"
    >
      {most === null
        ? '–'
        : most > allowed
          ? t('Up to {most}%, over {limit}% in {share}%', {
              most,
              limit: allowed,
              share: percent(reading?.over ?? 0),
            })
          : t('Up to {most}% of {limit}%', { most, limit: allowed })}
    </span>
  );
}

function Plates({ photo }: { photo: Photo }) {
  const t = useT();
  const plates = usePrint((s) => s.plates);
  const hidden = usePrint((s) => s.hidden);
  const spots = spotInksOf(photo);
  const names = {
    c: t('Cyan', undefined, 'ink'),
    m: t('Magenta', undefined, 'ink'),
    y: t('Yellow', undefined, 'ink'),
    k: t('Black', undefined, 'ink'),
  };
  const own = PLATES.map((plate) => (
    <BarTile
      key={plate}
      label={names[plate]}
      pressed={plates.includes(plate)}
      onClick={() => togglePlate(plate, spots)}
      icon={
        <span className="font-mono text-xs font-medium">
          {plate.toUpperCase()}
        </span>
      }
      // Four beside each other fit the narrowest phone.
      className={`size-7 ${FINGER} pointer-coarse:max-sm:min-w-10`}
    />
  ));
  return (
    <>
      {own}
      {spots.map((name) => (
        <BarChip
          key={name}
          title={name}
          aria-label={name}
          pressed={!hidden.includes(name)}
          onClick={() => togglePlate({ ink: name }, spots)}
          className={CHIP}
        >
          {shortenMiddle(name, 10)}
        </BarChip>
      ))}
    </>
  );
}

/** What it is printed on, pressed for all of its settings: beside it, or in a phone's sheet. */
function Press({ photo }: { photo: Photo }) {
  const t = useT();
  const phone = useIsPhone();
  const [open, setOpen] = useState(false);
  const name = t(pressName(photo));
  const chip = (
    <BarChip
      aria-label={t('Printed on: {name}', { name })}
      title={name}
      className={CHIP}
      onClick={phone ? () => setOpen(true) : undefined}
    >
      {phone ? (
        // Its name is in the sheet: what the photo comes to is here.
        <PrinterIcon className="size-4" />
      ) : (
        shortenMiddle(name, NAME)
      )}
      <ChevronDownIcon className="size-3.5" />
    </BarChip>
  );
  if (phone) {
    return (
      <>
        {chip}
        <PhoneSheet title={t('Printed on')} open={open} onOpenChange={setOpen}>
          <div className="overflow-y-auto pb-6">
            <PressSettings photo={photo} />
          </div>
        </PhoneSheet>
      </>
    );
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={chip} />
      <PopoverContent
        align="start"
        aria-label={t('Printed on')}
        className="max-h-[min(36rem,var(--available-height))] w-80 overflow-y-auto font-studio scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent"
      >
        <PressSettings photo={photo} />
      </PopoverContent>
    </Popover>
  );
}

const SHOWS = ['colors', 'change', 'plates', 'over'] as const;

/** What of the print is seen: beside each other, or one with the rest in a menu where there is no room. */
function Shows({ inks }: { inks: boolean }) {
  const t = useT();
  const phone = useIsPhone();
  const show = usePrint((s) => s.show);
  const shows = SHOWS.filter(
    (each) => inks || each === 'colors' || each === 'change',
  );
  const now = shows.includes(show) ? show : 'colors';
  const pick = (next: PrintShow) => usePrint.setState({ show: next });
  if (!phone) {
    return shows.map((each) => (
      <BarChip
        key={each}
        pressed={each === now}
        onClick={() => pick(each)}
        className={CHIP}
      >
        {t(SHOW_NAMES[each])}
      </BarChip>
    ));
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <BarChip
            aria-label={t('What is shown: {name}', {
              name: t(SHOW_NAMES[now]),
            })}
            className={CHIP}
          />
        }
      >
        {t(SHOW_NAMES[now])}
        <ChevronDownIcon className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center">
        <DropdownMenuRadioGroup
          value={now}
          onValueChange={(next) => pick(next as PrintShow)}
        >
          {shows.map((each) => (
            <DropdownMenuRadioItem
              key={each}
              value={each}
              closeOnClick
              className="pointer-coarse:min-h-11"
            >
              {t(SHOW_NAMES[each])}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Over the photo while it is seen as it prints: on what, what of it is
 * seen, what that comes to, and the end of it.
 */
export function PrintBar({ photo }: { photo: Photo }) {
  const t = useT();
  const on = usePrint((s) => s.on);
  const show = usePrint((s) => s.show);
  const inks = hasInks(photo.layout?.color?.press);
  const phone = useIsPhone();
  return (
    <>
      <p role="status" className="sr-only">
        {on
          ? t('Shown as it prints: {name}', { name: t(pressName(photo)) })
          : ''}
      </p>
      {on ? (
        <GlassBar
          label={t('Print preview')}
          data-print-bar
          // Inks of their own go on a second row where one has no room.
          className="flex-wrap justify-center gap-0.5 rounded-[10px] p-1"
        >
          <Press photo={photo} />
          {phone ? null : <BarSeparator />}
          <Shows inks={inks} />
          {show === 'change' ? (
            <>
              {phone ? null : <BarSeparator />}
              <Changes photo={photo} />
            </>
          ) : inks ? (
            <>
              {phone ? null : <BarSeparator />}
              {show === 'plates' ? (
                <Plates photo={photo} />
              ) : show === 'over' ? (
                <Total photo={photo} />
              ) : (
                <InkUnder photo={photo} />
              )}
            </>
          ) : null}
          {phone ? null : <BarSeparator />}
          <BarTile
            label={t('Stop the print preview')}
            onClick={endPrint}
            icon={<XIcon className="size-4" />}
            className={`size-7 ${FINGER}`}
          />
        </GlassBar>
      ) : null}
    </>
  );
}
