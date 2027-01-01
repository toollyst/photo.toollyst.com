import { describe, expect, it } from 'vitest';
import { cmykProfile } from '../../src/color/ink';
import { pdfxFor } from '../../src/color/pdfx';
import type { SpotInks } from '../../src/color/spots';
import type { VectorMark } from '../../src/layers/vector';
import { PdfPathWriter } from '../../src/pdf/path-writer';
import { PdfVectors, pdfWrites } from '../../src/pdf/vectors';
import {
  pageUnit,
  pdfImage,
  pdfRgb,
  pdfText,
  photoPageScale,
  rgbaPlanes,
  writeCmykPdf,
  writePdf,
} from '../../src/render/export/pdf-file';
import {
  type DrawnPart,
  type LayerDrawing,
  layerDrawing,
} from '../../src/vector/drawing';

const IMAGE = { width: 200, height: 100 };

const drawn = (kind: string, props: Record<string, unknown>) => {
  const layer = layerDrawing(kind, props, IMAGE);
  if (!layer) throw new Error(`no drawing of ${kind}`);
  return layer;
};

const one = (
  layer: LayerDrawing,
  more: Partial<DrawnPart> = {},
): DrawnPart => ({
  layers: [layer],
  board: null,
  ...more,
});

/** Every object of a file, by number, as text (streams are text here). */
async function objects(blob: Blob) {
  const text = new TextDecoder('latin1').decode(await blob.arrayBuffer());
  const found = new Map<number, string>();
  for (const match of text.matchAll(/(\d+) 0 obj\n([\s\S]*?)endobj\n/g)) {
    found.set(Number(match[1]), match[2]);
  }
  return { text, found };
}

/** Checks the cross-reference table points at every object it lists. */
async function expectWellFormed(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const text = new TextDecoder('latin1').decode(bytes);
  expect(text).toMatch(/^%PDF-1\.[46]\n/);
  expect(text.endsWith('%%EOF\n')).toBe(true);
  const xref = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)?.[1]);
  expect(text.slice(xref, xref + 5)).toBe('xref\n');
  const [, first, count] = /^xref\n(\d+) (\d+)\n/.exec(text.slice(xref)) ?? [];
  expect(Number(first)).toBe(0);
  const size = Number(/\/Size (\d+)/.exec(text.slice(xref))?.[1]);
  expect(Number(count)).toBe(size);
  const entries = text
    .slice(xref)
    .split('\n')
    .slice(2, 2 + size);
  expect(entries[0]).toBe('0000000000 65535 f ');
  for (let id = 1; id < size; id++) {
    const offset = Number(entries[id].slice(0, 10));
    expect(entries[id].endsWith(' 00000 n ')).toBe(true);
    // latin1 decoding keeps one character per byte.
    expect(text.slice(offset, offset + `${id} 0 obj`.length)).toBe(
      `${id} 0 obj`,
    );
  }
  // Every stream is as long as it says.
  for (const match of text.matchAll(
    /\/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g,
  )) {
    expect(match[2].length).toBe(Number(match[1]));
  }
  const root = Number(/\/Root (\d+) 0 R/.exec(text)?.[1]);
  expect(text).toContain(`${root} 0 obj\n<< /Type /Catalog`);
  return size;
}

describe('pdf path writer', () => {
  it('writes each call a canvas path takes as its operator', () => {
    const writer = new PdfPathWriter();
    writer.moveTo(1, 2);
    writer.lineTo(3.456, 4);
    writer.bezierCurveTo(1, 1, 2, 2, 3, 3);
    writer.closePath();
    expect(writer.ops).toBe('1 2 m\n3.46 4 l\n1 1 2 2 3 3 c\nh');
    expect(writer.bounds).toEqual({ left: 1, top: 1, right: 3.456, bottom: 4 });
  });

  it('rounds a corner with curves, as canvas arcTo does', () => {
    const writer = new PdfPathWriter();
    writer.moveTo(0, 0);
    writer.arcTo(10, 0, 10, 10, 2);
    const ops = writer.ops.split('\n');
    expect(ops[1]).toBe('8 0 l');
    expect(ops.at(-1)).toMatch(/ 10 2 c$/);
  });

  it('draws a whole ellipse as four curves, closed', () => {
    const writer = new PdfPathWriter();
    writer.ellipse(0, 0, 10, 5, 0, 0, Math.PI * 2);
    const ops = writer.ops.split('\n');
    expect(ops[0]).toBe('10 0 m');
    expect(ops.filter((op) => op.endsWith(' c'))).toHaveLength(4);
    expect(ops.at(-1)).toBe('h');
  });

  it('writes a round rectangle as lines and corner curves', () => {
    const writer = new PdfPathWriter();
    writer.roundRect(0, 0, 20, 10, 2);
    const ops = writer.ops.split('\n');
    expect(ops[0]).toBe('2 0 m');
    expect(ops.filter((op) => op.endsWith(' c'))).toHaveLength(4);
    expect(ops.at(-1)).toBe('h');
  });

  it('starts again where a closed path began, as canvas does', () => {
    const writer = new PdfPathWriter();
    writer.lineTo(5, 5);
    writer.lineTo(6, 5);
    writer.closePath();
    writer.lineTo(9, 9);
    expect(writer.ops).toBe('5 5 m\n6 5 l\nh\n5 5 m\n9 9 l');
  });
});

