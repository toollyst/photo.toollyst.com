// The workspace provider (docs/agent-parity.md P2): what the person sees and
// moving that as the person would: showing a photo or Home, selecting a
// layer, closing a photo, and (where the app can) a picture of the app's
// window. None of it changes a photo's layers, so nothing here is proposed;
// closing a photo needs permission to change photos directly.

import {
  jsonResult,
  type Provider,
  type ToolContext,
  tool,
} from '@photo/director-mcp';
import { SAME_BY, type Selection, sameAs } from '@photo/doc';
import { z } from 'zod';

import type { PhotoAccess } from '../document/deps';
import { PhotoId, photoOf } from '../document/target';
import type { RenderedPhoto } from '../render/provider';

/** What the person sees. */
export type WorkspaceView = {
  /** Home (the recent works), or the editor with a photo. */
  showing: { kind: 'home' } | { kind: 'photo'; photoId: string };
  /** The open photos, in the order they were opened. */
  open: string[];
};

export type ShowTarget = { kind: 'home' } | { kind: 'photo'; photoId: string };

export type WorkspaceDeps = PhotoAccess & {
  workspace(context: ToolContext): WorkspaceView;
  show(context: ToolContext, target: ShowTarget): void;
  /**
   * Selects in a photo, and shows that photo with the layer's settings;
   * `picked` steps are picked together with it, as ⇧-clicks pick them.
   */
  select(
    context: ToolContext,
    photoId: string,
    selection: Selection,
    picked?: string[],
  ): void;
  /** Closes a photo with its layers. */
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
    const named = (id: string) => ({
      photoId: id,
      name: photos.find((photo) => photo.id === id)?.name ?? id,
    });
    return {
      showing:
        now.showing.kind === 'photo'
          ? { kind: 'photo', ...named(now.showing.photoId) }
          : now.showing,
      open: now.open.map(named),
    };
  };

  const tools = [
    tool({
      name: 'get_workspace',
      title: 'See how the editor stands',
      description:
        'What the person sees now: Home or the editor with which photo, and the open photos.',
      scope: 'read',
      readOnly: true,
      input: z.object({}).describe('Nothing.'),
      run: async (_input, context) => jsonResult(view(context)),
    }),
    tool({
      name: 'show',
      title: 'Show a photo or Home',
      description:
        'Changes what the person sees: a photo in the editor (it becomes the one being edited), or Home. Nothing in a photo changes; open photos stay open. Use it to point the person at what you are talking about.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          what: z.enum(['photo', 'home']).describe('What to show.'),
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
          deps.show(context, { kind: 'home' });
        }
        return jsonResult(view(context));
      },
    }),
    tool({
      name: 'select',
      title: 'Select a layer',
      description:
        'Selects a step or a group in a photo, as clicking it in the layer stack does, and shows that photo with that layer’s settings. "output" selects the export settings, "source" the photo itself (Background). `same` also picks every shown, unlocked thing like the step in that way (Illustrator’s Select › Same; "shape" is Global Edit: the same shape at any size) and returns their ids. Nothing in the photo changes.',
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
          same: z
            .enum(SAME_BY)
            .nullable()
            .optional()
            .describe('Pick the things like this step by this too.'),
        })
        .describe('What to select.'),
      run: async ({ photoId, id, same }, context) => {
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
        if (same) {
          const picked = sameAs(document, id, same);
          if (!picked.length) {
            throw new Error(
              `${id} has no ${same} to be alike in (a step, not a layer: get_photo ids).`,
            );
          }
          deps.select(context, photo.id, selection, picked);
          return jsonResult({ photoId: photo.id, selected: id, picked });
        }
        deps.select(context, photo.id, selection);
        return jsonResult({ photoId: photo.id, selected: id });
      },
    }),
    tool({
      name: 'close_photo',
      title: 'Close a photo',
      description:
        'Closes a photo with its layers. Its work stays in Home’s Recent; an output not downloaded is gone. Only with permission to change photos directly.',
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
          'A picture of the editor’s window as the person sees it now: the photo, the editor around it, any proposal waiting. render_photo is better for the photo itself.',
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
