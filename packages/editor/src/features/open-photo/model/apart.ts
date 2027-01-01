import {
  type Baked,
  type BakePlan,
  type DevelopOn,
  type FindPorts,
  jobsOf,
  type PhotoDocument,
  RAW_TOOL,
  readDocument,
  stepRefs,
} from '@photo/doc';
import {
  type KnownAnswers,
  type PictureBox,
  renderEngine,
  type Size,
} from '@photo/engine';

import {
  addAsset,
  answersKnown,
  cameraData,
  isRawPhoto,
  type Photo,
  photoFocal35,
  photoOrigin,
  usePhotoStore,
} from '../../../entities/photo';
import {
  inWorkTurn,
  readWorkDocument,
  readWorkRecordOf,
} from '../../../entities/work';
import { isRaw } from '../../../shared/lib/image';
import { findFaces } from '../../../shared/models';
import { photoSources } from '../../../shared/platform';
import { closedPhoto } from './open-work';

type Document = Pick<PhotoDocument, 'steps' | 'groups'>;

/** What a document is drawn on. */
type On = {
  /** Its id in the engine. */
  key: string;
  picture: Size;
  known?: KnownAnswers;
  close: () => void;
};

/** How long the whole photo waits after its small copy, ms: it is never waited for. */
const NEVER = 2 ** 31 - 1;
/** The long side a camera's own picture is read at: over twice a thumbnail. */
const GLANCE_SIDE = 1280;
/** The long side faces are looked for at. */
const FACE_SIDE = 1280;

let apart = 0;

/**
 * A photo to draw other documents on, small, and to measure them, one after
 * another, whatever its own says: a kept work without opening it, or an open
 * photo beside itself. What it holds goes with `close`. A work the person
 * opens meanwhile is theirs: a drawing under way fails.
 */
export class PhotoApart {
  private constructor(
    readonly id: string,
    /** Its own document. */
    readonly document: PhotoDocument,
    /** The photo's own size. */
    readonly size: Size,
    private readonly on: On,
    /** Whether it is a camera RAW. */
    readonly raw: boolean,
  ) {}

  /** Null when its file isn't there, or the person would have to be asked for it. */
  static async open(id: string): Promise<PhotoApart | null> {
    const here = usePhotoStore.getState().photos[id];
    if (here) return PhotoApart.beside(here);
    const found = await closedPhoto(id);
    if (!found) return null;
    const { photo, key, close } = found;
    const { width, height } = photo.source;
    const origin = photoOrigin(id);
    return new PhotoApart(
      id,
      photo,
      { width, height },
      {
        key,
        picture: { width, height },
        known: answersKnown(id, photo),
        close,
      },
      origin?.kind === 'file' && isRaw(origin.file),
    );
  }

  /** An open photo's file again under a name of its own: nothing it shows is touched. */
  private static async beside(photo: Photo): Promise<PhotoApart> {
    const { id, source } = photo;
    for (const read of stepRefs(photo.steps)) {
      await usePhotoStore.getState().computePhoto(read);
    }
    const key = `beside:${++apart}`;
    const size = { width: source.width, height: source.height };
    void renderEngine.open(key, source.blob);
    return new PhotoApart(
      id,
      photo,
      size,
      {
        key,
        picture: size,
        known: answersKnown(id, photo),
        close: () => renderEngine.close(key),
      },
      isRawPhoto(id),
    );
  }

  /**
   * The same only to be looked at: a camera RAW that came in and was never
   * opened, on the picture its camera put in it, as it shows so far
   * (seconds sooner). Not for a document that sets its camera data.
   */
  static async glance(
    id: string,
    document?: Document,
  ): Promise<PhotoApart | null> {
    const isDeveloped = document?.steps.some((s) => s.toolId === RAW_TOOL);
    const record = await inWorkTurn(id, () => readWorkRecordOf(id));
    const { source, unopened } = record ?? {};
    if (isDeveloped || !unopened || source?.kind !== 'file' || !source.ref) {
      return PhotoApart.open(id);
    }
    const file = await photoSources().open(source.ref);
    if (!(file instanceof File) || !isRaw(file)) return PhotoApart.open(id);
    const box = { width: GLANCE_SIDE, height: GLANCE_SIDE };
    const seen = await renderEngine.glance(file, box, true).catch(() => null);
    if (!seen) return PhotoApart.open(id);
    const key = `glance:${++apart}`;
    const { width, height } = await renderEngine.open(key, seen.small);
    return new PhotoApart(
      id,
      readDocument(await readWorkDocument(id)),
      seen.size,
      {
        key,
        picture: { width, height },
        close: () => renderEngine.close(key),
      },
      true,
    );
  }