describe('pdf vector content', () => {
  it('writes a shape in its turned box, filled and outlined', () => {
    const vectors = new PdfVectors();
    const content = vectors.part(
      one(
        drawn('shape', {
          shape: 'rect',
          placement: {
            x: 0.25,
            y: 0.25,
            width: 0.5,
            height: 0.5,
            rotation: 90,
          },
          fill: '#ff0000',
          strokeWidth: 2,
        }),
      ),
      IMAGE,
    );
    // Turned a quarter about the box's middle (100, 50).
    expect(content).toContain('q 0 1 -1 0 100 50 cm');
    // Round corners and, new shapes, round ends.
    expect(content).toContain('q 1 0 0 rg 2 w 1 j 1 J [] 0 d 0 0 0 RG');
    expect(content).toContain(
      '-50 -25 m\n50 -25 l\n50 25 l\n-50 25 l\n-50 -25 l\nh\nB Q',
    );
  });

  it('writes dashes, dots and an opacity group', async () => {
    const vectors = new PdfVectors();
    const dashed = vectors.part(
      one(drawn('shape', { shape: 'line', strokeWidth: 2, dash: 'dashed' })),
      IMAGE,
    );
    expect(dashed).toContain('2 w 0 j 1 J [6 4] 0 d');
    expect(dashed).toContain('S Q');
    const dotted = vectors.part(
      one(
        drawn('path', {
          strokeWidth: 1,
          dash: 'dotted',
          fill: 'transparent',
          opacity: 50,
        }),
      ),
      IMAGE,
    );
    // At half opacity, as one group.
    expect(dotted).toMatch(/^q \/GS\d+ gs \/X\d+ Do Q$/);
    const { found } = await objects(vectors.page(IMAGE, [dotted]));
    const states = [...found.values()].filter((body) =>
      body.includes('/Type /ExtGState'),
    );
    expect(states.some((body) => body.includes('/ca 0.5 /CA 0.5'))).toBe(true);
    const forms = [...found.values()].filter((body) =>
      body.includes('/Subtype /Form'),
    );
    expect(forms[0]).toContain('/BBox [0 0 200 100]');
    expect(forms[0]).toContain('/Group << /S /Transparency >>');
    // Dots: near-zero dashes with round caps.
    expect(forms[0]).toContain('1 J [0.001 2] 0 d');
  });

  it('writes ends, sharp corners with their limit and dashes of one’s own', () => {
    const content = new PdfVectors().part(
      one(
        drawn('shape', {
          shape: 'star',
          strokeWidth: 2,
          join: 'miter',
          miterLimit: 4,
          cap: 'square',
          dash: 'custom',
          dash1: 3,
          gap1: 1,
          dash2: 0,
          gap2: 2,
        }),
      ),
      IMAGE,
    );
    // Lengths in % of the shorter side (100): a dash of 0 is a dot, round.
    expect(content).toContain('2 w 0 j 4 M 1 J [3 1 0.001 2] 0 d');
    const beveled = new PdfVectors().part(
      one(drawn('path', { strokeWidth: 1, join: 'bevel', cap: 'butt' })),
      IMAGE,
    );
    expect(beveled).toContain('1 w 2 j 0 J [] 0 d');
  });

  it('strokes inside a shape clipped to it, outside through a soft mask', async () => {
    const vectors = new PdfVectors();
    const inside = vectors.part(
      one(
        drawn('shape', {
          shape: 'ellipse',
          fill: '#ff0000',
          strokeWidth: 2,
          strokeAlign: 'inside',
        }),
      ),
      IMAGE,
    );
    // Filled alone, then the stroke twice as wide inside the clip.
    expect(inside).toMatch(/\nf Q\nq\n[\s\S]*\nW n 4 w 1 j 1 J/);
    const outside = vectors.part(
      one(
        drawn('path', {
          fill: 'transparent',
          strokeWidth: 2,
          strokeAlign: 'outside',
        }),
      ),
      IMAGE,
    );
    expect(outside).toMatch(/^q \/GS\d+ gs 4 w 1 j 1 J/m);
    const { found } = await objects(vectors.page(IMAGE, [outside]));
    const masks = [...found.values()].filter((body) =>
      body.includes('/S /Luminosity'),
    );
    expect(masks).toHaveLength(1);
    const form = [...found.values()].find(
      (body) => body.includes('/CS /DeviceGray') && body.includes('0 g'),
    );
    // All white but the shape: its fill hides the stroke there.
    expect(form).toMatch(/1 g [-\d. ]+ re f 0 g/);
  });

  it('draws arrowheads in the line’s color, past its ends', () => {
    const content = new PdfVectors().part(
      one(
        drawn('shape', {
          shape: 'line',
          placement: { x: 0.25, y: 0.5, width: 0.5, height: 0.1, rotation: 0 },
          strokeWidth: 2,
          stroke: '#0000ff',
          cap: 'butt',
          arrowEnd: 'triangle',
        }),
      ),
      IMAGE,
    );
    // The line from -50 to 50, then a triangle from its end out to 56.
    expect(content).toContain('-50 0 m\n50 0 l\nS Q');
    expect(content).toContain(
      'q 0 0 1 rg\n56 0 m\n50 3 l\n50 -3 l\n56 0 l\nh\nf Q',
    );
  });

  it('paints gradients as shadings in the path, fading through a soft mask', async () => {
    const vectors = new PdfVectors();
    const linear = vectors.part(
      one(
        drawn('shape', {
          shape: 'rect',
          fillStyle: 'gradient',
          fill: '#ffffff',
          fillEnd: '#000000',
          fillAngle: 0,
          placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
        }),
      ),
      IMAGE,
    );
    expect(linear).toMatch(/h\nW n \/Sh\d+ sh Q/);
    const radial = vectors.part(
      one(
        drawn('shape', {
          shape: 'rect',
          fillStyle: 'radial',
          fill: '#ffffff',
          fillEnd: 'transparent',
          placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
        }),
      ),
      IMAGE,
    );
    // The fade's mask, then a circle stretched to the box's sides.
    expect(radial).toMatch(/W n \/GS\d+ gs 50 0 0 25 0 0 cm \/Sh\d+ sh Q/);
    const { found } = await objects(vectors.page(IMAGE, [linear, radial]));
    const bodies = [...found.values()];
    expect(
      bodies.some((body) =>
        body.includes(
          '/ShadingType 2 /Coords [-50 0 50 0] /ColorSpace /DeviceRGB /Function << /FunctionType 2 /Domain [0 1] /C0 [1 1 1] /C1 [0 0 0] /N 1 >> /Extend [true true]',
        ),
      ),
    ).toBe(true);
    expect(
      bodies.some((body) =>
        body.includes(
          '/ShadingType 3 /Coords [0 0 0 0 0 1] /ColorSpace /DeviceGray /Function << /FunctionType 2 /Domain [0 1] /C0 [1] /C1 [0]',
        ),
      ),
    ).toBe(true);
    expect(bodies.some((body) => body.includes('/S /Luminosity /G'))).toBe(
      true,
    );
    const mask = bodies.find((body) => body.includes('/CS /DeviceGray'));
    expect(mask).toContain('/BBox [-50 -25 50 25]');
  });

  it('stitches a gradient of more colors from one piece between each two', async () => {
    const vectors = new PdfVectors();
    const part = vectors.part(
      one(
        drawn('shape', {
          shape: 'rect',
          fillStyle: 'gradient',
          fill: '#ff0000',
          fillEnd: '#0000ff',
          fillStops: [
            { at: 50, color: '#00ff00' },
            // At one place with the stop before: the color changes at once.
            { at: 50, color: '#ffffff' },
            { at: 25, color: 'transparent' },
          ],
          fillAngle: 0,
        }),
      ),
      IMAGE,
    );
    const { found } = await objects(vectors.page(IMAGE, [part]));
    const bodies = [...found.values()];
    const piece = (c0: string, c1: string) =>
      `<< /FunctionType 2 /Domain [0 1] /C0 [${c0}] /C1 [${c1}] /N 1 >>`;
    // The see-through stop takes red on its way in and green on its way out.
    expect(
      bodies.some((body) =>
        body.includes(
          `/ColorSpace /DeviceRGB /Function << /FunctionType 3 /Domain [0 1] /Functions [${[
            piece('1 0 0', '1 0 0'),
            piece('0 1 0', '0 1 0'),
            piece('1 1 1', '0 0 1'),
          ].join(' ')}] /Bounds [0.25 0.5] /Encode [0 1 0 1 0 1] >>`,
        ),
      ),
    ).toBe(true);
    // How much shows, through the soft mask.
    expect(
      bodies.some((body) =>
        body.includes(
          `/ColorSpace /DeviceGray /Function << /FunctionType 3 /Domain [0 1] /Functions [${[
            piece('1', '0'),
            piece('0', '1'),
            piece('1', '1'),
          ].join(' ')}] /Bounds [0.25 0.5] /Encode [0 1 0 1 0 1] >>`,
        ),
      ),
    ).toBe(true);
  });

  it('clips by a vector mask, and by layers through a soft mask of their alpha', async () => {
    const vectors = new PdfVectors();
    const shape = drawn('shape', { shape: 'ellipse' });
    const byPath = vectors.part(
      one(shape, {
        clip: {
          type: 'path',
          path: [
            {
              closed: true,
              points: [
                { x: 0, y: 0 },
                { x: 0.5, y: 0 },
                { x: 0.5, y: 1 },
              ],
            },
          ],
        },
      }),
      IMAGE,
    );
    // In picture pixels.
    expect(byPath).toMatch(/^q\n0 0 m\n100 0 l\n100 100 l\n0 0 l\nh\nW n\n/);
    const byLayers = vectors.part(
      one(shape, {
        clip: {
          type: 'layers',
          opacity: 100,
          layers: [drawn('shape', { shape: 'rect' })],
        },
      }),
      IMAGE,
    );
    expect(byLayers).toMatch(/^q \/GS\d+ gs\n/);
    const { found } = await objects(vectors.page(IMAGE, [byPath, byLayers]));
    expect(
      [...found.values()].some((body) => body.includes('/S /Alpha /G')),
    ).toBe(true);
  });

  it('leaves a part with a shadow to a picture: PDF cannot blur', () => {
    const shadowed: VectorMark = {
      trace: (to) => to.roundRect(0, 0, 10, 10, 0),
      fill: { type: 'color', color: '#000000' },
      shadow: { offsetX: 0, offsetY: 2, blur: 4, color: '#000000', alpha: 1 },
    };
    const part = one({
      opacity: 100,
      drawing: { place: null, marks: [shadowed] },
    });
    expect(pdfWrites(part)).toBe(false);
    expect(pdfWrites(one(drawn('shape', {})))).toBe(true);
  });

  it('places a picture over its box, rows top down', () => {
    const vectors = new PdfVectors();
    const id = pdfImage(vectors.file, {
      width: 2,
      height: 1,
      filter: 'FlateDecode',
      colorSpace: 'DeviceRGB',
      bytes: new Uint8Array(6),
    });
    expect(vectors.picture(id, { x: 10, y: 20, width: 30, height: 40 })).toBe(
      `q 30 0 0 -40 10 60 cm /X${id} Do Q`,
    );
  });

  it('reads colors, and nothing for transparent', () => {
    expect(pdfRgb('#ff8000')).toBe('1 0.502 0');
    expect(pdfRgb('transparent')).toBeNull();
  });
});

