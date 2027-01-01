import type {
  FloatSamples,
  FloatTiffBand,
  FloatTiffLayout,
} from '../codecs/float-tiff';
import type { CullReading } from '../layers/face/culling';
import type { SmallLook } from '../looks/same';
import type { Joined } from '../models/fetch';
import type { Drawn, Half } from '../retouch/quilt';
import type { LiquifyField } from '../warp/field';
import type { PartOfPicture, ReadBox, ReadBy } from '../warp/read';
import type { Glance, GlanceBox } from './glance';
import type { FilePicture, PictureWanted } from './picture';

/*
 * Messages of the file workers: the threads that write and read the
 * pixels the app keeps (float TIFFs, `codecs/float-tiff.ts`), a band of
 * tiles at a time, so Deflate never holds up the render worker (RT-140),
 * and every other Deflate the window or the render worker would run on a
 * file of any size (a TIFF's strips, a ZIP's files, a PNG's or a PDF's
 * pictures). They also choose the photo's texture for a fill, a quilt each, and
 * read a picture through a field, a band each.
 * The render worker asks over a port to each of them (`FilePortRequest`);
 * the window starts them and hands the ports over.
 */

/** The render worker asks, over its port. */
export type FilePortRequest =
  /**
   * A band's tiles, predicted and deflated (`deflateBand`): its floats
   * (handed over), `rows` rows of `width` × `samples`. Answers with the
   * tiles' bytes, left to right.
   */
  | {
      id: number;
      type: 'deflate';
      band: Float32Array;
      width: number;
      rows: number;
      samples: FloatSamples;
    }
  /** A band of the file read back (`inflateBand`): answers with its floats. */
  | {
      id: number;
      type: 'inflate';
      file: Blob;
      layout: FloatTiffLayout;
      band: FloatTiffBand;
    }
  /**
   * A Deflate stream of the person's file or of a piece of it (a ZIP's
   * file, a TIFF's strip) inflated (`inflateFile`): zlib, or raw Deflate
   * when `raw`, never past `most` bytes. Answers with a Blob, or its bytes
   * (handed over) when `bytes`; null past `most`. One stream can't be cut
   * in pieces: a file that has pieces asks for each.
   */
  | {
      id: number;
      type: 'unpack';
      file: Blob;
      raw: boolean;
      most?: number;
      bytes: boolean;
    }
  /** Bytes (handed over) compressed as zlib (`deflate`): answers with them. */
  | { id: number; type: 'pack'; bytes: Uint8Array<ArrayBuffer> }
  /**
   * A picture's RGBA (handed over) encoded as an AVIF (`encodeAvif`):
   * answers with its bytes.
   */
  | {
      id: number;
      type: 'avif';
      levels: Uint8ClampedArray<ArrayBuffer>;
      width: number;
      height: number;
      quality: number;
    }
  /** Rows of a picture the app keeps (handed over), `stride` bytes each, packed (`packRows`): answers with their bytes. */
  | {
      id: number;
      type: 'pack-rows';
      rows: Uint8Array<ArrayBuffer>;
      stride: number;
    }
  /** The `count` rows of a band of such a file (a piece of it): answers with them. */
  | {
      id: number;
      type: 'unpack-rows';
      file: Blob;
      stride: number;
      count: number;
    }
  /** Which places of the photo one of a fill's quilts is made of (`halfSteps`): answers with them (`Halved`). */
  | { id: number; type: 'quilt'; half: Half; of: Drawn }
  /** A box of a picture read through a displacement field (`readSteps`): answers with its pixels, RGBA. */
  | { id: number; type: 'read'; job: ReadJob };

/** A box of a `size` picture to read through `field`; `part` has what of it that takes. */
export type ReadJob = {
  part: PartOfPicture;
  field: LiquifyField;
  size: { width: number; height: number };
  box: ReadBox;
  by: ReadBy;
};

/** The window tells a file worker. */
export type FileWorkerRequest =
  /** A port the render worker asks on. */
  | { type: 'port'; port: MessagePort }
  /**
   * For tests: the next band this worker deflates first holds its thread
   * `ms`, as a slow Deflate would, and says `holding` when it starts.
   */
  | { type: 'hold'; ms: number }
  | FileWork;

/** The file a picture is made, and how well (0–1). */
export type PictureAs = { type: string; quality: number };

/** What the window asks of a file worker itself: it answers with a `made`. */
export type FileWork =
  /** A download's parts (handed over) made one file, its SHA-256 told (`joinParts`): its `joined`. */
  | { type: 'join'; id: number; parts: Uint8Array[] }
  /** A picture file made small (`smallPicture`): its `small`. */
  | {
      type: 'small';
      id: number;
      file: Blob;
      width: number;
      height: number;
      as?: PictureAs;
    }
  /** A look at a picture file without opening it (`glanceAt`): its `glance`. */
  | { type: 'glance'; id: number; file: Blob; box: GlanceBox; raw: boolean }
  /** A picture file for the screen (`filePicture`): its `picture`. */
  | {
      type: 'picture';
      id: number;
      file: Blob;
      raw: boolean;
      want: PictureWanted;
    }
  /** A picture (handed over) and its faces' points read for culling (`cullReading`): its `cull`. */
  | {
      type: 'cull';
      id: number;
      picture: ImageBitmap;
      faces: readonly (readonly number[])[];
    }
  /** A picture (handed over), of a photo this long, read to be compared (`smallLook`): its `look`. */
  | { type: 'look'; id: number; picture: ImageBitmap; longest?: number };

/** A file worker tells the window. */
export type FileWorkerMessage =
  | { type: 'holding' }
  | {
      type: 'made';
      id: number;
      joined?: Joined;
      small?: Blob;
      glance?: Glance | null;
      picture?: FilePicture | null;
      cull?: CullReading;
      look?: SmallLook;
      error?: string;
    };
