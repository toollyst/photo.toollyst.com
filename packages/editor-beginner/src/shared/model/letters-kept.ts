import { settings } from '@photo/editor/platform';
import { create } from 'zustand';

/*
 * Putting letters in a text that are on no key: whether they are shown, and
 * those a hand put in last, kept on this device. And whether the letters
 * with nothing to see are shown where they are.
 */

const KEY = 'toollyst:letters-recent';
const MOST = 24;

const kept = (): string[] => {
  try {
    const read: unknown = JSON.parse(settings().get(KEY) ?? '[]');
    return Array.isArray(read)
      ? read.filter((each) => typeof each === 'string')
      : [];
  } catch {
    return [];
  }
};

export const useLettersKept = create<{
  /** The letters of the font are open to pick from. */
  open: boolean;
  recent: readonly string[];
  /** Spaces, tabs and breaks show in the text. */
  hidden: boolean;
}>(() => ({ open: false, recent: [], hidden: false }));

export const openLetters = (open: boolean) =>
  useLettersKept.setState({ open, recent: kept() });

export const showHidden = (hidden: boolean) =>
  useLettersKept.setState({ hidden });

/** A letter was put in: first of the last ones. */
export function noteLetter(letter: string) {
  const recent = [letter, ...kept().filter((each) => each !== letter)];
  recent.length = Math.min(recent.length, MOST);
  useLettersKept.setState({ recent });
  try {
    settings().set(KEY, JSON.stringify(recent));
  } catch {
    // Kept for this visit only.
  }
}
