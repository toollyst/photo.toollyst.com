/*
 * The PDF byte writer: numbered objects (dictionaries, with a stream or
 * not), one resources dictionary they can share, image XObjects, and the
 * file with its cross-reference table. The `pdf` output (a JPEG per page,
 * placed as is so nothing is re-compressed: `writePdf`) and the vector PDF
 * (`pdf/vectors.ts`) both write through it. Plain bytes, no canvas.
 */

import { type Deflate, deflate } from '../../codecs/deflate';
import type { SpotInk, SpotInks } from '../../color/spots';

export type PdfImage = {
  /** Its bytes, or its file: many of them aren't all read at once. */
  jpeg: Uint8Array | Blob;
  width: number;
  height: number;
};

/**
 * What makes a file PDF/X, the press-ready PDF: the press it was made for
 * (its ICC profile, the output intent), its name, dates and id in the Info
 * dictionary and XMP as the standard asks, and where the page is trimmed.
 * PDF/X-4 (ISO 15930-7) keeps every color in one ICC space (sRGB's
 * profile) and live transparency; PDF/X-1a:2003 (ISO 15930-4) has only the
 * press's CMYK, nothing see-through (its writer: `writeCmykPdf`).
 */
export type PdfX = {
  /** Which PDF/X: X-4 when none. */
  version?: 'X-4' | 'X-1a';
  /**
   * Bleed: how far the picture goes past where the page is cut, in the
   * picture's pixels each side (the canvas holds it): the trim box is that
   * far in, the bleed box the whole page.
   */
  bleed?: number;
  /** The press's ICC profile. */
  press: Uint8Array;
  /** Its channels: 4 a CMYK press, 3 an RGB printer. */
  channels: 3 | 4;
  /** The printing condition: the profile's name. */
  condition: string;
  /** sRGB's ICC profile: the space of every color in the file. */
  rgb: Uint8Array;
  title: string;
  /** When it was made, ms since 1970. */
  made: number;
  /** The file's id: 32 hex digits. */
  id: string;
};

/** Where an image sits on its page, in points (1/72 inch). */
export type PdfPlacement = {
  pageWidth: number;
  pageHeight: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** What is left of the page once it is cut, from its top left: a bleed goes round it. */
  trim?: { x: number; y: number; width: number; height: number };
};

const encoder = new TextEncoder();

/** Text as a PDF name: what isn't a plain letter by its bytes. */
const pdfName = (text: string) =>
  `/${[...encoder.encode(text)]
    .map((byte) =>
      (byte >= 48 && byte <= 57) ||
      (byte >= 65 && byte <= 90) ||
      (byte >= 97 && byte <= 122)
        ? String.fromCharCode(byte)
        : `#${byte.toString(16).padStart(2, '0').toUpperCase()}`,
    )
    .join('')}`;

/** A number as PDF writes it: at most `digits` decimals, never an exponent. */
export const pdfNumber = (value: number, digits = 2) =>
  String(Number(value.toFixed(digits)));

/** A `#rrggbb` color (`#rrggbbaa` without how much shows) as PDF's 0–1 `r g b`; null for `transparent`. */
export function pdfRgb(color: string): string | null {
  const match = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(color);
  if (!match) return null;
  const value = Number.parseInt(match[1], 16);
  return [value >> 16, (value >> 8) & 255, value & 255]
    .map((channel) => pdfNumber(channel / 255, 3))
    .join(' ');
}

/** "Same as photo" pages are 96 pixels to the inch, as screens show them. */
const PHOTO_SCALE = 0.75;
/**
 * The largest page side PDF readers take, in the page's units: 14,400
 * (200 inches at the default unit of a point). A larger page counts in a
 * larger unit (`pageUnit`); PDF/X has no such unit, so its pages stay
 * within 200 inches (`photoPageScale`'s `pdfx`).
 */
export const PDF_MAX_PAGE_SIDE = 14400;

/**
 * Points per pixel for a page the size of a `width` × `height` picture: at
 * its resolution (`ppi`) when it has one, as printed, else as screens show
 * it. Its true size however large (`pageUnit` keeps it in reach), except
 * for PDF/X (`pdfx`), whose page is at most 14,400 points a side: then the
 * scale is less, and the caller says the page came out smaller.
 */
export function photoPageScale(
  width: number,
  height: number,
  ppi?: number,
  pdfx = false,
): number {
  const scale = ppi && ppi > 0 ? 72 / ppi : PHOTO_SCALE;
  return pdfx
    ? Math.min(scale, PDF_MAX_PAGE_SIDE / Math.max(width, height, 1))
    : scale;
}