describe('pdf appearance', () => {
  const box = {
    shape: 'rect',
    placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
    fill: '#ffffff',
  };

  it('writes an entry as a group at its opacity and blend, moved', async () => {
    const vectors = new PdfVectors();
    const content = vectors.part(
      one(
        drawn('shape', {
          ...box,
          appearance: [
            {
              type: 'stroke',
              color: '#ff0000',
              width: 4,
              blend: 'multiply',
              opacity: 50,
              x: 2,
            },
          ],
        }),
      ),
      IMAGE,
    );
    // The layer is a group of its own, its marks blending among themselves.
    expect(content).toMatch(/^q \/X\d+ Do Q$/);
    const blob = vectors.page(IMAGE, [content]);
    await expectWellFormed(blob);
    const all = [...(await objects(blob)).found.values()];
    expect(all.some((body) => body.includes('/I true'))).toBe(true);
    expect(
      all.some((body) => body.includes('/ca 0.5 /CA 0.5 /BM /Multiply')),
    ).toBe(true);
    expect(all.some((body) => /1 0 0 1 2 0 cm \/GS\d+ gs/.test(body))).toBe(
      true,
    );
  });

  it('strokes with a gradient through a soft mask of the stroke', async () => {
    const vectors = new PdfVectors();
    const content = vectors.part(
      one(
        drawn('shape', {
          ...box,
          appearance: [
            {
              type: 'stroke',
              paint: 'linear',
              color: '#ff0000',
              end: 'transparent',
              width: 2,
            },
          ],
        }),
      ),
      IMAGE,
    );
    expect(content).toMatch(/q \/GS\d+ gs \/X\d+ Do Q/);
    const blob = vectors.page(IMAGE, [content]);
    await expectWellFormed(blob);
    const all = [...(await objects(blob)).found.values()];
    expect(all.some((body) => body.includes('/S /Alpha'))).toBe(true);
    // The stroke, solid, as the mask.
    expect(all.some((body) => body.includes('0 0 0 RG'))).toBe(true);
    expect(all.some((body) => body.includes('/ShadingType 2'))).toBe(true);
  });
});