  /** A document on it, as large as `box` holds: from the copy it is previewed on where the photo is larger. The caller owns it. */
  async draw(document: Document, box: PictureBox): Promise<ImageBitmap> {
    const { key, known, picture } = this.on;
    const last = document.steps.at(-1)?.id;
    const size = last
      ? await new Promise<Size>((resolve, reject) => {
          const drawn = (each: Size & { stepId: string }) => {
            if (each.stepId === last) resolve(each);
          };
          renderEngine
            .run(
              key,
              jobsOf(document),
              { onPreview: drawn, onStep: drawn, onOutput: () => {} },
              { settle: NEVER, known },
            )
            .then(() => reject(new Error('The photo was not drawn.')), reject);
        })
      : picture;
    const scale = Math.min(1, box.width / size.width, box.height / size.height);
    return renderEngine.frame(key, last ?? 'source', {
      maxSide: Math.max(
        1,
        Math.round(Math.max(size.width, size.height) * scale),
      ),
      preview: true,
    });
  }

  /** Its picture as `document` makes it, to look for lines in: as large as the screen would need it. */
  private lines<Want extends 'lean' | 'gathered'>(
    document: Document,
    want: Want,
  ) {
    const { key, known } = this.on;
    return renderEngine
      .look(key, jobsOf(document), { known })
      .then((picture) => renderEngine.lines(picture, want));
  }

  /**
   * Layers drawn as pixels, at full size. Throws when one of them couldn't
   * be: the pixels would be without it.
   */
  private async bake(plan: BakePlan): Promise<Baked | null> {
    const { under, draw, clear } = plan;
    // What was drawn before waits for good (`NEVER`), and this for it.
    renderEngine.halt(this.on.key);
    let failed = 0;
    const report = await renderEngine.bake(
      this.on.key,
      { under, draw, clear },
      (steps) => {
        failed += steps.length;
      },
    );
    if (failed) throw new Error('A layer couldn’t be drawn.');
    if (!report) return null;
    const { frame } = report;
    return {
      assetId: addAsset(report.blob),
      placement: {
        x: report.x / frame.width,
        y: report.y / frame.height,
        width: report.width / frame.width,
        height: report.height / frame.height,
        rotation: 0,
      },
      plan,
      ...(report.smoothed ? { smoothed: true } : {}),
    };
  }

  /** A document drawn on it small, its long side `side`, as bytes. */
  private async pixels(document: Document, side: number) {
    const picture = await this.draw(document, { width: side, height: side });
    try {
      const { width, height } = picture;
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('No 2D canvas to measure the photo on.');
      context.drawImage(picture, 0, 0);
      const { data } = context.getImageData(0, 0, width, height);
      return { width, height, data };
    } finally {
      picture.close();
    }
  }

  /** What edits worked out on it take of the window; its lens, and how it lies, are its file's to say. */
  readonly ports: Omit<FindPorts, 'profile' | 'lies'> = {
    lean: (document) => this.lines(document, 'lean'),
    gathered: (document) => this.lines(document, 'gathered'),
    bake: (plan) => this.bake(plan),
    measure: (document, side) => this.pixels(document, side),
    pixels: (document, side) => this.pixels(document, side),
    dust: (picture) => renderEngine.dust(picture),
    faces: async () => {
      const picture = await renderEngine.frame(this.on.key, 'source', {
        maxSide: FACE_SIDE,
      });
      try {
        return await findFaces(picture);
      } finally {
        picture.close();
      }
    },
    focal35: () => photoFocal35(this.id),
    cameraData: async () => (await this.light()).linear,
    answer: (job) => renderEngine.answer(this.on.key, job),
  };

  /** What its light is set on: a RAW's camera data, read when nothing was set on it yet. */
  async light(): Promise<DevelopOn> {
    if (this.document.steps.some(({ toolId }) => toolId === RAW_TOOL)) {
      return { raw: true, linear: null };
    }
    return this.raw
      ? { raw: true, linear: await cameraData(this.id) }
      : { raw: false, linear: null };
  }

  close() {
    this.on.close();
  }
}
