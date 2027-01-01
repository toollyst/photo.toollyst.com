import {
  canFindByLook,
  lookAtPhotos,
  photosShowing,
  photosUnseen,
} from '@photo/editor';
import { settings } from '@photo/editor/platform';
import { create } from 'zustand';

/*
 * Photos found by what they show (Lightroom's Visual Search): while the
 * device has the model, Home's photos are looked at in the background,
 * each once, and the words typed find those that fit, after the ones whose
 * own words do.
 */

/** The model's item, to ask for. */
export const LOOKS = ['looks'];

type State = {
  /** What the photos found are of, and they, the closest first. */
  found: { text: string; ids: readonly string[] } | null;
  /** The words are being looked up. */
  asking: boolean;
  /** How far looking at the photos is; null: no one looks. */
  going: { done: number; total: number } | null;
  /** The person stopped it: it waits to be asked. */
  stopped: boolean;
  /** How many aren't looked at yet, as last counted. */
  left: number;
  /** The model couldn't be used. */
  broke: boolean;
  /** The person wants none of it: the model isn't offered by itself again. */
  isLetBe: boolean;
};

export const useVisualSearch = create<State>()(() => ({
  found: null,
  asking: false,
  going: null,
  stopped: false,
  left: 0,
  broke: false,
  isLetBe: false,
}));

const LET_BE = 'toollyst:visual-search-let-be';

export function loadLetBe() {
  try {
    useVisualSearch.setState({ isLetBe: settings().get(LET_BE) === 'yes' });
  } catch {
    // The device remembers nothing: it is offered.
  }
}

/** The model is offered no more; the settings have it still. */
export function letBe() {
  useVisualSearch.setState({ isLetBe: true });
  try {
    settings().set(LET_BE, 'yes');
  } catch {
    // Until the window goes.
  }
}

const { getState: now, setState: set } = useVisualSearch;

/** How long typing rests before the words are looked up, ms. */
const REST_MS = 120;
/** A word shorter than this says too little. */
const LEAST = 2;
/** Scripts that say a thing in one letter. */
const WHOLE = /[\u1100-\u11ff\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;

const saysEnough = (text: string) => text.length >= LEAST || WHOLE.test(text);

let asked = 0;
/** The device had the model when last looked: words are being looked for from the first letter. */
let wasHere = false;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Finds the photos that show what the words say, once typing rests. */
export function findShowing(words: string) {
  const text = words.trim();
  const mine = ++asked;
  clearTimeout(timer);
  if (!saysEnough(text)) {
    set({ found: null, asking: false });
    return;
  }
  if (now().found?.text === text) {
    set({ asking: false });
    return;
  }
  if (wasHere) set({ asking: true });
  timer = setTimeout(async () => {
    try {
      wasHere = await canFindByLook();
      if (!wasHere || mine !== asked) return;
      // Asked for now: those not looked at yet are, without resting first.
      void lookOn();
      set({ asking: true });
      const ids = await photosShowing(text);
      if (mine === asked) set({ found: { text, ids }, broke: false });
    } catch {
      if (mine === asked) set({ found: null, broke: true });
    } finally {
      if (mine === asked) set({ asking: false });
    }
  }, REST_MS);
}

/** Looks up the same words again: more photos are looked at now. */
function again() {
  const text = now().found?.text;
  if (!text) return;
  const mine = asked;
  void photosShowing(text)
    .then((ids) => {
      if (mine === asked) set({ found: { text, ids } });
    })
    .catch(() => {});
}

let stop: AbortController | null = null;

export function stopLooking() {
  set({ stopped: true });
  stop?.abort();
}

/** How often more photos are found for the words there are, as they are looked at, ms. */
const AGAIN_MS = 3000;

/** Looks at the photos not looked at yet, if the device can; `asked`: by the person, who may have stopped it. */
export async function lookOn(byPerson = false) {
  if (stop || (now().stopped && !byPerson)) return;
  const mine = new AbortController();
  stop = mine;
  const { signal } = mine;
  try {
    if (!(await canFindByLook())) return;
    const left = await photosUnseen();
    set({ left, stopped: false });
    if (!left || signal.aborted) return;
    set({ going: { done: 0, total: left } });
    let told = 0;
    let foundAt = performance.now();
    await lookAtPhotos({
      signal,
      onLooked: (done, total) => {
        const time = performance.now();
        if (time - told < 100 && done < total) return;
        told = time;
        set({ going: { done, total } });
        if (time - foundAt < AGAIN_MS) return;
        foundAt = time;
        again();
      },
    });
    set({ left: await photosUnseen(), broke: false });
    again();
  } catch {
    // Not again by itself: the next time would end the same.
    set({ stopped: true, broke: true });
  } finally {
    stop = null;
    set({ going: null });
  }
}