describe('pdf file', () => {
  it('splits pixels into colors and, when any shows through, alpha', () => {
    const opaque = rgbaPlanes(new Uint8Array([1, 2, 3, 255, 4, 5, 6, 255]));
    expect([...opaque.rgb]).toEqual([1, 2, 3, 4, 5, 6]);
    expect(opaque.alpha).toBeNull();
    const clear = rgbaPlanes(new Uint8Array([1, 2, 3, 0]));
    expect([...(clear.alpha ?? [])]).toEqual([0]);
  });

  it('writes a vector page whose table points at every object', async () => {
    const vectors = new PdfVectors();
    const picture = vectors.picture(
      pdfImage(vectors.file, {
        width: 1,
        height: 1,
        filter: 'FlateDecode',
        colorSpace: 'DeviceRGB',
        bytes: new Uint8Array(3),
      }),
      { x: 0, y: 0, width: 200, height: 100 },
    );
    const shape = vectors.part(
      one(
        drawn('shape', {
          fillStyle: 'radial',
          fillEnd: 'transparent',
          opacity: 60,
        }),
      ),
      IMAGE,
    );
    const blob = vectors.page(IMAGE, [picture, shape]);
    expect(blob.type).toBe('application/pdf');
    const size = await expectWellFormed(blob);
    const { found, text } = await objects(blob);
    expect(found.size).toBe(size - 1);
    // 96 pixels to the inch, as the pdf output's "Same as photo" page.
    expect(text).toContain('/MediaBox [0 0 150 75]');
    expect(text).toContain('q 0.75 0 0 -0.75 0 75 cm');
  });

  it('writes a page per artboard, each its size, showing its part once drawn', async () => {
    const vectors = new PdfVectors();
    const shape = vectors.part(one(drawn('shape', {})), IMAGE);
    const blob = vectors.page(
      IMAGE,
      [shape],
      [
        { x: 0, y: 0, width: 80, height: 100 },
        { x: 120, y: 20, width: 80, height: 60 },
      ],
    );
    const size = await expectWellFormed(blob);
    const { found, text } = await objects(blob);
    expect(found.size).toBe(size - 1);
    expect(text).toContain('/Count 2');
    expect(text).toContain('/MediaBox [0 0 60 75]');
    expect(text).toContain('/MediaBox [0 0 60 45]');
    // The artwork is one form; the second page moves its rect to the corner.
    const forms = [...found.values()].filter((object) =>
      object.includes('/Subtype /Form /BBox [0 0 200 100]'),
    );
    expect(forms).toHaveLength(1);
    expect(text).toContain('q 0.75 0 0 -0.75 0 45 cm 1 0 0 1 -120 -20 cm');
    expect(text.match(/\/X\d+ Do/g)).toHaveLength(2);
  });

  it('writes PDF/X-4 for a press: its output intent, every color in sRGB, a trim box, the XMP and ids', async () => {
    const press = cmykProfile();
    const vectors = new PdfVectors(
      pdfxFor({}, 'Poster (spring) — 봄', Date.UTC(2026, 9, 20, 9, 30, 5)),
    );
    const picture = vectors.picture(
      pdfImage(vectors.file, {
        width: 1,
        height: 1,
        filter: 'FlateDecode',
        colorSpace: 'DeviceRGB',
        bytes: new Uint8Array(3),
      }),
      { x: 0, y: 0, width: 200, height: 100 },
    );
    const shapes = [
      drawn('shape', { fill: '#ff0000', stroke: '#0000ff', strokeWidth: 2 }),
      drawn('shape', { fillStyle: 'gradient', fillEnd: 'transparent' }),
    ].map((layer) => vectors.part(one(layer), IMAGE));
    const blob = vectors.page(IMAGE, [
      vectors.color(IMAGE, '1 1 1', 1),
      picture,
      ...shapes,
    ]);
    await expectWellFormed(blob);
    const { text } = await objects(blob);
    expect(text.startsWith('%PDF-1.6\n')).toBe(true);
    // No color is the device's: all in sRGB's profile.
    expect(text).not.toMatch(/\/(ColorSpace|CS) \/DeviceRGB/);
    expect(text).not.toMatch(/ (rg|RG)\b/);
    expect(text).toContain('/RGB cs 1 0 0 sc');
    expect(text).toContain('/RGB CS 0 0 1 SC');
    const rgb = /\/RGB \[\/ICCBased (\d+) 0 R\]/.exec(text)?.[1];
    expect(text).toContain(`/ColorSpace [/ICCBased ${rgb} 0 R]`);
    expect(text).toContain(`/CS [/ICCBased ${rgb} 0 R]`);
    expect(text).toContain('/TrimBox [0 0 150 75]');
    // The press as the output intent, its profile in the file.
    const intent = /\/OutputIntents \[(\d+) 0 R\]/.exec(text)?.[1];
    expect(text).toContain(
      `${intent} 0 obj\n<< /Type /OutputIntent /S /GTS_PDFX /OutputConditionIdentifier (Custom) /OutputCondition ${pdfText(press.spec.name)}`,
    );
    expect(text).toMatch(
      /<< \/N 4 \/Alternate \/DeviceCMYK \/Length \d+ >>\nstream\n.{36}acsp/s,
    );
    // Info, XMP and the trailer agree.
    expect(text).toContain('/GTS_PDFXVersion (PDF/X-4)');
    expect(text).toContain('/CreationDate (D:20261020093005Z)');
    expect(text).toContain('/Trapped /False');
    expect(text).toContain(
      '<pdfxid:GTS_PDFXVersion>PDF/X-4</pdfxid:GTS_PDFXVersion>',
    );
    expect(text).toContain(
      '<xmp:CreateDate>2026-10-20T09:30:05Z</xmp:CreateDate>',
    );
    expect(new TextDecoder().decode(await blob.arrayBuffer())).toContain(
      'Poster (spring) — 봄</rdf:li>',
    );
    expect(text).toMatch(/\/Title <FEFF[0-9A-F]+>/);
    expect(text).toMatch(/\/ID \[<([0-9A-F]{32})> <\1>\]/);
    expect(text).toMatch(/\/Info \d+ 0 R/);
  });

  it('trims a PDF/X page its bleed in from its edges', async () => {
    const vectors = new PdfVectors(
      pdfxFor({}, 'Card', Date.UTC(2026, 9, 20), { bleed: 20 }),
    );
    const blob = vectors.page(IMAGE, [vectors.color(IMAGE, '1 1 1', 1)]);
    const { text } = await objects(blob);
    // 20 px at 0.75 points a pixel.
    expect(text).toContain('/TrimBox [15 15 135 60] /BleedBox [0 0 150 75]');
  });

  it('writes PDF/X-1a of a separated picture: CMYK only, nothing see-through, at its ppi', async () => {
    const press = cmykProfile();
    const ink = new Uint8Array(10 * 8 * 4).fill(64);
    const blob = await writeCmykPdf(
      { ink, width: 10, height: 8 },
      300,
      pdfxFor({}, 'Flyer', Date.UTC(2026, 9, 20, 9, 30, 5), {
        version: 'X-1a',
        bleed: 1,
      }),
    );
    await expectWellFormed(blob);
    const { text } = await objects(blob);
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    // 10 × 8 px at 300 ppi: 2.4 × 1.92 points, trimmed a pixel in.
    expect(text).toContain('/MediaBox [0 0 2.4 1.92]');
    expect(text).toContain('/TrimBox [0.24 0.24 2.16 1.68]');
    expect(text).toContain('/ColorSpace /DeviceCMYK');
    expect(text).not.toMatch(/DeviceRGB \/|ICCBased|\/SMask|\/Group/);
    expect(text).toContain('/GTS_PDFXVersion (PDF/X-1a:2003)');
    expect(text).toContain(
      '<pdfxid:GTS_PDFXVersion>PDF/X-1a:2003</pdfxid:GTS_PDFXVersion>',
    );
    expect(text).toContain(`/OutputCondition ${pdfText(press.spec.name)}`);
    // The ink as it was, deflated.
    const stream =
      /\/DeviceCMYK \/BitsPerComponent 8 \/Filter \/FlateDecode \/Length (\d+) >>\nstream\n/.exec(
        text,
      );
    expect(stream).not.toBeNull();
    const at = (stream?.index ?? 0) + (stream?.[0].length ?? 0);
    const bytes = new Uint8Array(await blob.arrayBuffer()).slice(
      at,
      at + Number(stream?.[1]),
    );
    const inflated = new Uint8Array(
      await new Response(
        new Blob([bytes])
          .stream()
          .pipeThrough(new DecompressionStream('deflate')),
      ).arrayBuffer(),
    );
    expect([...inflated]).toEqual([...ink]);
  });

  it('keeps the pdf output well-formed', async () => {
    const blob = writePdf([
      {
        image: {
          jpeg: new Uint8Array([255, 216, 255, 217]),
          width: 1,
          height: 1,
        },
        place: {
          pageWidth: 100,
          pageHeight: 50,
          x: 0,
          y: 0,
          width: 100,
          height: 50,
        },
      },
    ]);
    await expectWellFormed(blob);
    const { text } = await objects(blob);
    expect(text).toContain('/Filter /DCTDecode');
    expect(text).toContain('/Count 1');
  });

  it('says where a page with a bleed is cut, measured from the bottom as PDF does', async () => {
    const blob = writePdf([
      {
        image: {
          jpeg: new Uint8Array([255, 216, 255, 217]),
          width: 1,
          height: 1,
        },
        place: {
          pageWidth: 118,
          pageHeight: 70,
          x: 0,
          y: 0,
          width: 118,
          height: 70,
          trim: { x: 9, y: 6, width: 100, height: 50 },
        },
      },
    ]);
    await expectWellFormed(blob);
    const { text } = await objects(blob);
    expect(text).toContain('/BleedBox [0 0 118 70]');
    expect(text).toContain('/TrimBox [9 14 109 64]');
  });

  it('keeps a page past 200 inches its true size, in a larger unit', async () => {
    // A 300-inch banner: 21,600 points, past the 14,400 a point-unit page holds.
    const blob = writePdf([
      {
        image: {
          jpeg: new Uint8Array([255, 216, 255, 217]),
          width: 1,
          height: 1,
        },
        place: {
          pageWidth: 21600,
          pageHeight: 7200,
          x: 0,
          y: 0,
          width: 21600,
          height: 7200,
        },
      },
    ]);
    await expectWellFormed(blob);
    const { text } = await objects(blob);
    expect(text.startsWith('%PDF-1.6')).toBe(true);
    expect(pageUnit(21600, 7200)).toBe(1.5);
    // 14,400 units of 1.5 points: 21,600 points, 300 inches.
    expect(text).toContain('/MediaBox [0 0 14400 4800] /UserUnit 1.5');
    expect(text).toContain('q 14400 0 0 4800 0 0 cm /Im Do Q');
    // Within 200 inches, the default unit and the old version.
    expect(pageUnit(14400, 100)).toBe(1);
  });

  it('writes a vector page of a huge picture at its size; PDF/X stays within reach and is smaller', async () => {
    // 30,000 px at 72 ppi: 30,000 points (was cut to 14,400).
    expect(photoPageScale(30000, 10000, 72)).toBe(1);
    expect(photoPageScale(30000, 10000, 72, true)).toBeCloseTo(14400 / 30000);
    const big = { width: 30000, height: 10000 };
    const vectors = new PdfVectors(undefined, 72);
    const shape = vectors.part(one(drawn('shape', {})), big);
    const blob = vectors.page(big, [shape]);
    await expectWellFormed(blob);
    const { text } = await objects(blob);
    const unit = pageUnit(30000, 10000);
    expect(text).toContain(
      `/MediaBox [0 0 ${Number((30000 / unit).toFixed(2))} ${Number((10000 / unit).toFixed(2))}] /UserUnit ${unit}`,
    );
    const press = new PdfVectors(
      pdfxFor({}, 'Banner', Date.UTC(2026, 9, 20)),
      72,
    );
    const pressed = press.page(big, [press.part(one(drawn('shape', {})), big)]);
    const { text: pdfx } = await objects(pressed);
    expect(pdfx).not.toContain('/UserUnit');
    expect(pdfx).toContain('/MediaBox [0 0 14400 4800]');
  });
});

