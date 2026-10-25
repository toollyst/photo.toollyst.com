// Whether a file the app is asked to open can be read, by the machine
// rather than a fixed number (RT-139; Photoshop opens PSB files of many
// gigabytes): it must fit in the share of memory the render budget takes
// (RT-126, 70% of the machine's), and in one read (Node reads at most
// 2 GiB at once). Past either the person or agent is told why; a file
// too large to read in one piece waits for tiles (G11).

/** The most Node's `readFile` reads in one piece (its `kIoMaxLength`). */
export const ONE_READ = 2 ** 31 - 1;

/** The share of the machine's memory a file may take: the memory budget's default (RT-126). */
export const MEMORY_SHARE = 0.7;

export type FileFit = { fits: true } | { fits: false; why: string };

const GB = 1024 ** 3;
const size = (bytes: number) =>
  bytes >= GB
    ? `${(bytes / GB).toFixed(1)} GB`
    : `${Math.round(bytes / 1024 ** 2)} MB`;

/** Whether a file of `bytes` named `name` can be opened on a machine of `memory` bytes; why not. */
export function fileFits(name: string, bytes: number, memory: number): FileFit {
  const room = Math.floor(memory * MEMORY_SHARE);
  if (bytes > room) {
    return {
      fits: false,
      why: `${name} is ${size(bytes)}, more than this computer’s memory can hold at once (${size(room)}).`,
    };
  }
  if (bytes > ONE_READ) {
    return {
      fits: false,
      why: `${name} is ${size(bytes)}. Files over 2 GB can’t be read in one piece yet.`,
    };
  }
  return { fits: true };
}
