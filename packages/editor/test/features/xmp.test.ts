import { NO_INFO } from '@photo/doc';
import {
  type GainMapNumbers,
  gainMapJpeg,
  jpegGainMap,
  jpegSegments,
  startsWith,
  XMP_MARK,
} from '@photo/engine/testing';
import { describe, expect, it } from 'vitest';

import { withInfo, xmpPacket } from '../../src/features/download-image/lib/xmp';
import { readFileMetadata } from '../../src/shared/lib/file-metadata';

const INFO = {
  ...NO_INFO,
  rating: 5,
  keywords: ['sea', 'R&D'],
  title: 'Beach <morning>',
  caption: 'Line one\nline two',
  creator: 'Sangwon',
  copyright: '© 2026 Sangwon',
};

const JPEG = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0, 6, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xda, 0, 2, 1,
  0xff, 0xd9,
]);

const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  // IHDR: 13 bytes of data and its CRC.
  0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0,
  0x1f, 0x15, 0xc4, 0x89, 0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60,
  0x82,
]);

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

describe('what was said, in the exported file', () => {
  it('goes in a JPEG and a PNG as XMP, read back as written', async () => {
    const said = {
      title: 'Beach <morning>',
      caption: 'Line one\nline two',
      creator: 'Sangwon',
      copyright: '© 2026 Sangwon',
      keywords: ['sea', 'R&D'],
    };
    const jpeg = await withInfo(new Blob([JPEG], { type: 'image/jpeg' }), INFO);
    expect(jpeg.type).toBe('image/jpeg');
    const jpegBytes = await bytesOf(jpeg);
    // After the JFIF segment, before the picture.
    expect([...jpegBytes.subarray(10, 12)]).toEqual([0xff, 0xe1]);
    expect(readFileMetadata(jpegBytes)).toEqual(said);
    const png = await bytesOf(
      await withInfo(new Blob([PNG], { type: 'image/png' }), INFO),
    );
    expect(readFileMetadata(png)).toEqual(said);
  });

  it('joins what a JPEG said already, in one XMP segment, and its gain map is still found', async () => {
    const numbers = {
      baseHeadroom: 0,
      alternateHeadroom: 2,
      min: [0, 0, 0],
      max: [2, 2, 2],
      gamma: [1, 1, 1],
      baseOffset: [0, 0, 0],
      alternateOffset: [0, 0, 0],
      baseColors: true,
    } satisfies GainMapNumbers;
    const gained = gainMapJpeg(JPEG, JPEG, numbers);
    const once = await withInfo(new Blob([gained], { type: 'image/jpeg' }), {
      ...INFO,
      title: 'An older title',
    });
    const file = await withInfo(once, INFO);
    const bytes = await bytesOf(file);
    const xmps = (jpegSegments(bytes)?.segments ?? []).filter((segment) =>
      startsWith(bytes, segment, XMP_MARK),
    );
    expect(xmps).toHaveLength(1);
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain('Item:Semantic="GainMap"');
    expect(text).not.toContain('An older title');
    expect(readFileMetadata(bytes)).toMatchObject({
      title: 'Beach <morning>',
      copyright: '© 2026 Sangwon',
    });
    const found = await jpegGainMap(file);
    expect(found?.numbers).toEqual(numbers);
    expect(await bytesOf(found?.gain as Blob)).toEqual(
      await bytesOf((await jpegGainMap(new Blob([gained])))?.gain as Blob),
    );
  });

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

  it('leaves a file as it is when nothing a file carries was said', async () => {
    const blob = new Blob([JPEG], { type: 'image/jpeg' });
    expect(await withInfo(blob, { ...NO_INFO, rating: 3 })).toBe(blob);
    expect(await withInfo(blob, undefined)).toBe(blob);
    const webp = new Blob(['RIFF....WEBP'], { type: 'image/webp' });
    expect(await withInfo(webp, INFO)).toBe(webp);
    expect(xmpPacket(NO_INFO)).toBeNull();
  });
});
