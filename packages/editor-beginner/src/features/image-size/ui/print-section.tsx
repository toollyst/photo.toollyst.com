'use client';

import { PAPER_NAMES, type PrintCheck } from '@photo/doc';
import { cn, msg, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { Label } from '@photo/ui/components/label';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import { HelpTip } from '@photo/ui-fields';
import { useId } from 'react';

import { NO_PAPER, type Paper, TYPED_PAPER } from '../lib/sizing';
import { NumberField } from './number-field';
import { Section } from './section';

/** The papers said by a word; the rest by their size or number. */
const WORDS: Record<string, string> = {
  letter: msg('US Letter'),
  legal: msg('US Legal'),
  tabloid: msg('US Tabloid'),
};

const nameOf = (paper: string) =>
  WORDS[paper] ??
  (paper.includes('x')
    ? `${paper.replace('x', ' × ')} in`
    : paper.toUpperCase());

const VERDICTS: Record<PrintCheck['verdict'], string> = {
  good: msg('Good'),
  acceptable: msg('Fine'),
  low: msg('Low'),
};

/**
 * How the size above prints: a paper is only read against it, never
 * changes it. Short of 300 dpi it says how much larger would be enough, and
 * a press takes that.
 */
export function PrintSection({
  paper,
  print,
  fitsAt,
  onPaper,
  onEnlarge,
}: {
  paper: Paper;
  print: PrintCheck | null;
  /** Whether the size so many times larger can be made here. */
  fitsAt: (factor: number) => boolean;
  onPaper: (paper: Paper) => void;
  onEnlarge: (factor: number) => void;
}) {
  const t = useT();
  const id = useId();
  const unit = useId();
  const typed = paper.name === TYPED_PAPER;
  const upscale = print?.upscale;
  const possible = !!upscale && fitsAt(upscale.factor);
  const selectClass =
    'w-full max-sm:*:[select]:h-11! pointer-coarse:*:[select]:h-11!';
  return (
    <Section
      title={t('Print')}
      help={
        <HelpTip label={t('About printing')}>
          <p className="m-0">
            {t(
              'dpi is how many pixels print in an inch: 300 is sharp in the hand, and less will do for what is seen from further away.',
            )}
          </p>
        </HelpTip>
      }
    >
      <div className="grid min-w-0 gap-1.5">
        <Label
          htmlFor={id}
          className="text-xs font-normal whitespace-nowrap text-muted-foreground"
        >
          {t('Paper')}
        </Label>
        <NativeSelect
          id={id}
          size="sm"
          value={paper.name}
          onChange={(event) => onPaper({ ...paper, name: event.target.value })}
          className={selectClass}
        >
          <NativeSelectOption value={NO_PAPER}>
            {t('None', undefined, 'paper')}
          </NativeSelectOption>
          {PAPER_NAMES.map((name) => (
            <NativeSelectOption key={name} value={name}>
              {name in WORDS ? t(nameOf(name)) : nameOf(name)}
            </NativeSelectOption>
          ))}
          <NativeSelectOption value={TYPED_PAPER}>
            {t('Custom')}
          </NativeSelectOption>
        </NativeSelect>
      </div>
      {typed ? (
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_5.5rem] items-end gap-2">
          <NumberField
            label={t('Paper width')}
            value={paper.width}
            onChange={(width) => onPaper({ ...paper, width })}
          />
          <NumberField
            label={t('Paper height')}
            value={paper.height}
            onChange={(height) => onPaper({ ...paper, height })}
          />
          <div className="grid min-w-0 gap-1.5">
            <Label
              htmlFor={unit}
              className="text-xs font-normal whitespace-nowrap text-muted-foreground"
            >
              {t('Unit')}
            </Label>
            <NativeSelect
              id={unit}
              size="sm"
              value={paper.unit}
              onChange={(event) =>
                onPaper({ ...paper, unit: event.target.value as Paper['unit'] })
              }
              className={selectClass}
            >
              {['mm', 'cm', 'in'].map((each) => (
                <NativeSelectOption key={each} value={each}>
                  {each}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        </div>
      ) : null}
      {print ? (
        <div className="grid grid-cols-1 gap-2">
          <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-2 max-sm:min-h-11 pointer-coarse:min-h-11">
            <p
              aria-live="polite"
              data-print
              className={cn(
                'm-0 font-medium whitespace-nowrap tabular-nums',
                print.verdict === 'low' && 'text-warning',
              )}
            >
              {t('{dpi} dpi · {verdict}', {
                dpi: print.dpi,
                verdict: t(VERDICTS[print.verdict], undefined, 'print'),
              })}
            </p>
            {upscale ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!possible}
                onClick={() => onEnlarge(upscale.factor)}
                className="font-normal max-sm:h-11 pointer-coarse:h-11"
              >
                {t('{times}× larger: {dpi} dpi', {
                  times: upscale.factor,
                  dpi: upscale.dpi,
                })}
              </Button>
            ) : null}
          </div>
          <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {upscale && !possible
              ? t(
                  '{times}× larger is more than this device can edit. Printed to fill the paper: what goes past its edges is cut.',
                  { times: upscale.factor },
                )
              : t(
                  'Printed to fill the paper: what goes past its edges is cut.',
                )}
          </p>
        </div>
      ) : null}
    </Section>
  );
}
