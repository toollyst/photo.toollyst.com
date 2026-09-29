'use client';

import { getTool } from '@photo/tools';
import { useEffect, useState } from 'react';

import { Button } from '@/src/shared/ui/shadcn/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/src/shared/ui/shadcn/dialog';
import { Input } from '@/src/shared/ui/shadcn/input';
import { toast } from '@/src/shared/ui/shadcn/toast';

import { usePresetStore } from '../model/store';

/**
 * Names a preset: new steps passed to `openSave`, or a saved preset passed to
 * `openRename`. Mounted once in the workspace.
 */
export function SavePresetDialog() {
  const saving = usePresetStore((s) => s.saving);
  const renaming = usePresetStore((s) => s.renaming);
  const [name, setName] = useState('');
  useEffect(() => setName(renaming?.name ?? ''), [renaming]);
  const steps = saving ?? renaming?.steps ?? null;
  const close = () => {
    usePresetStore.getState().closeSave();
    setName('');
  };
  const save = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const store = usePresetStore.getState();
    if (renaming) {
      store.rename(renaming.id, trimmed);
    } else if (saving) {
      store.save(trimmed, saving);
      toast.add({
        type: 'success',
        title: 'Preset saved',
        description: `${trimmed} is in Presets, in the Tools window.`,
      });
    }
    close();
  };

  return (
    <Dialog open={!!steps} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {renaming ? 'Rename preset' : 'Save steps as a preset'}
          </DialogTitle>
          <DialogDescription>
            Apply these steps to any photo in one click. Presets are kept in
            this browser.
          </DialogDescription>
        </DialogHeader>
        <form
          id="save-preset"
          className="grid grid-cols-1 gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <Input
            aria-label="Preset name"
            placeholder="My preset"
            maxLength={60}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <ol className="grid grid-cols-1 gap-1 text-sm text-muted-foreground">
            {steps?.map((step, index) => {
              const tool = getTool(step.toolId);
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: steps are listed in order and never move here
                <li key={index} className="flex items-center gap-2">
                  <span className="w-4 font-mono text-[11px]">{index + 1}</span>
                  {tool ? <tool.icon className="size-3.5 shrink-0" /> : null}
                  <span className="[overflow-wrap:anywhere]">
                    {tool?.name ?? 'Unavailable tool'}
                  </span>
                </li>
              );
            })}
          </ol>
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form="save-preset" disabled={!name.trim()}>
            {renaming ? 'Rename' : 'Save preset'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
