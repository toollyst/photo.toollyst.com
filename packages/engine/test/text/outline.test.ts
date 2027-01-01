import { describe, expect, it } from 'vitest';

import { pathExtent } from '../../src/core/path/vector-path';
import { hasTextEffects, withTextEffects } from '../../src/layers/text/effects';
import {
  glyphInk,
  isOutlinable,
  isOutlineProblem,
  type OutlineFace,
  snapLettersOf,
  type TextOutline,
  textOutline,
  topToBaseline,
} from '../../src/layers/text/outline';
import {
  fontsourceCss,
  parseFaceRules,
  parseUnicodeRange,
  rulesFor,
} from '../../src/layers/text/outline-fonts';
import { svgIds, vectorMarkup } from '../../src/svg/vectors';
import { standInFont } from './stand-in-font';

const font = standInFont({ H: 600, i: 300 });
const FACES: OutlineFace[] = [{ font, ranges: null }];
const IMAGE = { width: 1000, height: 500 };

/** A text layer's props: free in a box, wrapped at 10% of the short side (50 px). */
const text = (more: Record<string, unknown> = {}) => ({
  text: 'HH',
  font: 'g:Inter',
  weight: 400,
  size: 10,
  color: '#ff0000',
  uppercase: false,
  align: 'left',
  lineHeight: 1.2,
  letterSpacing: 0,
  position: 'free',
  placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.5, rotation: 0 },
  fit: 'wrap',
  margin: 5,
  outline: 'transparent',
  outlineWidth: 12,
  shadow: false,
  background: 'transparent',
  repeat: false,
  angle: -30,
  gap: 80,
  ...more,
});

const outlineOf = (props: Record<string, unknown>) => {
  const made = textOutline(props, IMAGE, FACES);
  if (isOutlineProblem(made)) throw new Error(made.problem);
  return made;
};

/** The outline's extent in the image, for an upright one. */
const placed = (made: TextOutline) => {
  const extent = pathExtent(made.path);
  return {
    left: made.cx + extent.x,
    top: made.cy + extent.y,
    right: made.cx + extent.x + extent.width,
    bottom: made.cy + extent.y + extent.height,
  };
};

