import { describe, expect, it } from 'vitest';

import type { DocumentFiles, DocumentPlace } from '../src';

/** An implementation, with a way to read what it wrote and to open files. */
export type DocumentFilesUnderTest = {
  documents: DocumentFiles;
  /** What is at a place now; null when nothing is. */
  read(place: DocumentPlace): Promise<Blob | null>;
  /**
   * Makes the system open a file kept on the device, as OpenedFiles hands
   * it over. Null where nothing is kept on the device to open.
   */
  open(name: string, data: Blob): Promise<File | null>;
};

const text = async (blob: Blob | null) => (blob ? blob.text() : null);

export function documentFilesContract(
  name: string,
  make: () => DocumentFilesUnderTest | Promise<DocumentFilesUnderTest>,
) {
  describe(`${name}: DocumentFiles`, () => {
    it('saves where the person picks, named for the file', async () => {
      const { documents, read } = await make();
      const place = await documents.saveAs(new Blob(['one']), 'beach.toollyst');
      if (!place) return; // The person canceled the dialog.
      expect(place.name).toBe('beach.toollyst');
      expect(await text(await read(place))).toBe('one');
    });

    it('makes the document once the person said where it goes', async () => {
      const { documents, read } = await make();
      let asked: DocumentPlace | null = null;
      const place = await documents.saveAs(async (there) => {
        asked = there;
        return new Blob(['made there']);
      }, 'beach.toollyst');
      expect(asked).toEqual(place);
      if (!place) return;
      expect(await text(await read(place))).toBe('made there');
      // Nothing that is found again was saved over.
      expect(documents.isAt(place, 'never-given')).toBe(false);
    });

    it('saves there again without asking', async () => {
      const { documents, read } = await make();
      const place = await documents.saveAs(new Blob(['one']), 'beach.toollyst');
      if (!place) return;
      await documents.save(place, new Blob(['two, longer']));
      expect(await text(await read(place))).toBe('two, longer');
    });

    it('saves an opened file back where it came from', async () => {
      const { documents, read, open } = await make();
      const file = await open('beach.toollyst', new Blob(['opened']));
      if (!file) return;
      const place = documents.placeOf(file);
      expect(place?.name).toBe('beach.toollyst');
      if (!place) return;
      await documents.save(place, new Blob(['saved']));
      expect(await text(await read(place))).toBe('saved');
    });

    it('knows no place for a file it did not open', async () => {
      const { documents } = await make();
      expect(documents.placeOf(new File(['x'], 'other.toollyst'))).toBeNull();
    });
  });
}
