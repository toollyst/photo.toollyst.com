import type { Photo } from '@photo/editor';
import {
  embeddedIcc,
  type RgbSpaceId,
  readIcc,
  renderEngine,
  spaceOfProfile,
} from '@photo/engine';
import { useEffect, useState } from 'react';

/** What a photo's file says its numbers are: the profile's name, and which of the spaces here that is, if any. */
export type FileProfile = { name: string; space: RgbSpaceId | null };

/** A profile stands before the picture: in the first of the file. */
const HEAD = 4 * 1024 * 1024;

const read = new WeakMap<Blob, Promise<FileProfile | null>>();

async function profileIn(file: Blob): Promise<FileProfile | null> {
  const head = new Uint8Array(await file.slice(0, HEAD).arrayBuffer());
  const found = embeddedIcc(head);
  if (!found) return null;
  try {
    const whole = found.deflated
      ? await renderEngine.inflate(new Blob([found.bytes]))
      : new Blob([found.bytes]);
    if (!whole) return null;
    const bytes = new Uint8Array(await whole.arrayBuffer());
    const spec = readIcc(bytes);
    return { name: spec.name, space: spaceOfProfile(spec) };
  } catch {
    // One that can't be read is left out, as whatever shows the file does.
    return null;
  }
}

/** The profile in the photo's file; null when it says none, undefined until it is read. */
export function useFileProfile(photo: Photo): FileProfile | null | undefined {
  const { blob } = photo.source;
  const [found, setFound] = useState<FileProfile | null>();
  useEffect(() => {
    let left = false;
    let reading = read.get(blob);
    if (!reading) {
      reading = profileIn(blob).catch(() => null);
      read.set(blob, reading);
    }
    setFound(undefined);
    void reading.then((profile) => !left && setFound(profile));
    return () => {
      left = true;
    };
  }, [blob]);
  return found;
}
