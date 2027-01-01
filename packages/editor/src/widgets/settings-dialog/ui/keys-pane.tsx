'use client';

import { Button } from '@photo/ui/components/button';
import { Kbd } from '@photo/ui/components/kbd';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import { HelpTip, IconButton } from '@photo/ui-fields';
import { RotateCcwIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { useT } from '../../../shared/i18n';
import {
  bindingOf,
  formatKey,
  type KeyRow,
  keyGroups,
  keyHolder,
  resetAllBindings,
  resetBinding,
  setBinding,
  takeBinding,
  useKeymap,
} from '../../../shared/keymap';
import { cn } from '../../../shared/lib/utils';
import { SettingsGroup } from '../../../shared/settings';

/** A row's keys as chips, or None. */
function Keys({ keys }: { keys: readonly string[] }) {
  const t = useT();
  if (!keys.length) return <span className="px-1 text-faint">{t('None')}</span>;
  return (
    <span className="flex items-center gap-1">
      {keys.map((key) => (
        <Kbd key={key} className="font-mono">
          {formatKey(key)}
        </Kbd>
      ))}
    </span>
  );
}

/** A key coming up after it was recorded: nothing else hears it. */
const swallow = (event: KeyboardEvent) => {
  event.preventDefault();
  event.stopImmediatePropagation();
};

/** What a key that was pressed while recording would take: its binding and the row that has it. */
type Asking = { binding: string; holder: KeyRow };

/**
 * A command's keys, as a button: pressed, it records the next keys (Esc
 * leaves them, ⌫ clears them); a key another command has asks first, and a
 * fixed one (the arrows) is not taken.
 */
function KeyRecorder({
  row,
  labelId,
}: {
  row: KeyRow & { id: string };
  labelId: string;
}) {
  const t = useT();
  const ownId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const [recording, setRecording] = useState(false);
  const [asking, setAsking] = useState<Asking | null>(null);
  // Its own subscription: the compiler keeps the pane's rows as they were.
  const keys = useKeymap((s) => s.changed[row.id]) ?? row.keys;

  useEffect(() => {
    if (!recording) return;
    // First of all: no shortcut, no dialog takes the keys while recording.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Tab' && !event.metaKey && !event.ctrlKey) {
        setRecording(false);
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      const binding = bindingOf(event);
      if (!binding) return;
      // Its key coming up must not press the button again (Space would).
      window.addEventListener('keyup', swallow, { capture: true, once: true });
      if (binding === 'escape') {
        setRecording(false);
        return;
      }
      if (binding === 'backspace') {
        setRecording(false);
        setBinding(row.id, []);
        return;
      }
      setRecording(false);
      if (keys.includes(binding)) return;
      const holder = keyHolder(binding, row.id);
      if (holder) setAsking({ binding, holder });
      else setBinding(row.id, [binding]);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recording, keys, row.id]);

  const close = () => {
    setAsking(null);
    button.current?.focus();
  };

  return (
    <Popover
      open={asking !== null}
      // Answered, it hears the next press while it fades: that press is
      // another row's, and its focus stays there.
      onOpenChange={(open) => !open && asking && close()}
    >
      <PopoverTrigger
        render={
          <button
            ref={button}
            type="button"
            id={ownId}
            aria-labelledby={`${labelId} ${ownId}`}
            aria-pressed={recording}
            data-recording={recording || undefined}
            onClick={() => setRecording((now) => !now)}
            onBlur={() => setRecording(false)}
            className="inline-grid h-7 shrink-0 cursor-pointer place-items-center rounded-lg px-1 outline-none hover:bg-foreground/5 focus-visible:ring-3 focus-visible:ring-ring/30 aria-pressed:bg-brand/15"
          />
        }
      >
        {/* One cell: the button is as wide as the wider of its keys and
            Press keys, recording or not (the room is drawn, not written). */}
        <span
          className={cn('col-start-1 row-start-1', recording && 'invisible')}
        >
          <Keys keys={keys} />
        </span>
        <span
          aria-hidden="true"
          data-room={t('Press keys')}
          className="invisible col-start-1 row-start-1 px-1 whitespace-nowrap after:content-[attr(data-room)]"
        />
        {recording ? (
          <span className="col-start-1 row-start-1 px-1 whitespace-nowrap text-brand">
            {t('Press keys')}
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent
        side="bottom"
        align="end"
        className="w-64 gap-3 rounded-2xl p-3 text-(length:--text-ui)"
      >
        {asking ? (
          <>
            <PopoverDescription className="m-0 [overflow-wrap:anywhere]">
              {asking.holder.id
                ? t('{key} is used by {name}.', {
                    key: formatKey(asking.binding),
                    name: t(asking.holder.what),
                  })
                : t('{key} is kept for {name}.', {
                    key: formatKey(asking.binding),
                    name: t(asking.holder.what),
                  })}
            </PopoverDescription>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={close}>
                {asking.holder.id ? t('Cancel') : t('OK')}
              </Button>
              {asking.holder.id ? (
                <Button
                  size="sm"
                  onClick={() => {
                    takeBinding(row.id, asking.binding);
                    close();
                  }}
                >
                  {t('Use here')}
                </Button>
              ) : null}
            </div>
          </>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

/** One row: what it does, its keys, and the way back to its defaults when changed. */
function KeyLine({ row }: { row: KeyRow }) {
  const t = useT();
  const labelId = useId();
  const id = row.id;
  const changed = useKeymap((s) => id !== undefined && id in s.changed);
  return (
    <div className="flex min-h-[30px] flex-wrap items-center gap-x-1.5">
      <dt
        id={labelId}
        className="flex-1 whitespace-nowrap text-muted-foreground"
      >
        {t(row.what)}
      </dt>
      <dd className="m-0 ml-auto flex shrink-0 items-center gap-0.5">
        {id === undefined ? (
          <span className="px-1">
            <Keys keys={row.keys} />
          </span>
        ) : (
          <KeyRecorder row={{ ...row, id }} labelId={labelId} />
        )}
        {/* Always there, seen once changed: nothing moves. */}
        <IconButton
          label={t('Reset {name}', { name: t(row.what) })}
          icon={<RotateCcwIcon className="size-3.5" />}
          disabled={!changed}
          onClick={() => id !== undefined && resetBinding(id)}
          className={cn('size-7 rounded-md', !changed && 'invisible')}
        />
      </dd>
    </div>
  );
}

/**
 * Keys: every key the studio answers, by kind, each one the person can bind
 * again (the arrows' moving is fixed). Kept on the device; Reset all goes
 * back to the defaults.
 */
export function KeysPane() {
  const t = useT();
  // Drawn again as the bindings change.
  const changed = useKeymap((s) => s.changed);
  useKeymap((s) => s.apple);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        {/* How to bind: behind a ?, the keys themselves say enough. */}
        <HelpTip label={t('How to change a key')}>
          <p className="m-0">
            {t(
              'Click a key to change it, then press the new keys. {cancel} leaves it as it was, {clear} takes the key away.',
              { cancel: formatKey('escape'), clear: formatKey('backspace') },
            )}
          </p>
        </HelpTip>
        <span className="flex-1" />
        <Button
          variant="outline"
          size="sm"
          disabled={!Object.keys(changed).length}
          onClick={resetAllBindings}
        >
          {t('Reset all')}
        </Button>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(21rem,100%),1fr))] gap-x-7 gap-y-5">
        {keyGroups().map((group) => (
          <SettingsGroup key={group.name} title={t(group.name)}>
            <dl className="m-0 flex flex-col">
              {group.keys.map((row) => (
                <KeyLine key={row.id ?? row.what} row={row} />
              ))}
            </dl>
          </SettingsGroup>
        ))}
      </div>
    </div>
  );
}
