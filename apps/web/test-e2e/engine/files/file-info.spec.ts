import { execFileSync, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

import { expect, photo, test } from '../../fixtures';
import {
  addLayer,
  call,
  exported,
  openImage,
  photos,
  setValues,
  start,
} from '../agent';

/*
 * What is said about a photo, in the files it exports, as other programs
 * read it (docs/build/items/S-42.md): ExifTool and Exiv2, which most photo
 * programs read files with. Skipped where they aren't installed.
 */

const has = (tool: string) => spawnSync(tool, ['-ver']).error === undefined;

const SAID = {
  title: '아침 바다 <1>',
  caption: 'Line one, line two 🌊',
  creator: '심상원',
  copyright: '© 2026 심상원',
};

test('other programs read what was said in a JPEG, a PNG, a WebP and a PDF', async ({
  page,
}, info) => {
  test.skip(!has('exiftool') || !has('exiv2'), 'ExifTool and Exiv2');
  await start(page);
  await openImage(page, photo('sea.png', 320, 200));
  const { photoId } = (await photos(page))[0];
  await call(page, 'keywords', {
    action: 'set',
    name: '파리',
    parent: '유럽',
    synonyms: ['Paris'],
    private: null,
    rename: null,
  });
  await call(page, 'set_metadata', {
    ids: [photoId],
    rating: 4,
    flag: null,
    label: 'red',
    keywords: ['파리', 'R&D'],
    addKeywords: null,
    removeKeywords: null,
    ...SAID,
  });
  const { stepId } = await addLayer(page, 'layer:encode', {
    format: 'image/jpeg',
  });
  for (const format of ['jpeg', 'png', 'webp', 'pdf'] as const) {
    if (format !== 'pdf') {
      await setValues(page, stepId as string, { format: `image/${format}` });
    }
    const file = await exported(page, format === 'pdf' ? { format } : {});
    const path = info.outputPath(`sea.${format}`);
    writeFileSync(path, file.bytes);
    const [read] = JSON.parse(
      execFileSync('exiftool', ['-j', '-G', '-struct', path], {
        encoding: 'utf8',
      }),
    );
    expect(read, format).toMatchObject({
      'XMP:Title': SAID.title,
      'XMP:Description': SAID.caption,
      'XMP:Creator': [SAID.creator],
      'XMP:Rights': SAID.copyright,
      'XMP:Subject': ['유럽', '파리', 'Paris', 'R&D'],
      'XMP:HierarchicalSubject': ['유럽|파리'],
      'XMP:Rating': 4,
      'XMP:Label': 'Red',
    });
    expect(read['ExifTool:Warning'], format).toBeUndefined();
    if (format === 'pdf') {
      expect(read).toMatchObject({
        'PDF:Title': SAID.title,
        'PDF:Author': SAID.creator,
        'PDF:PageCount': 1,
      });
      continue;
    }
    const other = execFileSync('exiv2', ['-px', path], { encoding: 'utf8' });
    expect(other, format).toContain(SAID.creator);
    expect(other, format).toContain('유럽|파리');
    if (format !== 'jpeg') continue;
    // Picture desks read these: the same words.
    expect(read).toMatchObject({
      'IPTC:ObjectName': SAID.title,
      'IPTC:Caption-Abstract': SAID.caption,
      'IPTC:By-line': SAID.creator,
      'IPTC:CopyrightNotice': SAID.copyright,
      'IPTC:Keywords': ['유럽', '파리', 'Paris', 'R&D'],
    });
    expect(read['Photoshop:IPTCDigest']).toBe(read['File:CurrentIPTCDigest']);
  }
});
