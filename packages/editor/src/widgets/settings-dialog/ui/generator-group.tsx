'use client';

import type { GeneratorState } from '@photo/platform';
import { Button } from '@photo/ui/components/button';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import { useEffect, useState } from 'react';

import { useT } from '../../../shared/i18n';
import { GENERATOR_KEEPS } from '../../../shared/models';
import { imageGenerator } from '../../../shared/platform';
import {
  SettingsGroup,
  SettingsNote,
  SettingsRow,
} from '../../../shared/settings';

/** How often the state is read again while it is shown. */
const READ_EVERY = 3000;

/**
 * The picture generator's server (the desktop app's): whether it is up, a
 * Stop, and how long it stays ready after its last picture. While it is up
 * the next picture starts at once, and other programs on this computer can
 * reach it; the person sees that here and decides. Nothing where the app
 * runs no generator.
 */
export function GeneratorGroup() {
  const t = useT();
  const generator = imageGenerator();
  const [state, setState] = useState<GeneratorState | null>(null);
  const [read, setRead] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: read again after an action (`read`)
  useEffect(() => {
    if (!generator) return;
    let live = true;
    const now = () =>
      void generator.status().then(
        (next) => live && setState(next),
        () => undefined,
      );
    now();
    const timer = setInterval(now, READ_EVERY);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [generator, read]);
  if (!generator) return null;
  const again = () => setRead((count) => count + 1);

  return (
    <SettingsGroup title={t('Generator')}>
      <SettingsRow>
        <span
          aria-hidden
          className={
            state?.running
              ? 'size-[7px] shrink-0 rounded-full bg-success'
              : 'size-[7px] shrink-0 rounded-full bg-foreground/20'
          }
        />
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          {state?.running
            ? t('Ready: the next picture starts at once')
            : t('Off: it starts with the next picture')}
        </span>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2.5 text-(length:--text-ui) font-normal text-muted-foreground"
          disabled={!state?.running}
          aria-label={t('Stop the generator')}
          onClick={() => void generator.stop().finally(again)}
        >
          {t('Stop')}
        </Button>
      </SettingsRow>
      <SettingsRow>
        <label
          htmlFor="settings-generator-keep"
          className="flex-1 whitespace-nowrap"
        >
          {t('Keep ready after a picture')}
        </label>
        <NativeSelect
          id="settings-generator-keep"
          size="sm"
          value={state ? String(state.keepMs) : ''}
          disabled={!state}
          onChange={(event) =>
            void generator.keepFor(Number(event.target.value)).finally(again)
          }
        >
          {GENERATOR_KEEPS.map((each) => (
            <NativeSelectOption key={each.ms} value={String(each.ms)}>
              {t(each.label)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </SettingsRow>
      <SettingsNote>
        {t(
          'While it is ready it holds the model in memory, and other programs on this computer can reach it. Nothing leaves the computer.',
        )}
      </SettingsNote>
    </SettingsGroup>
  );
}
