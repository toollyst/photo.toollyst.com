import { jobsOf, type PhotoDocument, readDocument } from '@photo/doc';
import {
  type FilePicture,
  type KnownAnswers,
  type PictureWanted,
  type Rect,
  renderEngine,
  type Size,
} from '@photo/engine';

import {
  answersKnown,
  discardPhoto,
  usePhotoStore,
} from '../../../entities/photo';
import {
  inWorkTurn,
  readWorkDocument,
  readWorkRecordOf,
  type WorkRecord,
} from '../../../entities/work';
import {
  closedPhoto,
  isDecodedHere,
  readPhotoFile,
} from '../../../features/open-photo';
import { isHeic, isRaw, releaseImageAsset } from '../../../shared/lib/image';
import { photoSources } from '../../../shared/platform';

/*
 * Where a photo's picture is read from to be looked at, without opening it:
 * an open photo from the engine, as it is now; one nothing is done to from
 * its file (a camera RAW by the picture its camera put in it); a kept work
 * with layers drawn apart, as it opens.
 */

/** Why a photo can't be looked at as itself: only its thumbnail is there. */
export type LookProblem = 'missing' | 'permission' | 'unread';

export class LookError extends Error {
  constructor(readonly problem: LookProblem) {
    super(problem);
  }
}

export interface LookSource {
  /** Its picture; `tell` hears of ones that come before it. The caller owns them. */
  read(
    want: PictureWanted,
    tell?: (early: FilePicture) => void,
  ): Promise<FilePicture>;
  /** Lets go of what it holds; nothing is read after. */
  close(): void;
}

/** A camera's picture in its RAW this large is the photo's own size: none has a sensor this small. */
const CAMERA_SIDE = 3000;

/** A file's picture, read by the file workers. */
class FileSource implements LookSource {
  /** The picture it is read from, once it had to be opened for it. */
  private opened: Promise<Blob> | null = null;

  constructor(private readonly file: File) {}

  async read(want: PictureWanted): Promise<FilePicture> {
    const raw = isRaw(this.file);
    const reads = raw || !(isHeic(this.file) || isDecodedHere(this.file));
    if (reads && !this.opened) {
      const found = await renderEngine.picture(this.file, want, raw);
      const isSmall =
        raw &&
        !('box' in want) &&
        found &&
        Math.max(found.photo.width, found.photo.height) < CAMERA_SIDE;
      if (found && !isSmall) return found;
      found?.picture.close();
      if (!raw) throw new LookError('unread');
    }
    // What neither the browser nor a camera's own picture shows is opened as a photo is.
    this.opened ??= openedPicture(this.file);
    const found = await renderEngine.picture(await this.opened, want);
    if (!found) throw new LookError('unread');
    return found;
  }

  close() {
    this.opened = null;
  }
}

/** The files opened whole for a look: one at a time, each may fill the memory. */
let opening: Promise<unknown> = Promise.resolve();

/** The picture a file opens as. */
function openedPicture(file: File): Promise<Blob> {
  const picture = opening.then(async () => {
    const { photo } = await readPhotoFile(file);
    const { blob } = photo.source;
    discardPhoto(photo);
    return blob;
  });
  opening = picture.catch(() => {});
  return picture;
}

/** What the engine drew of a photo, asked for as a picture file is. */
async function framed(
  id: string,
  key: string,
  want: PictureWanted,
  photo: Size,
  preview = false,
): Promise<FilePicture> {
  let how: { maxSide?: number; part?: Rect };
  if ('box' in want) {
    const scale = Math.min(
      1,
      want.box.width / photo.width,
      want.box.height / photo.height,
    );
    how = {
      maxSide: Math.max(
        1,
        Math.round(Math.max(photo.width, photo.height) * scale),
      ),
    };
  } else how = want.part ? { part: want.part } : {};
  const picture = await renderEngine.frame(id, key, { ...how, preview });
  return { picture, photo };
}

/** An open photo, as it is now. */
class OpenSource implements LookSource {
  constructor(private readonly id: string) {}

  async read(want: PictureWanted): Promise<FilePicture> {
    await usePhotoStore.getState().computePhoto(this.id);
    const { photos, results } = usePhotoStore.getState();
    const photo = photos[this.id];
    if (!photo) throw new LookError('missing');
    const last = photo.steps.at(-1)?.id;
    const size = (last && results[this.id]?.steps[last]) || photo.source;
    return framed(this.id, last ?? 'source', want, size);
  }

  close() {}
}

/** Layers drawn on a picture apart from every open photo, under `id` in the engine. */
class DrawnSource implements LookSource {
  private readonly last: string;
  /** Its size once it is drawn whole. */
  private readonly drawn: Promise<Size>;
  private early: Size | null = null;
  private hear: (() => void) | null = null;

