import { MEMORY_PERCENT, renderEngine } from '@photo/engine';
import { roomOnDisk } from '@photo/platform';
import { toast } from '@photo/ui/components/toast';
import { useSyncExternalStore } from 'react';

import { deviceTitle, hostVersion } from '../../../shared/host';
import { translate } from '../../../shared/i18n';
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
  hearEngine();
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

/**
 * Bytes a file may unpack onto the disk: the room past the margin the
 * system keeps, or no limit where the device can't tell.
 */
export async function roomForFiles(): Promise<number> {
  const free = await Promise.resolve()
    .then(() => machine().freeDisk())
    .catch(() => null);
  return free === null ? Number.POSITIVE_INFINITY : roomOnDisk(free);
}

/* ---------- what the engine tells ---------- */

/** The app version the "no GPU" notice was last shown for, on this machine. */
export const SOFTWARE_NOTICE_SETTING = 'toollyst:software-notice';

/**
 * Whether to say that the machine draws without a GPU, and marks it said:
 * once per machine and app version (the user: say it is slow once), not
 * at every launch of a machine the app remembers has none. A new version
 * says it again; where the setting can't be kept, it is said.
 */
export function softwareNoticeDue(): boolean {
  const version = hostVersion() ?? 'unversioned';
  try {
    if (settings().get(SOFTWARE_NOTICE_SETTING) === version) return false;
    settings().set(SOFTWARE_NOTICE_SETTING, version);
  } catch {
    // Storage refused: said, as the first time.
  }
  return true;
}

/** Times the GPU device was lost and came back: the frames to ask for again. */
let lostTimes = 0;
const lostListeners = new Set<() => void>();
let hearing = false;

/**
 * Hears the engine once: that it runs without a GPU it can use (told
 * once per machine and app version, `softwareNoticeDue`: the same result,
 * slower, never refused, the user 2026-10-25), and
 * that its GPU device was lost (the frames on screen are asked for again).
 */
function hearEngine() {
  if (hearing) return;
  hearing = true;
  renderEngine.listen({
    notice: () => {
      if (!softwareNoticeDue()) return;
      toast.add({
        type: 'info',
        title: translate('{device} has no GPU the editor can use', {
          device: translate(deviceTitle()),
        }),
        description: translate(
          'Photos are drawn on the processor instead: the same result, more slowly.',
        ),
        timeout: 10_000,
      });
    },
    lost: () => {
      lostTimes++;
      for (const listener of lostListeners) listener();
    },
  });
}

const subscribeLost = (listener: () => void) => {
  lostListeners.add(listener);
  return () => lostListeners.delete(listener);
};

/**
 * How many times the engine's GPU device was lost: what shows a frame
 * asks for it again when this changes (the pixels are drawn again on the
 * new device).
 */
export const useEngineLosses = () =>
  useSyncExternalStore(
    subscribeLost,
    () => lostTimes,
    () => 0,
  );
