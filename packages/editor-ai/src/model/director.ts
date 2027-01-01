import {
  AuthError,
  type Caller,
  type ClientInfo,
  DirectorServer,
  type Mode,
  type Principal,
  RUN_META,
  scopesFor,
  type ToolContext,
} from '@photo/director-mcp';
import {
  createCheckProvider,
  createDocumentProvider,
  createFilesProvider,
  createModelsProvider,
  createRenderProvider,
  createRunProvider,
  createWorkspaceProvider,
  DIRECTOR_INSTRUCTIONS,
  type DocumentDeps,
  LISTED_TOOLS,
  type PhotoView,
} from '@photo/director-tools';
import {
  actionFromHistory,
  actionMaking,
  addLenses,
  autoSync,
  behind,
  bringKeywordFile,
  bringPhotosFile,
  broaderOf,
  canFindByLook,
  changeAction,
  changedAction,
  changePhotoCollections,
  changePhotoInfo,
  changePhotoPeople,
  changePhotoStacks,
  clearHistory,
  developPreset,
  developPresets,
  duplicatePhoto,
  type Edits,
  type EyesFound,
  editsOf,
  exportPresets,
  eyesReady,
  fieldFor,
  findDuplicates,
  findLensProfiles,
  findLevel,
  findOnScan,
  findOpenEyes,
  findPeopleInPhotos,
  findPerspective,
  findPhotoEdges,
  following,
  forgetWord,
  frameSettled,
  groupName,
  historyOf,
  importPhotos,
  installedFonts,
  isAudioFile,
  isFontFile,
  isPdfFile,
  isPsdFile,
  isRawPhoto,
  isVideoFile,
  keepDevelopPreset,
  keepInSharedLibrary,
  keepLayers,
  keepMetadataPresets,
  keepPhotoSnapshots,
  keepSmall,
  keepUp,
  keptLuts,
  keywordList,
  type LookFor,
  layerFrame,
  learnedWords,
  learnWord,
  levelsOf,
  libraryNews,
  littleMaking,
  loadLutLibrary,
  loadPublished,
  loadWatched,
  loadWorks,
  lookAtPhotos,
  lookAtPhotosFile,
  lutFromPhoto,
  measureSelected,
  measureSelection,
  metadataPresets,
  newCanvas,
  noPaperText,
  noteLutUsed,
  openAudio,
  openFont,
  openLut,
  openPdfFiles,
  openPhotoFiles,
  openPsd,
  openSvg,
  openVideo,
  openWork,
  ownLenses,
  type PasteHow,
  pasteEdits,
  peopleByPhoto,
  photoCollections,
  photoDocument,
  photoFocus,
  photoLensProfile,
  photoMetadata,
  photoNames,
  photoPeople,
  photoPorts,
  photoSnapshots,
  photoSpeller,
  photoStacks,
  photosShowing,
  photosUnseen,
  pickFolderToWatch,
  playActionOnPhoto,
  presetEdits,
  profileProblemText,
  proposedDocument,
  putOnPhotos,
  readForCulling,
  readPhotosFile,
  removeAction,
  removeDevelopPreset,
  removeExportPreset,
  removeFromSharedLibrary,
  removeLens,
  removeLibraryKeyword,
  removeSmall,
  renamePhotos,
  savedAction,
  savedActions,
  saveExportPreset,
  selectionKept,
  setAutoSync,
  setLibraryKeyword,
  setWatched,
  sharedLibrary,
  sharedLibraryItems,
  shortenMiddle,
  splitScan,
  startRecording,
  stopRecording,
  svgAssets,
  tellPasted,
  today,
  unwatchFolder,
  usePhotoStore,
  useProposalStore,
  useWatchStates,
  variableFontAxes,
  virtualCopy,
  watchFolder,
} from '@photo/editor';
import { agentHost, watchedFolders } from '@photo/editor/platform';
import { fontLetters } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';
import {
  collagePhotosForAgent,
  layerPhotosForAgent,
  mergePhotosForAgent,
} from '../lib/merge';
import {
  importedForAgent,
  importedSmallerWords,
  smallerOf,
} from '../lib/opened-smaller';
import {
  beforeAfterForAgent,
  bookPhotosForAgent,
  exportForAgent,
  exportLibraryForAgent,
  exportPhotosForAgent,
  galleryPhotosForAgent,
  inksForAgent,
  pixelsForAgent,
  printPhotosForAgent,
  renderForAgent,
  slideshowPhotosForAgent,
  workVideoForAgent,
} from '../lib/render';
import { workerSandbox } from '../lib/sandbox';
import { agentCaller, currentAgent, sharesLocation, useAgents } from './agents';
import { useCallLog } from './call-log';
import { filesDeps } from './files';
import { modelsDeps } from './models';
import {
  lastEdit,
  noteAgentEdit,
  noteCall,
  noteHungUp,
  sceneNarrator,
} from './scene';
import { workspaceDeps } from './workspace';

