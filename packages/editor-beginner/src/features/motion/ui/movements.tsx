'use client';

import {
  animateLayers,
  clipSpan,
  ENTRIES,
  type Entry,
  type Moves,
  STAYS,
  type Stay,
  settle,
} from '@photo/doc';
import {
  cn,
  msg,
  type Photo,
  playTimeline,
  seekTimeline,
  tryTimeline,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import { NumberInput } from '@photo/ui-fields';
import { WandSparklesIcon } from 'lucide-react';
import {
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { useAsked } from '../lib/use-asked';
import { editMotion } from '../model/motion';

const WAYS: Record<Entry, string> = {
  fade: msg('Fade'),
  rise: msg('Rise'),
  fall: msg('Fall'),
  'from-left': msg('From the left'),
  'from-right': msg('From the right'),
  grow: msg('Grow'),
  shrink: msg('Shrink'),
  pop: msg('Pop'),
  turn: msg('Turn in'),
};

const STAYING: Record<Stay, string> = {
  'zoom-in': msg('Slowly larger'),
  'zoom-out': msg('Slowly smaller'),
  'drift-left': msg('Drift left'),
  'drift-right': msg('Drift right'),
  'drift-up': msg('Drift up'),
  'drift-down': msg('Drift down'),
  spin: msg('Spin'),
  breathe: msg('Breathe'),
  sway: msg('Sway'),
};

const TILE =
  'h-8 rounded-lg px-2 text-left text-xs whitespace-nowrap outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-accent aria-pressed:text-accent-foreground pointer-coarse:h-11';

function Part({ name, children }: { name: string; children: ReactNode }) {
  const id = useId();
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset's legend can't lie over its choices
    <div role="group" aria-labelledby={id} className="grid gap-1">
      <span id={id} className="px-2 text-2xs text-muted-foreground">
        {name}
      </span>
      <div className="grid grid-cols-3 gap-0.5">{children}</div>
    </div>
  );
}

/**
 * Ready-made movements for the layers selected: how they come in, what they
 * do while they are there, how they go. With the pointer or the keys on one
 * the photo plays with it; pressed, it is put on as fades and keys.
 */
export function Movements({
  photo,
  ids,
}: {
  photo: Photo;
  ids: readonly string[];
}) {
  const t = useT();
  const [isOpen, setIsOpen] = useAsked('moves');
  /** How far it is from its button to the panel's side: beside the photo, not over it. */
  const [aside, setAside] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const [seconds, setSeconds] = useState(0.6);
  const [apart, setApart] = useState(0.15);
  /** What has been put on since it opened: marked, and taken off by another press. */
  const [on, setOn] = useState<Moves>({});
  const byFinger = useRef(false);
  const timing = { seconds, ...(ids.length > 1 ? { apart: 0 } : {}) };

  // Whatever closes it, the photo is as it is.
  useEffect(() => () => tryTimeline(null), []);

  useLayoutEffect(() => {
    if (!isOpen) return;
    setOn({});
    const left = (element?: Element | null) =>
      element?.getBoundingClientRect().left ?? 0;
    const panel = button.current?.closest('[data-motion-panel]');
    setAside(left(panel) - left(button.current) + 8);
  }, [isOpen]);

  const seen = (moves: Moves, from: 'start' | 'end') => {
    const now = usePhotoStore.getState().photos[photo.id];
    if (!now) return;
    const edit = animateLayers(now, ids, { ...timing, ...moves });
    if (!edit) return;
    const { start, end } = clipSpan(now, ids[0]);
    tryTimeline(
      { ...now, ...settle(now, edit) },
      from === 'start' ? start : Math.max(start, end - seconds * 2),
    );
  };
  const put = (moves: Moves) => {
    tryTimeline(null);
    setOn({ ...on, ...moves });
    // Each a little after the one before, once: at the first way in.
    const isFirst = moves.enter && !on.enter && ids.length > 1;
    editMotion(photo.id, (now) =>
      animateLayers(now, ids, {
        seconds,
        ...(isFirst ? { apart } : {}),
        ...moves,
      }),
    );
  };
  const played = (from: 'start' | 'end') => {
    const now = usePhotoStore.getState().photos[photo.id];
    if (!now) return;
    const { start, end } = clipSpan(now, ids[0]);
    seekTimeline(from === 'start' ? start : Math.max(start, end - seconds * 2));
    playTimeline();
  };
  const tile = (
    key: string,
    name: string,
    isOn: boolean,
    moves: Moves,
    from: 'start' | 'end',
  ) => (
    <button
      key={key}
      type="button"
      aria-pressed={isOn}
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') seen(moves, from);
      }}
      onPointerLeave={() => tryTimeline(null)}
      onFocus={(event) => {
        if (event.currentTarget.matches(':focus-visible')) seen(moves, from);
      }}
      onBlur={() => tryTimeline(null)}
      onPointerUp={({ pointerType }) => {
        byFinger.current = pointerType === 'touch';
      }}
      onClick={() => {
        put(moves);
        // With no hover to have seen it by, it is played once it is put on.
        if (byFinger.current) played(from);
        byFinger.current = false;
      }}
      className={TILE}
    >
      {name}
    </button>
  );
  return (
    <Popover
      open={isOpen}
      onOpenChange={(open) => {
        setIsOpen(open);
        if (!open) tryTimeline(null);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            ref={button}
            variant="secondary"
            size="sm"
            disabled={!ids.length}
            className="shrink-0 gap-1.5 text-xs pointer-coarse:h-11"
          />
        }
      >
        <WandSparklesIcon aria-hidden />
        {t('Add motion')}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        alignOffset={aside}
        side="top"
        aria-label={t('Add motion')}
        className={cn(
          'grid max-h-(--available-height) w-80 max-sm:max-h-64 scrollbar-thin gap-3 overflow-y-auto p-2 scrollbar-thumb-border scrollbar-track-transparent',
        )}
      >
        <Part name={t('Comes in')}>
          {ENTRIES.map((entry) => {
            const isOn = on.enter === entry;
            return tile(
              entry,
              t(WAYS[entry], undefined, 'motion'),
              isOn,
              { enter: isOn ? null : entry },
              'start',
            );
          })}
        </Part>
        <Part name={t('While it is there')}>
          {STAYS.map((stay) => {
            const isOn = on.stay === stay;
            return tile(
              stay,
              t(STAYING[stay], undefined, 'motion'),
              isOn,
              { stay: isOn ? null : stay },
              'start',
            );
          })}
        </Part>
        <Part name={t('Goes')}>
          {ENTRIES.map((entry) => {
            const isOn = on.exit === entry;
            return tile(
              entry,
              t(WAYS[entry], undefined, 'motion'),
              isOn,
              { exit: isOn ? null : entry },
              'end',
            );
          })}
        </Part>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-2 whitespace-nowrap">
            {t('Takes')}
            <NumberInput
              label={t('Seconds it takes')}
              unit="s"
              min={0.1}
              max={5}
              step={0.1}
              value={seconds}
              onChange={setSeconds}
              className="w-18"
            />
          </span>
          {ids.length > 1 ? (
            <span className="flex items-center gap-2 whitespace-nowrap">
              {t('One after another')}
              <NumberInput
                label={t('Seconds each starts after the one before')}
                unit="s"
                min={0}
                max={5}
                step={0.05}
                value={apart}
                onChange={setApart}
                className="w-18"
              />
            </span>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}