describe('inks of their own in a vector PDF', () => {
  const INKS: SpotInks = {
    inks: [
      { name: 'Brand Red 24/C', cmyk: [0, 1, 0.8, 0.1], solid: '#c8102f' },
      { name: '금색', cmyk: [0.2, 0.3, 0.8, 0], solid: '#c9a02d' },
    ],
    marks: {
      '#c8102f': { ink: 0, tint: 1 },
      '#e48898': { ink: 0, tint: 0.5 },
      '#c9a02d': { ink: 1, tint: 1, over: true },
    },
  };
  const shape = (fill: string, x: number, more = {}) =>
    drawn('shape', {
      shape: 'rectangle',
      placement: { x, y: 0.2, width: 0.15, height: 0.6, rotation: 0 },
      fill,
      ...more,
    });
  const file = (layers: LayerDrawing[], pdfx?: ReturnType<typeof pdfxFor>) => {
    const vectors = new PdfVectors(pdfx, undefined, INKS);
    return vectors.page(
      IMAGE,
      layers.map((layer) => vectors.part(one(layer), IMAGE)),
    );
  };

  it('go on a plate by their name, as much as their tint says', async () => {
    const blob = file([
      shape('#c8102f', 0.2),
      shape('#e48898', 0.5),
      shape('#3366cc', 0.8),
    ]);
    await expectWellFormed(blob);
    const { text } = await objects(blob);
    expect(text).toContain(
      '[/Separation /Brand#20Red#2024#2FC /DeviceCMYK << /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [0 1 0.8 0.1] /N 1 >>]',
    );
    expect(text).toContain('/Ink0 cs 1 scn');
    expect(text).toContain('/Ink0 cs 0.5 scn');
    // Mixed colors stay as they were, and an ink not used isn't there.
    expect(text).toContain('0.2 0.4 0.8 rg');
    expect(text).not.toContain('/Ink1');
    expect(text.match(/\/Separation/g)).toHaveLength(1);
  });

  it('are laid over what is under them where the layer says so', async () => {
    const blob = file([shape('#c8102f', 0.4), shape('#c9a02d', 0.5)]);
    await expectWellFormed(blob);
    const { text } = await objects(blob);
    expect(text).toContain('/Separation /#EA#B8#88#EC#83#89');
    expect(text).toContain('/OP true /op true /OPM 1');
    expect(text).toMatch(/\/GS\d+ gs \/Ink1 cs 1 scn/);
    expect(text).toContain('q /Ink0 cs 1 scn');
  });

  it('go along a gradient of one ink, paper being none of it', async () => {
    const graded = (end: string) =>
      shape('#c8102f', 0.5, {
        fillStyle: 'gradient',
        fillEnd: end,
      });
    const { text } = await objects(file([graded('#ffffff')]));
    expect(text).toMatch(
      /\/ColorSpace \d+ 0 R \/Function << [^>]*\/C0 \[1\] \/C1 \[0\]/,
    );
    const mixed = await objects(file([graded('#3366cc')]));
    expect(mixed.text).toContain('/ColorSpace /DeviceRGB /Function');
  });

  it('are in PDF/X-4 beside the colors of its own space', async () => {
    const blob = file(
      [shape('#c8102f', 0.3), shape('#3366cc', 0.7)],
      pdfxFor({}, 'Card', 0),
    );
    await expectWellFormed(blob);
    const { text } = await objects(blob);
    expect(text).toMatch(/\/ColorSpace << \/RGB \[.*\] \/Ink0 \d+ 0 R >>/);
  });
});