/** The person at this device. There is no sign-in; every caller acts for them. */
const LOCAL: Principal = { userId: 'local' };

/** Longest side of the largest picture an agent is given to look at. */
const MAX_LOOK = 4096;

const PAGE = Symbol('a credential made in this page');

/**
 * A credential only code in this page can make (the test client, later the
 * AI panel): who it is and how much it may do. An outside agent proves
 * itself another way (a pairing token, through the desktop app).
 */

/** The steps of a photo the render worker could not draw, and why; why it couldn't calculate the photo at all. */
function failuresOf(photoId: string): {
  errors?: Record<string, string>;
  uncalculated?: string;
} {
  const { undrawn, failed } = usePhotoStore.getState().results[photoId] ?? {};
  return {
    ...(undrawn ? { errors: undrawn } : {}),
    ...(failed ? { uncalculated: failed } : {}),
  };
}

export type PageCredential = {
  [PAGE]: true;
  client: ClientInfo;
  mode: Mode;
};

export const pageCredential = (
  client: ClientInfo,
  mode: Mode,
): PageCredential => ({ [PAGE]: true, client, mode });

const isPageCredential = (value: unknown): value is PageCredential =>
  typeof value === 'object' && value !== null && PAGE in value;

const AGENT = Symbol('an outside agent the person paired');

/**
 * What the app's localhost endpoint hands on for a session: the pairing it
 * checked the token of. Only this package makes one (`serveAgents`).
 */
export type AgentCredential = { [AGENT]: true; agentId: string };

export const agentCredential = (agentId: string): AgentCredential => ({
  [AGENT]: true,
  agentId,
});

const isAgentCredential = (value: unknown): value is AgentCredential =>
  typeof value === 'object' && value !== null && AGENT in value;

/**
 * A script's edits of a photo (the `run` tool), committed directly, merge
 * into one undo entry: they share a key until an undo in the script starts
 * a new part. By run: how many undos it has made.
 */
const runParts = new Map<string, number>();

const runOf = (context: ToolContext) => {
  const run = context.meta[RUN_META];
  return typeof run === 'string' ? run : null;
};

/** Lines looked for in the document the caller sees (with what it proposed), until its call is over. */
const lookFor = (context: ToolContext, photoId: string): LookFor => ({
  wanted: () => !context.signal.aborted,
  ...(context.caller.scopes.includes('write')
    ? {}
    : { draft: proposedDocument(photoId)?.document }),
});

/** Puts edits on works that aren't open, as a person would in the edits' dialog. */
async function putOnWorks(
  edits: Edits,
  ids: readonly string[],
  parts: PasteHow['parts'],
  amount: number,
  said: (count: number) => { title: string; description: string },
) {
  const done = await pasteEdits(edits, ids, { parts, amount, light: null });
  if (done.changed.length) tellPasted(done, said(done.changed.length));
  return { changed: done.changed, missing: done.failed };
}

/** The editor's ports for a call: its canvas is the one of the document the caller sees. */
const portsFor = (context: ToolContext, photoId: string) =>
  photoPorts(photoId, {
    signal: context.signal,
    ...(context.caller.scopes.includes('write')
      ? {}
      : { document: proposedDocument(photoId)?.document }),
  });

