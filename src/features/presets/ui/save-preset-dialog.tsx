'use client';

import { fieldSpec } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { PinIcon } from 'lucide-react';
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
  // What Quick will show: each pinned setting, under its name there.
  const pins = (steps ?? []).flatMap((step) => {
    const tool = getTool(step.toolId);
    if (!tool) return [];
    return Object.entries(step.knobs ?? {})
      .filter(([key]) => key in tool.fields)
      .map(([key, knob]) => {
        const label = fieldSpec(tool, key).label;
        return { name: knob.label ?? label, from: `${tool.name} · ${label}` };
      });
  });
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
        title: 'Recipe saved',
        description: `${trimmed} is in Recipes in the Tools window, and in Quick.`,
      });
    }
    close();
  };

  return (
    <Dialog open={!!steps} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {renaming ? 'Rename recipe' : 'Save as recipe'}
          </DialogTitle>
          <DialogDescription>
            Apply these layers to any photo in one click. Recipes are kept in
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
            aria-label="Recipe name"
            placeholder="My recipe"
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
          <section
            aria-label="Shown in Quick"
            className="grid grid-cols-1 gap-1.5 border-t pt-3"
          >
            <h3 className="text-xs font-semibold whitespace-nowrap">
              Shown in Quick
            </h3>
            {pins.length ? (
              <ul className="grid grid-cols-1 gap-1">
                {pins.map((pin, index) => (
                  <li
                    // biome-ignore lint/suspicious/noArrayIndexKey: pins are listed in order and never move here
                    key={index}
                    className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg bg-muted px-2.5 py-1.5 text-sm"
                  >
                    <PinIcon className="size-3.5 shrink-0 fill-current text-brand" />
                    <span className="font-medium [overflow-wrap:anywhere]">
                      {pin.name}
                    </span>
                    <span className="ml-auto font-mono text-[11px] whitespace-nowrap text-muted-foreground">
                      {pin.from}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">
                Nothing pinned, so Quick applies it as it is. Pin settings with
                the pin next to them in Properties.
              </p>
            )}
          </section>
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form="save-preset" disabled={!name.trim()}>
            {renaming ? 'Rename' : 'Save recipe'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
