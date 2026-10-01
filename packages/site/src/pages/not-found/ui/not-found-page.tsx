import { Link } from '@photo/editor/host';
import { buttonVariants } from '@photo/ui/components/button';
import { TOOLS_PATH } from '../../../shared/lib/seo';
import { ToolDirectory } from '../../../widgets/tool-directory';

/** Unknown URLs, e.g. a tool that was renamed: point people at the tools instead of a dead end. */
export function NotFoundPage() {
  return (
    <main className="mx-auto grid w-full max-w-3xl grid-cols-1 gap-8 px-4 py-12 lg:px-8 lg:py-16">
      <header className="grid grid-cols-1 gap-3">
        <p className="text-sm font-semibold text-brand">404</p>
        <h1 className="font-heading text-3xl font-bold tracking-tight text-balance lg:text-4xl">
          This page doesn’t exist
        </h1>
        <p className="max-w-prose text-base text-muted-foreground">
          The link may be old. Every tool is still here, free and in your
          browser.
        </p>
        <div className="flex flex-wrap gap-2">
          <Link href="/" className={buttonVariants()}>
            Open the editor
          </Link>
          <Link
            href={TOOLS_PATH}
            className={buttonVariants({ variant: 'outline' })}
          >
            All tools
          </Link>
        </div>
      </header>

      <ToolDirectory headingLevel="h2" />
    </main>
  );
}
