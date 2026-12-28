import { NO_INFO } from '@photo/doc';
import { describe, expect, it } from 'vitest';

import { withInfo } from '../../src/features/download-image/lib/file-info';
import { xmpPacket } from '../../src/features/download-image/lib/xmp';
import { readFileMetadata } from '../../src/shared/lib/file-metadata';

const JPEG = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0, 6, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xda, 0, 2, 1,
  0xff, 0xd9,
]);

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

describe('what was said, in the exported file', () => {
  it('says the parents and synonyms the Keyword List gives, and the paths', async () => {
    const list = [
      { name: 'Paris', parent: 'Europe', synonyms: ['City of Light'] },
      { name: 'Europe' },
      { name: 'Family', private: true },
    ];
    const info = { ...NO_INFO, keywords: ['Paris', 'Family'] };
    const packet = xmpPacket(info, list) ?? '';
    expect(packet).toContain(
      '<dc:subject><rdf:Bag><rdf:li>Europe</rdf:li><rdf:li>Paris</rdf:li><rdf:li>City of Light</rdf:li></rdf:Bag></dc:subject>',
    );
    expect(packet).toContain(
      '<lr:hierarchicalSubject><rdf:Bag><rdf:li>Europe|Paris</rdf:li></rdf:Bag></lr:hierarchicalSubject>',
    );
    expect(packet).toContain('xmlns:lr="http://ns.adobe.com/lightroom/1.0/"');
    const jpeg = await withInfo(
      new Blob([JPEG], { type: 'image/jpeg' }),
      info,
      list,
    );
    expect(readFileMetadata(await bytesOf(jpeg))).toEqual({
      keywords: ['Europe', 'Paris', 'City of Light'],
    });
  });

  it('is nothing when nothing a file carries was said', () => {
    expect(xmpPacket(NO_INFO)).toBeNull();
    expect(xmpPacket({ ...NO_INFO, flag: 'pick' })).toBeNull();
    expect(xmpPacket({ ...NO_INFO, rating: 3 })).toContain(
      '<xmp:Rating>3</xmp:Rating>',
    );
  });
});
