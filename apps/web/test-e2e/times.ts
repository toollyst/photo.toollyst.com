import { mkdirSync, writeFileSync } from 'node:fs';
import type { Reporter, TestCase, TestResult } from '@playwright/test/reporter';

/*
 * How long each spec file took, written beside the results in CI: what
 * `scripts/e2e-part.mjs` gives each machine its part by, once
 * `scripts/e2e-timings.mjs` has brought it home.
 */

const OUT = 'test-times';

export default class Times implements Reporter {
  private seconds = new Map<string, number>();

  onTestEnd(test: TestCase, { duration }: TestResult) {
    const file = test.location.file.split('/test-e2e/').pop() ?? '';
    // A test made in a helper counts for the spec that asked for it.
    const spec = specOf(test) ?? file;
    this.seconds.set(spec, (this.seconds.get(spec) ?? 0) + duration / 1000);
  }

  onEnd() {
    const all = [...this.seconds].sort(([a], [b]) => (a < b ? -1 : 1));
    mkdirSync(OUT, { recursive: true });
    writeFileSync(
      `${OUT}/${process.pid}.json`,
      JSON.stringify(
        Object.fromEntries(all.map(([file, s]) => [file, Math.round(s)])),
      ),
    );
  }

  printsToStdio() {
    return false;
  }
}

/** The spec file a test is run for: the title of the suite right under its project. */
function specOf(test: TestCase): string | undefined {
  for (let at = test.parent; at.parent; at = at.parent) {
    if (at.type === 'file') return at.title;
  }
}
