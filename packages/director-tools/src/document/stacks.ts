// Lightroom's stacks as a tool: photos of one moment kept under the one on
// top (by workId, open or kept: the same id), made by hand or by capture
// time. Not an edit of a photo: done at once.

import {
  type JsonObject,
  jsonResult,
  type Tool,
  tool,
} from '@photo/director-mcp';
import {
  autoStack,
  expandStack,
  leaveStacks,
  MAX_STACK_GAP,
  moveToTop,
  type PhotoStack,
  stackWorks,
  unstack,
} from '@photo/doc';
import { z } from 'zod';

import type { Library, RecentWorks } from './deps';
import { itemOf } from './library';

const stackOut = (stack: PhotoStack): JsonObject => ({
  stackId: stack.id,
  workIds: stack.works,
  ...(stack.expanded ? { expanded: true } : {}),
});

export function stackTools(deps: Library & RecentWorks): Tool[] {
  return [
    tool({
      name: 'stacks',
      title: 'Stacks',
      description:
        'Lightroom’s stacks: photos of one moment under the one on top, shown as it until expanded. "list" (each stackId and its workIds, top first); "stack" workIds, the first on top (a stack one is in joins); "unstack" a stackId; "remove" workIds from theirs; "top" puts a workId on top; "expand", "collapse" a stackId; "auto" stacks photos in none taken within `seconds` of the one before (Auto-Stack by Capture Time). Changing needs Propose or Auto; done at once.',
      scope: 'read',
      readOnly: false,
      input: z
        .object({
          action: z.enum([
            'list',
            'stack',
            'unstack',
            'remove',
            'top',
            'expand',
            'collapse',
            'auto',
          ]),
          stackId: z.string().min(1).nullable(),
          workIds: z
            .array(z.string().min(1))
            .max(500)
            .nullable()
            .describe('stack, remove: photos (workIds or photoIds); top: one.'),
          seconds: z
            .number()
            .min(0)
            .max(MAX_STACK_GAP)
            .nullable()
            .describe('auto: the longest gap; null for 60.'),
        })
        .describe('The action and what it needs.'),
      run: async ({ action, stackId, workIds, seconds }, context) => {
        const stacks = await deps.stacks(context);
        if (action === 'list') {
          return jsonResult({ stacks: stacks.map(stackOut) });
        }
        if (!context.caller.scopes.includes('propose')) {
          throw new Error(
            `Not allowed: ${action} needs permission to propose changes (Propose or Auto), which this connection does not have.`,
          );
        }
        const known = (id: string | null) => {
          const stack = stacks.find((each) => each.id === id);
          if (!stack) {
            throw new Error(
              `There is no stack ${id ?? ''}: "list" lists them.`,
            );
          }
          return stack.id;
        };
        let next: PhotoStack[] | null = null;
        let made: string[] = [];
        switch (action) {
          case 'stack': {
            const stacked = stackWorks(stacks, workIds ?? []);
            if (!stacked) throw new Error('stack takes two workIds or more.');
            next = stacked.stacks;
            made = [stacked.id];
            break;
          }
          case 'unstack':
            next = unstack(stacks, known(stackId));
            break;
          case 'remove':
            if (!workIds?.length) throw new Error('remove takes workIds.');
            next = leaveStacks(stacks, workIds);
            break;
          case 'top':
            next = moveToTop(stacks, workIds?.[0] ?? '');
            if (!next) throw new Error('top takes a workId in a stack.');
            break;
          case 'expand':
          case 'collapse':
            next = expandStack(stacks, known(stackId), action === 'expand');
            break;
          case 'auto': {
            const items = (await deps.recentWorks(context)).map(itemOf);
            const auto = autoStack(stacks, items, seconds ?? 60);
            next = auto.stacks;
            made = auto.made;
            break;
          }
        }
        if (next) await deps.saveStacks(context, next);
        const out = next ?? stacks;
        return jsonResult({
          stacks: out.map(stackOut),
          ...(made.length ? { made } : {}),
        });
      },
    }),
  ];
}
