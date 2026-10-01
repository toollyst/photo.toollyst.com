import {
  AuthError,
  type Caller,
  type ClientInfo,
  DirectorServer,
  type Mode,
  type Principal,
  scopesFor,
} from '@photo/director';
import {
  createDocumentProvider,
  createRenderProvider,
  type DocumentDeps,
  type PhotoView,
} from '@photo/director-providers';
import {
  proposedDocument,
  showCanvas,
  usePhotoStore,
  usePresetStore,
  useProposalStore,
} from '@photo/editor';

import { renderForAgent } from '../lib/render';
import { useCallLog } from './call-log';

/** The person at this device. There is no sign-in; every caller acts for them. */
const LOCAL: Principal = { userId: 'local' };

/** Longest side of the largest picture an agent is given to look at. */
const MAX_LOOK = 2048;

const PAGE = Symbol('a credential made in this page');

/**
 * A credential only code in this page can make (the test client, later the
 * AI panel): who it is and how much it may do. An outside agent proves
 * itself another way (a pairing token, through the desktop app).
 */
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

/** What the window gives the document provider: the open photos and the proposal state. */
const documentDeps: DocumentDeps = {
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
        return [
          {
            id,
            name: photo.name,
            width: photo.source.width,
            height: photo.source.height,
            document: direct
              ? {
                  steps: photo.steps,
                  groups: photo.groups,
                  selection: photo.selection,
                }
              : seen.document,
            proposed: !direct && seen.proposed,
          },
        ];
      }),
    };
  },
  recipes() {
    const presets = usePresetStore.getState();
    presets.load();
    return usePresetStore
      .getState()
      .userPresets.map(({ id, name, steps }) => ({ id, name, steps }));
  },
  apply(context, photoId, edit) {
    if (context.caller.scopes.includes('write')) {
      usePhotoStore.getState().edit(photoId, () => edit);
      return 'applied';
    }
    useProposalStore
      .getState()
      .propose(photoId, context.caller.client.name, edit);
    // The person sees what is proposed: its photo opens, on phones the picture.
    if (usePhotoStore.getState().activeId !== photoId) {
      usePhotoStore.getState().openPhoto(photoId);
    }
    showCanvas();
    return 'proposed';
  },
};

let server: DirectorServer | null = null;

/**
 * This window's Director, made on first use: the MCP server over the open
 * photos. It does not know how messages reach it; a caller connects with a
 * credential and gets the scopes its mode allows.
 */
export function windowDirector(): DirectorServer {
  server ??= new DirectorServer({
    name: 'toollyst-photo',
    version: '1.0.0',
    instructions:
      'Edits the photos open in the Toollyst photo editor. Start with list_photos, look with render_photo, and find tools with list_tools and get_tool. Changes are proposed: the person sees a preview and accepts or discards them.',
    providers: [
      createDocumentProvider(documentDeps),
      createRenderProvider({
        photos: documentDeps.photos,
        render: renderForAgent,
        maxSize: MAX_LOOK,
      }),
    ],
    async authenticate(credential): Promise<Caller> {
      if (!isPageCredential(credential)) throw new AuthError();
      return {
        principal: LOCAL,
        client: credential.client,
        scopes: scopesFor(credential.mode),
      };
    },
    onCall: (record) => useCallLog.getState().record(record),
  });
  return server;
}
