import { MEMORY_PERCENT, renderEngine } from '@photo/engine';
import { roomOnDisk } from '@photo/platform';

import { machine, settings } from '../../../shared/platform';

/**
 * The share of the machine's memory the engine keeps (70 % unless the
 * person sets another; the setting's screen comes with Settings later).
 */
export const MEMORY_SETTING = 'toollyst:memory-percent';

/** The share set, or 70 when nothing (or not a share) is. */
export function memoryPercent(): number {
  let kept: string | null = null;
  try {
    kept = settings().get(MEMORY_SETTING);
  } catch {
    // Storage the browser refuses: the default.
  }
  const percent = Number(kept);
  return kept !== null && percent > 0 && percent <= 100
    ? percent
    : MEMORY_PERCENT;
}

let given: Promise<void> | null = null;

/**
 * Tells the engine the machine it runs on, once: its memory and the share
 * of it to keep (the one budget), and the scratch folder with the room
 * the disk has for it, where pixels past the budget go.
 */
export function provideMachineToEngine(): Promise<void> {
  given ??= (async () => {
    const device = machine();
    const [memory, free, folder] = await Promise.all([
      device.memory().catch(() => null),
      device.freeDisk().catch(() => null),
      device.scratch().catch(() => null),
    ]);
    const room = roomOnDisk(free);
    renderEngine.provideMachine({
      memory,
      percent: memoryPercent(),
      scratch: folder && room > 0 ? { folder, room } : null,
    });
  })().catch(() => {
    // A platform that can't tell: the engine keeps its guess.
  });
  return given;
}

/** A file of the app's own up to this many bytes is written as settings are: in the margin the system keeps too. */
export const SMALL_FILE = 8 * 1024 * 1024;

const freeDisk = () =>
  Promise.resolve()
    .then(() => machine().freeDisk())
    .catch(() => null);

/**
 * Bytes a file may unpack onto the disk: the room past the margin the
 * system keeps, or no limit where the device can't tell.
 */
export async function roomForFiles(): Promise<number> {
  const free = await freeDisk();
  return free === null ? Number.POSITIVE_INFINITY : roomOnDisk(free);
}

/**
 * The same for a project the person opens, and what it can't do without may
 * take on a disk nearly full (a tenth of what is left): a small one opens
 * there too.
 */
export async function roomToOpen(): Promise<[room: number, least: number]> {
  const free = await freeDisk();
  return free === null
    ? [Number.POSITIVE_INFINITY, 0]
    : [roomOnDisk(free), Math.floor(free / 10)];
}
