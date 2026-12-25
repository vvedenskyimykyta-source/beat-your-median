import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEMO, DEMO_NOW } from './demo';
import { parseCsv, parseXlsx, toData, toDate, toNumber, usable, type Post } from './read';
import { chance, median, score, shift, toCsv, traits } from './stats';

const file = (name: string) => new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url))).buffer;
const day = (s: string, dayFirst = false) => { const d = toDate(s, dayFirst); return d && new Date(d.ms).toISOString().slice(0, 16); };

describe('reading', () => {
  it('reads csv with quotes, commas and new lines inside', () => {
    expect(parseCsv('\uFEFFText,Views\r\n"a ""b"", c\nd",10\r\n')).toEqual([['Text', 'Views'], ['a "b", c\nd', '10']]);
    expect(parseCsv('Date;Views\n1;2')[1]).toEqual(['1', '2']);
    expect(parseCsv('Date\tViews\n1\t2')[1]).toEqual(['1', '2']);
  });

  it('reads numbers people really have in files', () => {
    expect(['1,234', '1.234', '1.2K', '3,5', '12%', '1,234,567', '0', ' 42 '].map(toNumber)).toEqual([1234, 1234, 1200, 3.5, 12, 1234567, 0, 42]);
    expect(['', 'abc', '12/5/2026', '1 post'].map(toNumber)).toEqual([null, null, null, null]);
  });

  it('reads dates without moving them between time zones', () => {
    expect(day('2026-12-05T18:30:00Z')).toBe('2026-12-05T18:30');
    expect(day('12/5/2026')).toBe('2026-12-05T00:00');
    expect(day('5/12/2026', true)).toBe('2026-12-05T00:00');
    expect(day('12/05/2026 6:30 PM')).toBe('2026-12-05T18:30');
    expect(day('46361')).toBe('2026-12-05T00:00'); // Excel
    expect(day('Dec 5, 2026')).toBe('2026-12-05T00:00');
    expect(day('hello')).toBeNull();
  });

  it('finds out by itself that the day comes first', () => {
    const d = toData({ name: 'x', rows: [['Date', 'Text', 'Views'], ['5/12/2026', 'a', '1'], ['25/12/2026', 'b', '2'], ['26/12/2026', 'c', '3']] })!;
    expect(new Date(d.posts[0].date!).toISOString().slice(0, 10)).toBe('2026-12-05');
  });

  it('glues the 2 tables of LinkedIn TOP POSTS by link', async () => {
    const t = usable(await parseXlsx(file('linkedin-top-only.xlsx')));
    expect(t[0].name).toBe('TOP POSTS');
    const d = toData(t[0])!;
    expect(d.topOnly).toBe(true);
    expect(d.metrics).toEqual(['Impressions', 'Engagements']);
    expect(d.posts.length).toBe(20); // 12 best by each number, 4 of them the same
    expect(d.posts.filter((p) => Object.keys(p.values).length === 2).length).toBe(4);
    expect(d.posts.find((p) => p.url.includes('activity:10?a=1&b=2'))!.values).toEqual({ Engagements: 31, Impressions: 1050 });
  });

  it('prefers the full list of posts when LinkedIn gives it', async () => {
    const t = usable(await parseXlsx(file('linkedin-recent.xlsx')));
    expect(t.map((x) => x.name)).toEqual(['MOST RECENT POSTS', 'TOP POSTS']);
    const d = toData(t[0])!;
    expect([d.posts.length, d.metrics[0], d.posts[0].format]).toEqual([20, 'Impressions', 'Image']);
    expect(d.metrics).not.toContain('Impressions (in-network)'); // a percent, not a count
  });

  it('understands the headers of a Meta export', () => {
    const d = toData({ name: 'meta', rows: [
      ['Post ID', 'Account username', 'Description', 'Duration (sec)', 'Publish time', 'Permalink', 'Post type', 'Data comment', 'Date', 'Views', 'Reach', 'Likes'],
      ...[1, 2, 3].map((n) => [`${n}`, 'me', `caption ${n}`, '30', `12/0${n}/2026 08:01`, `https://instagram.com/p/${n}`, 'IG reel', '', 'Lifetime', `${n}00`, `${n}0`, `${n}`]),
    ] })!;
    expect(d.metrics).toEqual(['Views', 'Reach', 'Likes']);
    expect(d.posts[2]).toMatchObject({ text: 'caption 3', format: 'IG reel', hasTime: true });
  });

  it('takes video views before reach', () => {
    const d = toData({ name: 't', rows: [['Date', 'Text', 'Reach', 'Video Views'], ...[1, 2, 3].map((n) => [`2026-12-0${n}`, `post ${n}`, '5', '9'])] })!;
    expect(d.metrics[0]).toBe('Video Views');
  });

  it('says no to a table without posts', () => {
    expect(toData({ name: 'x', rows: [['a', 'b'], ['1', '2']] })).toBeNull();
  });
});

