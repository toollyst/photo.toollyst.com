import { describe, expect, it } from 'vitest';

import { videoCodecs, videoSizes } from '../../src/shared/lib/video-codecs';

describe('the codecs a video size is asked of', () => {
  it('asks H.264 at the level the size needs, then VP9', () => {
    expect(videoCodecs({ width: 1920, height: 1080 }, 30)).toEqual([
      { codec: 'avc', name: 'avc1.640028', level: 40 },
      { codec: 'vp9', name: 'vp09.00.40.08', level: 40 },
    ]);
  });

  it('asks past 4096 px: 8K is within both standards’ top levels', () => {
    // It was cut to 4096 px before any encoder was asked.
    expect(videoCodecs({ width: 7680, height: 4320 }, 30)).toEqual([
      { codec: 'avc', name: 'avc1.64003C', level: 60 },
      { codec: 'vp9', name: 'vp09.00.60.08', level: 60 },
    ]);
  });

  it('asks nothing past what either standard holds', () => {
    expect(videoCodecs({ width: 16384, height: 16384 }, 30)).toEqual([]);
  });
});

describe('the sizes a video is tried at', () => {
  it('starts as asked, then the largest sizes the levels hold, in its shape', () => {
    const sizes = videoSizes({ width: 16384, height: 9216 });
    expect(sizes[0]).toEqual({ width: 16384, height: 9216 });
    for (const [i, size] of sizes.entries()) {
      expect(size.width % 2).toBe(0);
      expect(size.height % 2).toBe(0);
      expect(size.width / size.height).toBeCloseTo(16 / 9, 2);
      if (i) {
        const last = sizes[i - 1];
        expect(size.width * size.height).toBeLessThan(last.width * last.height);
      }
    }
    // Each fallback is within a standard's top level: 8K first.
    expect(videoCodecs(sizes[1], 30).length).toBeGreaterThan(0);
    expect(sizes.at(-1)).toEqual({ width: 1920, height: 1080 });
  });

  it('is only as asked when that is within reach', () => {
    expect(videoSizes({ width: 1280, height: 720 })).toEqual([
      { width: 1280, height: 720 },
    ]);
  });
});
