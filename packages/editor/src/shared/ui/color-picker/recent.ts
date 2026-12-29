import { create } from 'zustand';

import { settings } from '../../platform';

/** Colors picked lately, the last first, on any photo. */
const KEY = 'toollyst:colors';
const MOST = 14;

const isColor = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/.test(value);

function kept(): string[] {
  try {
    const read = JSON.parse(settings().get(KEY) ?? '[]');
    return Array.isArray(read) ? read.filter(isColor).slice(0, MOST) : [];
  } catch {
    // Settings are off, or were written by hand.
    return [];
  }
}

const useRecent = create<{ colors: string[] | null }>(() => ({ colors: null }));

export function useRecentColors(): readonly string[] {
  return useRecent((s) => s.colors) ?? NONE;
}
const NONE: readonly string[] = [];

/** Reads them, as a picker opens. */
export function readRecent() {
  if (!useRecent.getState().colors) useRecent.setState({ colors: kept() });
}

export function rememberColor(color: string) {
  if (!isColor(color)) return;
  const before = useRecent.getState().colors ?? kept();
  if (before[0] === color) return;
  const colors = [color, ...before.filter((each) => each !== color)].slice(
    0,
    MOST,
  );
  useRecent.setState({ colors });
  try {
    settings().set(KEY, JSON.stringify(colors));
  } catch {
    // They stay for as long as the window does.
  }
}
