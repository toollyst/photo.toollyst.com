/*
 * The PDF byte writer: numbered objects (dictionaries, with a stream or
 * not), one resources dictionary they can share, image XObjects, and the
 * file with its cross-reference table. The `pdf` output (a JPEG per page,
 * placed as is so nothing is re-compressed: `writePdf`) and the vector PDF
 * (`pdf/vectors.ts`) both write through it. Plain bytes, no canvas.
 */

export type PdfImage = { jpeg: Uint8Array; width: number; height: number };

/** Where an image sits on its page, in points (1/72 inch). */
export type PdfPlacement = {
  pageWidth: number;
  pageHeight: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

const encoder = new TextEncoder();

/** A number as PDF writes it: at most `digits` decimals, never an exponent. */
export const pdfNumber = (value: number, digits = 2) =>
  String(Number(value.toFixed(digits)));

/** "Same as photo" pages are 96 pixels to the inch, as screens show them. */
const PHOTO_SCALE = 0.75;
/** The largest page PDF readers accept, in points. */
const MAX_SIDE = 14400;

/** Points per pixel for a page the size of a `width` × `height` picture. */
export const photoPageScale = (width: number, height: number) =>
  Math.min(PHOTO_SCALE, MAX_SIDE / Math.max(width, height, 1));

/** A PDF file being written: objects by number, then the bytes. */
export class PdfFile {
  private readonly objects: (Uint8Array[] | undefined)[] = [];
  private count = 0;

  /** A number for an object written later (`set`). */
  reserve(): number {
    this.count += 1;
    return this.count;
  }

  /**
   * Object `id`: a dictionary of `entries` (without `<<` `>>`), with
   * `stream` after it (its /Length added) when there is one.
   */
  set(id: number, entries: string, stream?: Uint8Array) {
    const head = stream
      ? `<< ${entries} /Length ${stream.length} >>`
      : `<< ${entries} >>`;
    const parts: Uint8Array[] = [encoder.encode(`${id} 0 obj\n${head}\n`)];
    if (stream) {
      parts.push(encoder.encode('stream\n'), stream);
      parts.push(encoder.encode('\nendstream\n'));
    }
    parts.push(encoder.encode('endobj\n'));
    this.objects[id] = parts;
  }

  /** A new object (see `set`); its number. */
  add(entries: string, stream?: Uint8Array): number {
    const id = this.reserve();
    this.set(id, entries, stream);
    return id;
  }

  /** A content stream (page or form) as bytes. */
  static content(text: string): Uint8Array {
    return encoder.encode(text);
  }

  /** The file, `root` its catalog. Every reserved object must be set. */
  blob(root: number): Blob {
    const parts: Uint8Array[] = [];
    const offsets: number[] = [];
    let length = 0;
    const push = (bytes: Uint8Array) => {
      parts.push(bytes);
      length += bytes.length;
    };
    // Header, with a binary comment so tools treat the file as binary.
    push(encoder.encode('%PDF-1.4\n%âãÏÓ\n'));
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
        `${table}trailer\n<< /Size ${size} /Root ${root} 0 R >>\nstartxref\n${xref}\n%%EOF\n`,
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

  constructor(private readonly file: PdfFile) {
    this.id = file.reserve();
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
    this.file.set(this.id, kinds.join(' '));
  }
}

/** An image XObject: JPEG bytes as they are, or Flate-compressed samples. */
export type PdfImageData = {
  width: number;
  height: number;
  filter: 'DCTDecode' | 'FlateDecode';
  colorSpace: 'DeviceRGB' | 'DeviceGray';
  bytes: Uint8Array;
  /** An image (DeviceGray) of its alpha. */
  smask?: number;
};

/** Writes an image XObject; its number. */
export const pdfImage = (file: PdfFile, image: PdfImageData) =>
  file.add(
    `/Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /${image.colorSpace} /BitsPerComponent 8 /Filter /${image.filter}${image.smask ? ` /SMask ${image.smask} 0 R` : ''}`,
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
  return file.add(`/Type /Catalog /Pages ${pagesId} 0 R`);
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
    const content = file.add(
      '',
      PdfFile.content(
        `q ${n(place.width)} 0 0 ${n(place.height)} ${n(place.x)} ${n(place.y)} cm /Im Do Q`,
      ),
    );
    return file.add(
      `/Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${n(place.pageWidth)} ${n(place.pageHeight)}] /Resources << /XObject << /Im ${imageId} 0 R >> >> /Contents ${content} 0 R`,
    );
  });
  return file.blob(pdfCatalog(file, pagesId, pageIds));
}
