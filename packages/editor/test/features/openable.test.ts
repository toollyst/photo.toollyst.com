import { OPENABLE_EXTENSIONS, OPENABLE_TYPES } from '@photo/platform';
import { describe, expect, it } from 'vitest';

/*
 * One list of what opens, for every picker and the files the system hands
 * over (RT-164): each kind on it is one the editor routes, given the type
 * the desktop gives it ('' where the editor tells it by its name).
 */

const { isLensFile, isPdfFile, isPsdFile } = await import(
  '../../src/features/open-photo'
);
const { isFontFile } = await import('../../src/entities/photo');
const { isLibraryFile, isPhotoFile, isPressFile, isSwatchFile } = await import(
  '../../src/features/open-photo/model/open-photos'
);
const { isSvgFile } = await import(
  '../../src/features/open-photo/model/open-svg'
);
const { isDxfFile } = await import(
  '../../src/features/open-photo/model/open-dxf'
);
const { isLutFile } = await import('../../src/shared/lib/lut-file');
const { isAudioFile } = await import('../../src/shared/lib/audio');
const { isVideoFile } = await import('../../src/shared/lib/video-frames');
const { OPENABLE_IMAGE_ACCEPT } = await import('../../src/shared/lib/image');

const routed = (file: File) =>
  [
    isPhotoFile,
    isSvgFile,
    isDxfFile,
    isPsdFile,
    isPdfFile,
    isLensFile,
    isLutFile,
    isLibraryFile,
    isPressFile,
    isSwatchFile,
    isVideoFile,
    isAudioFile,
    isFontFile,
  ].some((is) => is(file));

describe('what opens, one list (RT-164)', () => {
  it('every kind on it is one the editor opens', () => {
    for (const ext of OPENABLE_EXTENSIONS) {
      expect(
        routed(new File([], `a${ext}`, { type: OPENABLE_TYPES[ext] })),
        ext,
      ).toBe(true);
    }
  });

  it("the window's picker offers all of it", () => {
    const offered = OPENABLE_IMAGE_ACCEPT.split(',');
    for (const ext of OPENABLE_EXTENSIONS) expect(offered).toContain(ext);
  });
});