/** What the window gives the document provider: the open photos and the proposal state. */
const documentDeps: DocumentDeps = {
  ...modelsDeps,
  photos(context) {
    const { order, photos, activeId } = usePhotoStore.getState();
    // A caller that commits works on the photos as they are; one that
    // proposes also reads what is proposed, so its calls build on each other.
    const direct = context.caller.scopes.includes('write');
    return {
      activeId,
      photos: order.flatMap((id): PhotoView[] => {
        const photo = photos[id];
        const seen = proposedDocument(id);
        if (!photo || !seen) return [];
        const document = direct ? photoDocument(photo) : seen.document;
        return [
          {
            id,
            name: photo.name,
            width: photo.source.width,
            height: photo.source.height,
            ...smallerOf(id),
            // The canvas of the document it reads, at full size.
            frame: layerFrame(photo, document),
            document,
            proposed: !direct && seen.proposed,
            ...failuresOf(id),
          },
        ];
      }),
    };
  },
  // A tool waits for a canvas only drawing sizes (a Trim) to be drawn, and for
  // what is selected to be what it was found as.
  frameSettled: async (photoId) => {
    await frameSettled(photoId);
    await selectionKept(photoId);
  },
  apply(context, photoId, edit) {
    if (context.caller.scopes.includes('write')) {
      const run = runOf(context);
      // A call is one decision, so one undo: a person's slider drags merge,
      // an agent's calls don't, however close together.
      const { key: _, ...alone } = edit;
      const before = lastEdit(photoId);
      usePhotoStore.getState().edit(
        photoId,
        () =>
          run
            ? {
                ...edit,
                key: `${run}:${runParts.get(run) ?? 0}`,
                // A script waits on renders, checks and models between its
                // edits: still one undo, however long it takes.
                mergeAnyTime: true,
              }
            : alone,
        { apart: true },
      );
      noteAgentEdit(photoId, context.caller.client.name, before);
      return 'applied';
    }
    useProposalStore
      .getState()
      .propose(photoId, context.caller.client.name, edit);
    // The person sees what is proposed: its photo opens.
    if (usePhotoStore.getState().activeId !== photoId) {
      usePhotoStore.getState().openPhoto(photoId);
    }
    return 'proposed';
  },
  async openImage(context, { name, mimeType, data, onto }) {
    const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
    const file = new File([bytes], name, { type: mimeType });
    // A font file goes into the photo `onto`'s fonts, for its text.
    if (isFontFile(file) && onto) {
      const opened = await openFont(file, name, onto);
      toast.add({
        title: `${context.caller.client.name} added a font`,
        description: `${shortenMiddle(opened.name)} is in this photo’s fonts.`,
      });
      return { photoId: onto, font: opened.font };
    }
    // A sound goes on the video timeline of the photo `onto`.
    if (isAudioFile(file) && onto) {
      const stepId = await openAudio(file, name, onto);
      toast.add({
        title: `${context.caller.client.name} added a sound`,
        description: `${shortenMiddle(name)} is on the video timeline.`,
      });
      return { photoId: onto, stepId };
    }
    // A video is a clip on the video timeline, on a new canvas or `onto`.
    if (isVideoFile(file)) {
      const opened = await openVideo(file, name, onto);
      toast.add({
        title: `${context.caller.client.name} opened a video`,
        description: `${shortenMiddle(name)} is open in the editor.`,
      });
      return opened;
    }
    // A layered file opens with its layers, saying what it left out.
    if (isPsdFile(file)) {
      const opened = await openPsd({ name, bytes: bytes.buffer });
      toast.add({
        title: `${context.caller.client.name} opened a picture`,
        description: opened.skipped.length
          ? `${shortenMiddle(name)} is open. Left out: ${opened.skipped.join(', ')}.`
          : `${shortenMiddle(name)} is open in the editor.`,
      });
      return {
        photoId: opened.photoId,
        skipped: opened.skipped,
        ...smallerOf(opened.photoId),
      };
    }
    // A PDF opens a photo a page, its drawing as layers.
    if (isPdfFile(file)) {
      const pages = await openPdfFiles([file]);
      if (!pages[0]) throw new Error(`${name} could not be opened as a PDF.`);
      toast.add({
        title: `${context.caller.client.name} opened a document`,
        description: `${shortenMiddle(name)} is open in the editor.`,
      });
      return { photoId: pages[0], pages, ...smallerOf(pages[0]) };
    }
    // As dropping the file does: HEIC is converted, a huge one scaled.
    const [photoId] = await openPhotoFiles([file]);
    if (!photoId) throw new Error(`${name} could not be opened as a picture.`);
    toast.add({
      title: `${context.caller.client.name} opened a picture`,
      description: `${shortenMiddle(name)} is open in the editor.`,
    });
    return { photoId, ...smallerOf(photoId) };
  },
  async openSvg(context, svg) {
    const opened = await openSvg(svg);
    // A new photo, not a change to one: made at once, and the person is told.
    toast.add({
      title: `${context.caller.client.name} opened a drawing`,
      description: [
        opened.skipped.length
          ? `${shortenMiddle(svg.name)} is open. Left out: ${opened.skipped.join(', ')}.`
          : `${shortenMiddle(svg.name)} is open in the editor.`,
        opened.fitted
          ? `It is ${Math.round(opened.fitted.width)} × ${Math.round(opened.fitted.height)} px, larger than a canvas holds yet: it opened smaller, its vectors scaled to fit.`
          : '',
      ]
        .filter(Boolean)
        .join(' '),
    });
    return opened;
  },
  svgAssets: (_context, hrefs) => Promise.resolve(svgAssets(hrefs)),
  layerPhotos: layerPhotosForAgent,
  mergePhotos: mergePhotosForAgent,
  collagePhotos: collagePhotosForAgent,
  async duplicatePhoto(context, photoId) {
    const copy = await duplicatePhoto(photoId);
    const name = usePhotoStore.getState().photos[copy]?.name ?? 'a copy';
    toast.add({
      title: `${context.caller.client.name} duplicated a photo`,
      description: `${shortenMiddle(name)} is open.`,
    });
    return copy;
  },
  renamePhoto(context, photoId, name) {
    const before = usePhotoStore.getState().photos[photoId]?.name;
    usePhotoStore.getState().renamePhoto(photoId, name);
    toast.add({
      title: `${context.caller.client.name} renamed a photo`,
      description: `${shortenMiddle(before ?? '')} is now ${shortenMiddle(name.trim())}.`,
    });
  },
  async recentWorks() {
    const { photos } = usePhotoStore.getState();
    const people = await peopleByPhoto();
    return Promise.all(
      (await loadWorks()).map(async (work) => ({
        id: work.id,
        name: work.name,
        editedAt: work.updatedAt,
        editedBy: work.editedBy,
        width: work.width,
        height: work.height,
        open: Boolean(photos[work.id]),
        photo: work.source.kind,
        createdAt: work.createdAt,
        edited: photos[work.id]
          ? photos[work.id].steps.length > 0
          : work.edited,
        info: photos[work.id]?.info ?? work.info,
        file: work.file,
        people: people[work.id] ?? [],
        broader: await broaderOf((photos[work.id]?.info ?? work.info).keywords),
      })),
    );
  },
  sharedLibrary,
  sharedLibraryItems,
  keepInSharedLibrary,
  removeFromSharedLibrary,
  keepLayers,
  libraryNews,
  async following(photoId, updates) {
    const make = await following(photoId, updates);
    const photo = usePhotoStore.getState().photos[photoId];
    return (now) => (photo ? make({ ...photo, ...now }) : null);
  },
  async keptLuts() {
    await loadLutLibrary();
    return keptLuts().map((lut) => ({
      id: lut.id,
      name: lut.name,
      ...(lut.title ? { title: lut.title } : {}),
      folder: groupName(lut),
      ...(lut.star ? { star: true } : {}),
    }));
  },
  openKeptLut(context, id) {
    const stop = new AbortController();
    const canceled = () => stop.abort();
    context.signal.addEventListener('abort', canceled, { once: true });
    return openLut(id, stop.signal).finally(() =>
      context.signal.removeEventListener('abort', canceled),
    );
  },
  lutFromPhoto,
  lutUsed: noteLutUsed,
  installedFonts,
  fontAxes: variableFontAxes,
  fontLetters: (font) => fontLetters(font, 400),
  async lensProfile(photoId, lens) {
    const found = await photoLensProfile(photoId, lens);
    return typeof found === 'string'
      ? { problem: profileProblemText(found) }
      : found;
  },
  async whitePaper(photoId, paperId) {
    const field = await fieldFor(photoId, paperId);
    return typeof field === 'string'
      ? { problem: noPaperText(field) }
      : { field, raw: isRawPhoto(photoId) };
  },
  findLenses: findLensProfiles,
  async addLens(text) {
    const { names } = await addLenses([
      { name: 'lens.lcp', text: async () => text },
    ]);
    return names.length
      ? { lens: names[0] }
      : { problem: 'It isn’t a lens profile with a lens in it.' };
  },
  async removeLens(name) {
    const found = (await ownLenses()).filter((each) => each.name === name);
    for (const { id } of found) await removeLens(id);
    return found.length > 0;
  },
  measureArea: (_context, photoId, least) =>
    measureSelected(photoId, { parts: { least } }),
  level: (context, photoId) => findLevel(photoId, lookFor(context, photoId)),
  perspective: (context, photoId, by, at) =>
    findPerspective(photoId, by, {
      ...lookFor(context, photoId),
      ...(at ? { draft: at.document, lens: at.lens } : {}),
    }),
  edges: (context, photoId) =>
    findPhotoEdges(photoId, lookFor(context, photoId).draft),
  speller: photoSpeller,
  learnedWords,
  learnWord,
  forgetWord,
  actions: savedActions,
  action: async (id) => (await savedAction(id))?.action ?? null,
  startRecording,
  stopRecording,
  actionFromHistory: (photoId, count, name) =>
    actionFromHistory(photoId, { last: count }, name),
  changeAction: (id, change) =>
    changeAction(id, (action) => changedAction(action, change)),
  removeAction: async (id) => (await removeAction(id)) !== null,
  async playAction(photoId, document, id) {
    const kept = await savedAction(id);
    return kept && playActionOnPhoto(photoId, document, kept);
  },
  // Actions played on works in Recent change them at once, so the person
  // is told, with what takes it back.
  async playOnWorks(context, workIds, actionId) {
    const kept = await savedAction(actionId);
    if (!kept) return { results: {}, missing: workIds };
    const played = await putOnPhotos(actionMaking(kept), workIds);
    const { changed, failed, skipped } = played;
    if (changed.length) {
      tellPasted(played, {
        title: `${context.caller.client.name} played an action on ${changed.length === 1 ? 'a photo' : `${changed.length} photos`}`,
      });
    }
    return {
      results: Object.fromEntries(
        workIds
          .filter((id) => !failed.includes(id))
          .map((id) => [
            id,
            { changed: changed.includes(id), skipped: skipped.get(id) ?? [] },
          ]),
      ),
      missing: failed,
    };
  },
  // Lightroom's library: what is said about photos is not an edit of them,
  // so it is done at once, and the person is told.
  async setInfo(context, ids, change) {
    const done = await changePhotoInfo(ids, change);
    if (done.changed.length) {
      toast.add({
        title: `${context.caller.client.name} described ${done.changed.length === 1 ? 'a photo' : `${done.changed.length} photos`}`,
        description: 'Stars, flags, labels, keywords or text changed.',
      });
    }
    return done;
  },
  // Settings put on works that aren't open change what is kept of them at
  // once, so the person is told, with an Undo.
  async syncWorks(context, fromId, workIds, parts) {
    const edits = await editsOf(fromId);
    if (!edits) throw new Error(`There is no photo ${fromId}.`);
    return putOnWorks(edits, workIds, parts, 100, (count) => ({
      title: `${context.caller.client.name} synced settings into ${count === 1 ? 'a work' : `${count} works`} in Recent`,
      description: `From ${shortenMiddle(edits.name)}.`,
    }));
  },
  async worksShowing(_context, words) {
    if (!(await canFindByLook())) {
      throw new Error(
        'This device hasn’t the model that finds photos by what they show: models lists it (looks), manage_model downloads it.',
      );
    }
    // What came since is looked at first, if it is few; the rest in turn.
    const unseen = await photosUnseen();
    if (unseen) await lookAtPhotos({ signal: AbortSignal.timeout(10_000) });
    return { ids: await photosShowing(words), unseen: await photosUnseen() };
  },
  async nudgeWorks(context, workIds, by) {
    const done = await putOnPhotos(littleMaking(by), workIds);
    if (done.changed.length) {
      const count = done.changed.length;
      tellPasted(done, {
        title: `${context.caller.client.name} changed ${count === 1 ? 'a work' : `${count} works`} in Recent a little`,
      });
    }
    return { changed: done.changed, missing: done.failed };
  },
  async presetWorks(context, preset, workIds, amount) {
    const { name, parts } = preset.preset;
    return putOnWorks(presetEdits(preset), workIds, parts, amount, (count) => ({
      title: `${context.caller.client.name} put a preset on ${count === 1 ? 'a work' : `${count} works`} in Recent`,
      description: shortenMiddle(name),
    }));
  },
  developPresets,
  developPreset,
  keepDevelopPreset,
  removeDevelopPreset,
  metadata: async (_context, id) => {
    const said = await photoMetadata(id);
    const focus = said && (await photoFocus(id).catch(() => null));
    return said && { ...said, ...(focus ? { focus } : {}) };
  },
  collections: () => photoCollections(),
  changeCollections: (_context, change) => changePhotoCollections(change),
  stacks: () => photoStacks(),
  changeStacks: (_context, change) => changePhotoStacks(change),
  metadataPresets: () => metadataPresets(),
  keepMetadataPresets: (_context, presets) => keepMetadataPresets(presets),
  keywordList: () => keywordList(),
  setKeyword: (_context, name, change) => setLibraryKeyword(name, change),
  bringKeywordFile: (_context, text) => bringKeywordFile(text),
  removeKeyword: (_context, name) => removeLibraryKeyword(name),
  peopleIndex: () => photoPeople(),
  changePeopleIndex: (_context, change) => changePhotoPeople(change),
  // Faces are looked for with the models on this device; the photos never
  // leave it, and the person is told.
  async scanPeople(context, ids, again) {
    const done = await findPeopleInPhotos({ ids: ids ?? undefined, again });
    if (done.scanned.length) {
      toast.add({
        title: `${context.caller.client.name} looked for faces in ${done.scanned.length === 1 ? 'a photo' : `${done.scanned.length} photos`}`,
        description: 'On this device, for People.',
      });
    }
    return done;
  },
  async findOpenEyes(_context, photoId, face, { all, ids }) {
    const found: EyesFound[] = [];
    const seen = await findOpenEyes(photoId, face, {
      all,
      ids,
      onFound: (one) => found.push(one),
    });
    for (const { look } of found) look.close();
    if ('unknown' in seen) return seen;
    return {
      found: found
        .sort((a, b) => a.off - b.off)
        .map(({ photo, name, points, amiss }) => ({
          photo,
          name,
          points,
          amiss,
        })),
      left: seen.left,
    };
  },
  openEyes: (context, { photoId, document }, face, from, sides) =>
    eyesReady(photoId, face, from, {
      sides,
      on: {
        document,
        ports: portsFor(context, photoId),
      },
    }),
  // Read with the models on this device; the photos never leave it.
  async readForCulling(context, ids, faces) {
    const done = await readForCulling({ ids: ids ?? undefined, faces });
    const read = Object.keys(done.readings).length;
    if (read) {
      toast.add({
        title: `${context.caller.client.name} looked over ${read === 1 ? 'a photo' : `${read} photos`}`,
        description: 'On this device, for culling.',
      });
    }
    return done;
  },
  findDuplicates: (_context, ids) => findDuplicates({ ids: ids ?? undefined }),
  async renamePhotos(context, ids, rule) {
    const names = photoNames(ids, rule, today()).filter(
      ({ name, next }) => name !== next,
    );
    const had = await renamePhotos(
      new Map(names.map(({ id, next }) => [id, next])),
    );
    if (had.size) {
      const notice = toast.add({
        title: `${context.caller.client.name} renamed ${had.size === 1 ? 'a photo' : `${had.size} photos`}`,
        description: 'Your files keep their names.',
        actionProps: {
          children: 'Undo',
          onClick: () => {
            toast.close(notice);
            void renamePhotos(had);
          },
        },
      });
    }
    return names.filter(({ id }) => had.has(id));
  },
  snapshots: (_context, photoId) => photoSnapshots(photoId),
  saveSnapshots(context, photoId, snapshots) {
    keepPhotoSnapshots(photoId, snapshots);
    toast.add({
      title: `${context.caller.client.name} changed the snapshots`,
      description: shortenMiddle(
        usePhotoStore.getState().photos[photoId]?.name ?? '',
      ),
    });
  },
  async virtualCopy(context, id) {
    const open = Boolean(usePhotoStore.getState().photos[id]);
    const copy = await virtualCopy(id);
    toast.add({
      title: `${context.caller.client.name} made a virtual copy`,
      description: open
        ? `${shortenMiddle(usePhotoStore.getState().photos[copy]?.name ?? '')} is open.`
        : 'It is in Recent.',
    });
    return { id: copy, open };
  },
  async watchedFolders() {
    const { states } = useWatchStates.getState();
    return (await loadWatched()).map((each) => ({
      ...each,
      state: states[each.id]?.state,
    }));
  },
  async watchFolder(context, settings) {
    if (!watchedFolders()) {
      throw new Error(
        'No folder can be watched here: this browser can’t look in one again.',
      );
    }
    const picked = await pickFolderToWatch();
    if (!picked) return null;
    const id = await watchFolder(picked.folder, settings);
    toast.add({
      title: `${context.caller.client.name} watches a folder`,
      description: shortenMiddle(picked.folder.name),
    });
    return id;
  },
  async setWatched(_context, id, change) {
    await setWatched(id, change);
  },
  async unwatchFolder(_context, id) {
    await unwatchFolder(id);
  },
  async scanPhotos(_context, id) {
    const found = await findOnScan(id);
    if (!found) throw new Error(`The file of photo ${id} isn’t there.`);
    return found.boxes;
  },
  async splitScan(context, id, boxes) {
    const made = await splitScan(id, boxes);
    toast.add({
      title: `${context.caller.client.name} split a scan`,
      description: `Its ${made.length} photos are in Recent.`,
    });
    return made;
  },
  async smallCopy(context, id, keep) {
    if (keep) {
      const { failed } = await keepSmall([id]);
      if (failed.length) {
        throw new Error(
          `No small copy of ${id}: it isn’t a work in Recent, or its file isn’t there.`,
        );
      }
    } else await removeSmall([id]);
    toast.add({
      title: keep
        ? `${context.caller.client.name} kept a small copy`
        : `${context.caller.client.name} removed a small copy`,
    });
  },
  async importPhotos(context, files, options) {
    const done = await importPhotos(
      files.map(
        ({ name, mimeType, data }) =>
          new File(
            [Uint8Array.from(atob(data), (char) => char.charCodeAt(0))],
            name,
            // Its time on the agent's side isn't known: duplicates go by
            // name and size.
            { type: mimeType, lastModified: 0 },
          ),
      ),
      options,
    );
    if (done.imported.length) {
      toast.add({
        title: `${context.caller.client.name} imported ${done.imported.length === 1 ? 'a photo' : `${done.imported.length} photos`}`,
        description: [
          'They are in Recent.',
          importedSmallerWords(done.imported),
        ]
          .filter(Boolean)
          .join(' '),
      });
    }
    return {
      imported: importedForAgent(done.imported),
      duplicates: done.duplicates,
      failed: done.failed,
    };
  },
  async bringLibrary(context, { data }) {
    const file = new Blob([
      Uint8Array.from(atob(data), (char) => char.charCodeAt(0)),
    ]);
    const { stopped: _, ...done } = await bringPhotosFile(
      await lookAtPhotosFile(await readPhotosFile(file)),
    );
    toast.add({
      title: `${context.caller.client.name} brought in a library`,
      description: `New in Recent: ${done.came.length}. Changed: ${done.changed.length}. Kept as copies: ${done.copies.length}.`,
    });
    return done;
  },
  async openRecent(context, workId) {
    const opened = await openWork(workId);
    if ('problem' in opened) throw new Error(opened.problem);
    if ('pick' in opened) {
      return {
        waiting:
          opened.pick === 'pictures'
            ? 'A file its layers use (a picture put on it, the file it came from) isn’t where it was. The app asks the person to find it, or to open without it.'
            : opened.pick === 'missing'
              ? 'The photo isn’t where it was. The app asks the person to pick it again.'
              : 'This device kept only the settings, not the photo. The app asks the person to pick it again.',
      };
    }
    toast.add({
      title: `${context.caller.client.name} opened a recent work`,
      description: `${shortenMiddle(usePhotoStore.getState().photos[opened.opened]?.name ?? '')} is open in the editor.`,
    });
    return { photoId: opened.opened, ...smallerOf(opened.opened) };
  },
  async newCanvas(context, spec) {
    const photoId = await newCanvas(spec);
    if (!photoId) throw new Error('The canvas could not open.');
    // A new photo, not a change to one: made at once, and the person is told.
    toast.add({
      title: `${context.caller.client.name} started a canvas`,
      description: `${spec.width}×${spec.height} px. It is open in the editor.`,
    });
    return photoId;
  },
  // The editor's own ports (paper.js, a font's files, the render worker):
  // drawn on the document the caller sees (with what it proposed); the
  // edit that uses what they make is applied as any other.
  // The call's signal stops what can be stopped (a trace): the agent
  // canceled it (`notifications/cancelled`); a hang-up is not a cancel.
  ports: portsFor,
  // Auto Sync is the window's setting: the person is told when it changes.
  autoSync: () => autoSync(),
  setAutoSync(context, sync) {
    const was = autoSync();
    setAutoSync(sync);
    if (!sync === !was) return;
    toast.add({
      title: sync
        ? `${context.caller.client.name} turned on auto sync`
        : `${context.caller.client.name} turned off auto sync`,
      ...(sync
        ? {
            description: `Changes to ${shortenMiddle(usePhotoStore.getState().photos[sync.from ?? '']?.name ?? '')} are made on the other photos too.`,
          }
        : {}),
    });
  },
  // Where photos were taken, as the person lets this caller know it.
  sharesLocation,
  // ⌘Z's own path: the photo's undo history.
  history(context, photoId, action) {
    const run = runOf(context);
    if (run) runParts.set(run, (runParts.get(run) ?? 0) + 1);
    return usePhotoStore.getState()[action](photoId);
  },
  photoHistory: (_context, photoId) =>
    historyOf(usePhotoStore.getState(), photoId),
  walkHistory(context, photoId, to) {
    const run = runOf(context);
    if (run) runParts.set(run, (runParts.get(run) ?? 0) + 1);
    const { goTo, bringBack } = usePhotoStore.getState();
    return 'leftId' in to
      ? bringBack(photoId, to.leftId)
      : goTo(photoId, to.entryId);
  },
  clearHistory: (_context, photoId) => clearHistory(photoId),
};

