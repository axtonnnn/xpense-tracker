import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { downloadInBrowser } from '../export';

jest.mock('expo-sharing', () => ({ shareAsync: jest.fn() }));
jest.mock('../files', () => ({ writeCacheFile: jest.fn() }));

// A tiny stand-in for the browser page: just enough to see where the link was when it was clicked.
type FakeLink = { href: string; download: string; rel: string; style: Record<string, string>; click: () => void; remove: () => void };

describe('downloadInBrowser', () => {
  const g = globalThis as unknown as { document?: unknown };
  const realDocument = g.document;
  const realCreate = URL.createObjectURL;
  const realRevoke = URL.revokeObjectURL;
  let page: FakeLink[];
  let clicks: { inPage: boolean; href: string; download: string }[];
  let revoked: string[];

  beforeEach(() => {
    jest.useFakeTimers();
    page = [];
    clicks = [];
    revoked = [];
    g.document = {
      createElement: () => {
        const link: FakeLink = {
          href: '',
          download: '',
          rel: '',
          style: {},
          click: () => clicks.push({ inPage: page.includes(link), href: link.href, download: link.download }),
          remove: () => {
            page = page.filter((l) => l !== link);
          },
        };
        return link;
      },
      body: { appendChild: (l: FakeLink) => page.push(l) },
    };
    URL.createObjectURL = () => 'blob:export';
    URL.revokeObjectURL = (url: string) => {
      revoked.push(url);
    };
  });

  afterEach(() => {
    jest.useRealTimers();
    g.document = realDocument;
    URL.createObjectURL = realCreate;
    URL.revokeObjectURL = realRevoke;
  });

  it('clicks a link that is in the page, then takes it out again', () => {
    downloadInBrowser('a,b\n', 'xpense-2026-12-24.csv', 'text/csv;charset=utf-8');
    expect(clicks).toEqual([{ inPage: true, href: 'blob:export', download: 'xpense-2026-12-24.csv' }]);
    expect(page).toHaveLength(0);
  });

  it('keeps the file address until the download has had time to start', () => {
    downloadInBrowser('a,b\n', 'x.csv', 'text/csv');
    jest.advanceTimersByTime(1_000);
    expect(revoked).toEqual([]);
    jest.advanceTimersByTime(60_000);
    expect(revoked).toEqual(['blob:export']);
  });
});