  constructor(
    private readonly id: string,
    document: Pick<PhotoDocument, 'steps' | 'groups'>,
    own: Size,
    known: KnownAnswers | undefined,
    private readonly letGo: () => void,
  ) {
    this.last = document.steps.at(-1)?.id ?? 'source';
    this.drawn = new Promise((resolve, reject) => {
      if (this.last === 'source') {
        resolve(own);
        return;
      }
      renderEngine
        .run(
          id,
          jobsOf(document),
          {
            onPreview: ({ stepId, width, height }) => {
              if (stepId !== this.last) return;
              this.early = { width, height };
              this.hear?.();
            },
            // The picture is there: the file made after it is no one's.
            onStep: ({ stepId, width, height }) => {
              if (stepId === this.last) resolve({ width, height });
            },
            onOutput: () => {},
          },
          { known },
        )
        .then(() => reject(new LookError('unread')), reject);
    });
    this.drawn.catch(() => {});
  }

  async read(
    want: PictureWanted,
    tell?: (early: FilePicture) => void,
  ): Promise<FilePicture> {
    let isDone = false;
    const hear = async () => {
      const size = this.early;
      if (!size || isDone || !tell || !('box' in want)) return;
      const early = await framed(this.id, this.last, want, size, true).catch(
        () => null,
      );
      if (!early) return;
      if (isDone) early.picture.close();
      else tell(early);
    };
    this.hear = () => void hear();
    void hear();
    try {
      const size = await this.drawn;
      return await framed(this.id, this.last, want, size);
    } finally {
      isDone = true;
      this.hear = null;
    }
  }

  close() {
    this.letGo();
  }
}

/** The file a work's photo is in, asking the person nothing. */
async function fileOf({ source }: WorkRecord): Promise<File> {
  const found =
    source.kind === 'file' && source.ref
      ? await photoSources().open(source.ref)
      : 'missing';
  if (found instanceof File) {
    return !found.type && source.kind === 'file' && source.type
      ? new File([found], found.name, { type: source.type })
      : found;
  }
  throw new LookError(found === 'needs-permission' ? 'permission' : 'missing');
}

let drawnFiles = 0;

/**
 * A camera RAW that came in with layers on it (a preset) and was never
 * opened: they are drawn on its camera's picture, as its thumbnail was.
 */
class ImportedRawSource implements LookSource {
  private readonly on = new Map<number, Promise<DrawnSource>>();
  private isClosed = false;

  constructor(
    private readonly file: File,
    private readonly document: Pick<PhotoDocument, 'steps' | 'groups'>,
  ) {}

  private sized(side: number): Promise<DrawnSource> {
    const here = this.on.get(side);
    if (here) return here;
    const made = (async () => {
      const box = { width: side, height: side };
      const glance = await renderEngine.glance(this.file, box, true);
      if (!glance || this.isClosed) throw new LookError('unread');
      const id = `look:${++drawnFiles}`;
      await renderEngine.open(id, glance.small);
      const source = new DrawnSource(
        id,
        this.document,
        glance.size,
        undefined,
        () => renderEngine.close(id),
      );
      if (this.isClosed) source.close();
      return source;
    })();
    this.on.set(side, made);
    return made;
  }

  async read(want: PictureWanted) {
    // Once in its own pixels, everything comes from those.
    const whole = this.on.has(Infinity) || !('box' in want);
    const source = await this.sized(
      whole ? Infinity : Math.max(want.box.width, want.box.height),
    );
    return source.read(want);
  }

  close() {
    this.isClosed = true;
    for (const each of this.on.values()) {
      void each.then((source) => source.close()).catch(() => {});
    }
  }
}

/** A kept work with layers: drawn as it opens, from its file and settings. */
async function drawnWork(id: string): Promise<LookSource> {
  const found = await closedPhoto(id);
  if (!found) throw new LookError('missing');
  const { photo, references } = found;
  const letGo = () => {
    const { photos } = usePhotoStore.getState();
    for (const each of [photo, ...references]) {
      // One opened meanwhile is the person's: only what was made here goes.
      if (photos[each.id]) releaseImageAsset(each.source);
      else discardPhoto(each);
    }
  };
  // What its layers read is drawn first, each after what it reads itself.
  for (const each of references.toReversed()) {
    if (!each.steps.length) continue;
    void renderEngine
      .run(each.id, jobsOf(each), { onStep: () => {}, onOutput: () => {} })
      .catch(() => {});
  }
  return new DrawnSource(
    id,
    photo,
    photo.source,
    answersKnown(id, photo),
    letGo,
  );
}

/** Where to read a photo from. Throws a `LookError` when there is nothing to read. */
export async function lookSource(id: string): Promise<LookSource> {
  if (usePhotoStore.getState().photos[id]) return new OpenSource(id);
  // After what waits to be written of it: it may just have closed.
  const record = await inWorkTurn(id, () => readWorkRecordOf(id));
  if (!record) throw new LookError('missing');
  const { source } = record;
  const isFile = source.kind === 'file' && !source.project;
  if (isFile) {
    const file = await fileOf(record);
    if (!record.edited) return new FileSource(file);
    if (record.unopened && isRaw(file)) {
      return new ImportedRawSource(
        file,
        readDocument(await readWorkDocument(id)),
      );
    }
  } else if (source.kind === 'file') await fileOf(record);
  return drawnWork(id);
}
