import { type NudgeKey, type Nudges, nudged } from '@photo/doc';
import { create } from 'zustand';

import { translate } from '../../../shared/i18n';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import type { Making } from './making';
import { type Pasted, putOnPhotos } from './paste';
import { tellPasted } from './tell';

/*
 * Photos' values moved a little at a time, each from where it is: what is
 * asked for while the panel is open. Presses made while the last is still
 * put on the photos go together as the next, so none is lost and none
 * waits for more than one.
 */

type State = {
  /** The photos; null: the panel is closed. */
  ids: readonly string[] | null;
  /** How far each value was moved since they were asked for. */
  moved: Nudges;
  /** How many are done of those being changed; null: none are. */
  done: number | null;
  /** What the last press came to: how many of them it moved, and how many couldn't be read. */
  last: { changed: number; failed: number } | null;
  /** Whether there is a press to take back. */
  canUndo: boolean;
};

const CLOSED: State = {
  ids: null,
  moved: {},
  done: null,
  last: null,
  canUndo: false,
};

export const useLittle = create<State>(() => CLOSED);

/** Each press put on the photos, to be taken back in turn. */
let puts: { by: Nudges; pasted: Pasted }[] = [];
/** What was pressed and isn't on them yet. */
let waiting: Nudges | null = null;
/** What goes on with the photos now: one thing at a time. */
let working: Promise<void> = Promise.resolve();

const plus = (a: Nudges, b: Nudges): Nudges => {
  const sum = { ...a };
  for (const [key, by] of Object.entries(b) as [NudgeKey, number][]) {
    const whole = (sum[key] ?? 0) + by;
    sum[key] = Math.abs(whole) < 1e-6 ? 0 : whole;
  }
  return sum;
};

const minus = (by: Nudges): Nudges =>
  Object.fromEntries(Object.entries(by).map(([key, each]) => [key, -each]));

const LIGHT: readonly string[] = ['exposure', 'temperature', 'tint'];

/** Values moved by so much, put on photos. */
export const littleMaking = (by: Nudges): Making => ({
  label: 'Changed a little',
  looks: false,
  light: Object.keys(by).some((key) => LIGHT.includes(key)),
  make: async (target, { on }) => ({ document: nudged(target, by, on) }),
  keep: async () => null,
});

const inTurn = (work: () => Promise<void>) => {
  working = working.then(work).catch(() => {});
  return working;
};

async function put() {
  const { ids } = useLittle.getState();
  const by = waiting;
  waiting = null;
  if (!ids || !by || !Object.values(by).some(Boolean)) return;
  useLittle.setState({ done: 0 });
  const pasted = await holdingLeave('bake', () =>
    putOnPhotos(littleMaking(by), ids, {
      onDone: (done) => useLittle.setState({ done }),
    }),
  );
  if (pasted.changed.length) puts.push({ by, pasted });
  useLittle.setState({
    done: null,
    last: { changed: pasted.changed.length, failed: pasted.failed.length },
    canUndo: puts.length > 0,
  });
}

/** Moves a value of each of the photos from where it is. */
export function changeLittle(key: NudgeKey, by: number) {
  const first = !waiting;
  waiting = plus(waiting ?? {}, { [key]: by });
  useLittle.setState(({ moved }) => ({ moved: plus(moved, { [key]: by }) }));
  return first ? inTurn(put) : working;
}

/** Takes the last press back from every photo it changed, and that no one changed since. */
export const undoLittle = () =>
  inTurn(async () => {
    const last = puts.pop();
    if (!last) return;
    await last.pasted.undo();
    useLittle.setState(({ moved }) => ({
      moved: plus(moved, minus(last.by)),
      last: null,
      canUndo: puts.length > 0,
    }));
  });

/** Says what was done to the photos, with one undo of all of it, and begins anew. */
function told() {
  const all = puts;
  puts = [];
  if (!all.length) return;
  const changed = [...new Set(all.flatMap(({ pasted }) => pasted.changed))];
  tellPasted(
    {
      changed,
      undo: async () => {
        // The last first: each finds the photo as it left it.
        const back = new Map<string, boolean>();
        for (const { pasted } of [...all].reverse()) {
          const kept = new Set((await pasted.undo()).stay);
          for (const id of pasted.changed) {
            back.set(id, (back.get(id) ?? true) && !kept.has(id));
          }
        }
        const count = [...back.values()].filter(Boolean).length;
        const stay = changed.filter((id) => !back.get(id));
        return { back: count, kept: stay.length, stay };
      },
    },
    {
      title:
        changed.length === 1
          ? translate('1 photo changed a little')
          : translate('{count} photos changed a little', {
              count: changed.length,
            }),
    },
  );
}

/** Opens the panel for photos, or has it go on with others. */
export function askLittle(ids: readonly string[]) {
  const { ids: now } = useLittle.getState();
  if (!ids.length) return void closeLittle();
  if (now && now.length === ids.length && now.every((id, i) => id === ids[i])) {
    return;
  }
  void inTurn(async () => {
    told();
    useLittle.setState({ ...CLOSED, ids });
  });
  if (!now) useLittle.setState({ ...CLOSED, ids });
}

/** Whether it is open. */
export const isLittleOpen = () => useLittle.getState().ids !== null;

export const closeLittle = () =>
  inTurn(async () => {
    useLittle.setState(CLOSED);
    told();
  });