/**
 * How many points a page's unit is (PDF 1.6's UserUnit), for a page
 * `width` × `height` points: 1 up to 14,400 points a side, else as many as
 * keep its sides in reach, so a 300-inch banner is 300 inches. Acrobat
 * reads it; a reader that does not shows the page smaller, all of it.
 */
export function pageUnit(width: number, height: number): number {
  const over = Math.max(width, height) / PDF_MAX_PAGE_SIDE;
  // Up to four decimals, as written: rounded up, so the sides stay in reach.
  return over > 1 ? Math.ceil(over * 10000) / 10000 : 1;
}

/** A string as PDF writes it: escaped, or UTF-16 in hex past ASCII. */
export function pdfText(text: string): string {
  if (/^[\x20-\x7e]*$/.test(text)) {
    return `(${text.replace(/[\\()]/g, (c) => `\\${c}`)})`;
  }
  let hex = 'FEFF';
  for (let i = 0; i < text.length; i++) {
    hex += text.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase();
  }
  return `<${hex}>`;
}

const xml = (text: string) =>
  text.replace(
    /[<>&"]/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c] ?? c,
  );

/** A time as the Info dictionary dates it, and as XMP does. */
function dates(made: number) {
  const iso = new Date(made).toISOString().replace(/\.\d{3}Z$/, 'Z');
  return { info: `D:${iso.replace(/[-:T]/g, '').replace('Z', '')}Z`, iso };
}

/** The XMP packet PDF/X-4 asks for: format, title, dates, ids, its version. */
/** The version a PDF/X file names itself by. */
const versionOf = (pdfx: PdfX) =>
  pdfx.version === 'X-1a' ? 'PDF/X-1a:2003' : 'PDF/X-4';

function pdfxXmp(pdfx: PdfX) {
  const { iso } = dates(pdfx.made);
  const id = pdfx.id.toLowerCase();
  const uuid = `uuid:${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20, 32)}`;
  return `<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:xmpMM="http://ns.adobe.com/xap/1.0/mm/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:pdfxid="http://www.npes.org/pdfx/ns/id/">
<dc:format>application/pdf</dc:format>
<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xml(pdfx.title)}</rdf:li></rdf:Alt></dc:title>
<xmp:CreateDate>${iso}</xmp:CreateDate><xmp:ModifyDate>${iso}</xmp:ModifyDate><xmp:MetadataDate>${iso}</xmp:MetadataDate>
<xmp:CreatorTool>${PRODUCER}</xmp:CreatorTool>
<xmpMM:DocumentID>${uuid}</xmpMM:DocumentID><xmpMM:InstanceID>${uuid}</xmpMM:InstanceID><xmpMM:VersionID>1</xmpMM:VersionID><xmpMM:RenditionClass>default</xmpMM:RenditionClass>
<pdf:Producer>${PRODUCER}</pdf:Producer><pdf:Trapped>False</pdf:Trapped>
<pdfxid:GTS_PDFXVersion>${versionOf(pdfx)}</pdfxid:GTS_PDFXVersion>
</rdf:Description></rdf:RDF></x:xmpmeta>
<?xpacket end="w"?>`;
}

const PRODUCER = 'Toollyst Photo';

/** An object's stream: bytes, or a file handed on without being read. */
export type PdfStream = Uint8Array | Blob;

const lengthOf = (stream: PdfStream) =>
  stream instanceof Blob ? stream.size : stream.length;

/** A PDF file being written: objects by number, then the bytes. */
export class PdfFile {
  private readonly objects: (PdfStream[] | undefined)[] = [];
  private count = 0;
  private rgbProfile = 0;
  /** A page counts in a unit larger than a point (PDF 1.6). */
  private largeUnit = false;

  /** With `pdfx`, the file is PDF/X-4 for that press. */
  constructor(readonly pdfx?: PdfX) {}

  /**
   * The color space RGB colors and pictures are in: the device's, or in
   * PDF/X sRGB's ICC profile (written once).
   */
  rgbSpace(): string {
    if (!this.pdfx) return '/DeviceRGB';
    if (!this.rgbProfile) {
      this.rgbProfile = this.add('/N 3 /Alternate /DeviceRGB', this.pdfx.rgb);
    }
    return `[/ICCBased ${this.rgbProfile} 0 R]`;
  }

  /**
   * What a page `width` × `height` points, `scale` points a pixel, adds for
   * PDF/X: its trim box (the bleed in from its edges) and, with a bleed,
   * its bleed box (the whole page).
   */
  pageBoxes(width: number, height: number, scale: number): string {
    if (!this.pdfx) return '';
    const n = (value: number) => pdfNumber(value);
    const bleed = Math.max(
      0,
      Math.min((this.pdfx.bleed ?? 0) * scale, width * 0.49, height * 0.49),
    );
    if (!bleed) return ` /TrimBox [0 0 ${n(width)} ${n(height)}]`;
    return ` /TrimBox [${n(bleed)} ${n(bleed)} ${n(width - bleed)} ${n(height - bleed)}] /BleedBox [0 0 ${n(width)} ${n(height)}]`;
  }

  /**
   * A page `width` × `height` points: the unit it counts in (`pageUnit`;
   * always a point for PDF/X, whose pages `photoPageScale` keeps in reach)
   * and what its dictionary adds for it. Its boxes and content are in that
   * unit: divide points by it.
   */
  pageSpace(width: number, height: number): { unit: number; entry: string } {
    const unit = this.pdfx ? 1 : pageUnit(width, height);
    if (unit === 1) return { unit, entry: '' };
    this.largeUnit = true;
    return { unit, entry: ` /UserUnit ${pdfNumber(unit, 4)}` };
  }

  /** What the catalog adds for PDF/X: the output intent and the XMP. */
  catalogEntries(): string {
    const pdfx = this.pdfx;
    if (!pdfx) return '';
    if (pdfx.version === 'X-1a' && pdfx.channels !== 4) {
      throw new Error('PDF/X-1a is for a CMYK press.');
    }
    const profile = this.add(
      `/N ${pdfx.channels} /Alternate /Device${pdfx.channels === 4 ? 'CMYK' : 'RGB'}`,
      pdfx.press,
    );
    const condition = pdfText(pdfx.condition);
    const intent = this.add(
      `/Type /OutputIntent /S /GTS_PDFX /OutputConditionIdentifier (Custom) /OutputCondition ${condition} /Info ${condition} /RegistryName (http://www.color.org) /DestOutputProfile ${profile} 0 R`,
    );
    const metadata = this.add(
      '/Type /Metadata /Subtype /XML',
      encoder.encode(pdfxXmp(pdfx)),
    );
    return ` /OutputIntents [${intent} 0 R] /Metadata ${metadata} 0 R`;
  }

  /** A number for an object written later (`set`). */
  reserve(): number {
    this.count += 1;
    return this.count;
  }

  /**
   * Object `id`: a dictionary of `entries` (without `<<` `>>`), with
   * `stream` after it (its /Length added) when there is one.
   */
  set(id: number, entries: string, stream?: PdfStream) {
    const head = stream
      ? `<< ${entries} /Length ${lengthOf(stream)} >>`
      : `<< ${entries} >>`;
    const parts: PdfStream[] = [encoder.encode(`${id} 0 obj\n${head}\n`)];
    if (stream) {
      parts.push(encoder.encode('stream\n'), stream);
      parts.push(encoder.encode('\nendstream\n'));
    }
    parts.push(encoder.encode('endobj\n'));
    this.objects[id] = parts;
  }

  /** A new object (see `set`); its number. */
  add(entries: string, stream?: PdfStream): number {
    const id = this.reserve();
    this.set(id, entries, stream);
    return id;
  }

  /** A new object that is a value of its own (an array), no dictionary; its number. */
  addValue(value: string): number {
    const id = this.reserve();
    this.objects[id] = [encoder.encode(`${id} 0 obj\n${value}\nendobj\n`)];
    return id;
  }

  /** A content stream (page or form) as bytes. */
  static content(text: string): Uint8Array {
    return encoder.encode(text);
  }

  /** The file, `root` its catalog. Every reserved object must be set. */
  blob(root: number): Blob {
    const parts: PdfStream[] = [];
    const offsets: number[] = [];
    let length = 0;
    const push = (bytes: PdfStream) => {
      parts.push(bytes);
      length += lengthOf(bytes);
    };
    const pdfx = this.pdfx;
    const info = pdfx
      ? this.add(
          `/Title ${pdfText(pdfx.title)} /Creator (${PRODUCER}) /Producer (${PRODUCER}) /CreationDate (${dates(pdfx.made).info}) /ModDate (${dates(pdfx.made).info}) /Trapped /False /GTS_PDFXVersion (${versionOf(pdfx)})`,
        )
      : 0;
    // Header, with a binary comment so tools treat the file as binary.
    push(
      encoder.encode(
        `%PDF-${(pdfx && pdfx.version !== 'X-1a') || this.largeUnit ? '1.6' : '1.4'}\n%âãÏÓ\n`,
      ),
    );
    for (let id = 1; id <= this.count; id++) {
      const object = this.objects[id];
      if (!object) throw new Error(`PDF object ${id} was never written.`);
      offsets[id] = length;
      for (const part of object) push(part);
    }
    const size = this.count + 1;
    const xref = length;
    let table = `xref\n0 ${size}\n0000000000 65535 f \n`;
    for (let id = 1; id < size; id++) {
      table += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
    }
    push(
      encoder.encode(
        `${table}trailer\n<< /Size ${size} /Root ${root} 0 R${pdfx ? ` /Info ${info} 0 R /ID [<${pdfx.id}> <${pdfx.id}>]` : ''} >>\nstartxref\n${xref}\n%%EOF\n`,
      ),
    );
    return new Blob(parts as BlobPart[], { type: 'application/pdf' });
  }
}

type ResourceKind = 'ExtGState' | 'Shading' | 'XObject';

const PREFIX: Record<ResourceKind, string> = {
  ExtGState: 'GS',
  Shading: 'Sh',
  XObject: 'X',
};

/**
 * One resources dictionary for a page and the forms drawn on it: each
 * object is named once, by its number, and every content stream of the
 * file can use every name.
 */
export class PdfResources {
  readonly id: number;
  private readonly named: Record<ResourceKind, Map<number, string>> = {
    ExtGState: new Map(),
    Shading: new Map(),
    XObject: new Map(),
  };

  private rgbUsed = false;
  /** The color space of each ink used, by its index. */
  private readonly inkSpaces = new Map<number, number>();
  private overState = 0;

  constructor(
    private readonly file: PdfFile,
    private readonly inks?: SpotInks,
  ) {
    this.id = file.reserve();
  }

  /** What a color stands for when it is of an ink. */
  markOf(color: string) {
    return this.inks?.marks[color.toLowerCase()];
  }

  /** The color space of an ink: how much of it, and the four that stand for it. */
  inkSpace(ink: number): number {
    let space = this.inkSpaces.get(ink);
    if (!space) {
      const { name, cmyk } = this.inks?.inks[ink] ?? {
        name: 'Spot',
        cmyk: [0, 0, 0, 1],
      };
      const whole = cmyk.map((v) => pdfNumber(v, 4)).join(' ');
      space = this.file.addValue(
        `[/Separation ${pdfName(name)} /DeviceCMYK << /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [${whole}] /N 1 >>]`,
      );
      this.inkSpaces.set(ink, space);
    }
    return space;
  }

  /** Lays inks over what is under them: what is there stays on its plates. */
  private over(): string {
    this.overState ||= this.file.add(
      '/Type /ExtGState /OP true /op true /OPM 1',
    );
    return this.name('ExtGState', this.overState);
  }

  /**
   * Sets the fill (or `stroke`) color to a drawn one (`#rrggbb`): its ink at
   * its tint where it stands for one; null for a color that isn't one.
   */
  color(color: string, stroke = false): string | null {
    const mark = this.markOf(color);
    if (!mark) {
      const rgb = pdfRgb(color);
      return rgb && this.paint(rgb, stroke);
    }
    this.inkSpace(mark.ink);
    const over = mark.over ? `${this.over()} gs ` : '';
    return `${over}/Ink${mark.ink} ${stroke ? 'CS' : 'cs'} ${pdfNumber(mark.tint, 4)} ${stroke ? 'SCN' : 'scn'}`;
  }

  /** Sets the fill (or `stroke`) color to `rgb` (PDF's 0–1 `r g b`). */
  paint(rgb: string, stroke = false): string {
    if (!this.file.pdfx) return `${rgb} ${stroke ? 'RG' : 'rg'}`;
    this.rgbUsed = true;
    return stroke ? `/RGB CS ${rgb} SC` : `/RGB cs ${rgb} sc`;
  }

  /** The name (`/GS3`) a content stream uses for object `objectId`. */
  name(kind: ResourceKind, objectId: number): string {
    const names = this.named[kind];
    let name = names.get(objectId);
    if (!name) {
      name = `/${PREFIX[kind]}${objectId}`;
      names.set(objectId, name);
    }
    return name;
  }

  /** Writes the dictionary, once every name is in. */
  write() {
    const kinds = (Object.keys(this.named) as ResourceKind[])
      .filter((kind) => this.named[kind].size)
      .map(
        (kind) =>
          `/${kind} << ${[...this.named[kind]]
            .map(([id, name]) => `${name} ${id} 0 R`)
            .join(' ')} >>`,
      );
    const spaces = [
      ...(this.rgbUsed ? [`/RGB ${this.file.rgbSpace()}`] : []),
      ...[...this.inkSpaces].map(([ink, id]) => `/Ink${ink} ${id} 0 R`),
    ];
    if (spaces.length) kinds.push(`/ColorSpace << ${spaces.join(' ')} >>`);
    this.file.set(this.id, kinds.join(' '));
  }
}

/** An image XObject: JPEG bytes as they are, or Flate-compressed samples. */
export type PdfImageData = {
  width: number;
  height: number;
  filter: 'DCTDecode' | 'FlateDecode';
  /** One of the plain ones, or the object of an ink's. */
  colorSpace: 'DeviceRGB' | 'DeviceGray' | 'DeviceCMYK' | number;
  bytes: PdfStream;
  /** An image (DeviceGray) of its alpha. */
  smask?: number;
};

/** Writes an image XObject; its number. */
export const pdfImage = (file: PdfFile, image: PdfImageData) =>
  file.add(
    `/Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace ${typeof image.colorSpace === 'number' ? `${image.colorSpace} 0 R` : image.colorSpace === 'DeviceRGB' ? file.rgbSpace() : `/${image.colorSpace}`} /BitsPerComponent 8 /Filter /${image.filter}${image.smask ? ` /SMask ${image.smask} 0 R` : ''}`,
    image.bytes,
  );

/**
 * RGBA pixels as PDF image samples: the colors (RGB) and, unless every
 * pixel is opaque, the alpha on its own (for an /SMask). Colors stay
 * unpremultiplied, as PDF reads them.
 */
export function rgbaPlanes(rgba: Uint8ClampedArray | Uint8Array): {
  rgb: Uint8Array;
  alpha: Uint8Array | null;
} {
  const count = rgba.length / 4;
  const rgb = new Uint8Array(count * 3);
  const alpha = new Uint8Array(count);
  let opaque = true;
  for (let index = 0; index < count; index++) {
    rgb[index * 3] = rgba[index * 4];
    rgb[index * 3 + 1] = rgba[index * 4 + 1];
    rgb[index * 3 + 2] = rgba[index * 4 + 2];
    alpha[index] = rgba[index * 4 + 3];
    if (alpha[index] < 255) opaque = false;
  }
  return { rgb, alpha: opaque ? null : alpha };
}

/** A catalog over one page tree with `pages` (their numbers); its number. */
export function pdfCatalog(file: PdfFile, pagesId: number, pages: number[]) {
  file.set(
    pagesId,
    `/Type /Pages /Kids [${pages.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length}`,
  );
  return file.add(
    `/Type /Catalog /Pages ${pagesId} 0 R${file.catalogEntries()}`,
  );
}

/** Bytes compressed as PDF's FlateDecode reads them (zlib). */
export const pdfDeflate = deflate;

/** The four inks' bytes with those of `spots` after each pixel's. */
function withPlates(ink: Uint8Array, spots: readonly { data: Uint8Array }[]) {
  const samples = 4 + spots.length;
  const out = new Uint8Array((ink.length / 4) * samples);
  for (let p = 0; p < ink.length / 4; p++) {
    out.set(ink.subarray(p * 4, p * 4 + 4), p * samples);
    spots.forEach(({ data }, i) => {
      out[p * samples + 4 + i] = data[p];
    });
  }
  return out;
}

/**
 * The space of an image with the press's four and inks of their own in it,
 * each on its plate; its number. Where there are no such plates, each ink
 * is laid over the four as what stands for it.
 */
function inkPlates(
  file: PdfFile,
  spots: readonly Pick<SpotInk, 'name' | 'cmyk'>[],
): number {
  const count = 4 + spots.length;
  // Each of the four as what is left clear of it, by all of them in turn:
  // the values read stay under the ones made.
  const made = [0, 1, 2, 3].map((channel) => {
    const over = spots.flatMap(({ cmyk }, i) =>
      cmyk[channel]
        ? [
            `${spots.length - i + channel} index ${pdfNumber(cmyk[channel], 4)} mul 1 exch sub mul`,
          ]
        : [],
    );
    return [`${count - 1} index 1 exch sub`, ...over, '1 exch sub'].join(' ');
  });
  const program = `{ ${made.join(' ')} ${count + 4} 4 roll ${'pop '.repeat(count)}}`;
  const tint = file.add(
    `/FunctionType 4 /Domain [${'0 1 '.repeat(count).trim()}] /Range [0 1 0 1 0 1 0 1]`,
    PdfFile.content(program),
  );
  const names = ['Cyan', 'Magenta', 'Yellow', 'Black']
    .concat(spots.map(({ name }) => name))
    .map(pdfName);
  return file.addValue(
    `[/DeviceN [${names.join(' ')}] /DeviceCMYK ${tint} 0 R]`,
  );
}

/**
 * A press-ready PDF/X-1a:2003 of a picture separated for its press (CMYK
 * ink, 4 bytes a pixel, nothing see-through: flatten it first), as
 * Photoshop saves one: a page `ppi` pixels to the inch (as far as PDF's
 * largest page lets it), the picture its one lossless DeviceCMYK image.
 * Inks of their own (`spots`, how much of each, 0–255) are on plates of
 * their own beside the four, in the same image. `pack` deflates the ink: the window gives the file workers'
 * (`renderEngine.deflate`), never deflating it itself.
 */
export async function writeCmykPdf(
  image: {
    ink: Uint8Array;
    width: number;
    height: number;
    spots?: readonly (Pick<SpotInk, 'name' | 'cmyk'> & { data: Uint8Array })[];
  },
  ppi: number,
  pdfx: PdfX,
  pack: Deflate = pdfDeflate,
): Promise<Blob> {
  const file = new PdfFile({ ...pdfx, version: 'X-1a' });
  const { spots = [] } = image;
  const n = (value: number) => pdfNumber(value);
  // PDF/X-1a has no larger unit: a page past 200 inches is drawn smaller.
  const scale = photoPageScale(
    image.width,
    image.height,
    ppi > 0 ? ppi : 72,
    true,
  );
  const width = image.width * scale;
  const height = image.height * scale;
  const imageId = pdfImage(file, {
    width: image.width,
    height: image.height,
    filter: 'FlateDecode',
    colorSpace: spots.length ? inkPlates(file, spots) : 'DeviceCMYK',
    bytes: await pack(spots.length ? withPlates(image.ink, spots) : image.ink),
  });
  const content = file.add(
    '',
    PdfFile.content(`q ${n(width)} 0 0 ${n(height)} 0 0 cm /Im Do Q`),
  );
  const pagesId = file.reserve();
  const page = file.add(
    `/Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${n(width)} ${n(height)}]${file.pageBoxes(width, height, scale)} /Resources << /XObject << /Im ${imageId} 0 R >> >> /Contents ${content} 0 R`,
  );
  return file.blob(pdfCatalog(file, pagesId, [page]));
}

/** One JPEG per page, placed as is (DCTDecode), so nothing is re-compressed. */
export function writePdf(
  pages: readonly { image: PdfImage; place: PdfPlacement }[],
): Blob {
  const file = new PdfFile();
  const n = (value: number) => pdfNumber(value);
  const pagesId = file.reserve();
  const pageIds = pages.map(({ image, place }) => {
    const imageId = pdfImage(file, {
      width: image.width,
      height: image.height,
      filter: 'DCTDecode',
      colorSpace: 'DeviceRGB',
      bytes: image.jpeg,
    });
    // A page past 200 inches counts in a larger unit, so it keeps its size.
    const { unit, entry } = file.pageSpace(place.pageWidth, place.pageHeight);
    const u = (value: number) => n(value / unit);
    const content = file.add(
      '',
      PdfFile.content(
        `q ${u(place.width)} 0 0 ${u(place.height)} ${u(place.x)} ${u(place.y)} cm /Im Do Q`,
      ),
    );
    const { trim } = place;
    const bottom = trim && place.pageHeight - trim.y - trim.height;
    const boxes =
      trim && bottom !== undefined
        ? ` /BleedBox [0 0 ${u(place.pageWidth)} ${u(place.pageHeight)}] /TrimBox [${u(trim.x)} ${u(bottom)} ${u(trim.x + trim.width)} ${u(bottom + trim.height)}]`
        : '';
    return file.add(
      `/Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${u(place.pageWidth)} ${u(place.pageHeight)}]${boxes}${entry} /Resources << /XObject << /Im ${imageId} 0 R >> >> /Contents ${content} 0 R`,
    );
  });
  return file.blob(pdfCatalog(file, pagesId, pageIds));
}