describe('text outlines', () => {
  it('have a font mixed in on the same lines: no line opens for it', () => {
    const own: OutlineFace[] = [
      { font: standInFont({ H: 600, i: 300, 글: 900 }), ranges: null },
    ];
    const other: OutlineFace[] = [
      { font: standInFont({ H: 500, i: 200 }), ranges: null },
    ];
    /** Where each letter stands: its left, its foot, how wide and tall. */
    const made = (more: Record<string, unknown>) => {
      const outline = textOutline(
        text({ text: '글H\n글i', ...more }),
        IMAGE,
        own,
        undefined,
        ({ font: of }) => (of === 'g:Lora' ? other : own),
      );
      if (isOutlineProblem(outline)) throw new Error(outline.problem);
      return outline.path.map((part) => {
        const { x, y, width, height } = pathExtent([part]);
        return { x, foot: y + height, width, height };
      });
    };
    const plain = made({});
    const mixed = made({ mix: 'latin "g:Lora" size 150' });
    expect(mixed).toHaveLength(4);
    for (const at of [0, 1, 2, 3]) {
      // Every foot where it was, the next line's too.
      expect(mixed[at].foot).toBeCloseTo(plain[at].foot, 4);
    }
    expect(mixed[0]).toEqual(plain[0]);
    expect(mixed[1].height).toBeCloseTo(plain[1].height * 1.5, 4);
    const raised = made({ mix: 'latin "g:Lora" rise 10' });
    expect(raised[1].foot).toBeCloseTo(plain[1].foot - 5, 4);
  });

  it('sets each letter where the worker draws it', () => {
    const made = outlineOf(text());
    // Two letters, one box each.
    expect(made.path).toHaveLength(2);
    expect(made.px).toBe(50);
    // The box's left edge at 100 px, the em's top 40 px above the baseline
    // (ascent 800 of an em of 1000 with descent 200), letters 700 units tall.
    const at = placed(made);
    expect(at.left).toBeCloseTo(100 + 5, 6);
    expect(at.right).toBeCloseTo(100 + 30 + 25, 6);
    expect(at.top).toBeCloseTo(50 + 40 - 35, 6);
    expect(at.bottom).toBeCloseTo(50 + 40, 6);
  });

  it('says where its letters begin and end, and how high its lines are, to line up with', () => {
    const tall = standInFont({ H: 600, i: 300, x: 500 });
    const made = textOutline(text({ text: 'HH\nHH' }), IMAGE, [
      { font: tall, ranges: null },
    ]);
    if (isOutlineProblem(made)) throw new Error(made.problem);
    const letters = snapLettersOf(made);
    expect(letters?.x.map(Math.round)).toEqual([105, 155]);
    // Two lines, each with its baseline (90, 150) and how high letters go.
    expect(letters?.y).toContainEqual(expect.closeTo(90, 6));
    expect(letters?.y).toContainEqual(expect.closeTo(150, 6));
    expect(letters?.y).toContainEqual(expect.closeTo(55, 6));
    expect(
      snapLettersOf(
        outlineOf(
          text({
            placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.5, rotation: 9 },
          }),
        ),
      ),
    ).toBeNull();
  });

  it('closes every letter’s outline, as a font’s contours are', () => {
    // opentype.js’s getPath leaves the closing Z out; a letter is still a
    // closed shape (Pathfinder and holes need it).
    const made = outlineOf(text({ text: 'Hi' }));
    expect(made.path.length).toBe(2);
    for (const subpath of made.path) {
      expect(subpath.closed).toBe(true);
      // Its start is not repeated at the end.
      expect(subpath.points.length).toBe(4);
    }
  });

  it('lines up by align, with letter spacing', () => {
    const right = placed(outlineOf(text({ align: 'right' })));
    expect(right.right).toBeCloseTo(900 - 5, 6);
    const spaced = placed(outlineOf(text({ letterSpacing: 20 })));
    // 10 px more after each letter: the second starts 10 px later.
    expect(spaced.right).toBeCloseTo(100 + 30 + 10 + 25, 6);
    const centred = placed(outlineOf(text({ align: 'center' })));
    expect((centred.left + centred.right) / 2).toBeCloseTo(500, 6);
  });

  it('breaks lines where a wrapped box does', () => {
    const narrow = outlineOf(
      text({
        text: 'HH HH',
        placement: { x: 0.1, y: 0.1, width: 0.08, height: 0.5, rotation: 0 },
      }),
    );
    const at = placed(narrow);
    // Two lines, 60 px apart (1.2 × 50).
    expect(at.bottom - at.top).toBeCloseTo(60 + 35, 6);
  });

  it('fills its box when not wrapped, and turns with it', () => {
    const made = outlineOf(
      text({
        fit: 'fill',
        placement: { x: 0, y: 0, width: 0.6, height: 0.4, rotation: 30 },
      }),
    );
    expect(made.angle).toBeCloseTo(Math.PI / 6, 9);
    expect(made.cx).toBe(300);
    expect(made.cy).toBe(100);
    // 'HH' is 1.2 em wide by 1 em tall: the box's height sets the size.
    expect(made.px).toBeCloseTo(200, 6);
  });

  it('says when it can’t outline', () => {
    // A device font outlines from the installed face it draws with, when the device has it.
    expect(isOutlinable(text({ font: 'sans' }))).toBe(true);
    // A font file the photo holds is read as a Google font's is.
    expect(isOutlinable(text({ font: 'a:face' }))).toBe(true);
    // So is a font installed on the device, read from it by name.
    expect(isOutlinable(text({ font: 'l:Avenir-Book' }))).toBe(true);
    expect(isOutlinable(text({ repeat: true }))).toBe(false);
    expect(isOutlinable(text({ text: '  ' }))).toBe(false);
    // Outlines are only turned: a mirrored or slanted box draws as a picture.
    const box = { x: 0.1, y: 0.1, width: 0.8, height: 0.5, rotation: 20 };
    expect(isOutlinable(text({ placement: box }))).toBe(true);
    expect(isOutlinable(text({ placement: { ...box, skewX: 15 } }))).toBe(
      false,
    );
    expect(isOutlinable(text({ placement: { ...box, flipX: true } }))).toBe(
      false,
    );
    expect(textOutline(text({ repeat: true }), IMAGE, FACES)).toEqual({
      problem: 'not-outlinable',
    });
    expect(textOutline(text({ text: 'Hx' }), IMAGE, FACES)).toEqual({
      problem: 'missing-letter',
      letter: 'x',
    });
  });

  it('takes each letter from the file that has it', () => {
    const other = standInFont({ x: 1000 });
    const made = textOutline(text({ text: 'Hx' }), IMAGE, [
      { font, ranges: [[0x48, 0x48]] },
      { font: other, ranges: [[0x78, 0x78]] },
    ]);
    expect(isOutlineProblem(made)).toBe(false);
    const at = placed(made as TextOutline);
    expect(at.right).toBeCloseTo(100 + 30 + 45, 6);
  });

  it('puts the baseline where Chromium puts it below `top`', () => {
    expect(topToBaseline(font, 100)).toBeCloseTo(80, 9);
  });

  it('reads how far a letter reaches above the baseline from its outline', () => {
    // The stand-in's letters are 700 units tall: a capital's height.
    expect(glyphInk(font, 'H', 100)?.top).toBeCloseTo(70, 9);
  });
});

