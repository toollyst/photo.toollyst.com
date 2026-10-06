import { Link } from '@photo/editor/host';
import {
  DEFAULT_LOCALE,
  type Locale,
  localePath,
  type Translate,
  translatorFor,
} from '@photo/editor/i18n';
import { type AnyTool, TOOL_CATEGORIES } from '@photo/engine';
import { tools as allTools } from '@photo/engine-tools';
import { toolPath } from '../../../shared/lib/seo';

function ToolCard({
  tool,
  locale,
  t,
}: {
  tool: AnyTool;
  locale: Locale;
  t: Translate;
}) {
  return (
    <li className="min-w-0">
      <Link
        href={localePath(locale, toolPath(tool))}
        className="flex h-full min-w-0 items-start gap-3 rounded-2xl border p-3 transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand">
          <tool.icon className="size-4" />
        </span>
        <div className="grid min-w-0 gap-0.5">
          <span className="text-sm font-semibold whitespace-nowrap">
            {t(tool.name)}
          </span>
          <p className="text-xs text-muted-foreground">{t(tool.description)}</p>
        </div>
      </Link>
    </li>
  );
}

/** As many columns as fit cards whose names stay on one line. */
const listClass =
  'grid grid-cols-[repeat(auto-fill,minmax(min(16rem,100%),1fr))] gap-2';

/**
 * Tools as crawlable links to their pages, grouped by category. Defaults to
 * every tool, unlisted variants included, so each page has a link to it. Pass
 * `grouped={false}` for a flat list, e.g. related tools.
 */
export function ToolDirectory({
  tools = allTools,
  grouped = true,
  headingLevel = 'h3',
  locale = DEFAULT_LOCALE,
}: {
  tools?: readonly AnyTool[];
  grouped?: boolean;
  headingLevel?: 'h2' | 'h3';
  /** The language of the names and of the pages they link to. */
  locale?: Locale;
}) {
  const t = translatorFor(locale);
  if (!grouped) {
    return (
      <ul className={listClass}>
        {tools.map((tool) => (
          <ToolCard key={tool.id} tool={tool} locale={locale} t={t} />
        ))}
      </ul>
    );
  }

  const Heading = headingLevel;
  return (
    <div className="grid grid-cols-1 gap-5">
      {TOOL_CATEGORIES.map((category) => {
        const items = tools.filter((tool) => tool.category === category.id);
        if (!items.length) return null;
        return (
          <section key={category.id} className="grid grid-cols-1 gap-2">
            <Heading className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
              {t(category.label)}
            </Heading>
            <ul className={listClass}>
              {items.map((tool) => (
                <ToolCard key={tool.id} tool={tool} locale={locale} t={t} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
