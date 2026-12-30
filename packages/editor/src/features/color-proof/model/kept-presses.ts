import { setColorSettings } from '@photo/doc';
import { type PressProfile, pressAsset } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import { usePhotoStore } from '../../../entities/photo';
import { keepTable, letTableGo, readTable } from '../../../entities/work';
import { translate } from '../../../shared/i18n';
import { settings } from '../../../shared/platform';

/*
 * The printers' own profiles a person has put on a photo, to put on the
 * next: their names and their color tables, each kept once however many
 * works are for it (`library/tables`), never the files themselves.
 */

export type KeptPress = Extract<PressProfile, { asset: string }>;

const SETTING = 'toollyst:printers';
/** Whom a table is kept for, beside the works that are for it. */
const FOR = 'printers';

const isPress = (press: Partial<KeptPress> | null): press is KeptPress =>
  !!press &&
  typeof press.name === 'string' &&
  typeof press.asset === 'string' &&
  (press.model === 'cmyk' || press.model === 'rgb');

function read(): KeptPress[] {
  try {
    const kept: unknown = JSON.parse(settings().get(SETTING) ?? '[]');
    return Array.isArray(kept) ? kept.filter(isPress) : [];
  } catch {
    return [];
  }
}

export const useKeptPresses = create<{ presses: KeptPress[] | null }>(() => ({
  presses: null,
}));

/** The printers kept, read the first time they are asked for. */
export function keptPresses(): KeptPress[] {
  const { presses } = useKeptPresses.getState();
  if (presses) return presses;
  const kept = read();
  useKeptPresses.setState({ presses: kept });
  return kept;
}

function write(presses: KeptPress[]) {
  useKeptPresses.setState({ presses });
  try {
    settings().set(SETTING, JSON.stringify(presses));
  } catch {
    // Kept for as long as the app is open.
  }
}

const put = (photoId: string, press: KeptPress, blob: Blob) =>
  usePhotoStore.getState().edit(photoId, (photo) => {
    const edit = setColorSettings(photo, { press });
    return edit && { ...edit, assets: { [press.asset]: blob } };
  }) !== undefined;

const refused = (error: unknown) =>
  void toast.add({
    type: 'error',
    title: translate('Couldn’t use the printer profile'),
    // The engine's sentence, said in the page's language.
    description: error instanceof Error ? translate(error.message) : undefined,
    timeout: 6000,
  });

/**
 * A printer's own profile (an .icc or .icm file, RGB or CMYK) as the
 * photo's press (Photoshop's Proof Setup › Custom): the proof, its plates,
 * each color's ink and a CMYK file follow it; one undo. The file is read
 * once; its color tables are what the work keeps, and it is there for the
 * next photo. Whether it was set; a file that is no such profile says so.
 */
export async function setPrinterProfile(
  photoId: string,
  file: Blob,
): Promise<boolean> {
  try {
    const { press, blob } = pressAsset(
      new Uint8Array(await file.arrayBuffer()),
    );
    if (!keptPresses().some(({ asset }) => asset === press.asset)) {
      // Not being kept for the next photo stops nothing on this one.
      await keepTable(press.asset, blob, FOR).then(
        () => write([...keptPresses(), press]),
        () => {},
      );
    }
    return put(photoId, press, blob);
  } catch (error) {
    refused(error);
    return false;
  }
}

/** Puts a printer kept before on a photo, or takes the photo's away (null): its own inks again. */
export async function setKeptPress(
  photoId: string,
  press: KeptPress | null,
): Promise<boolean> {
  if (!press) {
    return (
      usePhotoStore
        .getState()
        .edit(photoId, (photo) => setColorSettings(photo, { press: null })) !==
      undefined
    );
  }
  const blob = await readTable(press.asset);
  if (blob) return put(photoId, press, blob);
  forgetPress(press.asset);
  refused(new Error('The printer’s profile is missing.'));
  return false;
}

/** A printer goes from those kept; the works that are for it keep it. */
export function forgetPress(asset: string) {
  write(keptPresses().filter((press) => press.asset !== asset));
  void letTableGo(asset, FOR).catch(() => {});
}
