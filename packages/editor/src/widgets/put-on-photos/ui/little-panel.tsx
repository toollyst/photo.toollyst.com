'use client';

import { NUDGE_KEYS, type NudgeKey, nudgeSteps } from '@photo/doc';
import { Button } from '@photo/ui/components/button';
import { IconButton } from '@photo/ui-fields';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
  XIcon,
} from 'lucide-react';

import { msg, type Translate, useT } from '../../../shared/i18n';
import {
  changeLittle,
  closeLittle,
  undoLittle,
  useLittle,
} from '../model/little';

const NAMES: Record<NudgeKey, string> = {
  exposure: msg('Exposure'),
  contrast: msg('Contrast'),
  highlights: msg('Highlights'),
  shadows: msg('Shadows'),
  whites: msg('Whites'),
  blacks: msg('Blacks'),
  temperature: msg('Temperature'),
  tint: msg('Tint'),
  vibrance: msg('Vibrance'),
  saturation: msg('Saturation'),
  texture: msg('Texture'),
  clarity: msg('Clarity'),
  dehaze: msg('Dehaze'),
};

const PARTS: readonly { name: string; keys: readonly NudgeKey[] }[] = [
  { name: msg('Light'), keys: NUDGE_KEYS.slice(0, 6) },
  { name: msg('Color'), keys: NUDGE_KEYS.slice(6, 10) },
  { name: msg('Presence'), keys: NUDGE_KEYS.slice(10) },
];

/** How far a value was moved: exposure in thirds of a stop. */
function saidBy(key: NudgeKey, by: number): string {
  if (!by) return '0';
  const sign = by > 0 ? '+' : '−';
  const size = Math.abs(by);
  if (key !== 'exposure') return `${sign}${size}`;
  const thirds = Math.round(size * 3);
  const whole = Math.floor(thirds / 3);
  const part = ['', '⅓', '⅔'][thirds % 3];
  return `${sign}${whole || !part ? whole : ''}${part}`;
}

function Line({ of }: { of: NudgeKey }) {
  const t = useT();
  const by = useLittle((s) => s.moved[of] ?? 0);
  const { little, more } = nudgeSteps(of);
  const name = t(NAMES[of]);
  const press = (
    label: string,
    Icon: typeof ChevronLeftIcon,
    amount: number,
  ) => (
    <IconButton
      label={label}
      icon={<Icon />}
      onClick={() => void changeLittle(of, amount)}
      className="pointer-coarse:size-11"
    />
  );
  return (
    <fieldset
      aria-label={name}
      data-little={of}
      className="m-0 flex min-w-0 items-center border-0 p-0"
    >
      <span className="min-w-0 flex-1 text-(length:--text-ui) whitespace-nowrap">
        {name}
      </span>
      {press(t('{name}: much less', { name }), ChevronsLeftIcon, -more)}
      {press(t('{name}: a little less', { name }), ChevronLeftIcon, -little)}
      <span
        data-by
        className="w-10 text-center text-xs text-muted-foreground tabular-nums"
      >
        {saidBy(of, by)}
      </span>
      {press(t('{name}: a little more', { name }), ChevronRightIcon, little)}
      {press(t('{name}: much more', { name }), ChevronsRightIcon, more)}
    </fieldset>
  );
}

/** What came of the last press, in a sentence. */
function saidOf(
  { ids, done, last }: ReturnType<typeof useLittle.getState>,
  t: Translate,
): string {
  const total = ids?.length ?? 0;
  if (done !== null) return t('{done} of {total}', { done, total });
  if (!last) return '';
  if (last.failed) {
    return last.failed === 1
      ? t('1 photo couldn’t be read')
      : t('{count} photos couldn’t be read', { count: last.failed });
  }
  if (last.changed === total) return '';
  return t(
    '{changed} of {total} changed. Hidden, locked or at its end, a value stays.',
    { changed: last.changed, total },
  );
}

/**
 * Values of the photos picked moved a little at a time, each from where it
 * is. It stays beside them, so what comes of each press shows; others
 * picked meanwhile are gone on with.
 */
export function LittlePanel() {
  const t = useT();
  const state = useLittle();
  const { ids, canUndo } = state;
  if (!ids) return null;
  return (
    <section
      role="dialog"
      aria-label={t('Change a little')}
      aria-busy={state.done !== null}
      data-little-panel
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          void closeLittle();
        } else if (
          event.key.toLowerCase() === 'z' &&
          (event.metaKey || event.ctrlKey) &&
          !event.shiftKey
        ) {
          event.preventDefault();
          event.stopPropagation();
          void undoLittle();
        }
      }}
      className="fixed right-4 bottom-4 z-40 flex max-h-[calc(100svh-2rem)] w-80 touch-manipulation flex-col rounded-xl border bg-popover p-3 font-studio text-popover-foreground shadow-float max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[50svh] max-sm:w-full max-sm:rounded-b-none"
    >
      <div className="flex items-center gap-2 pb-1">
        <h2 className="m-0 min-w-0 flex-1 text-(length:--text-ui) font-medium whitespace-nowrap">
          {t('Change a little')}
          <span className="pl-2 text-xs font-normal text-muted-foreground tabular-nums">
            {ids.length === 1
              ? t('1 photo')
              : t('{count} photos', { count: ids.length })}
          </span>
        </h2>
        <IconButton
          label={t('Close')}
          icon={<XIcon />}
          onClick={() => void closeLittle()}
          className="pointer-coarse:size-11"
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent">
        {PARTS.map(({ name, keys }) => (
          <div key={name} className="pb-1">
            <p className="m-0 pt-1 text-xs text-muted-foreground">{t(name)}</p>
            {keys.map((key) => (
              <Line key={key} of={key} />
            ))}
          </div>
        ))}
      </div>
      <div className="flex min-h-10 items-center gap-2 pt-1">
        <p
          role="status"
          className="m-0 min-w-0 flex-1 text-xs text-muted-foreground [overflow-wrap:anywhere]"
        >
          {saidOf(state, t)}
        </p>
        <Button
          variant="secondary"
          size="sm"
          disabled={!canUndo}
          onClick={() => void undoLittle()}
          className="pointer-coarse:h-11"
        >
          {t('Undo')}
        </Button>
      </div>
    </section>
  );
}
