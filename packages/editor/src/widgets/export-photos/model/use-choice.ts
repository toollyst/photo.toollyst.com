import type { ExportSettings } from '@photo/doc';
import { sameData } from '@photo/engine';
import { useCallback, useMemo, useState } from 'react';

import {
  exportPresets,
  hasExported,
  lastExportSettings,
} from '../../../features/download-image';
import type { ExportRun } from './export';

/** What the settings of the last export are called among the presets: no preset has it, a name is never empty. */
export const LAST = '';

export type Choice = { name: string; isOwn: boolean; settings: ExportSettings };

/** The presets there are, with how the last export went out ahead of them when that is none of them. */
function choices(): Choice[] {
  const presets = exportPresets().map(({ builtIn, ...preset }) => ({
    ...preset,
    isOwn: !builtIn,
  }));
  const last = lastExportSettings();
  return hasExported() &&
    !presets.some(({ settings }) => sameData(settings, last))
    ? [{ name: LAST, isOwn: false, settings: last }, ...presets]
    : presets;
}

/** Those of `before` that are still there, or the first of all. */
const stillThere = (all: readonly Choice[], before: readonly string[]) => {
  const there = before.filter((name) =>
    all.some((choice) => choice.name === name),
  );
  return there.length ? there : [all[0].name];
};

/** What the presets called `names` make of a photo, as they are kept. */
export function runsOf(names: readonly string[]): ExportRun[] {
  const all = choices();
  return stillThere(all, names).flatMap((name) => {
    const choice = all.find((each) => each.name === name);
    return choice ? { name, settings: choice.settings } : [];
  });
}

/**
 * Which presets the photos are exported with, the one whose settings are
 * shown, and what was changed of them for this export: any of those that
 * are on can be, however many there are.
 */
export function useChoice(before: readonly string[]) {
  const [all, setAll] = useState(choices);
  const [on, setOn] = useState<readonly string[]>(() =>
    stillThere(all, before),
  );
  const [shown, setShown] = useState(on[0]);
  const [changed, setChanged] = useState<
    Readonly<Record<string, ExportSettings>>
  >({});

  const settingsOf = useCallback(
    (name: string): ExportSettings =>
      changed[name] ??
      (all.find((choice) => choice.name === name) ?? all[0]).settings,
    [all, changed],
  );
  const runs = useMemo<ExportRun[]>(
    () => on.map((name) => ({ name, settings: settingsOf(name) })),
    [on, settingsOf],
  );

  return {
    all,
    on,
    shown,
    runs,
    settings: settingsOf(shown),
    /** Its settings are another than it is kept with. */
    isChanged: (name: string) => {
      const kept = all.find((choice) => choice.name === name);
      return !!changed[name] && !sameData(changed[name], kept?.settings);
    },
    /** This one alone. */
    pick(name: string) {
      setOn([name]);
      setShown(name);
    },
    /** With the others, or without; the last of them stays on. */
    toggle(name: string) {
      const next = on.includes(name)
        ? on.filter((each) => each !== name)
        : [...on, name];
      if (!next.length) return;
      // In the order they are listed.
      setOn(
        all.flatMap((choice) =>
          next.includes(choice.name) ? choice.name : [],
        ),
      );
      setShown(next.includes(name) ? name : next[next.length - 1]);
    },
    change(change: Partial<ExportSettings>) {
      setChanged((now) => ({
        ...now,
        [shown]: { ...settingsOf(shown), ...change },
      }));
    },
    /** Reads them again: one was kept, called otherwise or deleted. `now`: the one that is on from here. */
    reload(now?: string) {
      const next = choices();
      setAll(next);
      const is = (name: string) => next.some((choice) => choice.name === name);
      if (now !== undefined) {
        setChanged(({ [now]: _, ...rest }) => rest);
        setOn([now]);
        setShown(now);
        return;
      }
      const left = on.filter(is);
      const [first] = left.length ? left : [next[0].name];
      setOn(left.length ? left : [first]);
      if (!is(shown)) setShown(first);
    },
  };
}
