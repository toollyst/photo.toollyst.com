'use client';

import { DiamondIcon, ImageIcon, SlidersHorizontalIcon } from 'lucide-react';

import {
  nodeOf,
  outputOf,
  type Photo,
  usePhotoStore,
} from '@/src/entities/photo';
import { getTool } from '@/src/entities/tool';
import { StepHeaderActions } from '@/src/features/edit-steps';
import {
  formatBytes,
  formatDimensions,
  formatImageType,
  percentChange,
} from '@/src/shared/lib/format';
import { cn } from '@/src/shared/lib/utils';
import { HelpTip } from '@/src/shared/ui/help-tip';
import { scrollAreaClass } from '@/src/shared/ui/panel';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/src/shared/ui/shadcn/empty';

type SettingsPanelProps = { className?: string; style?: React.CSSProperties };

function Header({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="sticky top-0 z-10 flex min-h-11 shrink-0 items-center gap-2 border-b bg-sidebar py-1.5 pr-2 pl-4">
      <span className="text-brand [&_svg]:size-4">{icon}</span>
      <h2 className="min-w-0 truncate text-sm font-semibold">{title}</h2>
      {children}
    </header>
  );
}

function Facts({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-3 px-4 py-4 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between gap-3">
          <dt className="shrink-0 text-muted-foreground">{label}</dt>
          <dd className="min-w-0 truncate text-right font-mono text-xs">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function PhotoSettings({ photo }: { photo: Photo }) {
  const results = usePhotoStore((s) => s.results[photo.id]);
  const node = nodeOf(photo, results);

  if (node.kind === 'step') {
    const { step, index } = node;
    const tool = getTool(step.toolId);
    if (!tool) {
      return (
        <>
          <Header icon={<SlidersHorizontalIcon />} title="Unavailable tool" />
          <p className="px-4 py-4 text-sm text-muted-foreground">
            This tool is no longer available. Remove the step to continue.
          </p>
        </>
      );
    }
    const { Settings } = tool;
    return (
      <>
        <Header icon={<tool.icon />} title={`${tool.name} settings`}>
          <span className="shrink-0 rounded-md bg-brand/10 px-1.5 py-0.5 font-mono text-[11px] whitespace-nowrap text-brand">
            Step {index + 1}
          </span>
          <HelpTip label={`About ${tool.name}`}>
            <p>{tool.description}</p>
            <p className="text-muted-foreground">
              Changes apply as you edit and the steps below update. ⌘Z undoes.
            </p>
          </HelpTip>
          <span className="flex-1" />
          <StepHeaderActions
            photoId={photo.id}
            index={index}
            enabled={step.enabled}
          />
        </Header>
        <div className={cn('px-4 py-4', !step.enabled && 'opacity-60')}>
          <Settings
            params={step.params}
            input={node.input}
            photoId={photo.id}
            onChange={(next) =>
              usePhotoStore.getState().updateStepParams(photo.id, step.id, next)
            }
          />
        </div>
      </>
    );
  }

  if (node.kind === 'output') {
    const output = outputOf(photo, results);
    const on = photo.steps.filter((step) => step.enabled).length;
    const change = percentChange(photo.source.size, output.size);
    return (
      <>
        <Header icon={<DiamondIcon />} title="Output">
          <HelpTip label="About the output">
            <p>
              The output is what all the steps produce together. To change it,
              select a step and edit its settings, or reorder the steps.
            </p>
          </HelpTip>
        </Header>
        <Facts
          rows={[
            ['Size', formatDimensions(output.width, output.height)],
            ['Format', formatImageType(output.type)],
            [
              'File size',
              <>
                {formatBytes(output.size)}{' '}
                <span className={change <= 0 ? 'text-success' : 'text-warning'}>
                  ({change > 0 ? '+' : ''}
                  {change}%)
                </span>
              </>,
            ],
            ['Steps on', `${on} of ${photo.steps.length}`],
          ]}
        />
      </>
    );
  }

  return (
    <>
      <Header icon={<ImageIcon />} title="Source">
        <HelpTip label="About the source">
          <p>The photo as you opened it. Steps never change it.</p>
        </HelpTip>
      </Header>
      <Facts
        rows={[
          ['File', photo.name],
          ['Size', formatDimensions(photo.source.width, photo.source.height)],
          ['Format', formatImageType(photo.source.type)],
          ['File size', formatBytes(photo.source.size)],
        ]}
      />
    </>
  );
}

/** Settings of whatever is selected in Steps: a step's tool settings, or read-only facts. */
export function SettingsPanel({ className, style }: SettingsPanelProps) {
  const photo = usePhotoStore((s) =>
    s.activeId ? s.photos[s.activeId] : undefined,
  );
  return (
    <section
      aria-label="Settings"
      className={cn(
        'flex min-h-0 flex-col bg-sidebar',
        scrollAreaClass,
        className,
      )}
      style={style}
    >
      {photo ? (
        <PhotoSettings photo={photo} />
      ) : (
        <>
          <Header icon={<SlidersHorizontalIcon />} title="Settings" />
          <Empty className="p-6">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <SlidersHorizontalIcon />
              </EmptyMedia>
              <EmptyTitle>Nothing selected</EmptyTitle>
              <EmptyDescription>
                Open a photo and pick a step. Its settings show up here.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </>
      )}
    </section>
  );
}