describe('text outlines past lines', () => {
  it('turns a sideways run in vertical type', () => {
    const made = outlineOf(text({ orientation: 'vertical', text: 'H' }));
    const at = placed(made);
    // Lying on its side: 700 units tall across, its 400 wide down the column.
    expect(at.right - at.left).toBeCloseTo(35, 6);
    expect(at.bottom - at.top).toBeCloseTo(20, 6);
    // From the top of the box, in the rightmost column (its em centered there).
    expect(at.top).toBeCloseTo(50 + 5, 6);
    expect(at.right).toBeLessThanOrEqual(900 + 1e-6);
  });

  it('sets letters along a path, each turned with it', () => {
    const up = [
      {
        closed: false,
        points: [
          { x: 0, y: 1 },
          { x: 0, y: 0 },
        ],
      },
    ];
    const made = outlineOf(text({ path: up }));
    const at = placed(made);
    // Up the box's left side: letters 700 units tall lie to its left.
    expect(at.right).toBeCloseTo(100, 6);
    expect(at.left).toBeCloseTo(100 - 35, 6);
    // From the bottom: two letters, 30 px each, the first 5 px in.
    expect(at.bottom).toBeCloseTo(300 - 5, 6);
    expect(at.top).toBeCloseTo(300 - 60 + 5, 6);
  });

  it('bends warped letters, and their box behind into a shape', () => {
    const flat = placed(
      outlineOf(text({ fit: 'fill', background: '#000000' })),
    );
    const bent = outlineOf(
      text({
        fit: 'fill',
        warp: 'arc',
        warpBend: 80,
        background: '#000000',
      }),
    );
    const at = placed(bent);
    // An arc keeps its middle where it was and brings its ends down.
    expect(at.bottom).toBeGreaterThan(flat.bottom + 1);
    expect(bent.background).toBeNull();
    expect(bent.backgroundPath?.length).toBe(1);
    expect(bent.backgroundPath?.[0].closed).toBe(true);
    // Its curves are kept: bent into pieces, not points.
    expect(bent.path.some((subpath) => subpath.points.some((p) => p.out))).toBe(
      true,
    );
  });
});

describe('outline font files', () => {
  const CSS = `
/* inter-latin-700-normal */
@font-face {
  font-family: 'Inter';
  font-weight: 700;
  src: url(./files/inter-latin-700-normal.woff2) format('woff2'), url(./files/inter-latin-700-normal.woff) format('woff');
  unicode-range: U+0000-00FF,U+0131,U+2000-206F;
}
@font-face {
  font-family: 'Inter';
  src: url(./files/inter-greek-700-normal.woff2) format('woff2'), url(./files/inter-greek-700-normal.woff) format('woff');
  unicode-range: U+0370-03FF;
}
@font-face {
  font-family: 'Only2';
  src: url(./files/x.woff2) format('woff2');
}`;
  const base = fontsourceCss('Inter', 700);

  it('asks Fontsource for the family and weight, at a pinned version', () => {
    expect(base).toBe(
      'https://cdn.jsdelivr.net/npm/@fontsource/inter@5.3.0/700.css',
    );
    expect(fontsourceCss('Noto Sans KR', 400)).toContain(
      '/@fontsource/noto-sans-kr@5.3.0/400.css',
    );
  });

  it('reads the WOFF file and letters of each face', () => {
    const rules = parseFaceRules(CSS, base);
    expect(rules).toEqual([
      {
        url: 'https://cdn.jsdelivr.net/npm/@fontsource/inter@5.3.0/files/inter-latin-700-normal.woff',
        ranges: [
          [0, 0xff],
          [0x131, 0x131],
          [0x2000, 0x206f],
        ],
      },
      {
        url: 'https://cdn.jsdelivr.net/npm/@fontsource/inter@5.3.0/files/inter-greek-700-normal.woff',
        ranges: [[0x370, 0x3ff]],
      },
    ]);
    expect(rulesFor(rules, 'Hi')).toHaveLength(1);
    expect(rulesFor(rules, 'Hi λ')).toHaveLength(2);
    expect(parseUnicodeRange('U+4??')).toEqual([[0x400, 0x4ff]]);
  });

  // RT-54: the files can't be pinned by hash (any Google family, each in
  // many letter ranges), so they come only from the pinned package.
  it('takes no face from outside the family’s pinned package', () => {
    const css = `
@font-face { src: url(https://elsewhere.example/x.woff) format('woff'); }
@font-face { src: url(../../inter@5.2.0/files/old.woff) format('woff'); }
@font-face { src: url(./files/ok.woff) format('woff'); }`;
    expect(parseFaceRules(css, base).map((rule) => rule.url)).toEqual([
      'https://cdn.jsdelivr.net/npm/@fontsource/inter@5.3.0/files/ok.woff',
    ]);
  });
});

