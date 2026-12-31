import { describe, expect, it } from 'vitest';

import {
  DEFAULT_SLIDESHOW,
  fittedToMusic,
  normalizeSlideshowSettings,
  type PrintPhoto,
  SLIDESHOW_TEMPLATES,
  slideAt,
  slideshowLength,
  slideshowSlides,
} from '../../src';

const photo = (id: string, width = 600, height = 400): PrintPhoto => ({
  id,
  size: { width, height },
  facts: {
    name: id,
    width,
    height,
    today: '2026-10-20',
    info: {
      rating: 4,
      flag: null,
      label: null,
      keywords: [],
      title: `Title of ${id}`,
      caption: null,
      creator: null,
      copyright: null,
    },
  },
});

const kinds = (steps: { toolId: string }[]) =>
  steps.map((step) => step.toolId.replace('layer:', ''));

describe('a slideshow’s slides', () => {
  it('fits each photo inside the margins, a slide a photo', () => {
    const settings = normalizeSlideshowSettings({
      size: { width: 1000, height: 500 },
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
    });
    const slides = slideshowSlides(settings, [
      photo('a'),
      photo('b', 400, 800),
    ]);
    expect(slides).toHaveLength(2);
    expect(slides.map((slide) => slide.photo)).toEqual([0, 1]);
    const [wide, tall] = slides.map(
      (slide) => slide.steps[0].values.placement as Record<string, number>,
    );
    // 50 px margins: a 900 × 400 room. 3:2 fits its height, 600 × 400.
    expect(wide.height).toBeCloseTo(400 / 500);
    expect(wide.width).toBeCloseTo(600 / 1000);
    expect(wide.x).toBeCloseTo(200 / 1000);
    // 1:2: 200 × 400.
    expect(tall.width).toBeCloseTo(200 / 1000);
    expect(slides[0].background).toBe('#000000');
  });

  it('fills the room when set, and puts a border and the words on each', () => {
    const settings = normalizeSlideshowSettings(
      {
        fit: 'fill',
        border: { width: 1, color: '#ffffff' },
        texts: [
          {
            text: '{title}',
            size: 4,
            color: '#ffffff',
            anchor: 'top-left',
            font: 'serif',
            weight: 300,
          },
          { text: '{caption}', size: 4, color: '#ffffff', anchor: 'bottom' },
        ],
      },
      DEFAULT_SLIDESHOW,
    );
    const [slide] = slideshowSlides(settings, [photo('a')]);
    expect(slide.steps[0].values.fit).toBe('cover');
    // The photo, its four sides, the title; the empty caption drops out.
    expect(kinds(slide.steps)).toEqual([
      'image',
      'shape',
      'shape',
      'shape',
      'shape',
      'text',
    ]);
    expect(slide.steps[5].values).toMatchObject({
      text: 'Title of a',
      align: 'left',
      font: 'serif',
      weight: 300,
    });
  });

  it('starts and ends with title slides, and a backdrop behind every photo', () => {
    const settings = normalizeSlideshowSettings({
      intro: {
        color: '#202020',
        text: 'Our trip',
        textColor: '#ffffff',
        font: 'g:Inter',
        tracking: 30,
      },
      ending: { color: '#000000', text: '' },
      backdrop: { photo: 'paper', opacity: 40 },
    });
    const slides = slideshowSlides(settings, [photo('a'), photo('b')]);
    expect(slides.map((slide) => slide.photo)).toEqual([null, 0, 1, null]);
    expect(slides[0].background).toBe('#202020');
    expect(slides[0].steps[0].values).toMatchObject({
      text: 'Our trip',
      align: 'center',
      font: 'g:Inter',
      letterSpacing: 30,
      color: '#ffffff',
    });
    expect(slides[3].steps).toEqual([]);
    expect(slides[1].steps[0].values).toMatchObject({
      photos: ['paper'],
      fit: 'cover',
      opacity: 40,
    });
  });

  it('has templates, made whole, and keeps numbers in range', () => {
    for (const each of SLIDESHOW_TEMPLATES) {
      expect(normalizeSlideshowSettings(each.settings)).toEqual(each.settings);
    }
    const odd = normalizeSlideshowSettings({
      size: { width: 99999, height: 2 },
      slide: -1,
      fps: 500,
      format: 'gif',
    });
    expect(odd.size).toEqual({ width: 16384, height: 16 });
    // 8K is a size a slideshow may have (it was cut to 4K).
    expect(
      normalizeSlideshowSettings({ size: { width: 7680, height: 4320 } }).size,
    ).toEqual({ width: 7680, height: 4320 });
    expect(odd.slide).toBe(0.1);
    expect(odd.fps).toBe(60);
    expect(odd.format).toBe('video');
    expect(slideshowSlides(DEFAULT_SLIDESHOW, [])).toEqual([]);
  });
});

describe('a slideshow’s timeline', () => {
  const timing = { slide: 3, fade: 1 };

  it('plays each slide and a fade between each two', () => {
    expect(slideshowLength(timing, 3)).toBe(11);
    expect(slideshowLength(timing, 1)).toBe(3);
    expect(slideshowLength(timing, 0)).toBe(0);
  });

  it('says what shows when, and how far one has faded into the next', () => {
    expect(slideAt(timing, 3, 0)).toEqual({ from: 0, to: null, mix: 0 });
    expect(slideAt(timing, 3, 2.9)).toEqual({ from: 0, to: null, mix: 0 });
    expect(slideAt(timing, 3, 3.5)).toEqual({ from: 0, to: 1, mix: 0.5 });
    expect(slideAt(timing, 3, 4)).toEqual({ from: 1, to: null, mix: 0 });
    // The last holds to the end, and past it.
    expect(slideAt(timing, 3, 10.5)).toEqual({ from: 2, to: null, mix: 0 });
    expect(slideAt(timing, 3, 99)).toEqual({ from: 2, to: null, mix: 0 });
    expect(slideAt({ slide: 2, fade: 0 }, 2, 2.5)).toEqual({
      from: 1,
      to: null,
      mix: 0,
    });
  });
  it('fits the slides to the music when asked', () => {
    const music = normalizeSlideshowSettings({
      fitToMusic: true,
      fade: 1,
      musicVolume: 140,
    });
    expect(music.musicVolume).toBe(100);
    // Four slides and three fades in 33 seconds: 7.5 seconds a slide.
    const fitted = fittedToMusic(music, 4, 33);
    expect(fitted.slide).toBe(7.5);
    expect(slideshowLength(fitted, 4)).toBe(33);
    // As long as a slide may be, and as they were when it is off.
    expect(fittedToMusic(music, 1, 600).slide).toBe(600);
    expect(fittedToMusic(music, 1, 40_000).slide).toBe(36_000);
    expect(fittedToMusic(DEFAULT_SLIDESHOW, 4, 33)).toBe(DEFAULT_SLIDESHOW);
  });
});
