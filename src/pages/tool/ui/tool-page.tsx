import { ChevronRightIcon, ShieldCheckIcon } from 'lucide-react';
import Link from 'next/link';

import { howToTitle, TOOLS_PATH, toolPageJsonLd } from '@/src/shared/lib/seo';
import { AdSlot } from '@/src/shared/ui/ad-slot';
import { FaqList } from '@/src/shared/ui/faq-list';
import { JsonLd } from '@/src/shared/ui/json-ld';
import { StepList } from '@/src/shared/ui/step-list';
import { ToolDirectory } from '@/src/widgets/tool-directory';

import { getToolPage } from '../model/tool-page';
import { ToolDropzone } from './tool-dropzone';

const crumbClass =
  'rounded-sm transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40';

/** Start tab content for /tools/<slug>: the landing page for one task. Rendered into the static HTML. */
export function ToolPage({ slug }: { slug: string }) {
  const { tool, content, related } = getToolPage(slug);

  return (
    <article className="mx-auto grid w-full max-w-3xl grid-cols-1 gap-8 px-4 py-8 lg:px-8 lg:py-12">
      <header className="grid grid-cols-1 gap-3">
        <nav aria-label="Breadcrumb" className="min-w-0">
          <ol className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
            <li className="shrink-0">
              <Link href="/" className={crumbClass}>
                Home
              </Link>
            </li>
            <ChevronRightIcon aria-hidden className="size-3 shrink-0" />
            <li className="shrink-0">
              <Link href={TOOLS_PATH} className={crumbClass}>
                Tools
              </Link>
            </li>
            <ChevronRightIcon aria-hidden className="size-3 shrink-0" />
            <li
              aria-current="page"
              className="min-w-0 text-foreground [overflow-wrap:anywhere]"
            >
              {tool.name}
            </li>
          </ol>
        </nav>
        <h1 className="font-heading text-3xl font-bold tracking-tight text-balance lg:text-4xl">
          {content.title}
        </h1>
        <p className="max-w-prose text-base text-muted-foreground">
          {content.intro}
        </p>
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-success/10 px-3 py-1 text-xs font-semibold text-success">
          <ShieldCheckIcon className="size-3.5" />
          Free · Runs on your device · No uploads
        </span>
      </header>

      <ToolDropzone toolId={tool.id} />

      <section aria-labelledby="how-to" className="grid gap-3">
        <h2 id="how-to" className="font-heading text-lg font-semibold">
          {howToTitle(content.title)}
        </h2>
        <StepList steps={content.steps} />
      </section>

      <section aria-labelledby="features" className="grid gap-3">
        <h2 id="features" className="font-heading text-lg font-semibold">
          What you can do
        </h2>
        <ul className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
          {content.features.map((feature) => (
            <li key={feature} className="flex min-w-0 gap-2">
              <span
                aria-hidden
                className="mt-2 size-1.5 shrink-0 rounded-full bg-brand"
              />
              {feature}
            </li>
          ))}
        </ul>
      </section>

      <AdSlot zone="content" />

      <section aria-labelledby="questions" className="grid gap-3">
        <h2 id="questions" className="font-heading text-lg font-semibold">
          Questions
        </h2>
        <FaqList items={content.faq} />
      </section>

      <section aria-labelledby="related" className="grid gap-3">
        <h2 id="related" className="font-heading text-lg font-semibold">
          Related tools
        </h2>
        <ToolDirectory tools={related} grouped={false} />
      </section>

      <JsonLd data={toolPageJsonLd(tool, content)} />
    </article>
  );
}