let server: DirectorServer | null = null;

/**
 * This window's Director, made on first use: the MCP server over the open
 * photos. It does not know how messages reach it; a caller connects with a
 * credential and gets the scopes its mode allows.
 */
export function windowDirector(): DirectorServer {
  const host = agentHost();
  server ??= new DirectorServer({
    name: 'toollyst-photo',
    version: '1.0.0',
    instructions: DIRECTOR_INSTRUCTIONS,
    // A few tools listed; the rest are run's methods, found with help.
    listed: LISTED_TOOLS,
    providers: [
      createDocumentProvider(documentDeps),
      createRenderProvider({
        photos: documentDeps.photos,
        photoHistory: documentDeps.photoHistory,
        snapshots: documentDeps.snapshots,
        render: renderForAgent,
        maxSize: MAX_LOOK,
        exportFile: exportForAgent,
        exportPhotos: exportPhotosForAgent,
        exportLibrary: exportLibraryForAgent,
        printPhotos: printPhotosForAgent,
        bookPhotos: bookPhotosForAgent,
        galleryPhotos: galleryPhotosForAgent,
        beforeAfterPhotos: beforeAfterForAgent,
        slideshowPhotos: slideshowPhotosForAgent,
        workVideo: workVideoForAgent,
        exportPresets,
        saveExportPreset,
        removeExportPreset,
        async exportFolders() {
          const [folders, works] = [await loadPublished(), await loadWorks()];
          return folders.map((folder) => ({
            id: folder.id,
            name: folder.folder.name,
            photos: folder.photos.length,
            edited: behind(folder, works),
          }));
        },
        async keepUpFolder(_context, id, existing) {
          const done = await keepUp(id, { existing });
          if (done === 'gone') {
            throw new Error(
              'There is no such folder, or it may not be written in: the person exports to it again.',
            );
          }
          if ('changed' in done) return done;
          const { exported } = done;
          return {
            files: exported?.files ?? 0,
            failed:
              exported?.failed.map(({ name, why }) => `${name}: ${why}`) ?? [],
          };
        },
      }),
      createCheckProvider({
        photos: documentDeps.photos,
        pixels: pixelsForAgent,
        inksIn: inksForAgent,
        levels: levelsOf,
        measureSelection: (_context, photoId) => measureSelection(photoId),
      }),
      createWorkspaceProvider(workspaceDeps(documentDeps.photos)),
      createModelsProvider(modelsDeps),
      // Files on the computer: only where the app has a host for agents.
      ...(host
        ? [createFilesProvider(filesDeps(host, documentDeps.photos))]
        : []),
      // A script that calls every tool above in one go, and help.
      // What a script says it does goes to the person watching.
      createRunProvider({ sandbox: workerSandbox, narrate: sceneNarrator }),
    ],
    async authenticate(credential): Promise<Caller> {
      if (isAgentCredential(credential)) {
        const agent = await currentAgent(credential.agentId);
        if (!agent) throw new AuthError('This agent is no longer paired.');
        const { id, name } = agent;
        return agentCaller({
          principal: LOCAL,
          client: { id, kind: 'external', name },
          // What the person allows now: changing the mode in Connections
          // applies to the next call, without reconnecting.
          get scopes() {
            const now = useAgents
              .getState()
              .agents.find((candidate) => candidate.id === id);
            return now ? scopesFor(now.mode) : [];
          },
        });
      }
      if (!isPageCredential(credential)) throw new AuthError();
      return {
        principal: LOCAL,
        client: credential.client,
        scopes: scopesFor(credential.mode),
      };
    },
    onCall: (record) => noteCall(useCallLog.getState().record(record)),
    // A hang-up is not a cancel: what the agent asked for is done, and
    // the turn's end says it went away.
    onHungUp: ({ caller, outcome }) => {
      if (outcome === 'ok') noteHungUp(caller.client.id);
    },
  });
  return server;
}
