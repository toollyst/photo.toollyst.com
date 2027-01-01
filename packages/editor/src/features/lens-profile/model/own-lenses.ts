import { type LensDatabase, lensName, readLcp } from '@photo/engine';
import { create } from 'zustand';

import { files } from '../../../shared/platform';

/*
 * The lenses a person has added from lens profile files (.lcp, as Adobe's
 * Lens Profile Creator and its programs write them), on this device and
 * for every photo: what was measured, never the files themselves. They are
 * looked in before lensfun's.
 */

/** What came of a file: a camera and its lens commonly. */
export type OwnLens = {
  /** By what is in it: the same file twice is once. */
  id: string;
  /** The lens, as a person picks it. */
  name: string;
  /** The camera it was measured on. */
  camera: string | null;
  data: LensDatabase;
};

const KEPT_AT = 'lenses/own.json';

type State = {
  /** Those there are, the last added first; null until read. */
  lenses: readonly OwnLens[] | null;
};

export const useOwnLenses = create<State>(() => ({ lenses: null }));

const isLens = (each: unknown): each is OwnLens => {
  const own = each as Partial<OwnLens> | null;
  return (
    typeof own?.id === 'string' &&
    typeof own.name === 'string' &&
    Array.isArray(own.data?.lenses) &&
    Array.isArray(own.data.cameras)
  );
};

let reading: Promise<readonly OwnLens[]> | null = null;

/** The lenses added, read from the device the first time. */
export function ownLenses(): Promise<readonly OwnLens[]> {
  const { lenses } = useOwnLenses.getState();
  if (lenses) return Promise.resolve(lenses);
  reading ??= files()
    .read(KEPT_AT)
    .then(async (file) => (file ? JSON.parse(await file.text()) : []))
    .then((kept: unknown) => (Array.isArray(kept) ? kept.filter(isLens) : []))
    .catch((): OwnLens[] => [])
    .then((kept) => {
      useOwnLenses.setState({ lenses: kept });
      reading = null;
      return kept;
    });
  return reading;
}

/** Keeps them; where the device can't, they are there for as long as the app is open. */
async function keep(lenses: readonly OwnLens[]): Promise<boolean> {
  useOwnLenses.setState({ lenses });
  return files()
    .write(KEPT_AT, JSON.stringify(lenses))
    .then(
      () => true,
      () => false,
    );
}

/** What is measured told by itself: seven digits are more than any lens needs. */
const short = (data: LensDatabase): LensDatabase =>
  JSON.parse(
    JSON.stringify(data, (_, value: unknown) =>
      typeof value === 'number' ? Number(value.toPrecision(9)) : value,
    ),
  );

async function idOf(text: string): Promise<string> {
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(hash, 0, 12)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export type LensesAdded = {
  /** The lenses by name, those there were already as well. */
  names: string[];
  /** Files that aren't lens profiles, by name. */
  unread: string[];
  /** Whether the device keeps them. */
  kept: boolean;
};

/** Adds the lenses of .lcp files to the person's own. */
export async function addLenses(
  given: readonly { name: string; text: () => Promise<string> }[],
): Promise<LensesAdded> {
  const had = await ownLenses();
  const came = new Map<string, OwnLens>();
  const names: string[] = [];
  const unread: string[] = [];
  for (const file of given) {
    try {
      const text = await file.text();
      const { lenses, cameras } = short(readLcp(text));
      const [camera] = cameras;
      const own: OwnLens = {
        id: await idOf(text),
        name: lensName(lenses[0]),
        camera: camera?.models[0] ?? null,
        data: { lenses, cameras },
      };
      came.set(own.id, own);
      names.push(own.name);
    } catch {
      unread.push(file.name);
    }
  }
  const kept =
    !came.size ||
    (await keep([...came.values(), ...had.filter(({ id }) => !came.has(id))]));
  return { names: [...new Set(names)], unread, kept };
}

/** Takes a lens off those added; a photo it is on keeps what it has of it. */
export async function removeLens(id: string): Promise<void> {
  await keep((await ownLenses()).filter((each) => each.id !== id));
}
