// The workspace provider (docs/agent-parity.md P2): what the person sees and
// how the windows stand, and moving that as the person would: showing a
// photo, Start or Samples, selecting what the Properties window shows,
// showing or hiding a window, closing a photo, and (where the app can) a
// picture of the app's window. None of it changes a photo's layers, so
// nothing here is proposed; closing a photo needs permission to change
// photos directly.

import {
  jsonResult,
  type Provider,
  type ToolContext,
  tool,
} from '@photo/director';
import type { Selection } from '@photo/engine-director';
import { z } from 'zod';

import type { DocumentDeps } from '../document/deps';
import { PhotoId, photoOf } from '../document/target';
import type { RenderedPhoto } from '../render/provider';

/** What the person sees, and the windows around it. */
export type WorkspaceView = {
  /** Pro or Quick (the desktop app is Pro only). */
  view: 'quick' | 'pro';
  /** What fills the middle: the Start page, Samples, or a photo. */
  showing:
    | { kind: 'start' }
    | { kind: 'samples' }
    | { kind: 'photo'; photoId: string };
  /** Photos with a tab open, in order. */
  tabs: string[];
  /** The docked windows, in the Windows menu's order. */
  windows: {
    id: string;
    title: string;
    side: 'left' | 'right';
    shown: boolean;
  }[];
};

export type ShowTarget =
  | { kind: 'start' }
  | { kind: 'samples' }
  | { kind: 'photo'; photoId: string };

export type WorkspaceDeps = Pick<DocumentDeps, 'photos'> & {
  workspace(context: ToolContext): WorkspaceView;
  show(context: ToolContext, target: ShowTarget): void;
  /** Selects in a photo, and shows that photo: the Properties window shows it. */
  select(context: ToolContext, photoId: string, selection: Selection): void;
  setWindow(context: ToolContext, windowId: string, shown: boolean): void;
  /** Closes a photo with its layers, as Remove in the Photos window does. */
  close(context: ToolContext, photoId: string): void;
  /**
   * A picture of the app's window as the person sees it. Only where the app
   * can take one (the desktop app); without it there is no such tool.
   */
  capture?(context: ToolContext): Promise<RenderedPhoto>;
};

export function createWorkspaceProvider(deps: WorkspaceDeps): Provider {
  const view = (context: ToolContext) => {
    const now = deps.workspace(context);
    const { photos } = deps.photos(context);
    const nameOf = (id: string) =>
      photos.find((photo) => photo.id === id)?.name ?? id;
    return {
      view: now.view,
      showing:
        now.showing.kind === 'photo'
          ? {
              kind: 'photo',
              photoId: now.showing.photoId,
              name: nameOf(now.showing.photoId),
            }
          : now.showing,
      tabs: now.tabs.map((id) => ({ photoId: id, name: nameOf(id) })),
      windows: now.windows,
    };
  };

  const tools = [
    tool({
      name: 'get_workspace',
      title: 'See how the editor stands',
      description:
        'What the person sees now: Pro or Quick, what fills the middle (the Start page, Samples, or which photo), the photos with a tab open, and the docked windows (Photos, Layers, Tools, Properties …) with whether each is shown. Window ids are what set_window takes.',
      scope: 'read',
      readOnly: true,
      input: z.object({}).describe('Nothing.'),
      run: async (_input, context) => jsonResult(view(context)),
    }),
    tool({
      name: 'show',
      title: 'Show a photo, Start or Samples',
      description:
        'Changes what fills the middle of the editor, as the tabs do: a photo (it becomes the one being edited), the Start page, or Samples. Nothing in a photo changes. Use it to point the person at what you are talking about.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          what: z.enum(['photo', 'start', 'samples']).describe('What to show.'),
          photoId: PhotoId.describe(
            'For a photo: its id, from list_photos. Otherwise null.',
          ),
        })
        .describe('What to show.'),
      run: async ({ what, photoId }, context) => {
        if (what === 'photo') {
          if (!photoId) throw new Error('Give the photoId to show.');
          const { photo } = photoOf(deps, context, photoId);
          deps.show(context, { kind: 'photo', photoId: photo.id });
        } else {
          deps.show(context, { kind: what });
        }
        return jsonResult(view(context));
      },
    }),
    tool({
      name: 'select',
      title: 'Select a layer',
      description:
        'Selects a step or a group in a photo, as clicking its row in Layers does, and shows that photo: the Properties window then shows its settings for the person. "output" selects the export settings, "source" the photo itself (Background). Nothing in the photo changes.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          id: z
            .string()
            .min(1)
            .describe(
              'stepId or groupId from get_photo, or "output" or "source".',
            ),
        })
        .describe('What to select.'),
      run: async ({ photoId, id }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const { document } = photo;
        const selection: Selection =
          id === 'output' || id === 'source'
            ? { kind: id }
            : document.steps.some((step) => step.id === id)
              ? { kind: 'step', stepId: id }
              : document.groups[id]
                ? { kind: 'group', groupId: id }
                : (() => {
                    throw new Error(
                      `The photo has no step or group ${id}. get_photo shows them.`,
                    );
                  })();
        deps.select(context, photo.id, selection);
        return jsonResult({ photoId: photo.id, selected: id });
      },
    }),
    tool({
      name: 'set_window',
      title: 'Show or hide a window',
      description:
        'Shows or hides one of the docked windows (Photos, Layers, Tools, Properties …), as the Windows menu does. get_workspace lists their ids and whether each is shown.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          windowId: z
            .string()
            .min(1)
            .describe('A window id from get_workspace.'),
          shown: z.boolean().describe('True to show it, false to hide it.'),
        })
        .describe('Which window, and whether to show it.'),
      run: async ({ windowId, shown }, context) => {
        const known = deps.workspace(context).windows;
        if (!known.some((window) => window.id === windowId)) {
          throw new Error(
            `There is no window ${windowId}. Windows: ${known.map((window) => window.id).join(', ')}.`,
          );
        }
        deps.setWindow(context, windowId, shown);
        return jsonResult(view(context));
      },
    }),
    tool({
      name: 'close_photo',
      title: 'Close a photo',
      description:
        'Closes a photo with its layers, as Remove in the Photos window does. Its output is gone unless it was downloaded. Only with permission to change photos directly.',
      scope: 'write',
      readOnly: false,
      destructive: true,
      input: z.object({ photoId: PhotoId }).describe('Which photo.'),
      run: async ({ photoId }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        deps.close(context, photo.id);
        return jsonResult({ closed: photo.id, name: photo.name });
      },
    }),
  ];

  const { capture } = deps;
  if (capture) {
    tools.push(
      tool({
        name: 'capture_window',
        title: 'See the editor’s window',
        description:
          'A picture of the editor’s window as the person sees it now: the photo, the Layers and Properties windows, any proposal waiting. Use it to see what the person sees; render_photo is better for the photo itself. The picture goes to you and your provider.',
        scope: 'render',
        readOnly: true,
        input: z.object({}).describe('Nothing.'),
        run: async (_input, context) => {
          const picture = await capture(context);
          return {
            content: [
              {
                type: 'image',
                data: picture.data,
                mimeType: picture.mimeType,
              },
              {
                type: 'text',
                text: JSON.stringify({
                  width: picture.width,
                  height: picture.height,
                }),
              },
            ],
          };
        },
      }),
    );
  }

  return { name: 'workspace', tools };
}
