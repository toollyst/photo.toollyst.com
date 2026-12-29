import type { SpellingLanguage } from '../spell-worker/dictionaries';
import type {
  SpellWorkerMessage,
  SpellWorkerRequest,
} from '../spell-worker/protocol';
import { WorkerPool } from './worker-pool';

/*
 * Main thread. Words looked up in the spelling worker (`spell-worker/`),
 * started at the first word and ended once nothing was asked for a while:
 * a dictionary read holds up to a few hundred megabytes.
 */

const IDLE_MS = 60_000;
const STOPPED = 'Checking the spelling stopped before it was done.';

type Asked = {
  resolve: (message: SpellWorkerMessage) => void;
  reject: (error: Error) => void;
};
/** Each kind of request without its number. */
type Unnumbered<R> = R extends { id: number } ? Omit<R, 'id'> : never;

export class Speller {
  private readonly pool: WorkerPool;
  private readonly asked = new Map<number, Asked>();
  private nextId = 1;
  private idle: ReturnType<typeof setTimeout> | undefined;

  /** `start` starts the spelling worker (its own `new Worker(new URL(…))`). */
  constructor(start: () => Worker) {
    this.pool = new WorkerPool({
      size: () => 1,
      start: () => start(),
      receive: (data) => {
        const message = data as SpellWorkerMessage;
        const asked = this.asked.get(message.id);
        this.asked.delete(message.id);
        if ('error' in message) asked?.reject(new Error(message.error));
        else asked?.resolve(message);
        this.rest();
      },
      lost: (error) => {
        const lost = [...this.asked.values()];
        this.asked.clear();
        for (const { reject } of lost) reject(error);
      },
      stopped: STOPPED,
    });
  }

  /** Which of a language's words are wrong, one answer each; throws when its dictionary can't be had. */
  async wrong(
    words: readonly string[],
    language: SpellingLanguage,
  ): Promise<boolean[]> {
    if (!words.length) return [];
    const answer = await this.ask({ type: 'wrong', words, language });
    return 'wrong' in answer ? answer.wrong : [];
  }

  /** What a wrong word might be, the likeliest first. */
  async suggest(word: string, language: SpellingLanguage): Promise<string[]> {
    const answer = await this.ask({ type: 'suggest', word, language });
    return 'suggestions' in answer ? answer.suggestions : [];
  }

  private ask(
    request: Unnumbered<SpellWorkerRequest>,
  ): Promise<SpellWorkerMessage> {
    clearTimeout(this.idle);
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.asked.set(id, { resolve, reject });
      this.pool.start()[0].postMessage({ ...request, id });
    });
  }

  private rest() {
    if (this.asked.size) return;
    clearTimeout(this.idle);
    this.idle = setTimeout(() => this.pool.fail(new Error(STOPPED)), IDLE_MS);
  }
}