describe('text in SVG', () => {
  it('writes the letters as a path, the outline under them and the shadow straight down', () => {
    const props = text({
      outline: '#000000',
      background: '#00ff00',
      shadow: true,
      placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.5, rotation: 90 },
    });
    const made = outlineOf(props);
    const svg = vectorMarkup('text', props, IMAGE, svgIds(), made) ?? '';
    expect(svg).toContain('fill="#ff0000"');
    expect(svg).toContain('stroke="#000000"');
    expect(svg).toContain('fill="#00ff00"');
    // The background and outline come before the letters.
    expect(svg.indexOf('#00ff00')).toBeLessThan(
      svg.indexOf('stroke="#000000"'),
    );
    expect(svg.indexOf('stroke="#000000"')).toBeLessThan(
      svg.indexOf('fill="#ff0000"'),
    );
    // The shadow's group is not turned; the letters inside it are.
    expect(svg).toMatch(
      /<g filter="url\(#shadow1\)"><g transform="translate\(500 175\) rotate\(90\)">/,
    );
    expect(vectorMarkup('text', props, IMAGE, svgIds())).toBeNull();
  });
});

describe('styled text outlines', () => {
  it('outlines each color apart, with its underline, from each font’s files', () => {
    const other = standInFont({ H: 900, i: 300 });
    const made = textOutline(
      text({
        text: 'Hi',
        runs: [
          {
            start: 1,
            end: 2,
            color: '#0000ff',
            font: 'g:Roboto',
            underline: true,
          },
        ],
      }),
      IMAGE,
      FACES,
      undefined,
      (style) =>
        style.font === 'g:Roboto' ? [{ font: other, ranges: null }] : null,
    );
    if (isOutlineProblem(made)) throw new Error(made.problem);
    expect(made.parts?.map((part) => part.color)).toEqual([
      '#ff0000',
      '#0000ff',
    ]);
    // "H" alone in red; "i" and its underline in blue.
    expect(made.parts?.[0].path).toHaveLength(1);
    expect(made.parts?.[1].path).toHaveLength(2);
    expect(made.path).toHaveLength(3);
    const bar = pathExtent([made.parts?.[1].path[1] ?? made.path[0]]);
    // Under the baseline (40 px below the line's top), as wide as the "i" (15 px).
    expect(bar.width).toBeCloseTo(15, 6);
    expect(bar.y).toBeGreaterThan(-125 + 40);
  });

  it('is outlinable with ranges in a device font or a Google font', () => {
    expect(
      isOutlinable(text({ runs: [{ start: 0, end: 1, font: 'serif' }] })),
    ).toBe(true);
    expect(
      isOutlinable(text({ runs: [{ start: 0, end: 1, font: 'nope' }] })),
    ).toBe(false);
    expect(
      isOutlinable(text({ runs: [{ start: 0, end: 1, font: 'g:Lora' }] })),
    ).toBe(true);
  });
});

describe('live effects on text', () => {
  const offset = [
    { type: 'offset', amount: 2, join: 'miter', miterLimit: 4 },
  ] as unknown[];

  it('are asked for unless tiled or none', () => {
    expect(hasTextEffects(text({ effects: offset }))).toBe(true);
    expect(hasTextEffects(text({ effects: [] }))).toBe(false);
    expect(hasTextEffects(text({ effects: offset, repeat: true }))).toBe(false);
  });

  it('change the letters’ outline, as a shape’s: offset grows it by its amount', () => {
    const plain = outlineOf(text());
    const props = text({ effects: offset });
    const grown = withTextEffects(outlineOf(props), props, IMAGE);
    const before = pathExtent(plain.path);
    const after = pathExtent(grown.path);
    // 2% of the shorter side (500 px) is 10 px on every side.
    expect(after.width).toBeCloseTo(before.width + 20, 0);
    expect(after.height).toBeCloseTo(before.height + 20, 0);
    expect(grown.cx).toBe(plain.cx);
    // Without effects, the outline as it is.
    expect(withTextEffects(plain, text(), IMAGE)).toBe(plain);
  });
});
