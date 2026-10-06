import '@/src/app/locale-ko';

import { llmsTxt } from '@photo/site/seo';

export const dynamic = 'force-static';

export function GET() {
  return new Response(llmsTxt('ko'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