const post = (id: number, v: number, date: number | null = null): Post => ({ id, date, hasTime: false, text: 'x', url: '', format: '', values: { v } });

describe('median', () => {
  it('is the one in the middle', () => {
    expect([median([3, 1, 2]), median([4, 1, 2, 3]), median([])]).toEqual([2, 2.5, 0]);
  });

  it('compares with all posts', () => {
    const r = score([1, 2, 3, 4, 30].map((v, n) => post(n, v)), 'v', 'all', 0);
    expect([r.usual, r.scored[4].times]).toEqual([3, 10]);
  });

  it('compares with the posts before, and waits for 5 of them', () => {
    const r = score([10, 10, 10, 10, 10, 20, 100].map((v, n) => post(n, v)), 'v', 'before', 0);
    expect(r.noHistory).toBe(5);
    expect(r.scored.map((s) => s.times)).toEqual([2, 10]);
  });

  it('does not let a post from yesterday change the median', () => {
    const now = Date.UTC(2026, 0, 10);
    const r = score([...[10, 20, 30].map((v, n) => post(n, v, now - 9 * 864e5)), post(3, 1, now - 864e5)], 'v', 'all', now);
    expect([r.usual, r.fresh, r.scored[3].fresh]).toEqual([20, 1, true]);
  });
});

describe('what good posts share', () => {
  it('gives the known answer of the Mann-Whitney test', () => {
    // checked against scipy.stats.mannwhitneyu(..., method="asymptotic")
    expect(chance([1, 2, 3, 4, 5], [6, 7, 8, 9, 10])).toBeCloseTo(0.01219, 4);
    expect(chance([1, 3, 5, 7, 9], [2, 4, 6, 8, 10])).toBeCloseTo(0.67610, 3);
    expect(chance([1, 1, 1], [1, 1, 1])).toBe(1);
  });

  it('rarely sees a pattern in pure noise', () => {
    let seed = 1;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    let wrong = 0;
    for (let run = 0; run < 100; run++) {
      const posts = Array.from({ length: 40 }, (_, n): Post => ({ id: n, date: Date.UTC(2026, 0, 1 + n * 2, rnd() * 24), hasTime: true, text: `${rnd() < 0.4 ? 'I ' : 'We '}x${rnd() < 0.3 ? '?' : ''}`, url: '', format: rnd() < 0.5 ? 'a' : 'b', values: { v: Math.exp(rnd() * 3) * 100 } }));
      if (traits(score(posts, 'v', 'all', Infinity).scored).some((t) => t.real)) wrong++;
    }
    expect(wrong).toBeLessThanOrEqual(15);
  });

  it('counts 6 posts on 1 lucky Thursday as 1 day', () => {
    const posts = [
      ...Array.from({ length: 6 }, (_, n) => post(n, 900 + n, Date.UTC(2026, 0, 1))),
      ...Array.from({ length: 12 }, (_, n) => post(6 + n, 100 + n, Date.UTC(2026, 0, 2 + n))),
    ];
    expect(traits(score(posts, 'v', 'all', Infinity).scored).some((t) => t.name.includes('Thursday'))).toBe(false);
  });

  it('finds the pattern I hid in the bakery, and the 2 that travel with it', () => {
    const d = toData({ name: 'demo', rows: DEMO })!;
    const t = traits(score(d.posts, d.metrics[0], 'all', DEMO_NOW).scored);
    expect(t.filter((x) => x.real).map((x) => x.name)).toEqual(['Start with "I"', 'A number in the first line', 'Longer than 56 characters']);
  });
});

it('writes a csv that a spreadsheet will not run as a formula', () => {
  const r = score([1, 2, 3].map((v, n) => ({ ...post(n, v), text: '=1+1' })), 'v', 'all', 0);
  expect(toCsv(r.scored, 'v').split('\n')[1]).toContain(`"'=1+1"`);
});

describe('an account that changed', () => {
  const list = (f: (n: number) => number) => score(Array.from({ length: 30 }, (_, n) => post(n, f(n), Date.UTC(2026, 0, n + 1))), 'v', 'all', Date.UTC(2026, 5, 1)).scored;
  it('is noticed when the usual doubles', () => expect(shift(list((n) => (n < 15 ? 100 : 300) + (n % 5)))).toEqual({ from: 102, to: 302 }));
  it('is not invented when the numbers only jump', () => expect(shift(list((n) => (n % 3 ? 100 : 900)))).toBeNull());
  it('stays silent on the bakery', () => {
    const d = toData({ name: 'd', rows: DEMO })!;
    expect(shift(score(d.posts, 'Views', 'all', DEMO_NOW).scored)).toBeNull();
  });
});
