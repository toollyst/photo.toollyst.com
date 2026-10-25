import { describe, expect, it } from 'vitest';

import {
  feedbackFits,
  feedbackMailto,
} from '../../src/features/send-feedback/model/mail';

/*
 * Send Feedback opens the mail app with a mailto link, which mail apps
 * cut at about 2,000 characters: a message that doesn't fit goes only in
 * part, and the dialog says so (RT-175).
 */

const DETAILS: [string, string][] = [
  ['Page', '/works/0b8f6a3e-2f7d-4c4e-9c1e-5a7f3d2b1c0a'],
  [
    'Browser',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0 Safari/537.36',
  ],
  ['Language', 'ko-KR'],
  ['Window', '1440×900 @2x'],
];

describe('feedback by email (RT-175)', () => {
  it('fits a short message whole', () => {
    expect(feedbackFits('bug', 'The crop handle jumps.', DETAILS)).toBe(true);
  });

  it('knows a long Korean message won’t fit, and the link holds its start', () => {
    const message = '자르기 손잡이를 끌면 사진이 튀어요. '.repeat(20);
    expect(feedbackFits('bug', message, DETAILS)).toBe(false);
    const link = feedbackMailto('bug', message, DETAILS);
    expect(link.length).toBeLessThanOrEqual(1900);
    const body = decodeURIComponent(link.split('&body=')[1] ?? '');
    expect(body.startsWith('자르기 손잡이를 끌면')).toBe(true);
    expect(body).toContain('…');
  });
});
